# Preview artwork

These are illustrative product scenes with a synthetic desktop. The avatar and poses are real local Three.js/VRM renders. No personal desktop, files, chat history, API keys, or image-generated character art is used.

The demonstration uses the local **Marcy** (black) and **Marcy6** (white) VRMs. The VRM files are not distributed. The dance frame uses a locally installed optional `mate-dance_03` clip; the greeting uses TK256's `Goodbye`, and the desktop idle and other poses use Overte motions. See the animation notices in `../motions/` for their respective authors and terms. Preview images do not redistribute the original model or animation files.

Render again with `node dev/tools/render-branding.cjs` after configuring your own local model. Use `--model models/your-character.vrm --alternate-model models/another-character.vrm` to choose the primary and alternate look. The overview deliberately presents two model variants of one companion; the app displays one at a time. The icon and wordmark are separate vector assets in `../brand/`.
