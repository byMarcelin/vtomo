"""Use the installed Pocket TTS runtime without changing the existing voice environment."""
import importlib.metadata, json, sys
from pathlib import Path
root = Path(__file__).resolve().parents[2] / '.local'
root.mkdir(parents=True, exist_ok=True)
info = {'python': sys.executable, 'version': importlib.metadata.version('pocket-tts')}
(root / 'pocket-runtime.json').write_text(json.dumps(info, indent=2), encoding='utf-8')
print(json.dumps(info))
