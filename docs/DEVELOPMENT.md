# Desktop companion

Double-click **Start Companion.cmd**. If no character is configured, a centered onboarding window lets you preview VRMs, import several into `models/`, choose her permanent name, and connect DeepSeek. Settings lets you switch looks later. The old launcher still works.

DeepSeek receives her chosen name and a rendered portrait of the selected model, describes her appearance, and writes a JSON phrase bank for first and returning greetings, moods, waiting, taps, and voice previews. These lines are saved locally and reused; there is no built-in fallback dialogue. If DeepSeek is unavailable before setup finishes, retry or continue quietly. The portrait is of the avatar alone, not the desktop, and is not retained in chat history. Changing the selected model refreshes her appearance notes and phrase bank.

Pocket TTS begins loading before the character renderer and stays resident. A small transparent loading note sits at the bottom-left above the taskbar. Her greeting is cached before she appears; other generated phrases warm in the background, and repeated speech also uses the worker's audio cache. Large dance animations load after the initial reveal. Voice can be toggled with the music-note button or in Settings. `audio_reduced_6db.wav` remains the default voice reference; the launcher respects saved voice preferences.

Her continuing mood is saved separately from chat history, included in both conversation and desktop-task prompts, and gradually softens during a long absence. Angry or sad moods suppress dancing and cheerful typing reactions and use quieter poses. Explicit conversation pauses dancing before speech. Typing reactions are local expressions; spoken greetings and reactions come from DeepSeek. The default personality is playful, goofy and spontaneous, with an 18+ character age. These are simulated character moods, not human feelings. Pocket TTS has no reliable documented laughter/emotion tag control, so the app does not insert fake laugh cues or repeated “hmm” fillers.

Point at a button and press **Ctrl+Alt+Space**. She keeps that target while you move the mouse, walks there, and makes one real left click when her index fingertip reaches it. Use **Ctrl+Alt+Shift+Space** for a rehearsal. **Escape** or **Stop** cancels the task.

- Low targets use existing crouching or kneeling motions, with planted feet and an adjusted elbow, wrist, and index finger.
- Nearby targets get a standing reach. Higher targets get one jump, with a softer crouch and smaller takeoff for nearby controls.
- For high targets, she runs to the screen wall nearest the input, jumps up, plants a hand and foot, then kicks across to the target. A small rune and trail mark the magical impulse. There is no ladder.
- The taskbar's top is the floor. Dragging Marcy into empty space and releasing her lets gravity bring her back down. Buttons and application windows remain air.
- Audible music starts dancing automatically. The dance button can pause it or start dancing without music. Desktop actions take priority and music dancing resumes afterward. The 24 Miku dances use their original choreography. Shuffle chooses authored routines randomly, bounds root drift, skips frozen sections, and excludes motionless routines. Playing music changes dance energy and tempo; dropping an audio file onto Marcy plays it locally.
- The shortcut requests a single local click. In chat, **Let Marcy do desktop tasks** and **Share screen** enable a separate task loop: DeepSeek reads your whole message, distinguishes conversation from a request to act, and chooses one action from each fresh screenshot. Marcy clicks, types, uses a supported shortcut, or scrolls, then waits briefly and looks again. You see complete replies rather than coordinates or action data.
- She holds on with one hand and uses the free hand to touch or scroll. Scroll requests include the pane coordinates and up/down direction; the wheel event happens during her hand stroke. Nearby controls reuse the same grip. **Stop** or **Escape** takes control back. Normal mouse movement and clicks do not cancel her task. Her body lets clicks through while she is working; the Stop button remains available.

Desktop requests use real DeepSeek tool calls and a saved checklist. A spoken progress reply does not end the task. Each action result and fresh screenshot informs the next step; repeated identical attempts are blocked. User corrections are remembered as app-specific operating notes. The VRoid guide covers hairstyle presets, pane scrolling and replacement of color fields with hex digits only, without another `#`. A restart leaves unfinished tasks paused until you ask her to continue.

Supported Windows accessibility controls allow background clicks, field replacement and scrolling while you work elsewhere. Custom controls may need a brief use of the shared Windows pointer or focus; held buttons or modifiers make that fallback wait rather than cancel. Background observations stay attached to the original task window. Unavailable windows, private inputs and a missed hand contact can still pause the task.

Settings includes **Automatically describe new looks**. An OS folder observer checks the library once on startup, then handles changed VRM files without recurring directory scans. It waits for a complete copy, renders one character-only portrait per file revision, asks DeepSeek for its description, and adds the ready outfit to her context. Names and outfit notes survive replacing a model. Disabling the option closes the observer.

- Hover near her feet at the bottom-left to fade in the chat controls. The controls open beside her; the avatar stays solid and full-body.
- Click her for a little reaction or drag her while she is idle. During a task, clicks pass through her body to the app underneath.
- Marcy stays on screen, including while clicking or taking screenshots. Right-click her or the tray icon for settings, pause, bring forward, or quit.
- Press **Ctrl+Shift+M** to show and focus chat. Press **Escape** to leave the input.
- Moving the mouse draws her gaze to it. Start typing and she returns to the active text caret or focused input. Unsupported applications fall back to mouse tracking.
- A two-second typing burst changes her expression without waiting for the longer WPM average. Only counts and timing are measured; typed text is not recorded by the tracking helper.
- Her body uses **60 existing motions**, plus sitting/standing transitions. She automatically varies idles, stretches, glances, gestures, playful reactions, and seated moments. She avoids recent repeats and automatically gets back up. Standing gestures change about every 5–10 seconds, including hands behind her back, hair touches, hands on hips, and screen-edge leaning. Clicking is optional.
- Before peeking, she walks to the far-left screen edge, then uses the existing authored peek animation and holds her gaze into the screen. The peek cannot begin in the middle. Dragging, desktop actions and Stop take priority.
- Applause is excluded from every automatic pool, including DeepSeek-selected poses. Brief typing does not trigger body celebrations or captions; sustained typing earns a small nod or other quiet reaction.
- Standing is the default. A seated break lasts about 12 seconds and occurs only occasionally, with at least roughly 2½ minutes before the next automatic break. Scheduling follows real elapsed time even if animation frames slow down.
- The camera stays fixed. Wide gestures can pass beyond the screen edge and are cropped instead of shifting or resizing Marcy. Head tracking restores each animation's pose before adding a bounded gaze, so held poses cannot accumulate neck rotation.
- Motion sources and licenses are in [assets/motions/CREDITS.md](assets/motions/CREDITS.md).

Screenshots are shared through the explicit screenshot button or the visible screen-sharing toggle in chat, including fresh observations during an explicitly requested desktop task. Windows capture exclusion keeps the companion visible to you while omitting her overlay from screenshots. Images are not retained in chat history. Automatic poses and typing reactions do not capture screens. `--mock` remains available as a development option for offline placeholder chat.

The **A little company** setting enables occasional DeepSeek jokes. **Screen-aware company** lets those moments use a fresh screenshot. Pausing, private inputs, and active desktop tasks suppress them. Pocket TTS is the current local voice; Kokoro, Kitten and system speech remain in Settings.

DeepSeek runs with thinking disabled and is prompted to give one brief sentence, usually 5–20 words. Recent text history is kept locally across restarts and included for context; historical screenshots are removed. At most one current shared screenshot is attached. A continuing desktop task includes its whole goal, corrections, checklist, and recent tool results. Simple greetings use text only. Clear conversation removes the saved text history.

Pocket TTS generates PCM chunks as it speaks; playback starts before the full line has been generated. Chunks share one audio clock, and replies are generated and played in order. Stop cancels generation and scheduled playback. Waiting words are cached in the chosen reference voice. The reference is processed locally and its conditioning state is reused.

To choose another reference, run `node scripts/launch.cjs --voice path/to/reference.wav`. The supplied launcher already passes `--voice audio_reduced_6db.wav`. The installed Pocket TTS Python runtime is recorded by `python voice/setup_pocket.py`; a fresh setup needs `voice/requirements-pocket.txt` and access to the official [Pocket TTS model](https://huggingface.co/kyutai/pocket-tts). Hugging Face credentials stay in its standard credential store, outside this project. [Upstream Pocket TTS](https://github.com/kyutai-labs/pocket-tts) supplies voice conditioning and native streaming; this app keeps the model resident between replies.

## Current verification

The renderer loads 15 textured materials, the existing gesture/dance library, and authored desktop-action motions. The Windows helper supplies caret tracking, typing counts, and one-use input tickets. Automated checks cover chat/action separation, screenshot sequencing, held grips, cancellation, input validation, motion selection, gravity, single jumps and wall kicks, and stable fingertip targeting alongside the existing checks. `--walk-check --silent --mock` renders contact previews; add `--taskbar-only` to check Start and bottom corners. `--input-check --silent --mock` checks clicks and Unicode typing against a disposable app-owned window. `--agent-check --silent` tests real DeepSeek vision and the animated task loop on a disposable draft form, with inputs restricted to that window. `--interaction-check --silent --mock` checks the same animated clicks and typing offline, verifies a real click on Marcy’s body, and confirms capture exclusion without hiding. These form checks do not create a Git commit.

The Open-LLM-VTuber example in `example/Open-LLM-VTuber-main` uses Live2D. Its pet-mode interaction pattern informed the drag, tap, and compact-chat behavior; this app keeps your VRM renderer and does not run the example's speech or ASR stack.

## Development

Use `npm run build` to rebuild the renderer, `npm run build:native` to build the Windows focus helper, and `npm test` for the behavior checks. The Electron desktop runtime is already installed locally.

`--learning-check --background-check --silent` exercises real DeepSeek tools, pane scrolling in both directions, hairstyle selection and replacement of a duplicated-hashtag color field in an isolated practice window. Use `--learning-check --native-learning-check --silent` for the same full task against native Windows controls. `node scripts/check-shared-input.cjs` checks background clicking, typing and scrolling against disposable native controls while a second window holds focus. `--verify-models` checks the startup observer and portrait descriptions using the real model library.

`node scripts/check-pocket.cjs` verifies the chosen reference, first-chunk delivery and cancellation. `node scripts/check-fillers.cjs --pocket` warms the waiting-word cache. `--peek-check --silent --mock` verifies walking to the edge before peeking. `--voice audio_reduced_6db.wav --verify --speech-check` verifies queued streaming playback in the running app.

Voice benchmarking is a separate work in progress under `benchmark/`. Its downloads are opt-in; no Whisper or Fish 1.4 model download is configured. The supplied recording's transcript is saved in `benchmark/reference/combined-clip.txt`, preserving the user's wording, both “Mhm?” lines, and the sigh cue.
