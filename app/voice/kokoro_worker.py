"""Persistent Kokoro 82M CPU speech, using the upstream ONNX runtime API.
Model: Apache-2.0, https://huggingface.co/hexgrad/Kokoro-82M
Runtime: MIT, https://github.com/thewh1teagle/kokoro-onnx
"""
import base64, hashlib, json, os, re, sys, time, wave
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MODEL = ROOT / '.local/voice-runtime/models/kokoro'
CACHE = ROOT / '.cache/kokoro-speech'

def send(message):
    print(json.dumps(message), flush=True)

def main():
    import numpy as np
    from kokoro_onnx import Kokoro
    from kokoro_onnx.config import EspeakConfig
    import espeakng_loader
    config = EspeakConfig(lib_path=espeakng_loader.get_library_path(), data_path=espeakng_loader.get_data_path())
    model = Kokoro(str(MODEL/'kokoro-v1.0.onnx'), str(MODEL/'voices-v1.0.bin'), espeak_config=config)
    styles = {'bubbly':'af_heart', 'charming':'af_bella', 'soft':'af_nicole', 'sassy':'af_sarah'}
    CACHE.mkdir(parents=True, exist_ok=True)
    send({'type':'ready', 'device':'CPU · Kokoro 82M'})
    for line in sys.stdin:
        request = {}
        try:
            request = json.loads(line)
            text = str(request.get('text','')).strip()
            # Decorative symbols are not spoken; words and punctuation are preserved.
            spoken = re.sub(r'[^\w\s.,!?;:\'"()—–…-]', '', text)
            voice = styles.get(request.get('style'), 'af_bella')
            digest = hashlib.sha256((spoken+voice+'kokoro-v1-full-1.0').encode()).hexdigest()
            target = CACHE/(digest+'.wav'); start = time.monotonic()
            if not target.exists():
                samples, rate = model.create(spoken, voice=voice, speed=1.0, lang='en-us')
                pcm=(np.clip(samples,-1,1)*32767).astype('<i2').tobytes()
                with wave.open(str(target),'wb') as out:
                    out.setnchannels(1);out.setsampwidth(2);out.setframerate(rate);out.writeframes(pcm)
            send({'type':'audio','id':request['id'],'data':base64.b64encode(target.read_bytes()).decode(),'elapsedMs':round((time.monotonic()-start)*1000)})
        except Exception as error:
            print(repr(error),file=sys.stderr,flush=True)
            send({'type':'error','id':request.get('id'),'message':'Kokoro could not speak this line.'})

if __name__=='__main__':
    try:main()
    except Exception as error:
        print(repr(error),file=sys.stderr,flush=True)
        send({'type':'fatal','message':'Kokoro could not start. System speech is available as a fallback.'})
