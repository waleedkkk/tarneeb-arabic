# Audio asset sources

- **timer-alert.mp3** — “Short beep countdown” by gurie (Freesound), downloaded from Pixabay on 2026-08-16. The source page states that the sound is free to use under the [Pixabay Content License](https://pixabay.com/service/license-summary/): https://pixabay.com/sound-effects/film-special-effects-short-beep-countdown-81121/

## Synthesized Majlis audio assets (`scripts/generate-game-sounds.py`)

Generated deterministically in-repo via pure-Python DSP (`math`, `wave`, `struct`, `random`, `subprocess`) and encoded to mono MP3 with FFmpeg (`libmp3lame`, peak normalized to `-1 dBFS`, anti-click fade envelopes). Original procedural assets — no third-party samples or external attribution required.

- **card-slam.mp3** (`0.42s`, 64 kbps, 44.1 kHz mono) — filtered cardstock snap and wooden felt-table thump for heavy card plays (`A`/`K`/trump).
- **trump-cut.mp3** (`0.72s`, 64 kbps, 44.1 kHz mono) — firm card slap with metallic chime sheen and Karplus-Strong Hijaz oud fifth dyad for trump cuts.
- **bid-raise.mp3** (`0.28s`, 64 kbps, 44.1 kHz mono) — warm majlis token tap and single qanun/bell harmonic note (`G4`) designed for smooth `playbackRate` scaling (`0.94..1.24`).
- **bid-pass.mp3** (`0.22s`, 64 kbps, 44.1 kHz mono) — muted low wooden tap for passing a bid.
- **trump-reveal.mp3** (`1.02s`, 80 kbps, 44.1 kHz mono) — three-note ascending Hijaz oud/qanun phrase (`D4–F#4–A4`) over a soft `D3` drone for trump confirmation.
- **trick-loss.mp3** (`0.54s`, 64 kbps, 44.1 kHz mono) — soft descending felt card sweep with low muted oud sigh (`E3→D3`), distinct from `trick-win.mp3`.
- **match-victory.mp3** (`2.45s`, 96 kbps, 44.1 kHz mono) — celebratory Arabic Hijaz oud/qanun fanfare with soft daf pulse and golden bell resolution.
- **match-defeat.mp3** (`1.80s`, 80 kbps, 44.1 kHz mono) — calm descending Maqam Bayati oud cadence (`A4–G4–F4–E𝄳4–D4`).
- **level-up.mp3** (`1.38s`, 80 kbps, 44.1 kHz mono) — ascending crystalline qanun and bell arpeggio for level-up celebrations.
- **contract-success-glass.mp3** (`1.18s`, 80 kbps, 44.1 kHz mono) — lively celebratory Arabic Majlis flourish with daf/riq shimmer, rising Hijaz/major oud and qanun run (`D4–F#4–A4–B4`), and radiant `D5/F#5` bell bloom when a contract is made or broken in your favor.
- **contract-failure-glass.mp3** (`1.06s`, 80 kbps, 44.1 kHz mono) — dramatic woody crack snap, punchy daf accents, descending Kurd/Hijaz oud/qanun motif, and expressive downward oud glissando (`Eb4→A3`) when a contract fails.
- **majlis-ambience.mp3** (`18.00s`, 48 kbps, 32 kHz mono) — seamless equal-power cross-faded ambient loop combining soft filtered majlis room air, periodic warm drone pad, and sparse Hijaz oud phrases.

## Synthesized Arabic Café / Tarab Background Music (`scripts/generate-cafe-music.py`)

Original procedural Takht Sharqi instrumental compositions inspired by classic Arabic café aesthetics (100% original melodies, zero third-party samples or copyrighted excerpts). Synthesized deterministically in Python (`numpy` vectorized voices + FFT body/hall EQ shaping + additive reverb-tail wrap-around for click-free looping) and encoded with FFmpeg (`libmp3lame`, 32 kHz Joint Stereo, 56 kbps, peak normalized to `-1.5 dBFS`).

- **music-cafe-nights.mp3** — **«ليالي المقهى»** (`33.33s`, 56 kbps, 32 kHz Joint Stereo) — Maqam Bayati on D modulating to Rast on G (`72 BPM`); 3-voice Arabic violin ensemble with portamento & delayed vibrato, double-course oud *tarjama* responses, qanun *farfasha*, breathy ney B-section, and gentle humanized Egyptian Wahda/Maqsum percussion.
- **music-tarab-evening.mp3** — **«سهرة طرب كلاسيكي»** (`30.00s`, 56 kbps, 32 kHz Joint Stereo) — Maqam Nahawand on C (`64 BPM`); romantic *Wahda Kebira* ballad featuring expressive singing violins and ney duet, rolled oud arpeggios, sparkling qanun cascades, and whisper riqq.
- **music-oud-taqasim.mp3** — **«تقاسيم عود وقانون»** (`32.00s`, 56 kbps, 32 kHz Joint Stereo) — Maqam Hijaz on D (free rhythm, zero percussion); meditative oud & qanun dialogue with a distant ney breath phrase over a soft `D2/A2` drone.

