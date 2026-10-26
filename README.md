# Vtomo

A desktop VTuber with a personality you choose: friend, assistant, or something of your own. Bring a VRM character, chat, hear local speech, change outfits, and let them dance or help with desktop tasks.

**Windows 10/11 · Node.js 22+ · .NET 8 SDK**

## Run

```sh
npm ci
npm run build:native
npm run build
npm start
```

Onboarding lets you import your own `.vrm`, choose a name, and connect DeepSeek. Afterwards, use **Start Vtomo.cmd**. Models and API keys stay out of Git. DeepSeek processes chat and screenshots you choose to share; speech runs locally.

For Pocket TTS, use Python 3.11:

```sh
python -m pip install -r app/voice/requirements-pocket.txt
python app/voice/setup_pocket.py
```

Follow the upstream model-access instructions if Pocket TTS requests authentication. A fresh setup uses Alba; `npm start -- --voice path/to/reference.wav` selects your own recording. System speech is also available in Settings.

## Record in OBS

In Settings, enable **OBS Browser Source** and copy its link. In OBS, add a **Browser Source**, paste the link, and use the width and height shown in Settings (usually 1920 × 1080). The background is transparent and only the character is shared. Keep Vtomo running. Use OBS Application Audio Capture for the voice; enable “Shutdown source when not visible” to stop extra rendering when unused.

## Project

- `app/` — the app and its voice workers.
- `assets/` — core animations and their credits.
- `native/` — Windows input and audio helper.
- `dev/` — regression checks and optional developer tools.
- `scripts/` — build, launch, and source-size checks.

`npm test` runs the checks. `npm run audit:publish` rejects oversized files, private data and recognizable credentials. `npm run export:source` creates a clean copy for sharing. Dependencies, recordings, model weights, caches and personal VRMs are excluded; see [SIZE_AUDIT.md](SIZE_AUDIT.md).

Code is MIT licensed. Third-party animations retain their own [licenses and credits](assets/motions/CREDITS.md). Optional pose/dance packs and personal characters are not distributed with the source.
