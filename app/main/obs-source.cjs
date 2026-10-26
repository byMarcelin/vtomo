const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
class ObsSource {
  constructor({directory,onDemand=()=>{},onChange=()=>{}}){
    Object.assign(this,{directory,onDemand,onChange});this.clients=new Set();this.frame=null;this.id=0;this.width=1920;this.height=1080;this.fps=24;
    fs.mkdirSync(directory,{recursive:true});const file=path.join(directory,'obs-token');let token='';try{token=fs.readFileSync(file,'utf8').trim();}catch{}
    this.token=/^[a-f0-9]{48}$/.test(token)?token:crypto.randomBytes(24).toString('hex');if(this.token!==token)fs.writeFileSync(file,this.token);
  }
  info(){return {enabled:!!this.server,listening:!!this.server?.listening,url:this.server?.listening?`http://127.0.0.1:${this.port}/source/${this.token}`:'',width:this.width,height:this.height,fps:this.fps,clients:this.clients.size,frames:this.id};}
  async start(port=39395){
    if(this.server)return this.info();this.port=port;
    this.server=http.createServer((request,response)=>this.request(request,response));this.server.on('clientError',(_error,socket)=>socket.destroy());
    const listen=p=>new Promise((resolve,reject)=>{const fail=error=>{this.server.removeListener('listening',ready);reject(error);};const ready=()=>{this.server.removeListener('error',fail);resolve();};this.server.once('error',fail);this.server.once('listening',ready);this.server.listen(p,'127.0.0.1');});
    try{try{await listen(port);}catch(error){if(error.code!=='EADDRINUSE')throw error;await listen(0);}this.port=this.server.address().port;this.onChange(this.info());return this.info();}
    catch(error){this.server.close();this.server=null;throw error;}
  }
  request(request,response){
    const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cross-Origin-Resource-Policy':'same-origin'};
    const reply=(status,type,body)=>{response.writeHead(status,{...headers,'Content-Type':type});response.end(body);};
    if(request.method!=='GET'||request.headers.host!==`127.0.0.1:${this.port}`){reply(404,'text/plain','Not found');return;}
    const pathname=new URL(request.url,'http://127.0.0.1').pathname,token=this.token;
    if(pathname===`/source/${token}`){
      response.writeHead(200,{...headers,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'unsafe-inline'; img-src 'self' blob:; frame-ancestors 'none'"});
      response.end(`<!doctype html><html><head><meta charset="utf-8"><title>Vtomo · OBS</title><style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:transparent}canvas{display:block;width:100%;height:100%;object-fit:contain}</style></head><body><canvas></canvas><script src="/client/${token}.js"></script></body></html>`);return;
    }
    if(pathname===`/client/${token}.js`){reply(200,'text/javascript; charset=utf-8',fs.readFileSync(path.join(__dirname,'../obs/client.js')));return;}
    if(pathname===`/frame/${token}`){response.writeHead(this.frame?200:204,{...headers,'Content-Type':'image/png','X-Vtomo-Frame':String(this.id)});response.end(this.frame||undefined);return;}
    if(pathname===`/events/${token}`){
      if(this.clients.size>=8){reply(429,'text/plain','Too many browser sources');return;}
      response.on('error',()=>response.destroy());response.writeHead(200,{...headers,'Content-Type':'text/event-stream','Connection':'keep-alive'});response.write('retry: 1500\n\n');this.clients.add(response);
      response.write(`data: ${JSON.stringify({id:this.id,width:this.width,height:this.height})}\n\n`);
      if(this.clients.size===1)this.onDemand({active:true,fps:this.fps});this.onChange(this.info());
      const heartbeat=setInterval(()=>response.write(': keepalive\n\n'),15000);heartbeat.unref?.();
      request.on('close',()=>{clearInterval(heartbeat);if(!this.clients.delete(response))return;if(!this.clients.size){this.frame=null;this.onDemand({active:false,fps:this.fps});}this.onChange(this.info());});return;
    }
    reply(404,'text/plain','Not found');
  }
  publish(data){
    if(!this.server||!this.clients.size)return false;const bytes=Buffer.from(data);
    if(bytes.length<33||bytes.length>8*1024**2||!bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||bytes.toString('ascii',12,16)!=='IHDR')return false;
    const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20);if(!width||!height||width>8192||height>8192)return false;
    this.width=width;this.height=height;this.frame=bytes;this.id++;
    const event=`data: ${JSON.stringify({id:this.id,width,height})}\n\n`;for(const client of this.clients)if(!client.destroyed&&!client.writableEnded&&client.writableLength<65536)client.write(event);return true;
  }
  async stop(){
    if(!this.server)return;for(const client of this.clients)client.end();this.clients.clear();this.frame=null;this.onDemand({active:false,fps:this.fps});const server=this.server;this.server=null;const closed=new Promise(resolve=>server.close(resolve));server.closeAllConnections?.();await closed;this.onChange(this.info());
  }
}
module.exports={ObsSource};
