import crypto from 'node:crypto'
// A tiny WebSocket server side: accept(req, socket, {text, close}) -> {send, close, drop}
export function accept(q,s,h){
  const k=crypto.createHash('sha1').update(q.headers['sec-websocket-key']+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')
  s.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+k+'\r\n'+(q.headers['sec-websocket-protocol']?'Sec-WebSocket-Protocol: '+q.headers['sec-websocket-protocol']+'\r\n':'')+'\r\n')
  let b=Buffer.alloc(0)
  const frame=(op,d)=>{const n=d.length; const hd=n<126?Buffer.from([0x80|op,n]):n<65536?Buffer.from([0x80|op,126,n>>8,n&255]):(()=>{const x=Buffer.alloc(10);x[0]=0x80|op;x[1]=127;x.writeBigUInt64BE(BigInt(n),2);return x})(); try{s.write(Buffer.concat([hd,d]))}catch{}}
  s.on('data',d=>{b=Buffer.concat([b,d]);for(;;){if(b.length<2)return;let n=b[1]&127,o=2;if(n==126){n=b.readUInt16BE(2);o=4}else if(n==127){n=Number(b.readBigUInt64BE(2));o=10}const m=b.subarray(o,o+4);o+=4;if(b.length<o+n)return;const p=Buffer.from(b.subarray(o,o+n));for(let i=0;i<n;i++)p[i]^=m[i&3];const op=b[0]&15;b=b.subarray(o+n);if(op==1)h.text(p.toString());else if(op==9)frame(10,p);else if(op==8){h.close?.(p.length>1?p.readUInt16BE(0):0);frame(8,p);s.end()}}})
  s.on('error',()=>{}); s.on('close',()=>h.close?.(0))
  return {send:o=>frame(1,Buffer.from(typeof o=='string'?o:JSON.stringify(o))),close:c=>{const x=Buffer.alloc(2);x.writeUInt16BE(c);frame(8,x);s.end()},drop:()=>s.destroy()}
}
export const body=q=>new Promise(r=>{const b=[];q.on('data',d=>b.push(d));q.on('end',()=>r(Buffer.concat(b)))})
export const parse=(q,raw)=>{const ct=q.headers['content-type']||''; if(ct.includes('json'))return raw.length?JSON.parse(raw):{}; if(ct.startsWith('multipart')){const a={},s=raw.toString('latin1');for(const x of s.matchAll(/name="([^"]+)"(?:; filename="([^"]+)")?[^]*?\r\n\r\n([^]*?)\r\n--/g))a[x[1]]=x[2]?{file:x[2],size:x[3].length}:Buffer.from(x[3],'latin1').toString();return a} if(ct.includes('urlencoded'))return Object.fromEntries(new URLSearchParams(raw.toString())); return raw.toString()}
