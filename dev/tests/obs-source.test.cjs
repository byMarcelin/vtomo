const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),zlib=require('node:zlib');
const {ObsSource}=require('../../app/main/obs-source.cjs');
function png(){
  function chunk(type,data){const label=Buffer.from(type),size=Buffer.alloc(4),crc=Buffer.alloc(4);size.writeUInt32BE(data.length);let value=0xffffffff;for(const byte of Buffer.concat([label,data])){value^=byte;for(let i=0;i<8;i++)value=(value>>>1)^((value&1)?0xedb88320:0);}crc.writeUInt32BE((value^0xffffffff)>>>0);return Buffer.concat([size,label,data,crc]);}
  const header=Buffer.alloc(13);header.writeUInt32BE(2,0);header.writeUInt32BE(1,4);header[8]=8;header[9]=6;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',zlib.deflateSync(Buffer.from([0,0,0,0,0,255,0,0,255]))),chunk('IEND',Buffer.alloc(0))]);
}
test('OBS is loopback-only, token-protected, and exports PNG frames on demand',async t=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'vtomo-obs-')),demands=[],source=new ObsSource({directory,onDemand:data=>demands.push(data)});let stream;
  t.after(async()=>{if(stream)await stream.body.cancel();await source.stop();fs.rmSync(directory,{recursive:true,force:true});});
  const info=await source.start(0),base=new URL(info.url).origin;
  assert.equal(source.server.address().address,'127.0.0.1');assert.equal(source.publish(png()),false);
  assert.equal((await fetch(base+'/frame/wrong-token')).status,404);assert.equal((await fetch(base+'/.local/settings.json')).status,404);
  const page=await fetch(info.url);assert.match(page.headers.get('content-security-policy'),/default-src 'none'/);assert.match(await page.text(),/background:transparent/);
  stream=await fetch(base+'/events/'+source.token);assert.equal(source.info().clients,1);assert.equal(demands.at(-1).active,true);
  assert.equal(source.publish(Buffer.alloc(40)),false);const image=png();assert.equal(source.publish(image),true);
  const frame=await fetch(base+'/frame/'+source.token);assert.equal(frame.headers.get('content-type'),'image/png');assert.deepEqual(Buffer.from(await frame.arrayBuffer()),image);assert.equal(source.info().width,2);assert.equal(source.info().height,1);
});
test('OBS link token survives restart, stops encoding with no viewers, and handles an occupied port',async t=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'vtomo-obs-')),demands=[],first=new ObsSource({directory,onDemand:data=>demands.push(data)}),second=new ObsSource({directory});
  t.after(async()=>{await first.stop();await second.stop();fs.rmSync(directory,{recursive:true,force:true});});
  await first.start(0);await second.start(first.port);assert.notEqual(first.port,second.port);assert.equal(first.token,second.token);
  const controller=new AbortController(),connection=await fetch(new URL(first.info().url).origin+'/events/'+first.token,{signal:controller.signal});
  await connection.body.cancel();controller.abort();
  for(let i=0;i<30&&first.clients.size;i++)await new Promise(resolve=>setTimeout(resolve,20));
  assert.equal(first.clients.size,0);assert.equal(demands.at(-1).active,false);assert.equal(first.publish(png()),false);
});
