<div align="center">
  <img src="assets/brand/icon-128.png" width="76" height="76" alt="Vtomo folded V mascot">
  <br><br>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/wordmark-light.svg">
    <source media="(prefers-color-scheme: light)" srcset="assets/brand/wordmark-black.svg">
    <img src="assets/brand/wordmark-black.svg" width="310" alt="Vtomo">
  </picture>
  <p><strong>A little company. A lot of personality.</strong></p>
  <p>Your VRM. Their little quirks. Right there on your desktop.</p>
  <p><a href="#quick-start">Get started</a> · <a href="#your-music-their-moment">See the moves</a> · <a href="#bring-them-on-stream">OBS setup</a> · <a href="https://github.com/byMarcelin/vtomo">☆ Star Vtomo</a></p>
  <p><code>Windows 10/11</code> &nbsp; <code>Local voice</code> &nbsp; <code>Bring your own VRM</code> &nbsp; <code>MIT code</code></p>
</div>

![Voice, memory, desktop tools, outfits, dancing, and OBS in one little companion](assets/readme/overview.webp)

<p align="center"><sub>Illustrative desktop, real local 3D render. No personal desktop content. Models and optional motion packs are not bundled.</sub></p>

![Tomo hanging out on an illustrative desktop](assets/readme/desktop.webp)

Some days you want an assistant. Some days you just want somebody hanging out while you do your thing. Vtomo gives a VRM character a little corner of your desktop—with chat, local speech, memory, expressions, outfits, and optional desktop actions.

| Make it yours | Give them a voice | Let them hang out |
| --- | --- | --- |
| Import a VRM, choose a permanent name, and collect different looks. | Talk through DeepSeek, with local Pocket TTS or system speech. | Idle, react, follow your focus, or dance with an installed motion pack. |

### A voice. A memory. A little personality.

Local speech gives them a voice. Personal details you explicitly share can become memories—preferences, little habits, or an inside joke for next time. View, edit, or forget saved memories in Settings.

### Your music. Their moment.

![The same VRM character rendered in a real dance pose beside a synthetic music player](assets/readme/dancing.webp)

Music-aware dance playback, expressive little reactions, and poses that give the character something to do between conversations. Optional dance clips stay in your local installation; use motion packs whose terms allow your intended use.

### A face that feels like you

![A simulated Vtomo onboarding window with a locally rendered VRM preview and character import cards](assets/readme/onboarding.webp)

Start with your own character. Onboarding handles the look, name, connection, and voice. Add more VRMs later and switch outfits from Settings or through chat. Optional appearance analysis describes new looks from a rendered model portrait.

### “One sec. Getting changed.”

![The white outfit beside a wardrobe with selectable VRM looks](assets/readme/wardrobe.webp)

Ask for another outfit in chat, or pick one in **Settings → Wardrobe**. They step offscreen while the next model loads, then return wearing the new look. Each look is a VRM in your local collection.

### A little hand with the little things

![Tomo beside a fictional theme editor, using a color input and Apply button](assets/readme/desktop-ui.webp)

Ask them to click a button, enter text, or scroll a panel. With screen sharing and desktop control enabled, they can work through several steps and check their progress. **Stop** or **Escape** cancels the task.

## Quick start

You'll need **Windows 10/11**, **Node.js 22+**, and the **.NET 8 SDK**.

```sh
git clone https://github.com/byMarcelin/vtomo.git
cd vtomo
npm ci
npm run build:native
npm run build
npm start
```

Import a `.vrm` during onboarding and add your DeepSeek API key. After the first build, **Start Vtomo.cmd** opens the app. The character's name is permanent; their look can change.

<details>
<summary><strong>Set up local Pocket TTS</strong></summary>

Use Python 3.11:

```sh
python -m pip install -r app/voice/requirements-pocket.txt
python app/voice/setup_pocket.py
```

Follow the upstream model-access instructions if Pocket TTS requests authentication. A fresh setup uses Alba. To use your own reference recording:

```sh
npm start -- --voice path/to/reference.wav
```

The worker preloads locally, streams speech, and caches repeated phrases. System speech is available in Settings. Model downloads and reference recordings stay out of Git.

</details>

## Bring them on stream

1. Open **Settings → OBS Browser Source** and enable it.
2. Click **Copy OBS link**.
3. Add a **Browser Source** in OBS, paste the link, and use the dimensions shown in Settings.

The source has a transparent background and shares the character canvas only. Keep Vtomo running. Add OBS **Application Audio Capture** for the voice. Enable **Shutdown source when not visible** in OBS to stop extra frame exporting when the source is unused.

## A little help, when you ask

With desktop control and screen sharing enabled, a request can become a sequence of clicks, targeted typing, or scrolling. Vtomo keeps the task's checklist and checks fresh screenshots between steps. **Stop** or **Escape** takes control back.

Background control support varies by app. Custom controls may briefly need Windows' shared pointer or focus.

## What leaves your computer?

**DeepSeek:** chat, screenshots you choose to share, and optional character portraits for appearance descriptions. Screen-aware ambient conversation is a separate setting.

**Local:** rendering, speech generation, model files, and saved app state. The OBS link binds to your own computer and shares no desktop or chat panel. Keys, models, recordings, caches, and personal state are excluded from the repository.

## Build with us

```sh
npm test
npm run check
npm run audit:publish
```

The app lives in `app/`, the Windows helper in `native/`, and developer checks in `dev/`. See [development notes](dev/README.md), the [size audit](SIZE_AUDIT.md), and [animation credits](assets/motions/CREDITS.md). Code is [MIT licensed](LICENSE); third-party assets retain their own terms. Private-avatar checks skip when those fixtures are absent.

Have an idea, found a weird pose, or made something with Vtomo? [Open an issue](https://github.com/byMarcelin/vtomo/issues) or send a pull request.

[![Star Vtomo on GitHub](assets/readme/star.svg)](https://github.com/byMarcelin/vtomo)
