# Development

`npm test` runs the regression checks in `dev/tests`. Real-avatar reach checks skip when the private VRM fixtures are absent. Core motions are included; optional dance and pose packs are kept out of the public repository.

`dev/tools` contains optional motion-import and live-check scripts. Run them from the project root. The app itself only needs `scripts/build.mjs` and `scripts/launch.cjs`.

Pocket TTS is the active voice engine. Optional Kokoro/Kitten installations belong in `.local/voice-runtime`; their setup scripts are in `app/voice`. The cleanup preserved the previous installation in the sibling `vtomo-local-backup/legacy-voice-runtime` folder.

Run `npm run audit:publish` before committing. It rejects oversized files, private/generated files and recognizable credential formats. `npm run export:source` makes an audited source-only copy in `.local/vtomo-source` for sharing; uploading the whole installed working directory includes unnecessary dependencies and personal data.
