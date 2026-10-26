"""Download the tiny CPU voice once; no Torch, GPU or cloud speech service."""
import json
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[2] / '.local' / 'voice-runtime'
MODEL = ROOT / 'models' / 'kitten-nano-int8'
BASE = 'https://huggingface.co/KittenML/kitten-tts-nano-0.8-int8/resolve/main/'

def setup():
    MODEL.mkdir(parents=True, exist_ok=True)
    config = json.loads(urlopen(BASE + 'config.json', timeout=30).read())
    for name in [config['model_file'], config['voices']]:
        if Path(name).name != name:
            raise ValueError('Unexpected model filename')
        target = MODEL / name
        if target.exists() and target.stat().st_size > 1024:
            continue
        print('Downloading ' + name, flush=True)
        with urlopen(BASE + name, timeout=120) as response, target.with_suffix('.download').open('wb') as out:
            while chunk := response.read(1024 * 1024):
                out.write(chunk)
        target.with_suffix('.download').replace(target)
    (MODEL / 'config.json').write_text(json.dumps(config), encoding='utf-8')
    print('Kitten Nano voice installed.', flush=True)

if __name__ == '__main__':
    setup()
