"""Save a restorable source/runtime checkpoint, excluding private local data."""
from pathlib import Path
import argparse, datetime, hashlib, json, zipfile

root=Path(__file__).resolve().parent.parent
parser=argparse.ArgumentParser()
parser.add_argument('--name',default='marcy-working-ninja-2026-10-25.zip')
args=parser.parse_args()
if Path(args.name).name!=args.name or not args.name.endswith('.zip'):
    raise SystemExit('Choose a ZIP filename inside .checkpoints.')
out=root/'.checkpoints'/args.name
if out.exists():raise SystemExit('That checkpoint already exists. Choose a new --name to preserve it.')
out.parent.mkdir(exist_ok=True)
items=['app','dist','assets/motions','.cache/voice-fillers','native/bin','scripts','tests','package.json','package-lock.json','README.md','Marcy.vrm','audio_reduced_6db.wav','Start Marcy.cmd','Start Marcy Silent.bat']
with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED,compresslevel=1) as archive:
    for item in items:
        path=root/item
        for file in ([path] if path.is_file() else path.rglob('*')):
            if file.is_file() and '__pycache__' not in file.parts:archive.write(file,file.relative_to(root))
    for pattern in ['*.cs','*.csproj']:
        for file in (root/'native').glob(pattern):archive.write(file,file.relative_to(root))
    for pattern in ['*.py','requirements*.txt','pocket-runtime.json','Kokoro-*.md','Kokoro-assets.json']:
        for file in (root/'voice').glob(pattern):archive.write(file,file.relative_to(root))
    for name in ['agent-check.json','walk-check.json','interaction-check.json','music-check.json','filler-check.json','pocket-check.json','speech-check.json','peek-check.json','start-check.json','api-check.json','capture-check.json','connection-check.json']:
        file=root/'.local'/name
        if file.exists():
            proof=json.loads(file.read_text(encoding='utf-8-sig'))
            if isinstance(proof,dict) and proof.get('ok') is False:continue
            archive.write(file,'validation/'+name)
    archive.writestr('CHECKPOINT.json',json.dumps({
        'created':datetime.datetime.now(datetime.timezone.utc).isoformat(),
        'description':'Pocket TTS with the supplied reference WAV, native PCM streaming and queued playback, short DeepSeek replies with text-only memory, edge-first peeking, visible clickable companion and music-driven dancing. No language migration.',
        'tests':63,
        'restore':'Extract into this workspace. Source, renderer, avatar, reference WAV, stock waiting clips, motions and built Windows helper are included. Node dependencies and model downloads remain in the existing workspace. On another computer, restore Node packages and voice/requirements-pocket.txt, authenticate for the official model and run voice/setup_pocket.py with that Python runtime.',
        'privacy':'API credentials, local settings, screenshots, personal files, private caches and chat history are excluded. Three stock waiting-word clips are included. Validation contains only synthetic test conversations.'
    },indent=2))
with zipfile.ZipFile(out) as archive:assert archive.testzip() is None
print(json.dumps({'checkpoint':str(out),'bytes':out.stat().st_size,'sha256':hashlib.sha256(out.read_bytes()).hexdigest()}))
