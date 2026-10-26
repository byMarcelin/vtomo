# Source size audit

The original working folder contained **2.05 GB** of files. This included installed runtimes, downloaded models, caches, backups and experiments.

The publishable source is about **14.3 MiB**, including the permitted core animations. Its largest file is about **0.56 MiB**. No individual source file reaches the 5 MiB guard limit.

The cleaned installed working folder was **693,280,641 bytes** at the earlier cleanup scan. Most of that is local-only data:

| Local content | Approximate size |
| --- | ---: |
| Installed Node/Electron dependencies | 404.7 MiB |
| All local animations, including optional packs | 113.2 MiB |
| Personal VRM characters | 47.5 MiB |
| Local state, diagnostics and source export | 44.1 MiB |
| Cached speech | 37.3 MiB |

Those installed dependencies, personal files and caches are excluded from Git. Optional Mate/MMD binaries are also excluded; included core motions retain their original notices and licenses.

Unused voice experiments, older voice runtimes, reference projects and diagnostics are preserved in the sibling `vtomo-local-backup` folder, outside this repository. The active Pocket TTS code is in `app/voice`, and its reference/configuration remain private in `.local`.

Before committing, `npm run audit:publish` checks both working files and staged blobs. It rejects files over **5 MiB**, source trees over **50 MiB**, private/generated files and recognizable credentials. The local pre-commit hook runs the same guard.

For a clean shareable copy, run `npm run export:source`. Its output omits dependencies, personal characters, recordings, model weights, credentials, caches and Git history. The installed working directory is larger than this source-only export. Windows executables and the self-contained runtime are built into ignored `release/` and `native/publish/` folders; they are attached as release assets, never committed as source. The detailed local scan is saved in `.local/disk-size-audit.json`.
