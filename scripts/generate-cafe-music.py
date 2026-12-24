#!/usr/bin/env python3
"""Deterministic vectorized DSP composer for Tarneeb Arabic Café / Tarab background music.

Synthesizes 3 original, royalty-free stereo Takht Sharqi loops (inspired by classic
Arabic café and Umm Kulthum instrumental aesthetics — 100% original melodies, zero
external samples):

  1. music-cafe-nights.mp3   — «ليالي المقهى» (Maqam Bayati/Rast, 72 BPM, 33.33s)
  2. music-tarab-evening.mp3 — «سهرة طرب كلاسيكي» (Maqam Nahawand, 64 BPM, 30.00s)
  3. music-oud-taqasim.mp3   — «تقاسيم عود وقانون» (Maqam Hijaz, free rhythm, 32.00s)

Uses numpy vectorized synthesis + FFT body/hall EQ shaping + additive reverb tail
wrap-around for click-free seamless looping, encoded via FFmpeg libmp3lame
(32 kHz Joint Stereo, 56 kbps, peak normalized to -1.5 dBFS).
"""

from __future__ import annotations

import math
import subprocess
import tempfile
import wave
from pathlib import Path
from typing import Sequence

import numpy as np

SR = 44100
TARGET_PEAK_DBFS = -1.5
TARGET_PEAK = 10.0 ** (TARGET_PEAK_DBFS / 20.0)
ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "assets" / "sounds"


# ---------------------------------------------------------------------------
# Authentic Arabic Maqam pitch helpers (Hz)
# ---------------------------------------------------------------------------

def semi(base_hz: float, semitones: float) -> float:
    return base_hz * (2.0 ** (semitones / 12.0))


def cents(base_hz: float, c: float) -> float:
    return base_hz * (2.0 ** (c / 1200.0))


# Bayati on D (with Rast on G modulation)
D2, A2, D3, G3, A3, Bb3, C4 = 73.42, 110.00, 146.83, 196.00, 220.00, 233.08, 261.63
D4 = 293.66
Ehf4 = cents(D4, 150.0)  # authentic neutral 3/4-tone E half-flat (~320.24 Hz)
F4, G4, A4, Bb4 = 349.23, 392.00, 440.00, 466.16
Bhf4 = cents(G4, 350.0)  # sweet neutral third of Rast on G (~479.82 Hz)
C5, D5 = 523.25, 587.33
Ehf5 = cents(D5, 150.0)

# Nahawand on C
C2, G2, C3, F3, Ab3, B3 = 65.41, 98.00, 130.81, 174.61, 207.65, 246.94
Eb4, Ab4, B4 = 311.13, 415.30, 493.88
D5_N, Eb5 = 587.33, 622.25

# Hijaz on D
Cs4 = 277.18
Fs4 = 369.99


# ---------------------------------------------------------------------------
# Vectorized FFT EQ, panning, reverb, and seamless loop helpers
# ---------------------------------------------------------------------------

def fft_filter(sig: np.ndarray, *, lowcut: float = 0.0, highcut: float = SR * 0.48, sr: int = SR) -> np.ndarray:
    n = len(sig)
    if n == 0:
        return sig
    spec = np.fft.rfft(sig)
    freqs = np.fft.rfftfreq(n, d=1.0 / sr)
    gain = np.ones_like(freqs, dtype=np.float64)
    if lowcut > 0.0:
        # Smooth 2nd-order Butterworth-like highpass magnitude
        ratio = np.maximum(freqs, 1e-3) / lowcut
        gain *= 1.0 / np.sqrt(1.0 + (1.0 / ratio) ** 4)
    if highcut < sr * 0.48:
        ratio = freqs / max(highcut, 1.0)
        gain *= 1.0 / np.sqrt(1.0 + ratio ** 4)
    return np.fft.irfft(spec * gain, n=n)


def fft_bandpass_bell(
    sig: np.ndarray,
    center_hz: float,
    q: float,
    gain_db: float,
    sr: int = SR,
) -> np.ndarray:
    n = len(sig)
    if n == 0:
        return sig
    spec = np.fft.rfft(sig)
    freqs = np.fft.rfftfreq(n, d=1.0 / sr)
    f = np.maximum(freqs, 1.0)
    bw = center_hz / max(0.3, q)
    bell = np.exp(-0.5 * ((f - center_hz) / max(1.0, bw * 0.5)) ** 2)
    linear = 10.0 ** ((gain_db * bell) / 20.0)
    return np.fft.irfft(spec * linear, n=n)


def pan_stereo(mono: np.ndarray, pan: float) -> np.ndarray:
    """Equal-power panning: pan in [-1 (L), +1 (R)]. Returns shape (N, 2)."""
    angle = (max(-1.0, min(1.0, pan)) + 1.0) * (math.pi * 0.25)
    return np.column_stack((mono * math.cos(angle), mono * math.sin(angle)))


def mix_stereo(dst: np.ndarray, src: np.ndarray, start_sec: float, gain: float = 1.0) -> None:
    offset = max(0, int(round(start_sec * SR)))
    if offset >= dst.shape[0] or src.shape[0] == 0:
        return
    end = min(dst.shape[0], offset + src.shape[0])
    dst[offset:end] += src[: end - offset] * gain


def apply_stereo_hall_reverb(stereo: np.ndarray, sr: int = SR, wet: float = 0.28) -> np.ndarray:
    """Decorrelated L/R multi-tap warm wooden salon hall reflections."""
    n = stereo.shape[0]
    left_in = stereo[:, 0]
    right_in = stereo[:, 1]
    taps_l = (
        (23.0, 0.34, 0.0),
        (41.0, 0.27, 0.35),
        (67.0, 0.22, 0.12),
        (101.0, 0.18, 0.40),
        (149.0, 0.14, 0.18),
        (213.0, 0.11, 0.32),
        (293.0, 0.08, 0.22),
        (409.0, 0.055, 0.28),
        (557.0, 0.036, 0.24),
    )
    taps_r = (
        (29.0, 0.33, 0.32),
        (47.0, 0.26, 0.08),
        (73.0, 0.21, 0.38),
        (109.0, 0.17, 0.14),
        (163.0, 0.13, 0.34),
        (229.0, 0.10, 0.18),
        (311.0, 0.075, 0.30),
        (431.0, 0.052, 0.22),
        (587.0, 0.034, 0.26),
    )
    wet_l = np.zeros(n, dtype=np.float64)
    wet_r = np.zeros(n, dtype=np.float64)
    for ms, g, cross in taps_l:
        d = int(round(sr * ms / 1000.0))
        if 0 < d < n:
            wet_l[d:] += ((1.0 - cross) * left_in[: n - d] + cross * right_in[: n - d]) * g
    for ms, g, cross in taps_r:
        d = int(round(sr * ms / 1000.0))
        if 0 < d < n:
            wet_r[d:] += ((1.0 - cross) * right_in[: n - d] + cross * left_in[: n - d]) * g
    wet_l = fft_filter(wet_l, lowcut=140.0, highcut=2800.0, sr=sr)
    wet_r = fft_filter(wet_r, lowcut=140.0, highcut=2800.0, sr=sr)
    return stereo + wet * np.column_stack((wet_l, wet_r))


def make_seamless_loop(stereo_with_tail: np.ndarray, loop_samples: int, sr: int = SR) -> np.ndarray:
    """Additive reverb-tail wrap-around + tiny boundary smoothing + -1.5 dBFS peak norm."""
    looped = stereo_with_tail[:loop_samples].copy()
    if stereo_with_tail.shape[0] > loop_samples:
        tail = stereo_with_tail[loop_samples:]
        tail_len = min(loop_samples, tail.shape[0])
        # Fade the very end of the wrapped tail out to zero cleanly so no edge click occurs.
        fade_len = min(tail_len, int(sr * 0.18))
        fade = np.ones(tail_len, dtype=np.float64)
        fade[-fade_len:] = 0.5 * (1.0 + np.cos(np.linspace(0.0, math.pi, fade_len)))
        looped[:tail_len] += tail[:tail_len] * fade[:, None]

    # DC removal per channel
    looped -= np.mean(looped, axis=0, keepdims=True)

    # Gentle boundary smoothing across the wrap seam (12 ms cosine blend toward midpoint)
    seam_n = int(sr * 0.012)
    mid = 0.5 * (looped[0] + looped[-1])
    w_head = (0.5 * (1.0 - np.cos(math.pi * np.linspace(1.0, 0.0, seam_n))))[:, None]
    w_tail = w_head[::-1]
    looped[:seam_n] = looped[:seam_n] * (1.0 - w_head) + mid * w_head
    looped[-seam_n:] = looped[-seam_n:] * (1.0 - w_tail) + mid * w_tail

    # Subtle gentle analog warmth without over-compressing acoustic dynamics
    drive = 1.05
    looped = np.tanh(looped * drive) / math.tanh(drive)

    # Peak normalization to -1.5 dBFS
    peak = float(np.max(np.abs(looped)))
    if peak > 1e-9:
        looped *= TARGET_PEAK / peak
    return np.clip(looped, -0.999, 0.999)


# ---------------------------------------------------------------------------
# Instrument synthesizers (vectorized numpy)
# ---------------------------------------------------------------------------

def render_oud_note(
    freq_hz: float,
    dur_sec: float,
    rng: np.random.Generator,
    *,
    amp: float = 0.5,
    brightness: float = 0.52,
    double_course_cents: float = 3.6,
    pan: float = 0.22,
    decay_scale: float = 1.0,
) -> np.ndarray:
    """Warm double-course Arabic Oud note with horn risha pluck & pear body resonance."""
    n = max(64, int(round(dur_sec * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    sig = np.zeros(n, dtype=np.float64)

    detunes = (-double_course_cents * 0.5, double_course_cents * 0.5) if double_course_cents > 0 else (0.0,)
    pick_pos = 0.21
    num_partials = 16
    for idx, c_off in enumerate(detunes):
        f0 = cents(freq_hz, c_off)
        # Subtle initial pluck pitch drop (string tension settle)
        pitch_env = 1.0 + 0.0045 * np.exp(-t / 0.016)
        course = np.zeros(n, dtype=np.float64)
        base_phase = 2.0 * math.pi * f0 * np.cumsum(pitch_env) / SR
        base_phase += rng.uniform(0.0, 2.0 * math.pi)
        for k in range(1, num_partials + 1):
            fk = k * f0
            if fk >= SR * 0.44:
                break
            # Pick comb weighting + warm acoustic roll-off
            comb = abs(math.sin(math.pi * k * pick_pos))
            weight = (0.28 + 0.72 * comb) / (k ** (1.25 - 0.35 * brightness))
            tau = (1.35 / (1.0 + 0.32 * (k - 1) ** 1.32)) * decay_scale * (220.0 / max(110.0, freq_hz)) ** 0.35
            tau = max(0.06, min(2.6, tau))
            inharm = math.sqrt(1.0 + 0.00018 * (k * k))
            env = (1.0 - np.exp(-t / (0.0022 + 0.0005 * k))) * np.exp(-t / tau)
            course += weight * env * np.sin(k * inharm * base_phase + idx * 0.3)
        sig += course / len(detunes)

    # Warm risha (plectrum) transient noise burst
    noise = rng.standard_normal(n)
    pluck = fft_filter(noise, lowcut=300.0, highcut=1900.0 + brightness * 900.0)
    sig += pluck * np.exp(-t / 0.009) * 0.22

    # Oud pear-shaped wooden body formant coloring
    sig = fft_bandpass_bell(sig, 215.0, 1.8, +4.2)
    sig = fft_bandpass_bell(sig, 465.0, 2.1, +2.8)
    sig = fft_filter(sig, lowcut=85.0, highcut=3100.0)

    # Soft end fade
    fo = min(n // 2, int(SR * 0.045))
    if fo > 0:
        sig[-fo:] *= 0.5 * (1.0 + np.cos(np.linspace(0.0, math.pi, fo)))
    return pan_stereo(sig * amp, pan)


def render_qanun_note(
    freq_hz: float,
    dur_sec: float,
    rng: np.random.Generator,
    *,
    amp: float = 0.36,
    pan: float = -0.32,
    decay_scale: float = 1.0,
) -> np.ndarray:
    """Shimmering triple-course Arabic Qanun zither note."""
    n = max(64, int(round(dur_sec * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    sig = np.zeros(n, dtype=np.float64)

    for idx, c_off in enumerate((-3.5, 0.0, 3.5)):
        f0 = cents(freq_hz, c_off)
        phase0 = rng.uniform(0.0, 2.0 * math.pi)
        course = np.zeros(n, dtype=np.float64)
        for k in range(1, 19):
            fk = k * f0
            if fk >= SR * 0.45:
                break
            comb = abs(math.sin(math.pi * k * 0.14))
            weight = (0.32 + 0.68 * comb) / (k ** 1.02)
            tau = (1.55 / (1.0 + 0.24 * (k - 1) ** 1.25)) * decay_scale * (320.0 / max(160.0, freq_hz)) ** 0.30
            tau = max(0.07, min(2.8, tau))
            inharm = math.sqrt(1.0 + 0.00022 * (k * k))
            env = (1.0 - np.exp(-t / 0.0014)) * np.exp(-t / tau)
            course += weight * env * np.sin(2.0 * math.pi * fk * inharm * t + phase0 + idx * 0.25)
        sig += course / 3.0

    # Crisp brass/ring-plectrum spark
    click = fft_filter(rng.standard_normal(n), lowcut=1400.0, highcut=5200.0)
    sig += click * np.exp(-t / 0.0045) * 0.18
    sig = fft_bandpass_bell(sig, 1100.0, 1.8, +2.6)
    sig = fft_filter(sig, lowcut=160.0, highcut=4800.0)

    fo = min(n // 2, int(SR * 0.045))
    if fo > 0:
        sig[-fo:] *= 0.5 * (1.0 + np.cos(np.linspace(0.0, math.pi, fo)))
    return pan_stereo(sig * amp, pan)


def render_qanun_run(
    dst: np.ndarray,
    notes: Sequence[float],
    start_sec: float,
    step_sec: float,
    rng: np.random.Generator,
    *,
    amp: float = 0.24,
    note_dur: float = 0.95,
    pan: float = -0.32,
) -> None:
    """Delicate cascading Qanun farfasha ornament."""
    for i, hz in enumerate(notes):
        t0 = start_sec + i * step_sec
        fade_in = 0.72 + 0.28 * (i / max(1, len(notes) - 1))
        mix_stereo(dst, render_qanun_note(hz, note_dur, rng, amp=amp * fade_in, pan=pan), t0)


def render_violin_section(
    phrases: Sequence[Sequence[tuple[float, float, float]]],
    total_samples: int,
    rng: np.random.Generator,
    *,
    amp: float = 0.42,
    vib_rate_hz: float = 5.2,
    vib_cents: float = 14.0,
    portamento_sec: float = 0.068,
    base_pan: float = -0.06,
    warm_highcut: float = 2850.0,
) -> np.ndarray:
    """Lush 3-voice unison Arabic Violin Ensemble with legato portamento & Tarab vibrato.

    Each phrase is a sequence of (start_sec, duration_sec, freq_hz) tuples.
    """
    out = np.zeros((total_samples, 2), dtype=np.float64)
    voices = ((-6.5, -0.34, 0.95), (0.0, base_pan, 1.0), (6.0, 0.30, 0.93))
    partials = (1.0, 0.62, 0.34, 0.18, 0.09, 0.04)

    for c_detune, pan, v_gain in voices:
        mono = np.zeros(total_samples, dtype=np.float64)
        for phrase in phrases:
            if not phrase:
                continue
            p_start = phrase[0][0]
            p_end = max(s + d for s, d, _ in phrase)
            i0 = max(0, int(round(p_start * SR)))
            i1 = min(total_samples, int(round((p_end + 0.20) * SR)))
            seg_len = i1 - i0
            if seg_len <= 16:
                continue
            t_seg = np.arange(seg_len, dtype=np.float64) / SR
            abs_t = p_start + t_seg

            # Build smooth pitch trajectory with legato portamento glides
            log_f = np.full(seg_len, math.log(cents(phrase[0][2], c_detune)), dtype=np.float64)
            env = np.zeros(seg_len, dtype=np.float64)
            vib_mask = np.zeros(seg_len, dtype=np.float64)

            for idx, (s, d, hz) in enumerate(phrase):
                f_target = math.log(cents(hz, c_detune))
                n_s = max(0, int(round((s - p_start) * SR)))
                n_e = min(seg_len, int(round((s + d - p_start) * SR)))
                if n_e <= n_s:
                    continue
                if idx == 0:
                    log_f[n_s:] = f_target
                else:
                    prev_f = math.log(cents(phrase[idx - 1][2], c_detune))
                    glide_n = min(n_e - n_s, max(16, int(round(portamento_sec * SR))))
                    u = np.linspace(0.0, 1.0, glide_n)
                    glide = 0.5 - 0.5 * np.cos(math.pi * u)
                    log_f[n_s : n_s + glide_n] = prev_f + (f_target - prev_f) * glide
                    log_f[n_s + glide_n :] = f_target

                # Smooth bow swell per note, keeping gentle legato dip between notes
                note_len = n_e - n_s
                att = min(note_len // 2, int(SR * (0.11 if idx == 0 else 0.045)))
                rel = min(note_len // 2, int(SR * (0.16 if idx == len(phrase) - 1 else 0.04)))
                note_env = np.ones(note_len, dtype=np.float64)
                if att > 0:
                    floor = 0.0 if idx == 0 else 0.72
                    note_env[:att] = floor + (1.0 - floor) * 0.5 * (1.0 - np.cos(np.linspace(0.0, math.pi, att)))
                if rel > 0:
                    floor = 0.0 if idx == len(phrase) - 1 else 0.72
                    note_env[-rel:] = floor + (1.0 - floor) * 0.5 * (1.0 + np.cos(np.linspace(0.0, math.pi, rel)))
                # Subtle bow expression
                if d >= 0.45:
                    swell = 0.88 + 0.12 * np.sin(np.linspace(0.15, math.pi - 0.15, note_len))
                    note_env *= swell
                env[n_s:n_e] = np.maximum(env[n_s:n_e], note_env)

                # Delayed Tarab vibrato swells in smoothly on sustained notes
                if d >= 0.35:
                    t_note = np.arange(note_len, dtype=np.float64) / SR
                    delay = 0.12
                    depth = np.clip((t_note - delay) / 0.22, 0.0, 1.0)
                    # Gentle ease-out at end of note
                    depth *= np.clip((d - t_note) / 0.10, 0.0, 1.0)
                    vib_mask[n_s:n_e] = np.maximum(vib_mask[n_s:n_e], depth)

            # Apply vibrato around the legato pitch contour
            vib_phase = 2.0 * math.pi * (vib_rate_hz + rng.uniform(-0.14, 0.14)) * abs_t + rng.uniform(0.0, 2.0 * math.pi)
            freq_arr = np.exp(log_f) * (2.0 ** ((vib_cents * vib_mask * np.sin(vib_phase)) / 1200.0))
            phase = 2.0 * math.pi * np.cumsum(freq_arr) / SR + rng.uniform(0.0, 2.0 * math.pi)

            bowed = np.zeros(seg_len, dtype=np.float64)
            for k, w_k in enumerate(partials, start=1):
                bowed += w_k * np.sin(k * phase)
            # Subtle rosiny bow whisper texture
            rosin = fft_filter(rng.standard_normal(seg_len), lowcut=900.0, highcut=2600.0) * 0.045
            seg = (bowed + rosin) * env

            # Violin wooden body resonances
            seg = fft_bandpass_bell(seg, 290.0, 2.0, +3.5)
            seg = fft_bandpass_bell(seg, 540.0, 2.2, +2.8)
            seg = fft_bandpass_bell(seg, 1150.0, 2.5, +1.8)
            seg = fft_filter(seg, lowcut=140.0, highcut=warm_highcut)
            mono[i0:i1] += seg

        out += pan_stereo(mono * (amp * v_gain / len(voices)), pan)
    return out


def render_ney_phrases(
    phrases: Sequence[Sequence[tuple[float, float, float]]],
    total_samples: int,
    rng: np.random.Generator,
    *,
    amp: float = 0.34,
    pan: float = 0.16,
) -> np.ndarray:
    """Warm, breathy Arabic Ney reed flute with upward pitch scoop & airy chiff."""
    mono = np.zeros(total_samples, dtype=np.float64)
    for phrase in phrases:
        if not phrase:
            continue
        p_start = phrase[0][0]
        p_end = max(s + d for s, d, _ in phrase)
        i0 = max(0, int(round(p_start * SR)))
        i1 = min(total_samples, int(round((p_end + 0.18) * SR)))
        seg_len = i1 - i0
        if seg_len <= 16:
            continue
        log_f = np.full(seg_len, math.log(phrase[0][2]), dtype=np.float64)
        env = np.zeros(seg_len, dtype=np.float64)
        vib_mask = np.zeros(seg_len, dtype=np.float64)

        for idx, (s, d, hz) in enumerate(phrase):
            f_target = math.log(hz)
            n_s = max(0, int(round((s - p_start) * SR)))
            n_e = min(seg_len, int(round((s + d - p_start) * SR)))
            if n_e <= n_s:
                continue
            note_len = n_e - n_s
            t_note = np.arange(note_len, dtype=np.float64) / SR
            if idx == 0:
                # Classic gentle reed scoop from -35 cents up to pitch over 75ms
                scoop = -35.0 * np.exp(-t_note / 0.036)
                log_f[n_s:n_e] = f_target + scoop * (math.log(2.0) / 1200.0)
                log_f[n_e:] = f_target
            else:
                prev_f = math.log(phrase[idx - 1][2])
                glide_n = min(note_len, int(SR * 0.062))
                u = np.linspace(0.0, 1.0, glide_n)
                log_f[n_s : n_s + glide_n] = prev_f + (f_target - prev_f) * (0.5 - 0.5 * np.cos(math.pi * u))
                log_f[n_s + glide_n :] = f_target

            att = min(note_len // 2, int(SR * (0.095 if idx == 0 else 0.04)))
            rel = min(note_len // 2, int(SR * (0.14 if idx == len(phrase) - 1 else 0.035)))
            note_env = np.ones(note_len, dtype=np.float64)
            if att > 0:
                fl = 0.0 if idx == 0 else 0.68
                note_env[:att] = fl + (1.0 - fl) * 0.5 * (1.0 - np.cos(np.linspace(0.0, math.pi, att)))
            if rel > 0:
                fl = 0.0 if idx == len(phrase) - 1 else 0.68
                note_env[-rel:] = fl + (1.0 - fl) * 0.5 * (1.0 + np.cos(np.linspace(0.0, math.pi, rel)))
            env[n_s:n_e] = np.maximum(env[n_s:n_e], note_env)

            if d >= 0.35:
                vib_mask[n_s:n_e] = np.clip((t_note - 0.14) / 0.24, 0.0, 1.0) * np.clip((d - t_note) / 0.10, 0.0, 1.0)

        abs_t = p_start + np.arange(seg_len, dtype=np.float64) / SR
        vib = 10.5 * vib_mask * np.sin(2.0 * math.pi * 4.8 * abs_t + rng.uniform(0.0, 2.0 * math.pi))
        freq_arr = np.exp(log_f) * (2.0 ** (vib / 1200.0))
        phase = 2.0 * math.pi * np.cumsum(freq_arr) / SR

        # Hollow woody reed tone (strong fundamental + soft 2nd & subtle 3rd)
        tone = 0.88 * np.sin(phase) + 0.24 * np.sin(2.0 * phase + 0.3) + 0.07 * np.sin(3.0 * phase)
        # Signature breathy ney air chiff
        breath = fft_filter(rng.standard_normal(seg_len), lowcut=1550.0, highcut=3200.0) * 0.19
        seg = (tone + breath) * env
        seg = fft_bandpass_bell(seg, 620.0, 1.9, +2.5)
        seg = fft_filter(seg, lowcut=210.0, highcut=3400.0)
        mono[i0:i1] += seg
    return pan_stereo(mono * amp, pan)


def render_drone(
    loop_sec: float,
    freqs_amps: Sequence[tuple[float, float, float]],
    *,
    pan: float = 0.0,
) -> np.ndarray:
    """Whisper-soft seamless harmonic drone (exact integer cycles per loop)."""
    n = int(round(loop_sec * SR))
    t = np.arange(n, dtype=np.float64) / SR
    mono = np.zeros(n, dtype=np.float64)
    for target_hz, amp, mod_cycles in freqs_amps:
        k = max(1, round(target_hz * loop_sec))
        exact_hz = k / loop_sec
        swell = 0.78 + 0.22 * np.sin(2.0 * math.pi * mod_cycles * t / loop_sec)
        mono += (np.sin(2.0 * math.pi * exact_hz * t) + 0.18 * np.sin(4.0 * math.pi * exact_hz * t)) * amp * swell
    mono = fft_filter(mono, lowcut=55.0, highcut=420.0)
    return pan_stereo(mono, pan)


def daf_dum_st(rng: np.random.Generator, amp: float = 0.26) -> np.ndarray:
    dur = 0.42
    n = int(round(dur * SR))
    t = np.arange(n, dtype=np.float64) / SR
    freq = 64.0 + 48.0 * np.exp(-t / 0.042)
    phase = 2.0 * math.pi * np.cumsum(freq) / SR
    body = np.sin(phase) * np.exp(-t / 0.145) + 0.22 * np.sin(2.0 * phase) * np.exp(-t / 0.070)
    skin = fft_filter(rng.standard_normal(n), lowcut=100.0, highcut=360.0) * np.exp(-t / 0.025) * 0.18
    mono = (body + skin) * (1.0 - np.exp(-t / 0.004)) * amp
    return pan_stereo(mono, -0.14)


def daf_tek_st(rng: np.random.Generator, amp: float = 0.13) -> np.ndarray:
    dur = 0.16
    n = int(round(dur * SR))
    t = np.arange(n, dtype=np.float64) / SR
    rim = fft_filter(rng.standard_normal(n), lowcut=1200.0, highcut=2600.0) * np.exp(-t / 0.024) * 0.65
    wood = np.sin(2.0 * math.pi * 390.0 * t) * np.exp(-t / 0.020) * 0.24
    mono = (rim + wood) * (1.0 - np.exp(-t / 0.002)) * amp
    return pan_stereo(mono, 0.22)


def riqq_zill_st(rng: np.random.Generator, amp: float = 0.085) -> np.ndarray:
    dur = 0.18
    n = int(round(dur * SR))
    t = np.arange(n, dtype=np.float64) / SR
    z = fft_filter(rng.standard_normal(n), lowcut=3600.0, highcut=7800.0)
    flutter = 0.78 + 0.22 * np.sin(2.0 * math.pi * 26.0 * t)
    mono = z * flutter * np.exp(-t / 0.048) * (1.0 - np.exp(-t / 0.003)) * amp
    return pan_stereo(mono, 0.34)


def render_percussion_groove(
    dst: np.ndarray,
    num_bars: int,
    beat_sec: float,
    pattern: Sequence[tuple[float, str, float]],
    rng: np.random.Generator,
    *,
    start_bar: int = 0,
) -> None:
    """Gentle humanized Egyptian Wahda/Maqsum groove."""
    for bar in range(start_bar, num_bars):
        bar_t = bar * 4.0 * beat_sec
        for beat_offset, hit_type, gain in pattern:
            jitter = rng.uniform(-0.006, 0.006)
            t0 = max(0.0, bar_t + beat_offset * beat_sec + jitter)
            g = gain * rng.uniform(0.92, 1.07)
            if hit_type == "dum":
                mix_stereo(dst, daf_dum_st(rng, amp=g), t0)
            elif hit_type == "tek":
                mix_stereo(dst, daf_tek_st(rng, amp=g), t0)
            elif hit_type == "zill":
                mix_stereo(dst, riqq_zill_st(rng, amp=g), t0)


# ---------------------------------------------------------------------------
# Composition 1: «ليالي المقهى» (Maqam Bayati/Rast, 72 BPM, 10 bars = 33.33s)
# ---------------------------------------------------------------------------

def build_cafe_nights() -> np.ndarray:
    rng = random_seed_gen(202601)
    bpm = 72.0
    beat = 60.0 / bpm  # 0.8333s
    num_bars = 10
    loop_sec = num_bars * 4.0 * beat  # 33.3333s
    loop_n = int(round(loop_sec * SR))
    tail_sec = 2.6
    total_n = loop_n + int(round(tail_sec * SR))
    mix = np.zeros((total_n, 2), dtype=np.float64)

    # Whisper-soft harmonic drone on D2/A2/D3
    drone = render_drone(loop_sec, ((D2, 0.050, 1.0), (A2, 0.036, 2.0), (D3, 0.022, 1.0)))
    mix[:loop_n] += drone

    # Soft Egyptian Maqsum/Wahda groove (velvety behind strings, never overpowering)
    maqsum_gentle = (
        (0.0, "dum", 0.25),
        (1.0, "tek", 0.11),
        (1.5, "zill", 0.075),
        (2.0, "dum", 0.19),
        (3.0, "tek", 0.12),
        (3.5, "zill", 0.065),
    )
    wahda_soft = (
        (0.0, "dum", 0.23),
        (2.5, "tek", 0.10),
        (3.0, "zill", 0.070),
        (3.5, "tek", 0.09),
    )
    render_percussion_groove(mix, 4, beat, wahda_soft, rng, start_bar=0)
    render_percussion_groove(mix, 8, beat, maqsum_gentle, rng, start_bar=4)
    render_percussion_groove(mix, 10, beat, wahda_soft, rng, start_bar=8)

    # Oud bass anchor & authentic Takht tarjama (responses)
    b_sec = lambda bar, bt: (bar * 4.0 + bt) * beat
    bass_notes = [
        (0, 0.0, D3, 2.6), (1, 0.0, D3, 2.4), (1, 2.0, A2, 1.6),
        (2, 0.0, D3, 2.8), (3, 0.0, G3, 2.2), (3, 2.0, D3, 1.8),
        (4, 0.0, G3, 2.8), (5, 0.0, G3, 2.2), (5, 2.0, D3, 1.8),
        (6, 0.0, D3, 2.6), (6, 2.0, G3, 1.6), (7, 0.0, A3, 2.0), (7, 2.0, D3, 2.0),
        (8, 0.0, G3, 1.9), (8, 2.0, A3, 1.9), (9, 0.0, D3, 3.2),
    ]
    for bar, bt, hz, dur_b in bass_notes:
        mix_stereo(mix, render_oud_note(hz, dur_b * beat, rng, amp=0.31, brightness=0.36, pan=0.08, decay_scale=1.25), b_sec(bar, bt))

    # Bars 0-1: Warm Oud opening Bayati motif
    oud_melody = [
        (0, 0.0, D4, 0.8), (0, 0.75, Ehf4, 0.5), (0, 1.25, F4, 0.75), (0, 2.0, G4, 1.0),
        (0, 3.0, F4, 0.5), (0, 3.5, Ehf4, 0.5), (1, 0.0, D4, 1.5),
        # Tarjama echo after violin A1
        (2, 3.0, F4, 0.45), (2, 3.5, Ehf4, 0.45), (3, 0.0, D4, 0.9),
        (3, 3.0, C4, 0.45), (3, 3.5, D4, 0.5),
        # Subtle Rast oud echo in B
        (4, 3.25, G4, 0.4), (4, 3.65, A4, 0.45),
        # Call-back during A2
        (6, 3.2, G4, 0.4), (6, 3.6, F4, 0.4),
        # Peaceful Qafla in bars 8-9
        (8, 2.0, F4, 0.6), (8, 2.6, Ehf4, 0.6), (8, 3.2, D4, 0.8),
        (9, 0.0, C4, 0.65), (9, 0.65, Ehf4, 0.55), (9, 1.25, D4, 2.2),
    ]
    for bar, bt, hz, dur_b in oud_melody:
        mix_stereo(mix, render_oud_note(hz, dur_b * beat, rng, amp=0.40, brightness=0.55, pan=0.28), b_sec(bar, bt))

    # Sparkling Qanun farfasha responses
    render_qanun_run(mix, (D4, Ehf4, F4, G4, A4), b_sec(1, 2.2), 0.14 * beat, rng, amp=0.22, pan=-0.34)
    render_qanun_run(mix, (G4, A4, Bhf4, C5), b_sec(5, 2.5), 0.13 * beat, rng, amp=0.21, pan=-0.34)
    render_qanun_run(mix, (D5, C5, Bb4, A4, G4), b_sec(7, 2.4), 0.15 * beat, rng, amp=0.20, pan=-0.34)
    render_qanun_run(mix, (A4, G4, F4, Ehf4, D4), b_sec(9, 2.25), 0.19 * beat, rng, amp=0.18, pan=-0.32)

    # Lush Arabic Violin Ensemble (A1 singing Bayati + A2 soaring descent + warm B pad)
    violin_phrases = [
        # A1 (Bars 2-3)
        [
            (b_sec(2, 0.0), 0.95 * beat, D4),
            (b_sec(2, 0.95), 0.55 * beat, F4),
            (b_sec(2, 1.5), 1.15 * beat, G4),
            (b_sec(2, 2.65), 1.15 * beat, A4),
        ],
        [
            (b_sec(3, 0.0), 0.85 * beat, Bb4),
            (b_sec(3, 0.85), 0.65 * beat, A4),
            (b_sec(3, 1.5), 0.70 * beat, G4),
            (b_sec(3, 2.2), 0.70 * beat, F4),
            (b_sec(3, 2.9), 0.60 * beat, Ehf4),
            (b_sec(3, 3.5), 0.95 * beat, D4),
        ],
        # Warm soft harmonic pedal during Ney Rast B-section (Bars 4-5)
        [
            (b_sec(4, 0.0), 3.9 * beat, G4),
            (b_sec(5, 0.0), 3.7 * beat, D4),
        ],
        # A2 (Bars 6-8) — signature Umm Kulthum melodic sweep
        [
            (b_sec(6, 0.0), 0.85 * beat, A4),
            (b_sec(6, 0.85), 0.70 * beat, C5),
            (b_sec(6, 1.55), 1.30 * beat, D5),
            (b_sec(6, 2.85), 0.85 * beat, C5),
        ],
        [
            (b_sec(7, 0.0), 0.85 * beat, Bb4),
            (b_sec(7, 0.85), 0.75 * beat, A4),
            (b_sec(7, 1.6), 0.75 * beat, G4),
            (b_sec(7, 2.35), 0.65 * beat, F4),
            (b_sec(7, 3.0), 0.60 * beat, Ehf4),
            (b_sec(7, 3.6), 0.90 * beat, D4),
        ],
        # Gentle sighing close (Bar 8)
        [
            (b_sec(8, 0.0), 1.0 * beat, F4),
            (b_sec(8, 1.0), 0.95 * beat, Ehf4),
            (b_sec(8, 1.95), 1.65 * beat, D4),
        ],
    ]
    mix += render_violin_section(violin_phrases, total_n, rng, amp=0.39, vib_rate_hz=5.2, vib_cents=14.0)

    # Breathy Ney flute solo in B-section (Rast on G modulation, Bars 4-5) + whisper echo in Bar 9
    ney_phrases = [
        [
            (b_sec(4, 0.0), 0.85 * beat, G4),
            (b_sec(4, 0.85), 0.65 * beat, A4),
            (b_sec(4, 1.5), 1.05 * beat, Bhf4),
            (b_sec(4, 2.55), 0.85 * beat, C5),
            (b_sec(4, 3.4), 0.95 * beat, D5),
        ],
        [
            (b_sec(5, 0.4), 0.75 * beat, C5),
            (b_sec(5, 1.15), 0.80 * beat, Bhf4),
            (b_sec(5, 1.95), 0.85 * beat, A4),
            (b_sec(5, 2.8), 1.10 * beat, G4),
        ],
        [
            (b_sec(9, 0.2), 0.8 * beat, F4),
            (b_sec(9, 1.0), 0.75 * beat, Ehf4),
            (b_sec(9, 1.75), 1.7 * beat, D4),
        ],
    ]
    mix += render_ney_phrases(ney_phrases, total_n, rng, amp=0.33, pan=0.16)

    mix = apply_stereo_hall_reverb(mix, wet=0.28)
    return make_seamless_loop(mix, loop_n)


# ---------------------------------------------------------------------------
# Composition 2: «سهرة طرب كلاسيكي» (Maqam Nahawand on C, 64 BPM, 8 bars = 30.00s)
# ---------------------------------------------------------------------------

def build_tarab_evening() -> np.ndarray:
    rng = random_seed_gen(202602)
    bpm = 64.0
    beat = 60.0 / bpm  # 0.9375s
    num_bars = 8
    loop_sec = num_bars * 4.0 * beat  # 30.000s
    loop_n = int(round(loop_sec * SR))
    tail_sec = 2.8
    total_n = loop_n + int(round(tail_sec * SR))
    mix = np.zeros((total_n, 2), dtype=np.float64)

    # Whisper harmonic drone on C2/G2/C3
    mix[:loop_n] += render_drone(loop_sec, ((C2, 0.052, 1.0), (G2, 0.036, 1.0), (C3, 0.022, 2.0)))

    # Slow romantic Wahda Kebira pulse
    wahda_kebira = (
        (0.0, "dum", 0.24),
        (2.0, "zill", 0.068),
        (2.5, "tek", 0.105),
        (3.25, "zill", 0.060),
        (3.5, "tek", 0.085),
    )
    render_percussion_groove(mix, num_bars, beat, wahda_kebira, rng, start_bar=0)

    b_sec = lambda bar, bt: (bar * 4.0 + bt) * beat

    # Warm rolled Oud romantic arpeggios anchoring Nahawand harmony
    arps = [
        (0, (C3, G3, C4, Eb4)),
        (1, (G2, G3, B3, D4)),
        (2, (C3, G3, C4, Eb4)),
        (3, (F3, Ab3, C4, F4)),
        (4, (F3, Ab3, C4, Eb4)),
        (5, (Ab3, C4, Eb4, G4)),
        (6, (G2, G3, B3, D4)),
        (7, (C3, G3, C4, Eb4)),
    ]
    for bar, chord in arps:
        for i, hz in enumerate(chord):
            mix_stereo(
                mix,
                render_oud_note(hz, 2.6 * beat, rng, amp=0.28, brightness=0.44, pan=0.24, decay_scale=1.3),
                b_sec(bar, i * 0.28),
            )
        # Gentle answering bass pulse on beat 2.5
        mix_stereo(
            mix,
            render_oud_note(chord[0], 1.5 * beat, rng, amp=0.26, brightness=0.35, pan=0.10),
            b_sec(bar, 2.5),
        )

    # Sparkling Qanun cascades
    render_qanun_run(mix, (C4, D4, Eb4, F4, G4), b_sec(1, 2.4), 0.16 * beat, rng, amp=0.21, pan=-0.34)
    render_qanun_run(mix, (Eb5, D5_N, C5, Bb4, Ab4, G4), b_sec(3, 2.2), 0.14 * beat, rng, amp=0.20, pan=-0.34)
    render_qanun_run(mix, (G4, F4, Eb4, D4, B3, C4), b_sec(7, 2.1), 0.20 * beat, rng, amp=0.20, pan=-0.30)

    # Expressive romantic singing Violin Ensemble (Nahawand)
    violin_phrases = [
        [
            (b_sec(0, 0.5), 0.9 * beat, G4),
            (b_sec(0, 1.4), 0.65 * beat, Ab4),
            (b_sec(0, 2.05), 1.0 * beat, G4),
            (b_sec(0, 3.05), 0.85 * beat, F4),
        ],
        [
            (b_sec(1, 0.0), 0.9 * beat, Eb4),
            (b_sec(1, 0.9), 0.9 * beat, D4),
            (b_sec(1, 1.8), 1.4 * beat, C4),
        ],
        # Sweeping emotional climax (Bars 2-3)
        [
            (b_sec(2, 0.0), 0.85 * beat, G4),
            (b_sec(2, 0.85), 0.70 * beat, C5),
            (b_sec(2, 1.55), 0.90 * beat, D5_N),
            (b_sec(2, 2.45), 1.35 * beat, Eb5),
        ],
        [
            (b_sec(3, 0.0), 0.80 * beat, D5_N),
            (b_sec(3, 0.80), 0.75 * beat, C5),
            (b_sec(3, 1.55), 0.75 * beat, Bb4),
            (b_sec(3, 2.30), 0.75 * beat, Ab4),
            (b_sec(3, 3.05), 0.95 * beat, G4),
        ],
        # Subdominant longing (Bars 4-5)
        [
            (b_sec(4, 0.2), 0.85 * beat, F4),
            (b_sec(4, 1.05), 0.85 * beat, Ab4),
            (b_sec(4, 1.90), 1.20 * beat, C5),
            (b_sec(4, 3.10), 0.85 * beat, Bb4),
        ],
        [
            (b_sec(5, 0.0), 0.85 * beat, Ab4),
            (b_sec(5, 0.85), 0.85 * beat, G4),
            (b_sec(5, 1.70), 0.75 * beat, F4),
            (b_sec(5, 2.45), 0.75 * beat, Eb4),
            (b_sec(5, 3.20), 0.85 * beat, D4),
        ],
        # Classic harmonic-minor Nahawand resolution B3 -> C4 (Bars 6-7)
        [
            (b_sec(6, 0.0), 0.80 * beat, G4),
            (b_sec(6, 0.80), 0.75 * beat, F4),
            (b_sec(6, 1.55), 0.80 * beat, Eb4),
            (b_sec(6, 2.35), 0.80 * beat, D4),
            (b_sec(6, 3.15), 0.85 * beat, B3),
        ],
        [
            (b_sec(7, 0.0), 2.4 * beat, C4),
        ],
    ]
    mix += render_violin_section(violin_phrases, total_n, rng, amp=0.41, vib_rate_hz=5.0, vib_cents=15.0, portamento_sec=0.078)

    # Intimate Ney duet weaving counter-melody
    ney_phrases = [
        [
            (b_sec(2, 0.5), 1.1 * beat, C5),
            (b_sec(2, 1.6), 1.1 * beat, Bb4),
            (b_sec(2, 2.7), 1.3 * beat, Ab4),
        ],
        [
            (b_sec(5, 0.5), 0.9 * beat, C5),
            (b_sec(5, 1.4), 0.85 * beat, Ab4),
            (b_sec(5, 2.25), 1.4 * beat, G4),
        ],
        [
            (b_sec(6, 1.5), 0.8 * beat, Eb4),
            (b_sec(6, 2.3), 0.85 * beat, D4),
            (b_sec(6, 3.15), 0.85 * beat, B3),
            (b_sec(7, 0.0), 2.1 * beat, C4),
        ],
    ]
    mix += render_ney_phrases(ney_phrases, total_n, rng, amp=0.25, pan=0.20)

    mix = apply_stereo_hall_reverb(mix, wet=0.31)
    return make_seamless_loop(mix, loop_n)


# ---------------------------------------------------------------------------
# Composition 3: «تقاسيم عود وقانون» (Maqam Hijaz on D, 32.00s, ZERO percussion)
# ---------------------------------------------------------------------------

def build_oud_taqasim() -> np.ndarray:
    rng = random_seed_gen(202603)
    loop_sec = 32.0
    loop_n = int(round(loop_sec * SR))
    tail_sec = 3.0
    total_n = loop_n + int(round(tail_sec * SR))
    mix = np.zeros((total_n, 2), dtype=np.float64)

    # Whisper meditative D2/A2 drone (no percussion!)
    mix[:loop_n] += render_drone(loop_sec, ((D2, 0.056, 1.0), (A2, 0.038, 1.0), (D3, 0.020, 2.0)))

    # 0-8s: Intimate Oud opens Hijaz augmented-second motif
    oud_1 = [
        (0.4, D3, 3.4, 0.34), (0.8, D4, 1.6, 0.45), (2.1, Eb4, 1.1, 0.44),
        (2.9, Fs4, 1.8, 0.48), (4.2, G4, 1.1, 0.44), (5.0, A4, 2.0, 0.46),
        (6.4, G4, 0.9, 0.39), (7.1, Fs4, 1.2, 0.41),
    ]
    for t0, hz, dur, amp in oud_1:
        mix_stereo(mix, render_oud_note(hz, dur, rng, amp=amp, brightness=0.52, pan=0.24, decay_scale=1.25), t0)

    # 8-16s: Shimmering Qanun answers delicately
    render_qanun_run(mix, (A4, Bb4, C5, D5), 8.2, 0.24, rng, amp=0.28, note_dur=1.9, pan=-0.30)
    qanun_ans = [
        (9.6, D5, 1.8, 0.34), (10.7, C5, 1.2, 0.32), (11.6, Bb4, 1.5, 0.34),
        (12.8, A4, 1.9, 0.36), (14.2, G4, 1.1, 0.30), (15.0, Fs4, 1.8, 0.33),
    ]
    for t0, hz, dur, amp in qanun_ans:
        mix_stereo(mix, render_qanun_note(hz, dur, rng, amp=amp, pan=-0.30, decay_scale=1.35), t0)

    # Gentle Oud anchor under Qanun
    for t0, hz in ((8.1, D3), (11.5, A2), (14.8, D3)):
        mix_stereo(mix, render_oud_note(hz, 3.4, rng, amp=0.26, brightness=0.36, pan=0.10, decay_scale=1.35), t0)

    # 16-24s: One wistful distant Ney breath phrase + soft Oud tremolo reply
    ney_phrase = [[
        (16.2, 1.45, A4),
        (17.65, 0.95, G4),
        (18.60, 1.45, Fs4),
        (20.05, 1.20, Eb4),
        (21.25, 2.25, D4),
    ]]
    mix += render_ney_phrases(ney_phrase, total_n, rng, amp=0.30, pan=0.12)

    # Soft tremolo shimmer on Oud (F#4 -> G4 -> F#4) around 22.4-24.2s
    for i in range(6):
        mix_stereo(
            mix,
            render_oud_note(Fs4 if i % 2 == 0 else G4, 0.55, rng, amp=0.21 + (0.04 if i < 3 else 0.0), brightness=0.45, pan=0.26),
            22.4 + i * 0.24,
        )

    # 24-32s: Meditative Hijaz qafla resolving gently into D3/D4 silence
    oud_qafla = [
        (24.3, D3, 3.2, 0.30), (24.5, G4, 1.0, 0.42), (25.3, Fs4, 1.2, 0.44),
        (26.3, Eb4, 1.2, 0.43), (27.3, D4, 1.1, 0.42), (28.2, Cs4, 0.95, 0.37),
        (29.0, D4, 2.8, 0.44), (29.0, D3, 3.2, 0.32),
    ]
    for t0, hz, dur, amp in oud_qafla:
        mix_stereo(mix, render_oud_note(hz, dur, rng, amp=amp, brightness=0.48, pan=0.22, decay_scale=1.3), t0)
    render_qanun_run(mix, (A4, G4, Fs4, Eb4, D4), 26.8, 0.26, rng, amp=0.19, note_dur=1.8, pan=-0.28)

    mix = apply_stereo_hall_reverb(mix, wet=0.34)
    return make_seamless_loop(mix, loop_n)


def random_seed_gen(seed: int) -> np.random.Generator:
    return np.random.default_rng(seed)


# ---------------------------------------------------------------------------
# Stereo WAV writer, MP3 encoder & verification
# ---------------------------------------------------------------------------

def write_stereo_wav(path: Path, stereo: np.ndarray) -> None:
    pcm = np.clip(np.round(stereo * 32767.0), -32767, 32767).astype("<i2")
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())


def encode_stereo_mp3(wav_path: Path, mp3_path: Path, bitrate: str = "56k", out_sr: int = 32000) -> None:
    cmd = [
        "ffmpeg",
        "-y",
        "-loglevel",
        "error",
        "-i",
        str(wav_path),
        "-vn",
        "-ac",
        "2",
        "-ar",
        str(out_sr),
        "-codec:a",
        "libmp3lame",
        "-b:a",
        bitrate,
        "-joint_stereo",
        "1",
        "-map_metadata",
        "-1",
        "-write_xing",
        "1",
        str(mp3_path),
    ]
    subprocess.run(cmd, check=True)


TRACKS = [
    ("music-cafe-nights.mp3", build_cafe_nights, 260 * 1024),
    ("music-tarab-evening.mp3", build_tarab_evening, 250 * 1024),
    ("music-oud-taqasim.mp3", build_oud_taqasim, 250 * 1024),
]


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="tarneeb-music-") as tmp:
        tmp_dir = Path(tmp)
        for filename, builder, max_bytes in TRACKS:
            stereo = builder()
            peak = float(np.max(np.abs(stereo)))
            rms = float(np.sqrt(np.mean(stereo * stereo)))
            seam_l = float(abs(stereo[0, 0] - stereo[-1, 0]))
            seam_r = float(abs(stereo[0, 1] - stereo[-1, 1]))
            peak_db = 20.0 * math.log10(max(1e-9, peak))
            rms_db = 20.0 * math.log10(max(1e-9, rms))
            dur = stereo.shape[0] / SR

            wav_path = tmp_dir / f"{filename}.wav"
            mp3_path = OUT_DIR / filename
            write_stereo_wav(wav_path, stereo)
            encode_stereo_mp3(wav_path, mp3_path, bitrate="56k", out_sr=32000)
            size = mp3_path.stat().st_size

            print(
                f"{filename:24s}  {dur:5.2f}s  {size:7d} B ({size / 1024:6.2f} KB / {max_bytes / 1024:3.0f} KB)  "
                f"peak={peak_db:5.1f}dB  rms={rms_db:5.1f}dB  seam=({seam_l:.5f},{seam_r:.5f})"
            )
            if not (50 * 1024 < size <= max_bytes):
                raise SystemExit(f"Size budget check failed for {filename}: {size} bytes (max {max_bytes})")
            if max(seam_l, seam_r) >= 0.01:
                raise SystemExit(f"Seam check failed for {filename}: ({seam_l}, {seam_r})")


if __name__ == "__main__":
    main()
