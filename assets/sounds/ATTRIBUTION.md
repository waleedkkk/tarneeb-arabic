# Audio asset sources

- **timer-alert.mp3** — “Short beep countdown” by gurie (Freesound), downloaded from Pixabay on 2026-08-16. The source page states that the sound is free to use under the [Pixabay Content License](https://pixabay.com/service/license-summary/): https://pixabay.com/sound-effects/film-special-effects-short-beep-countdown-81121/
- **card-play.mp3 / card-shuffle.mp3 / trick-win.mp3 / card-place.mp3** — see repository ASSET_ATTRIBUTION.md for the original CC0/Pixabay sources (pre-existing).
- **cardPlayed / opponentPlayed / buttonPress / illegalMove / bidPlaced / trumpSelected / trickWon / trickLost / roundWon / roundLost / matchWon / matchLost (.mp3)** — synthesized programmatically with ffmpeg via `scripts/synth-sfx.mjs` (2026-09-26); no external samples, no AI audio (Pollinations standalone music gen unavailable at build time; see plan ledger).
