"""Fetch the official Electron runtime with visible aggregate progress and checksum verification."""
import concurrent.futures, hashlib, json, os, subprocess, threading, time
from pathlib import Path
ROOT=Path(__file__).resolve().parent.parent
VERSION='45.0.0'
NAME=f'electron-v{VERSION}-win32-x64.zip'
URL=f'https://github.com/electron/electron/releases/download/v{VERSION}/{NAME}'
DIR=ROOT/'.cache'/'desktop-runtime';DIR.mkdir(parents=True,exist_ok=True)
def main():
    import requests
    response=requests.head(URL,allow_redirects=True,timeout=40);response.raise_for_status();size=int(response.headers['Content-Length'])
    checksum=json.loads((ROOT/'node_modules'/'electron'/'checksums.json').read_text())[NAME]
    lock=threading.Lock();progress={};done=False
    def download(part):
        index,start,end=part;target=DIR/f'part-{index:02d}';have=target.stat().st_size if target.exists() else 0
        if have>end-start+1:target.unlink();have=0
        with lock:progress[index]=have
        if have==end-start+1:return target
        with requests.get(URL,headers={'Range':f'bytes={start+have}-{end}','Accept-Encoding':'identity'},stream=True,timeout=(30,90)) as result:
            result.raise_for_status()
            if result.status_code!=206:raise RuntimeError('The release server did not support a ranged download.')
            with target.open('ab') as output:
                for chunk in result.iter_content(256*1024):
                    output.write(chunk)
                    with lock:progress[index]+=len(chunk)
        if target.stat().st_size!=end-start+1:raise RuntimeError('Incomplete runtime part; rerun to resume.')
        return target
    def display():
        while not done:
            with lock:downloaded=sum(progress.values())
            print(f'Desktop runtime: {downloaded/1024**2:.1f} / {size/1024**2:.1f} MB ({downloaded/size*100:.1f}%)',flush=True);time.sleep(8)
    thread=threading.Thread(target=display,daemon=True);thread.start()
    count=8;step=(size+count-1)//count
    with concurrent.futures.ThreadPoolExecutor(max_workers=count) as pool:parts=list(pool.map(download,[(i,i*step,min(size-1,(i+1)*step-1)) for i in range(count)]))
    done=True;target=DIR/NAME;digest=hashlib.sha256()
    with target.open('wb') as output:
        for part in parts:
            with part.open('rb') as source:
                for chunk in iter(lambda:source.read(1024*1024),b''):output.write(chunk);digest.update(chunk)
    if digest.hexdigest()!=checksum:raise RuntimeError('The Electron runtime checksum did not match its official manifest.')
    import zipfile
    with zipfile.ZipFile(target) as archive:archive.extractall(ROOT/'node_modules'/'electron'/'dist')
    (ROOT/'node_modules'/'electron'/'path.txt').write_text('electron.exe',encoding='utf-8')
    print('Desktop runtime installed and verified.',flush=True)
if __name__=='__main__':main()
