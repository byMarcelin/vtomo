const test=require('node:test'),assert=require('node:assert/strict');
const {WavStream,wavHeader,floatPcm}=require('../../app/voice/pocket_native.cjs');
test('bundled voice streams PCM even when WAV headers and samples cross chunk boundaries',()=>{
  const pcm=Buffer.alloc(8);[-32768,-1024,1024,32767].forEach((sample,i)=>pcm.writeInt16LE(sample,i*2));const wav=Buffer.concat([wavHeader(pcm.length,24000),pcm]),parser=new WavStream(),pieces=[];
  for(let at=0;at<wav.length;at+=3){const piece=parser.push(wav.subarray(at,at+3));if(piece)pieces.push(piece);}assert.equal(parser.rate,24000);assert.deepEqual(Buffer.concat(pieces),pcm);assert.equal(parser.buffer.length,0);const floats=floatPcm(pcm);assert.equal(floats.readFloatLE(0),-1);assert.ok(floats.readFloatLE(12)>.99);
});
test('bundled voice rejects unexpected audio instead of playing corrupt data',()=>{
  assert.throws(()=>new WavStream().push(Buffer.alloc(64)),/invalid WAV/);const header=wavHeader(8,24000);header.writeUInt16LE(2,22);assert.throws(()=>new WavStream().push(header),/mono PCM16/);
});
