# Development

`npm test` runs the regression checks in `dev/tests`. Real-avatar reach checks skip when the private VRM fixtures are absent. Core motions are included; optional dance and pose packs are kept out of the public repository.

`dev/tools` contains optional motion-import and live-check scripts. Run them from the project root. The app itself only needs `scripts/build.mjs` and `scripts/launch.cjs`.

Development keeps its local Pocket TTS configuration. Fresh binary installs use the bundled standalone Pocket TTS engine, English model, and Alba voice without a Python dependency or download. Its bridge and optional Python scripts are included under `resources/app/voice`. Run `setup_pocket.py --data-dir "%APPDATA%\Vtomo"` with a Python environment containing the requirements to register it, then select Pocket in Settings. Older Kokoro/Kitten runtimes belong in `.local/voice-runtime`.

`npm run dist:win` creates an x64 NSIS installer and a portable executable in `release/`. It publishes the native helper as a self-contained .NET executable, so users do not need the SDK or .NET runtime. Personal data goes to `%APPDATA%\Vtomo`, never the installation or portable extraction folder. The `release: published` workflow takes its version from the tag, checks the app, and uploads only release binaries and checksums. It does not run for pushes or pull requests. Builds are unsigned until a signing identity is configured.

`node scripts/check-package.cjs` checks the application archive for private data and required resources. `--package-check --silent --mock` runs the actual binary against `VTOMO_TEST_DATA_DIR` and verifies onboarding, version, writable data, and the self-contained helper. `--ui-check` checks posed thumbnails at two window widths; `--task-ui-check` exercises chat task controls and celebration. These flags use isolated test state.

Packaging follows the official [electron-builder NSIS and portable documentation](https://www.electron.build/docs/nsis/) and [application resource layout](https://www.electron.build/docs/contents/).

Windows releases use maximum compression and a solid LZMA2 installer payload. Differential update packaging is disabled because the app ships full releases without an automatic updater. The .NET helper stays self-contained; stronger archive compression changes download size, not the app’s runtime behavior.

Run `npm run audit:publish` before committing. It rejects oversized files, private/generated files and recognizable credential formats. `npm run export:source` makes an audited source-only copy in `.local/vtomo-source` for sharing; uploading the whole installed working directory includes unnecessary dependencies and personal data.

`npm run prepare:voice` downloads and verifies the pinned public engine, model, tokenizer, and Alba embedding into ignored `.local/pocket-bundle`. Both Windows build commands run it automatically. The package copies only the listed voice resources and licenses. It never copies Hugging Face credentials or private reference recordings. The default model is the public preset-only version; custom Python environments may opt into cloning with appropriate model access. The native bridge preloads once, streams PCM, cancels requests, and caches repeated speech.
