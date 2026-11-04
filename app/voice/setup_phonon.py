"""Setup and verify Phonon TTS runtime."""
import argparse
import importlib.metadata
import json
import os
import subprocess
import sys
from pathlib import Path

# Force UTF-8 encoding for console on Windows
if sys.stdout.encoding != 'utf-8':
    try:
        sys.stdout.reconfigure(encoding='utf-8')
    except Exception:
        pass

def ensure_dependencies():
    required = ['ptts', 'scipy', 'soundfile', 'numpy']
    missing = []
    for pkg in required:
        try:
            __import__(pkg)
        except ImportError:
            missing.append(pkg)

    if missing:
        print(f"Installing missing Phonon dependencies: {missing}...", file=sys.stderr)
        subprocess.check_call([sys.executable, '-m', 'pip', 'install', *missing])

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--data-dir', help='Vtomo data directory')
    args = parser.parse_args()

    ensure_dependencies()

    import numpy as np
    import ptts

    source = Path(__file__).resolve().parents[2]
    data = Path(args.data_dir) if args.data_dir else (source if (source / 'package.json').exists() else Path(os.environ.get('APPDATA', '')) / 'Vtomo')
    root = data / '.local'
    root.mkdir(parents=True, exist_ok=True)

    # Warm/load model and test Zoey
    tts = ptts.TTS(lang="en")
    _ = tts.synth("Ready", voice="Zoey")

    version = 'unknown'
    try:
        version = importlib.metadata.version('ptts')
    except Exception:
        pass

    info = {
        'python': sys.executable,
        'version': version,
        'model': str(getattr(ptts, 'DEFAULT_MODEL', 'phonon-31m-en')),
        'sampleRate': tts.sample_rate,
        'defaultVoice': 'Zoey',
        'ready': True
    }

    (root / 'phonon-runtime.json').write_text(json.dumps(info, indent=2), encoding='utf-8')
    print(json.dumps(info))

if __name__ == '__main__':
    main()

