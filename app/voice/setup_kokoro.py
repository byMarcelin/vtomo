"""Download official Kokoro runtime assets; install requirements.txt first."""
from pathlib import Path
import hashlib, json, urllib.request

folder=Path(__file__).resolve().parents[2]/'.local/voice-runtime/models/kokoro'
folder.mkdir(parents=True,exist_ok=True)
records=[]
for name in ['kokoro-v1.0.onnx','voices-v1.0.bin']:
    target=folder/name
    url='https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.1/'+name
    if not target.exists():
        temporary=target.with_suffix(target.suffix+'.download')
        with urllib.request.urlopen(url,timeout=60) as response,temporary.open('wb') as out:
            while block:=response.read(1024*1024):out.write(block)
        temporary.replace(target)
    records.append({'file':name,'bytes':target.stat().st_size,'sha256':hashlib.sha256(target.read_bytes()).hexdigest(),'source':url})
(folder.parent.parent/'Kokoro-assets.json').write_text(json.dumps(records,indent=2))
print('Kokoro model and voices ready.')
