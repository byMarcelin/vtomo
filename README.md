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

![Tomo hanging out on an illustrative desktop](assets/readme/desktop.webp)

<p align="center"><sub>Illustrative desktop, real local 3D render. No personal desktop content. Models and optional motion packs are not bundled.</sub></p>

![Voice, memory, tasks, desktop tools, model switching, dancing, and OBS](assets/readme/overview.webp)

Some days you want an assistant. Some days you just want somebody hanging out while you do your thing. Vtomo gives a VRM character a little corner of your desktop—with chat, local speech, memory, tasks, expressions, VRM model switching, and optional desktop actions.

| Make it yours | Give them a voice | Let them hang out |
| --- | --- | --- |
| Import a VRM, choose a permanent name, and collect different VRM models. | Talk through DeepSeek, with local Pocket TTS or system speech. | Idle, react, follow your focus, or dance with an installed motion pack. |

### A voice. A memory. A little personality.

Local speech gives them a voice. Personal details you explicitly share can become memories—preferences, little habits, or an inside joke for next time. View, edit, or forget saved memories in Settings.

### Your music. Their moment.

![The same VRM character rendered in a real dance pose beside a synthetic music player](assets/readme/dancing.webp)

Music-aware dance playback, expressive little reactions, and poses that give the character something to do between conversations. Optional dance clips stay in your local installation; use motion packs whose terms allow your intended use.

### A face that feels like you

![A simulated Vtomo onboarding window with a locally rendered VRM preview and character import cards](assets/readme/onboarding.webp)

Start with your own character. Onboarding handles the look, name, connection, and voice. Add more VRMs later and switch complete VRM models from Settings or through chat. Optional appearance analysis describes new looks from a rendered model portrait.

### A new model. The same companion.

![The white model beside a wardrobe of selectable VRMs](assets/readme/wardrobe.webp)

Switch between complete VRM models in real time, through chat or the model picker in **Settings**. A chat request lets the character choose a matching model from the local collection and step offscreen for the switch. This changes the entire model; it does not edit clothing meshes, materials, or colors.

### A little hand with the little things

![Tomo beside a fictional notes app, typing and adding a task](assets/readme/desktop-ui.webp)

Ask them to click a button, enter text, or scroll a panel. With screen sharing and desktop control enabled, they can work through several steps and check their progress. **Stop** or **Escape** cancels the task.

## Download for Windows

Open [Releases](https://github.com/byMarcelin/vtomo/releases) and choose **Vtomo-version-Setup-x64.exe** to install, or **Vtomo-version-Portable-x64.exe** to run without installing. Binary builds appear when a release is published. Both include the Windows helper and use the same app UI. The .NET helper, standalone Pocket TTS engine, English model, and Alba voice are all included. No Node.js, .NET, Python, PyTorch, or separate voice-model download is needed. Voice runs locally after installation; DeepSeek chat still needs an internet connection and your key. Bundled speech needs an AVX2-capable x64 CPU; system speech is also available.

Personal models, tasks, memories, and settings stay under `%APPDATA%\Vtomo`, separate from the installation. Bring your own VRM and DeepSeek key.

## Tasks that stay close

Tell them what you’re working on. Real task tools save the list; the panel above chat lets you choose **Work on it**, mark **Done**, and set deadlines. Completed tasks keep their date, power a daily summary, and trigger a little celebration. Tasks and memories can be managed in Settings.

**Focus companion is off by default.** Turn it on and choose an active task to check your screen every 1–3 minutes. You can choose reminders, a return to the visible work app, or permission to close a clearly distracting browser tab. Work-related videos and research are allowed; uncertain checks leave you alone. Interventions have a cooldown. It never closes the whole browser. Actions also require desktop control; Stop or Escape cancels them.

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

Import a `.vrm` during onboarding and add your DeepSeek API key. For development, use `npm run dev`; use `npm start` after building. The character's name is permanent; their look can change.

<details>
<summary><strong>Optional: custom Python voice setup for developers</strong></summary>

Use Python 3.11:

```sh
python -m pip install -r app/voice/requirements-pocket.txt
python app/voice/setup_pocket.py
```

Follow the upstream model-access instructions if Pocket TTS requests authentication. Binary installs already include the offline Alba voice. This optional Python setup is for development or custom reference voices. To use your own reference recording:

```sh
npm start -- --voice path/to/reference.wav
```

To register a custom Python environment for an installed app, use the scripts in `resources/app/voice` with `setup_pocket.py --data-dir "%APPDATA%\Vtomo"`.

The worker preloads locally, streams speech, and caches repeated phrases. System speech is available in Settings. Model downloads and reference recordings stay out of Git.

</details>

## Talk to your companion

Run this from the source checkout to install the local Whisper runtime and its fast English model (about 75 MB).

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/setup-whisper.ps1
```

For an installed or portable build with the mic button, pass `-InstallDirectory "$env:APPDATA\Vtomo\.local\whisper"` from PowerShell when running the setup script.

Open the companion chat and click the microphone once to turn on hands-free listening. Speak in English, then pause to send. Vtomo listens again after her reply. Click the microphone again to turn listening off. Whisper stays loaded while listening is on and transcribes speech on your PC. The chat’s screen-sharing checkbox applies to spoken and typed messages.

## Bring them on stream

1. Open **Settings → OBS Browser Source** and enable it.
2. Click **Copy OBS link**.
3. Add a **Browser Source** in OBS, paste the link, and use the dimensions shown in Settings.

The source has a transparent background and shares the character canvas only. Keep Vtomo running. Add OBS **Application Audio Capture** for the voice. Enable **Shutdown source when not visible** in OBS to stop extra frame exporting when the source is unused.

## A little help, when you ask

With desktop control and screen sharing enabled, a request can become a sequence of clicks, targeted typing, or scrolling. Vtomo keeps the task's checklist and checks fresh screenshots between steps. **Stop** or **Escape** takes control back.

Background control support varies by app. Custom controls may briefly need Windows' shared pointer or focus.

## What leaves your computer?

**DeepSeek:** chat, screen views you choose to share, optional character portraits, and periodic screen views while the opt-in Focus companion is enabled. Screen-aware ambient conversation is a separate setting.

**Local:** rendering, speech generation, model files, and saved app state. The OBS link binds to your own computer and shares no desktop or chat panel. Keys, models, recordings, caches, and personal state are excluded from the repository.

## Windows releases

Publish a GitHub release with a version tag such as `v1.2.3`. The release workflow builds Windows x64 only and attaches an installer, a portable executable, and SHA-256 checksums to that release. Pushes and pull requests run checks without creating binary releases. The tag supplies the version shown in **Settings**.

For a local binary build, use `npm run dist:win`. Output goes to the ignored `release/` folder. Current builds are unsigned.

## Build with us

```sh
npm test
npm run check
npm run audit:publish
```

The app lives in `app/`, the Windows helper in `native/`, and developer checks in `dev/`. See [development notes](dev/README.md), the [size audit](SIZE_AUDIT.md), and [animation credits](assets/motions/CREDITS.md). Code is [MIT licensed](LICENSE); third-party assets retain their own terms. Bundled voice credits: Kyutai Pocket TTS (MIT engine / CC BY 4.0 model), and Alba MacKenna (CC BY 4.0 voice). See [voice notices](app/voice/NOTICES.md). Private-avatar checks skip when those fixtures are absent.

Have an idea, found a weird pose, or made something with Vtomo? [Open an issue](https://github.com/byMarcelin/vtomo/issues) or send a pull request.

[![Star Vtomo on GitHub](assets/readme/star.svg)](https://github.com/byMarcelin/vtomo)
