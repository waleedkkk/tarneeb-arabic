#!/usr/bin/env python3
"""Deterministic pure-Python DSP generator for Tarneeb Arabic Majlis audio assets.

Synthesizes 11 interactive SFX (including lively contract win/loss effects) plus
an optional seamless majlis ambience loop using Karplus-Strong plucked strings
(oud/qanun with double-course detuning and Arabic Hijaz/Bayati/Kurd intervals),
filtered noise + wooden body resonances for card/pass/riq foley, gentle
anti-click envelopes, peak normalization (-1 dBFS), and FFmpeg MP3 encoding
within strict size budgets.
"""

from __future__ import annotations

import math
import random
import struct
import subprocess
import tempfile
import wave
from pathlib import Path

SR = 44100
TARGET_PEAK_DBFS = -1.0
TARGET_PEAK = 10 ** (TARGET_PEAK_DBFS / 20.0)
ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "assets" / "sounds"


# ---------------------------------------------------------------------------
# Basic DSP helpers
# ---------------------------------------------------------------------------


def ensure_len(buf: list[float], n: int) -> None:
    if len(buf) < n:
        buf.extend([0.0] * (n - len(buf)))


def mix_into(dst: list[float], src: list[float], start_sec: float = 0.0, gain: float = 1.0) -> None:
    offset = max(0, int(round(start_sec * SR)))
    ensure_len(dst, offset + len(src))
    for i, s in enumerate(src):
        dst[offset + i] += s * gain


def apply_fade(buf: list[float], fade_in_ms: float = 3.0, fade_out_ms: float = 25.0) -> list[float]:
    n = len(buf)
    if n == 0:
        return buf
    fi = min(n // 2, int(SR * fade_in_ms / 1000.0))
    fo = min(n // 2, int(SR * fade_out_ms / 1000.0))
    for i in range(fi):
        buf[i] *= 0.5 * (1.0 - math.cos(math.pi * i / max(1, fi)))
    for i in range(fo):
        idx = n - 1 - i
        buf[idx] *= 0.5 * (1.0 - math.cos(math.pi * i / max(1, fo)))
    return buf


def remove_dc(buf: list[float]) -> list[float]:
    if not buf:
        return buf
    mean = sum(buf) / len(buf)
    return [x - mean for x in buf]


def soft_clip(buf: list[float], drive: float = 1.0) -> list[float]:
    if drive <= 1.0:
        return buf
    norm = math.tanh(drive)
    return [math.tanh(x * drive) / norm for x in buf]


def normalize_peak(
    buf: list[float],
    target_peak: float = TARGET_PEAK,
    *,
    fade_in_ms: float = 0.0,
    fade_out_ms: float = 0.0,
) -> list[float]:
    buf = remove_dc(buf)
    if fade_in_ms > 0.0 or fade_out_ms > 0.0:
        buf = apply_fade(buf, fade_in_ms=fade_in_ms, fade_out_ms=fade_out_ms)
    peak = max((abs(x) for x in buf), default=0.0)
    if peak < 1e-9:
        return buf
    scale = target_peak / peak
    return [0.0 if x == 0.0 else max(-0.999, min(0.999, x * scale)) for x in buf]


def biquad_bandpass(buf: list[float], center_hz: float, q: float) -> list[float]:
    w0 = 2.0 * math.pi * max(20.0, min(SR * 0.45, center_hz)) / SR
    alpha = math.sin(w0) / (2.0 * max(0.2, q))
    b0 = alpha
    b1 = 0.0
    b2 = -alpha
    a0 = 1.0 + alpha
    a1 = -2.0 * math.cos(w0)
    a2 = 1.0 - alpha
    b0 /= a0
    b1 /= a0
    b2 /= a0
    a1 /= a0
    a2 /= a0
    x1 = x2 = y1 = y2 = 0.0
    out = [0.0] * len(buf)
    for i, x0 in enumerate(buf):
        y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
        out[i] = y0
        x2, x1 = x1, x0
        y2, y1 = y1, y0
    return out


def biquad_lowpass(buf: list[float], cutoff_hz: float, q: float = 0.707) -> list[float]:
    w0 = 2.0 * math.pi * max(20.0, min(SR * 0.46, cutoff_hz)) / SR
    cos_w0 = math.cos(w0)
    alpha = math.sin(w0) / (2.0 * max(0.2, q))
    b0 = (1.0 - cos_w0) * 0.5
    b1 = 1.0 - cos_w0
    b2 = (1.0 - cos_w0) * 0.5
    a0 = 1.0 + alpha
    a1 = -2.0 * cos_w0
    a2 = 1.0 - alpha
    b0 /= a0
    b1 /= a0
    b2 /= a0
    a1 /= a0
    a2 /= a0
    x1 = x2 = y1 = y2 = 0.0
    out = [0.0] * len(buf)
    for i, x0 in enumerate(buf):
        y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
        out[i] = y0
        x2, x1 = x1, x0
        y2, y1 = y1, y0
    return out


def biquad_highpass(buf: list[float], cutoff_hz: float, q: float = 0.707) -> list[float]:
    w0 = 2.0 * math.pi * max(20.0, min(SR * 0.45, cutoff_hz)) / SR
    cos_w0 = math.cos(w0)
    alpha = math.sin(w0) / (2.0 * max(0.2, q))
    b0 = (1.0 + cos_w0) * 0.5
    b1 = -(1.0 + cos_w0)
    b2 = (1.0 + cos_w0) * 0.5
    a0 = 1.0 + alpha
    a1 = -2.0 * cos_w0
    a2 = 1.0 - alpha
    b0 /= a0
    b1 /= a0
    b2 /= a0
    a1 /= a0
    a2 /= a0
    x1 = x2 = y1 = y2 = 0.0
    out = [0.0] * len(buf)
    for i, x0 in enumerate(buf):
        y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
        out[i] = y0
        x2, x1 = x1, x0
        y2, y1 = y1, y0
    return out


def apply_room_reverb(
    buf: list[float],
    wet: float = 0.22,
    taps_ms: tuple[tuple[float, float], ...] = (
        (19.0, 0.36),
        (33.0, 0.28),
        (51.0, 0.22),
        (77.0, 0.17),
        (113.0, 0.12),
        (157.0, 0.09),
        (211.0, 0.06),
    ),
) -> list[float]:
    """Lightweight warm majlis room reflection tail (low-passed multitap)."""
    n = len(buf)
    tail = [0.0] * n
    for delay_ms, gain in taps_ms:
        d = int(round(SR * delay_ms / 1000.0))
        if d <= 0 or d >= n:
            continue
        for i in range(d, n):
            tail[i] += buf[i - d] * gain
    tail = biquad_lowpass(tail, 3200.0, 0.7)
    return [buf[i] + wet * tail[i] for i in range(n)]


def karplus_strong(
    freq_hz: float,
    duration_sec: float,
    rng: random.Random,
    *,
    decay: float = 0.996,
    brightness: float = 0.55,
    pick_pos: float = 0.22,
    body_warmth: float = 0.28,
    double_course_cents: float = 0.0,
) -> list[float]:
    """Fractional-delay Karplus-Strong string suitable for oud and qanun."""
    total = int(round(duration_sec * SR))

    def synth_single(f: float) -> list[float]:
        # Two-point damping filter (c0*x[n] + c1*x[n-1]) adds c1 samples of phase delay.
        c0 = 0.5 + (0.5 - brightness) * 0.20
        c1 = 1.0 - c0
        exact_delay = max(4.0, (SR / f) - c1)
        n_int = int(exact_delay)
        frac = exact_delay - n_int
        ring_len = n_int + 1

        noise = [rng.uniform(-1.0, 1.0) for _ in range(ring_len)]
        # Smooth noise slightly to emulate fleshy/horn risha pluck.
        cutoff = 900.0 + brightness * 5200.0
        noise = biquad_lowpass(noise, cutoff, 0.8)

        # Pick position comb filtering adds authentic plucked hollow tone.
        pick_d = max(1, int(round(exact_delay * pick_pos)))
        excite = [0.0] * ring_len
        for i in range(ring_len):
            s = noise[i]
            if i >= pick_d:
                s -= 0.72 * noise[i - pick_d]
            if body_warmth > 0:
                s += body_warmth * math.sin(2.0 * math.pi * i / exact_delay)
            excite[i] = s

        # Normalize excitation peak.
        ep = max((abs(x) for x in excite), default=1.0)
        excite = [x / ep for x in excite]

        ring = list(excite)
        out = [0.0] * total
        idx = 0
        prev_sample = 0.0
        for i in range(total):
            # With ring_len = n_int + 1, ring[(idx + 1) % ring_len] is n_int samples ago
            # and ring[idx] is n_int + 1 samples ago -> delay = n_int + frac = exact_delay.
            r0 = ring[idx]
            r1 = ring[(idx + 1) % ring_len]
            delayed = r1 * (1.0 - frac) + r0 * frac
            filtered = (c0 * delayed + c1 * prev_sample) * decay
            prev_sample = delayed
            out[i] = delayed
            ring[idx] = filtered
            idx = (idx + 1) % ring_len
        return out

    main = synth_single(freq_hz)
    if double_course_cents > 0.0:
        ratio = 2.0 ** (double_course_cents / 1200.0)
        pair = synth_single(freq_hz * ratio)
        main = [0.58 * main[i] + 0.42 * pair[i] for i in range(total)]

    # Gentle 4ms attack to avoid pluck click.
    return apply_fade(main, fade_in_ms=3.5, fade_out_ms=min(45.0, duration_sec * 180.0))


def oud_note(
    freq_hz: float,
    duration_sec: float,
    rng: random.Random,
    decay: float = 0.9955,
    amp: float = 1.0,
) -> list[float]:
    raw = karplus_strong(
        freq_hz,
        duration_sec,
        rng,
        decay=decay,
        brightness=0.38,
        pick_pos=0.26,
        body_warmth=0.36,
        double_course_cents=2.4,
    )
    warm = biquad_lowpass(raw, 2800.0, 0.72)
    res1 = biquad_bandpass(raw, 135.0, 2.1)
    res2 = biquad_bandpass(raw, 265.0, 2.4)
    res3 = biquad_bandpass(raw, 520.0, 2.6)
    out = [
        (0.76 * warm[i] + 0.34 * res1[i] + 0.28 * res2[i] + 0.16 * res3[i]) * amp
        for i in range(len(raw))
    ]
    return apply_fade(out, fade_in_ms=4.0, fade_out_ms=40.0)


def qanun_note(
    freq_hz: float,
    duration_sec: float,
    rng: random.Random,
    decay: float = 0.9968,
    amp: float = 1.0,
) -> list[float]:
    raw = karplus_strong(
        freq_hz,
        duration_sec,
        rng,
        decay=decay,
        brightness=0.78,
        pick_pos=0.14,
        body_warmth=0.14,
        double_course_cents=3.8,
    )
    shimmer = biquad_highpass(raw, 420.0, 0.65)
    body = biquad_bandpass(raw, 840.0, 2.0)
    out = [(0.68 * raw[i] + 0.26 * shimmer[i] + 0.18 * body[i]) * amp for i in range(len(raw))]
    return apply_fade(out, fade_in_ms=2.5, fade_out_ms=45.0)


def bell_chime(
    freq_hz: float,
    duration_sec: float,
    amp: float = 1.0,
    tau_sec: float = 0.38,
) -> list[float]:
    n = int(round(duration_sec * SR))
    partials = (
        (1.0, 1.0, 1.0),
        (2.0, 0.42, 0.72),
        (3.01, 0.22, 0.48),
        (4.2, 0.09, 0.30),
    )
    out = [0.0] * n
    for i in range(n):
        t = i / SR
        s = 0.0
        for ratio, p_amp, p_tau in partials:
            s += p_amp * math.sin(2.0 * math.pi * freq_hz * ratio * t) * math.exp(-t / (tau_sec * p_tau))
        out[i] = s * amp
    return apply_fade(out, fade_in_ms=2.0, fade_out_ms=35.0)


def daf_dum(duration_sec: float, rng: random.Random, amp: float = 1.0) -> list[float]:
    """Soft Arabic frame drum low stroke (dum)."""
    n = int(round(duration_sec * SR))
    out = [0.0] * n
    phase = 0.0
    for i in range(n):
        t = i / SR
        freq = 78.0 + 62.0 * math.exp(-t / 0.028)
        phase += 2.0 * math.pi * freq / SR
        env = math.exp(-t / 0.14)
        skin = math.sin(phase) + 0.22 * math.sin(phase * 1.62) * math.exp(-t / 0.05)
        out[i] = skin * env * amp
    brush = biquad_lowpass([rng.uniform(-1.0, 1.0) for _ in range(n)], 500.0, 0.8)
    for i in range(n):
        t = i / SR
        out[i] += brush[i] * math.exp(-t / 0.022) * 0.22 * amp
    return apply_fade(out, fade_in_ms=2.0, fade_out_ms=25.0)


def daf_tek(duration_sec: float, rng: random.Random, amp: float = 1.0) -> list[float]:
    """Delicate frame drum rim tap / soft riq shimmer (tek)."""
    n = int(round(duration_sec * SR))
    noise = [rng.uniform(-1.0, 1.0) for _ in range(n)]
    rim = biquad_bandpass(noise, 1850.0, 1.6)
    jingle = biquad_bandpass(noise, 6200.0, 2.4)
    out = [0.0] * n
    for i in range(n):
        t = i / SR
        out[i] = (
            rim[i] * math.exp(-t / 0.032) * 0.72
            + jingle[i] * math.exp(-t / 0.055) * 0.18
            + math.sin(2.0 * math.pi * 410.0 * t) * math.exp(-t / 0.025) * 0.24
        ) * amp
    return apply_fade(out, fade_in_ms=1.5, fade_out_ms=20.0)


def riq_shimmer(duration_sec: float, rng: random.Random, amp: float = 1.0) -> list[float]:
    """Lively Arabic riq tambourine zill shake and crisp rim accent."""
    n = int(round(duration_sec * SR))
    noise = [rng.uniform(-1.0, 1.0) for _ in range(n)]
    zill_low = biquad_bandpass(noise, 2400.0, 1.8)
    zill_mid = biquad_bandpass(noise, 5600.0, 2.2)
    zill_hi = biquad_bandpass(noise, 8400.0, 2.5)
    out = [0.0] * n
    for i in range(n):
        t = i / SR
        flutter = 0.72 + 0.28 * math.sin(2.0 * math.pi * 29.0 * t)
        env = (1.0 - math.exp(-t / 0.004)) * math.exp(-t / 0.095)
        frame = math.sin(2.0 * math.pi * 480.0 * t) * math.exp(-t / 0.024) * 0.20
        out[i] = (
            (
                zill_low[i] * 0.36 * math.exp(-t / 0.055)
                + zill_mid[i] * 0.56 * math.exp(-t / 0.095)
                + zill_hi[i] * 0.40 * math.exp(-t / 0.080)
            )
            * flutter
            * env
            + frame
        ) * amp
    return apply_fade(out, fade_in_ms=1.5, fade_out_ms=25.0)


def wood_crack_snap(duration_sec: float, rng: random.Random, amp: float = 1.0) -> list[float]:
    """Organic double-transient wooden snap evoking a broken contract without harsh glass screech."""
    n = int(round(duration_sec * SR))
    noise = [rng.uniform(-1.0, 1.0) for _ in range(n)]
    click_lo = biquad_bandpass(noise, 1400.0, 2.4)
    click_hi = biquad_bandpass(noise, 2900.0, 2.0)
    out = [0.0] * n
    phase = 0.0
    for i in range(n):
        t = i / SR
        # Short falling woody body resonance (190 Hz -> 95 Hz).
        freq = 95.0 + 95.0 * math.exp(-t / 0.036)
        phase += 2.0 * math.pi * freq / SR
        body = (
            0.52 * math.sin(phase) * math.exp(-t / 0.058)
            + 0.22 * math.sin(2.0 * math.pi * 340.0 * t) * math.exp(-t / 0.024)
        )
        crack = 0.0
        for onset, scale in ((0.006, 1.0), (0.032, 0.72)):
            dt = t - onset
            if dt >= 0.0:
                crack += (
                    click_lo[i] * math.exp(-dt / 0.011) * 0.78
                    + click_hi[i] * math.exp(-dt / 0.007) * 0.62
                ) * scale
        out[i] = (body + crack) * amp
    return apply_fade(out, fade_in_ms=1.5, fade_out_ms=22.0)


def oud_pitch_drop(
    start_hz: float,
    end_hz: float,
    duration_sec: float,
    rng: random.Random,
    amp: float = 1.0,
) -> list[float]:
    """Expressive warm plucked-string glissando gliding downward from start_hz to end_hz."""
    n = int(round(duration_sec * SR))
    noise = biquad_lowpass([rng.uniform(-1.0, 1.0) for _ in range(n)], 2200.0, 0.8)
    raw = [0.0] * n
    phase = 0.0
    for i in range(n):
        t = i / SR
        u = min(1.0, t / max(0.05, duration_sec * 0.82))
        smooth = 0.5 - 0.5 * math.cos(math.pi * u)
        freq = start_hz * ((end_hz / start_hz) ** smooth)
        phase += 2.0 * math.pi * freq / SR
        env = math.exp(-t / (duration_sec * 0.52))
        tone = (
            0.66 * math.sin(phase)
            + 0.36 * math.sin(2.0 * phase + 0.15) * math.exp(-t / 0.28)
            + 0.20 * math.sin(3.0 * phase + 0.30) * math.exp(-t / 0.18)
            + 0.10 * math.sin(4.0 * phase) * math.exp(-t / 0.11)
        ) * env
        pluck = noise[i] * math.exp(-t / 0.014) * 0.65
        raw[i] = tone + pluck
    body1 = biquad_bandpass(raw, 240.0, 2.2)
    body2 = biquad_bandpass(raw, 520.0, 2.4)
    out = [(0.68 * raw[i] + 0.30 * body1[i] + 0.24 * body2[i]) * amp for i in range(n)]
    return apply_fade(out, fade_in_ms=3.0, fade_out_ms=45.0)


def card_snap_foley(duration_sec: float, rng: random.Random, heavy: bool = False) -> list[float]:
    """Cardstock snap + felt-and-wood table thump."""
    n = int(round(duration_sec * SR))
    noise = [rng.uniform(-1.0, 1.0) for _ in range(n)]
    # Quick air rush right before impact.
    air = biquad_bandpass(noise, 920.0 if heavy else 1150.0, 1.0)
    snap = biquad_bandpass(noise, 2600.0 if heavy else 3100.0, 0.9)
    crisp = biquad_highpass(noise, 3400.0, 0.7)
    felt = biquad_lowpass(noise, 340.0 if heavy else 440.0, 0.9)

    out = [0.0] * n
    impact_t = 0.028
    phase = 0.0
    for i in range(n):
        t = i / SR
        # Pre-impact swoosh.
        swoosh = 0.0
        if t < impact_t:
            u = t / impact_t
            swoosh = air[i] * (u ** 1.8) * (0.28 if heavy else 0.18)

        dt = t - impact_t
        if dt >= 0.0:
            base_f = (148.0 if heavy else 185.0) * math.exp(-dt / 0.035) + (58.0 if heavy else 78.0)
            phase += 2.0 * math.pi * base_f / SR
            thump_env = math.exp(-dt / (0.072 if heavy else 0.048))
            wood_env = math.exp(-dt / (0.042 if heavy else 0.030))
            wood = (
                0.55 * math.sin(phase)
                + 0.25 * math.sin(2.0 * math.pi * (235.0 if heavy else 290.0) * dt) * wood_env
                + 0.14 * math.sin(2.0 * math.pi * (385.0 if heavy else 460.0) * dt) * wood_env
            ) * thump_env
            card_hit = (
                snap[i] * math.exp(-dt / 0.017) * (0.85 if heavy else 0.68)
                + crisp[i] * math.exp(-dt / 0.009) * (0.38 if heavy else 0.26)
                + felt[i] * math.exp(-dt / 0.048) * (0.72 if heavy else 0.45)
            )
            out[i] = swoosh + wood * (0.95 if heavy else 0.62) + card_hit
        else:
            out[i] = swoosh

    return apply_fade(out, fade_in_ms=2.0, fade_out_ms=30.0)


# ---------------------------------------------------------------------------
# Sound builders
# ---------------------------------------------------------------------------


def build_card_slam() -> list[float]:
    rng = random.Random(101)
    dur = 0.42
    buf = card_snap_foley(dur, rng, heavy=True)
    buf = apply_room_reverb(buf, wet=0.14, taps_ms=((16.0, 0.28), (31.0, 0.18), (53.0, 0.10)))
    buf = soft_clip(buf, 1.18)
    return normalize_peak(buf, fade_in_ms=2.0, fade_out_ms=35.0)


def build_trump_cut() -> list[float]:
    rng = random.Random(202)
    dur = 0.72
    n = int(round(dur * SR))
    buf = [0.0] * n
    mix_into(buf, card_snap_foley(0.45, rng, heavy=True), 0.0, 1.05)
    # Noble metallic sheen + decisive Hijaz oud fifth dyad.
    mix_into(buf, oud_note(146.83, 0.66, rng, decay=0.9945, amp=0.58), 0.022)  # D3
    mix_into(buf, oud_note(220.00, 0.64, rng, decay=0.9945, amp=0.46), 0.040)  # A3
    mix_into(buf, bell_chime(587.33, 0.65, amp=0.17, tau_sec=0.22), 0.026)     # D5
    mix_into(buf, bell_chime(880.00, 0.56, amp=0.10, tau_sec=0.18), 0.036)     # A5
    buf = buf[:n]
    buf = apply_room_reverb(buf, wet=0.20, taps_ms=((18.0, 0.34), (35.0, 0.24), (61.0, 0.15), (97.0, 0.09)))
    buf = soft_clip(buf, 1.12)
    return normalize_peak(buf, fade_in_ms=2.0, fade_out_ms=55.0)


def build_bid_raise() -> list[float]:
    rng = random.Random(303)
    dur = 0.28
    n = int(round(dur * SR))
    buf = [0.0] * n
    # Subtle warm majlis token tap (4ms pre-roll avoids abrupt frame-0 edge).
    noise = biquad_bandpass([rng.uniform(-1.0, 1.0) for _ in range(n)], 1250.0, 2.0)
    tap = [
        (
            0.45 * math.sin(2.0 * math.pi * 315.0 * (i / SR)) * math.exp(-(i / SR) / 0.022)
            + 0.35 * noise[i] * math.exp(-(i / SR) / 0.011)
        )
        for i in range(n)
    ]
    mix_into(buf, tap, 0.005, 0.52)
    # Clean single note so playbackRate 0.94..1.24 scales pitch smoothly without rhythmic distortion.
    mix_into(buf, qanun_note(392.00, 0.255, rng, decay=0.9942, amp=0.72), 0.014)  # G4
    mix_into(buf, bell_chime(587.33, 0.235, amp=0.16, tau_sec=0.11), 0.016)     # D5 gentle fifth halo
    buf = buf[:n]
    buf = apply_room_reverb(buf, wet=0.14, taps_ms=((15.0, 0.26), (29.0, 0.16)))
    return normalize_peak(buf, fade_in_ms=4.0, fade_out_ms=28.0)


def build_bid_pass() -> list[float]:
    rng = random.Random(404)
    dur = 0.22
    n = int(round(dur * SR))
    noise = biquad_lowpass([rng.uniform(-1.0, 1.0) for _ in range(n)], 780.0, 0.9)
    buf = [0.0] * n
    onset = int(round(0.006 * SR))
    phase = 0.0
    for i in range(onset, n):
        t = (i - onset) / SR
        freq = 205.0 - 48.0 * min(1.0, t / 0.09)
        phase += 2.0 * math.pi * freq / SR
        wood = (
            0.70 * math.sin(phase) * math.exp(-t / 0.036)
            + 0.24 * math.sin(2.0 * math.pi * 312.0 * t) * math.exp(-t / 0.021)
            + 0.30 * noise[i] * math.exp(-t / 0.020)
        )
        buf[i] = wood
    buf = apply_room_reverb(buf, wet=0.12, taps_ms=((17.0, 0.22), (31.0, 0.12)))
    return normalize_peak(buf, fade_in_ms=5.0, fade_out_ms=28.0)


def build_trump_reveal() -> list[float]:
    rng = random.Random(505)
    dur = 1.02
    n = int(round(dur * SR))
    buf = [0.0] * n
    # Warm D3 Hijaz anchor drone beneath 3 ascending harmonious oud/qanun notes.
    mix_into(buf, oud_note(146.83, 0.96, rng, decay=0.9964, amp=0.34), 0.0)     # D3
    mix_into(buf, oud_note(293.66, 0.72, rng, decay=0.9958, amp=0.72), 0.01)    # D4
    mix_into(buf, qanun_note(369.99, 0.68, rng, decay=0.9964, amp=0.66), 0.19)  # F#4 (Hijaz major 3rd)
    mix_into(buf, oud_note(440.00, 0.62, rng, decay=0.9968, amp=0.64), 0.38)    # A4
    mix_into(buf, qanun_note(587.33, 0.58, rng, decay=0.9968, amp=0.36), 0.41)  # D5 halo
    mix_into(buf, bell_chime(587.33, 0.58, amp=0.14, tau_sec=0.28), 0.40)       # D5 shimmer
    buf = buf[:n]
    buf = apply_room_reverb(buf, wet=0.26)
    return normalize_peak(buf, fade_in_ms=4.0, fade_out_ms=95.0)


def build_trick_loss() -> list[float]:
    rng = random.Random(606)
    dur = 0.54
    n = int(round(dur * SR))
    buf = [0.0] * n
    # Soft descending felt sweep (clearly distinct from bright trick-win).
    noise = [rng.uniform(-1.0, 1.0) for _ in range(n)]
    hi_band = biquad_bandpass(noise, 1180.0, 1.2)
    lo_band = biquad_bandpass(noise, 460.0, 1.1)
    for i in range(n):
        t = i / SR
        u = min(1.0, t / 0.28)
        env = math.sin(math.pi * u) ** 1.15 if t < 0.28 else math.exp(-(t - 0.28) / 0.08) * 0.08
        buf[i] = ((1.0 - u) * hi_band[i] + u * lo_band[i]) * env * 0.72
    # Gentle low descending oud sigh (E3 -> D3, Bayati warmth, non-jarring).
    mix_into(buf, oud_note(164.81, 0.34, rng, decay=0.9935, amp=0.40), 0.02)
    mix_into(buf, oud_note(146.83, 0.38, rng, decay=0.9942, amp=0.46), 0.14)
    buf = buf[:n]
    buf = biquad_lowpass(buf, 2200.0, 0.75)
    buf = apply_room_reverb(buf, wet=0.18, taps_ms=((21.0, 0.28), (39.0, 0.18), (67.0, 0.11)))
    return normalize_peak(buf, fade_in_ms=6.0, fade_out_ms=65.0)


def build_match_victory() -> list[float]:
    rng = random.Random(707)
    dur = 2.45
    n = int(round(dur * SR))
    buf = [0.0] * n
    # Soft celebratory daf rhythm pulse (6ms pre-roll avoids abrupt frame-0 edge).
    mix_into(buf, daf_dum(0.45, rng, amp=0.38), 0.008)
    mix_into(buf, daf_tek(0.24, rng, amp=0.22), 0.208)
    mix_into(buf, daf_dum(0.42, rng, amp=0.30), 0.428)
    mix_into(buf, daf_tek(0.24, rng, amp=0.22), 0.648)
    mix_into(buf, daf_dum(0.48, rng, amp=0.40), 0.868)
    mix_into(buf, daf_tek(0.22, rng, amp=0.18), 1.248)
    mix_into(buf, daf_dum(0.65, rng, amp=0.42), 1.548)

    # Celebratory Arabic Hijaz-leaning cadence on D (D3-D4-F#4-G4-A4-D5).
    mix_into(buf, oud_note(146.83, 1.35, rng, decay=0.9968, amp=0.38), 0.008)    # D3
    mix_into(buf, oud_note(293.66, 0.55, rng, decay=0.9958, amp=0.52), 0.010)    # D4
    mix_into(buf, qanun_note(369.99, 0.50, rng, decay=0.9962, amp=0.44), 0.18)  # F#4
    mix_into(buf, oud_note(392.00, 0.45, rng, decay=0.9958, amp=0.48), 0.36)    # G4
    mix_into(buf, qanun_note(440.00, 0.65, rng, decay=0.9966, amp=0.54), 0.54)  # A4

    # Peak chord bloom at 0.86s.
    mix_into(buf, oud_note(146.83, 1.40, rng, decay=0.9970, amp=0.36), 0.86)    # D3
    mix_into(buf, oud_note(293.66, 0.90, rng, decay=0.9964, amp=0.34), 0.88)    # D4
    mix_into(buf, qanun_note(369.99, 0.88, rng, decay=0.9966, amp=0.30), 0.90)  # F#4
    mix_into(buf, qanun_note(587.33, 1.20, rng, decay=0.9972, amp=0.52), 0.92)  # D5
    mix_into(buf, bell_chime(587.33, 1.10, amp=0.14, tau_sec=0.42), 0.92)

    # Graceful Hijaz run back to tonic grand resolution.
    mix_into(buf, qanun_note(440.00, 0.45, rng, decay=0.9960, amp=0.40), 1.18)  # A4
    mix_into(buf, oud_note(392.00, 0.40, rng, decay=0.9956, amp=0.36), 1.32)    # G4
    mix_into(buf, qanun_note(369.99, 0.42, rng, decay=0.9960, amp=0.38), 1.43)  # F#4

    # Final warm rolled chord + golden bells.
    mix_into(buf, oud_note(146.83, 0.90, rng, decay=0.9972, amp=0.44), 1.54)    # D3
    mix_into(buf, oud_note(220.00, 0.88, rng, decay=0.9972, amp=0.36), 1.57)    # A3
    mix_into(buf, oud_note(293.66, 0.86, rng, decay=0.9970, amp=0.38), 1.60)    # D4
    mix_into(buf, qanun_note(369.99, 0.84, rng, decay=0.9972, amp=0.32), 1.62)  # F#4
    mix_into(buf, qanun_note(587.33, 0.82, rng, decay=0.9974, amp=0.42), 1.65)  # D5
    mix_into(buf, bell_chime(880.00, 0.80, amp=0.11, tau_sec=0.34), 1.66)
    mix_into(buf, bell_chime(1174.66, 0.78, amp=0.07, tau_sec=0.28), 1.69)

    buf = buf[:n]
    buf = apply_room_reverb(buf, wet=0.27)
    return normalize_peak(buf, fade_in_ms=5.0, fade_out_ms=170.0)


def build_match_defeat() -> list[float]:
    rng = random.Random(808)
    dur = 1.80
    n = int(round(dur * SR))
    buf = [0.0] * n
    # Calm, dignified Maqam Bayati descending oud cadence (A4 -> G4 -> F4 -> E-half-flat4 -> D4).
    e_half_flat_4 = 320.24  # Authentic neutral second above D4 (~1.5 semitones, -50 cents from E4)
    mix_into(buf, oud_note(146.83, 1.72, rng, decay=0.9968, amp=0.34), 0.00)  # D3 drone anchor
    mix_into(buf, oud_note(440.00, 0.65, rng, decay=0.9958, amp=0.56), 0.02)  # A4
    mix_into(buf, oud_note(392.00, 0.60, rng, decay=0.9956, amp=0.52), 0.28)  # G4
    mix_into(buf, oud_note(349.23, 0.58, rng, decay=0.9956, amp=0.50), 0.54)  # F4
    mix_into(buf, oud_note(e_half_flat_4, 0.60, rng, decay=0.9956, amp=0.48), 0.80)
    mix_into(buf, oud_note(293.66, 0.76, rng, decay=0.9966, amp=0.58), 1.06)  # D4 resolve
    mix_into(buf, oud_note(220.00, 0.72, rng, decay=0.9966, amp=0.28), 1.09)  # A3 fifth warmth
    buf = buf[:n]
    buf = biquad_lowpass(buf, 2900.0, 0.72)
    buf = apply_room_reverb(buf, wet=0.28)
    return normalize_peak(buf, fade_in_ms=10.0, fade_out_ms=220.0)


def build_level_up() -> list[float]:
    rng = random.Random(909)
    dur = 1.38
    n = int(round(dur * SR))
    buf = [0.0] * n
    # Golden crystalline ascending arpeggio (D4-F#4-A4-D5-E5-F#5-A5).
    notes = (
        (0.008, 293.66, 0.34, 0.14),
        (0.118, 369.99, 0.36, 0.14),
        (0.228, 440.00, 0.42, 0.16),
        (0.338, 587.33, 0.46, 0.19),
        (0.448, 659.25, 0.44, 0.16),
        (0.558, 739.99, 0.46, 0.18),
        (0.668, 880.00, 0.50, 0.22),
    )
    for t, freq, q_amp, b_amp in notes:
        tail = dur - t
        mix_into(buf, qanun_note(freq, tail, rng, decay=0.9970, amp=q_amp), t)
        mix_into(buf, bell_chime(freq * 1.0, tail, amp=b_amp, tau_sec=0.34), t)
    # Warm base shimmer chord beneath the peak.
    mix_into(buf, oud_note(293.66, 1.15, rng, decay=0.9970, amp=0.26), 0.22)
    mix_into(buf, bell_chime(1174.66, 0.72, amp=0.09, tau_sec=0.32), 0.69)
    buf = buf[:n]
    buf = apply_room_reverb(buf, wet=0.28)
    return normalize_peak(buf, fade_in_ms=4.0, fade_out_ms=140.0)


def build_majlis_ambience() -> list[float]:
    """Build a seamless 18-second quiet majlis ambience loop (oud + warm room air)."""
    rng = random.Random(1010)
    loop_sec = 18.0
    xfade_sec = 3.0
    raw_sec = loop_sec + xfade_sec
    n_raw = int(round(raw_sec * SR))
    n_loop = int(round(loop_sec * SR))
    n_xfade = int(round(xfade_sec * SR))

    # 1) Soft warm room tone (gentle brown-ish filtered noise, very calm).
    white = [rng.uniform(-1.0, 1.0) for _ in range(n_raw)]
    room = [0.0] * n_raw
    acc = 0.0
    for i, w in enumerate(white):
        acc = 0.992 * acc + 0.08 * w
        room[i] = acc
    room = biquad_lowpass(room, 520.0, 0.65)
    room = biquad_highpass(room, 58.0, 0.65)
    rp = max((abs(x) for x in room), default=1.0)
    # Subtle breathing warmth modulation (2 full cycles across 18s for clean wrap).
    buf = [
        (room[i] / rp) * (0.075 + 0.025 * math.sin(2.0 * math.pi * 2.0 * (i / SR) / loop_sec))
        for i in range(n_raw)
    ]

    # 2) Calm, sparse Arabic oud taqsim phrases in Maqam Hijaz on D, staying clear of boundaries.
    # D3=146.83, D4=293.66, Eb4=311.13, F#4=369.99, G4=392.00, A4=440.00
    motif = [
        (1.4, 146.83, 3.6, 0.24),
        (2.1, 293.66, 3.0, 0.28),
        (3.4, 311.13, 2.6, 0.20),
        (4.6, 369.99, 3.2, 0.25),
        (6.3, 440.00, 3.5, 0.24),
        (8.0, 392.00, 2.8, 0.21),
        (9.4, 369.99, 2.8, 0.22),
        (10.8, 311.13, 2.6, 0.19),
        (12.2, 293.66, 3.4, 0.26),
        (13.8, 220.00, 3.2, 0.20),
        (15.2, 146.83, 3.6, 0.23),
    ]
    for start, freq, note_dur, amp in motif:
        mix_into(buf, oud_note(freq, note_dur, rng, decay=0.9974, amp=amp), start)

    # Very subtle qanun sparkle accents (sparse & dreamy).
    mix_into(buf, qanun_note(587.33, 3.0, rng, decay=0.9975, amp=0.10), 6.5)
    mix_into(buf, qanun_note(440.00, 2.8, rng, decay=0.9974, amp=0.09), 12.4)

    buf = buf[:n_raw]
    buf = biquad_lowpass(buf, 2600.0, 0.70)
    buf = apply_room_reverb(
        buf,
        wet=0.34,
        taps_ms=(
            (29.0, 0.34),
            (53.0, 0.27),
            (89.0, 0.21),
            (137.0, 0.15),
            (193.0, 0.11),
            (271.0, 0.08),
        ),
    )

    # 3) Equal-power circular crossfade: fold tail [n_loop .. n_loop+n_xfade) into head [0 .. n_xfade).
    looped = list(buf[:n_loop])
    for i in range(n_xfade):
        theta = (i / max(1, n_xfade - 1)) * (math.pi * 0.5)
        tail_w = math.cos(theta)
        head_w = math.sin(theta)
        looped[i] = buf[n_loop + i] * tail_w + buf[i] * head_w

    # 4) Layer very gentle periodic warm drone pad AFTER crossfade (exact integer cycles per 18s).
    for freq_target, amp, cycles_mod in ((73.42, 0.055, 1.0), (110.00, 0.040, 2.0), (146.83, 0.026, 3.0)):
        k = round(freq_target * loop_sec)
        exact_f = k / loop_sec
        for i in range(n_loop):
            t = i / SR
            swell = 0.72 + 0.28 * math.sin(2.0 * math.pi * cycles_mod * t / loop_sec)
            looped[i] += math.sin(2.0 * math.pi * exact_f * t) * amp * swell

    # Tiny zero-click smoothing right across seam (first/last 4ms blended gently toward midpoint).
    seam_n = int(SR * 0.004)
    mid = 0.5 * (looped[0] + looped[-1])
    for i in range(seam_n):
        w = 1.0 - (i / seam_n)
        looped[i] = looped[i] * (1.0 - w) + mid * w
        looped[-1 - i] = looped[-1 - i] * (1.0 - w) + mid * w

    # Soft peak limit so bed + drone remain warm and balanced after -1 dBFS normalization.
    looped = soft_clip(looped, 1.35)
    return normalize_peak(looped, target_peak=TARGET_PEAK)


def build_contract_success() -> list[float]:
    """Lively Royal Majlis victory flourish for making a contract or breaking an opponent's."""
    rng = random.Random(1111)
    dur = 1.18
    n = int(round(dur * SR))
    buf = [0.0] * n

    # Festive opening percussion & second celebratory accent at 0.42s.
    mix_into(buf, daf_dum(0.36, rng, amp=0.48), 0.006)
    mix_into(buf, riq_shimmer(0.32, rng, amp=0.38), 0.012)
    mix_into(buf, daf_tek(0.20, rng, amp=0.28), 0.18)
    mix_into(buf, daf_dum(0.46, rng, amp=0.50), 0.42)
    mix_into(buf, riq_shimmer(0.42, rng, amp=0.42), 0.43)

    # Brisk rising Arabic Hijaz/major celebratory run on D (D4 -> F#4 -> A4 -> B4).
    mix_into(buf, oud_note(146.83, 0.95, rng, decay=0.9968, amp=0.36), 0.008)    # D3 warmth
    mix_into(buf, oud_note(293.66, 0.55, rng, decay=0.9958, amp=0.58), 0.008)    # D4
    mix_into(buf, qanun_note(369.99, 0.50, rng, decay=0.9962, amp=0.54), 0.10)   # F#4
    mix_into(buf, qanun_note(440.00, 0.54, rng, decay=0.9965, amp=0.58), 0.20)   # A4
    mix_into(buf, qanun_note(493.88, 0.48, rng, decay=0.9964, amp=0.52), 0.31)   # B4

    # Radiant rolled chord bloom + golden chimes at 0.42s.
    mix_into(buf, oud_note(293.66, 0.72, rng, decay=0.9966, amp=0.40), 0.42)     # D4
    mix_into(buf, qanun_note(369.99, 0.70, rng, decay=0.9966, amp=0.36), 0.43)   # F#4
    mix_into(buf, qanun_note(440.00, 0.70, rng, decay=0.9968, amp=0.38), 0.44)   # A4
    mix_into(buf, qanun_note(587.33, 0.72, rng, decay=0.9972, amp=0.64), 0.44)   # D5
    mix_into(buf, qanun_note(739.99, 0.68, rng, decay=0.9970, amp=0.44), 0.46)   # F#5
    mix_into(buf, bell_chime(587.33, 0.72, amp=0.20, tau_sec=0.30), 0.42)        # D5
    mix_into(buf, bell_chime(880.00, 0.68, amp=0.14, tau_sec=0.27), 0.445)       # A5
    mix_into(buf, bell_chime(1174.66, 0.64, amp=0.09, tau_sec=0.24), 0.47)       # D6

    buf = buf[:n]
    buf = apply_room_reverb(buf, wet=0.24)
    buf = soft_clip(buf, 1.18)
    return normalize_peak(buf, fade_in_ms=4.0, fade_out_ms=110.0)


def build_contract_failure() -> list[float]:
    """Dramatic, punchy Arabic Kurd/Hijaz sting for a broken contract."""
    rng = random.Random(1212)
    dur = 1.06
    n = int(round(dur * SR))
    buf = [0.0] * n

    # Crisp woody crack + dark daf punches (distinct from gentle trick-loss).
    mix_into(buf, wood_crack_snap(0.28, rng, amp=0.72), 0.006)
    mix_into(buf, daf_dum(0.42, rng, amp=0.48), 0.010)
    mix_into(buf, daf_dum(0.45, rng, amp=0.34), 0.44)

    # Bold descending Kurd/Hijaz riff with strong phone-speaker mid-range energy.
    mix_into(buf, qanun_note(466.16, 0.42, rng, decay=0.9958, amp=0.54), 0.025)  # Bb4
    mix_into(buf, oud_note(349.23, 0.46, rng, decay=0.9956, amp=0.54), 0.025)    # F4
    mix_into(buf, bell_chime(311.13, 0.36, amp=0.12, tau_sec=0.14), 0.03)        # Eb4 muted ring

    mix_into(buf, oud_note(311.13, 0.48, rng, decay=0.9956, amp=0.58), 0.17)     # Eb4
    mix_into(buf, qanun_note(392.00, 0.42, rng, decay=0.9956, amp=0.44), 0.17)   # G4

    mix_into(buf, oud_note(293.66, 0.56, rng, decay=0.9958, amp=0.56), 0.32)     # D4
    mix_into(buf, oud_note(233.08, 0.56, rng, decay=0.9958, amp=0.38), 0.32)     # Bb3

    # Signature expressive downward oud glissando (Eb4 -> A3) over D3 anchor.
    mix_into(buf, oud_pitch_drop(311.13, 220.00, 0.56, rng, amp=0.62), 0.44)
    mix_into(buf, oud_note(146.83, 0.62, rng, decay=0.9966, amp=0.42), 0.44)     # D3

    buf = buf[:n]
    buf = apply_room_reverb(buf, wet=0.22)
    buf = soft_clip(buf, 1.15)
    return normalize_peak(buf, fade_in_ms=4.0, fade_out_ms=115.0)


def build_room_enter() -> list[float]:
    """Warm welcoming Majlis chime when entering or creating an online/local room."""
    rng = random.Random(1301)
    dur = 0.48
    n = int(round(dur * SR))
    buf = [0.0] * n

    # Soft welcoming wooden threshold tap + ascending warm oud/qanun fifth (D4 -> A4 -> D5).
    mix_into(buf, daf_dum(0.16, rng, amp=0.22), 0.004)
    mix_into(buf, oud_note(293.66, 0.42, rng, decay=0.9958, amp=0.52), 0.012)     # D4
    mix_into(buf, qanun_note(440.00, 0.36, rng, decay=0.9958, amp=0.58), 0.095)   # A4
    mix_into(buf, qanun_note(587.33, 0.32, rng, decay=0.9964, amp=0.44), 0.175)   # D5
    mix_into(buf, bell_chime(880.00, 0.32, amp=0.14, tau_sec=0.14), 0.175)        # A5 gentle halo

    buf = buf[:n]
    buf = apply_room_reverb(buf, wet=0.20, taps_ms=((16.0, 0.30), (33.0, 0.20), (58.0, 0.11)))
    return normalize_peak(buf, fade_in_ms=4.0, fade_out_ms=65.0)


def build_room_player_join() -> list[float]:
    """Crisp, upbeat presence chime when another player takes a seat in the room."""
    rng = random.Random(1302)
    dur = 0.36
    n = int(round(dur * SR))
    buf = [0.0] * n

    # Bright two-note rising qanun greeting (G4 -> D5) with gentle bell sparkle.
    mix_into(buf, qanun_note(392.00, 0.24, rng, decay=0.9948, amp=0.60), 0.008)   # G4
    mix_into(buf, qanun_note(587.33, 0.28, rng, decay=0.9958, amp=0.66), 0.088)   # D5
    mix_into(buf, bell_chime(1174.66, 0.25, amp=0.16, tau_sec=0.10), 0.090)       # D6 crisp ping

    buf = buf[:n]
    buf = apply_room_reverb(buf, wet=0.16, taps_ms=((14.0, 0.26), (29.0, 0.16)))
    return normalize_peak(buf, fade_in_ms=3.0, fade_out_ms=50.0)


def build_room_player_leave() -> list[float]:
    """Soft, unobtrusive descending wooden oud cadence when a player leaves a seat."""
    rng = random.Random(1303)
    dur = 0.34
    n = int(round(dur * SR))
    buf = [0.0] * n

    # Polite gentle descending two-note oud cadence (A3 -> F3).
    mix_into(buf, oud_note(220.00, 0.22, rng, decay=0.9946, amp=0.58), 0.010)     # A3
    mix_into(buf, oud_note(174.61, 0.26, rng, decay=0.9952, amp=0.62), 0.092)     # F3
    mix_into(buf, bell_chime(349.23, 0.20, amp=0.08, tau_sec=0.09), 0.095)        # F4 soft whisper

    buf = buf[:n]
    buf = apply_room_reverb(buf, wet=0.15, taps_ms=((16.0, 0.24), (31.0, 0.14)))
    return normalize_peak(buf, fade_in_ms=4.0, fade_out_ms=55.0)


def build_room_invite() -> list[float]:
    """Distinct two-pulse Majlis double-chime for incoming room invitations."""
    rng = random.Random(1304)
    dur = 0.56
    n = int(round(dur * SR))
    buf = [0.0] * n

    # Pulse 1: graceful ascending pair (A4 -> D5).
    mix_into(buf, qanun_note(440.00, 0.24, rng, decay=0.9954, amp=0.52), 0.008)   # A4
    mix_into(buf, qanun_note(587.33, 0.26, rng, decay=0.9958, amp=0.58), 0.072)   # D5
    mix_into(buf, bell_chime(880.00, 0.24, amp=0.16, tau_sec=0.11), 0.074)        # A5

    # Pulse 2: brighter echo (F#5 -> A5) so invite stands out clearly from chat pop.
    mix_into(buf, qanun_note(739.99, 0.28, rng, decay=0.9960, amp=0.54), 0.245)   # F#5
    mix_into(buf, qanun_note(880.00, 0.30, rng, decay=0.9964, amp=0.60), 0.315)   # A5
    mix_into(buf, bell_chime(1174.66, 0.28, amp=0.18, tau_sec=0.13), 0.318)       # D6 shimmer

    buf = buf[:n]
    buf = apply_room_reverb(buf, wet=0.22, taps_ms=((17.0, 0.30), (35.0, 0.20), (62.0, 0.12)))
    return normalize_peak(buf, fade_in_ms=3.0, fade_out_ms=70.0)


def build_room_match_start() -> list[float]:
    """Energetic Majlis call-to-table sting when a room transitions into a live match."""
    rng = random.Random(1305)
    dur = 0.72
    n = int(round(dur * SR))
    buf = [0.0] * n

    # Warm daf pulse + riq shimmer + bright rising Hijaz qanun flourish (D4 -> F#4 -> A4 -> D5).
    mix_into(buf, daf_dum(0.32, rng, amp=0.46), 0.008)
    mix_into(buf, riq_shimmer(0.30, rng, amp=0.28), 0.016)
    mix_into(buf, oud_note(146.83, 0.62, rng, decay=0.9962, amp=0.34), 0.012)     # D3 anchor
    mix_into(buf, qanun_note(293.66, 0.36, rng, decay=0.9956, amp=0.54), 0.020)   # D4
    mix_into(buf, qanun_note(369.99, 0.36, rng, decay=0.9958, amp=0.56), 0.105)   # F#4
    mix_into(buf, qanun_note(440.00, 0.38, rng, decay=0.9962, amp=0.60), 0.195)   # A4
    mix_into(buf, daf_dum(0.38, rng, amp=0.40), 0.285)
    mix_into(buf, qanun_note(587.33, 0.44, rng, decay=0.9968, amp=0.68), 0.290)   # D5 peak
    mix_into(buf, bell_chime(880.00, 0.42, amp=0.20, tau_sec=0.20), 0.292)        # A5 shimmer

    buf = buf[:n]
    buf = apply_room_reverb(buf, wet=0.22)
    buf = soft_clip(buf, 1.10)
    return normalize_peak(buf, fade_in_ms=3.0, fade_out_ms=85.0)


# ---------------------------------------------------------------------------
# Encoding & CLI
# ---------------------------------------------------------------------------


def write_wav(path: Path, samples: list[float]) -> None:
    pcm = struct.pack(
        f"<{len(samples)}h",
        *(max(-32767, min(32767, int(round(s * 32767.0)))) for s in samples),
    )
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm)


def encode_mp3(wav_path: Path, mp3_path: Path, bitrate: str, out_sr: int = SR) -> None:
    cmd = [
        "ffmpeg",
        "-y",
        "-loglevel",
        "error",
        "-i",
        str(wav_path),
        "-vn",
        "-ac",
        "1",
        "-ar",
        str(out_sr),
        "-codec:a",
        "libmp3lame",
        "-b:a",
        bitrate,
        "-map_metadata",
        "-1",
        "-write_xing",
        "1",
        str(mp3_path),
    ]
    subprocess.run(cmd, check=True)


ASSETS = [
    ("card-slam.mp3", build_card_slam, "64k", 44100, 20 * 1024),
    ("trump-cut.mp3", build_trump_cut, "64k", 44100, 25 * 1024),
    ("bid-raise.mp3", build_bid_raise, "64k", 44100, 15 * 1024),
    ("bid-pass.mp3", build_bid_pass, "64k", 44100, 12 * 1024),
    ("trump-reveal.mp3", build_trump_reveal, "80k", 44100, 28 * 1024),
    ("trick-loss.mp3", build_trick_loss, "64k", 44100, 18 * 1024),
    ("match-victory.mp3", build_match_victory, "96k", 44100, 45 * 1024),
    ("match-defeat.mp3", build_match_defeat, "80k", 44100, 32 * 1024),
    ("level-up.mp3", build_level_up, "80k", 44100, 25 * 1024),
    ("contract-success-glass.mp3", build_contract_success, "80k", 44100, 24 * 1024),
    ("contract-failure-glass.mp3", build_contract_failure, "80k", 44100, 22 * 1024),
    ("majlis-ambience.mp3", build_majlis_ambience, "48k", 32000, 180 * 1024),
    ("room-enter.mp3", build_room_enter, "64k", 44100, 16 * 1024),
    ("room-player-join.mp3", build_room_player_join, "64k", 44100, 12 * 1024),
    ("room-player-leave.mp3", build_room_player_leave, "64k", 44100, 12 * 1024),
    ("room-invite.mp3", build_room_invite, "64k", 44100, 18 * 1024),
    ("room-match-start.mp3", build_room_match_start, "80k", 44100, 22 * 1024),
]


def main() -> None:
    import sys

    only: set[str] | None = None
    if "--only" in sys.argv[1:]:
        idx = sys.argv.index("--only")
        only = set(sys.argv[idx + 1 :])

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    selected = [entry for entry in ASSETS if only is None or entry[0] in only]
    if not selected:
        raise SystemExit("No matching assets for --only filter")

    total = 0
    with tempfile.TemporaryDirectory(prefix="tarneeb-audio-") as tmp:
        tmp_dir = Path(tmp)
        for filename, builder, bitrate, out_sr, max_bytes in selected:
            samples = builder()
            peak = max((abs(x) for x in samples), default=0.0)
            rms = math.sqrt(sum(x * x for x in samples) / max(1, len(samples)))
            wav_path = tmp_dir / f"{filename}.wav"
            mp3_path = OUT_DIR / filename
            write_wav(wav_path, samples)
            encode_mp3(wav_path, mp3_path, bitrate, out_sr)
            size = mp3_path.stat().st_size
            total += size
            dur = len(samples) / SR
            peak_db = 20.0 * math.log10(max(1e-9, peak))
            rms_db = 20.0 * math.log10(max(1e-9, rms))
            status = "OK" if 1024 < size <= max_bytes else "OVER/SMALL"
            print(
                f"{filename:26s}  {dur:5.2f}s  {bitrate:>3s}  {out_sr}Hz  "
                f"{size:7d} B ({size / 1024:6.2f} KB / {max_bytes / 1024:3.0f} KB)  "
                f"peak={peak_db:5.1f}dB  rms={rms_db:5.1f}dB  [{status}]"
            )
            if not (1024 < size <= max_bytes):
                raise SystemExit(f"Budget check failed for {filename}: {size} bytes (max {max_bytes})")

    max_total = 460 * 1024 if only is None else 100 * 1024
    print(f"{'TOTAL':26s}  {total:7d} B ({total / 1024:6.2f} KB / {max_total / 1024:.0f} KB)")
    if total > max_total:
        raise SystemExit(f"Combined budget exceeded: {total} bytes > {max_total}")


if __name__ == "__main__":
    main()
