"""Use the installed Pocket TTS runtime without changing the existing voice environment."""
import argparse, importlib.metadata, json, os, sys
from pathlib import Path
parser = argparse.ArgumentParser()
parser.add_argument('--data-dir', help='Vtomo data directory; defaults to the source checkout or installed app data')
args = parser.parse_args()
source = Path(__file__).resolve().parents[2]
data = Path(args.data_dir) if args.data_dir else source if (source / 'package.json').exists() else Path(os.environ['APPDATA']) / 'Vtomo'
root = data / '.local'
root.mkdir(parents=True, exist_ok=True)
info = {'python': sys.executable, 'version': importlib.metadata.version('pocket-tts')}
(root / 'pocket-runtime.json').write_text(json.dumps(info, indent=2), encoding='utf-8')
print(json.dumps(info))
