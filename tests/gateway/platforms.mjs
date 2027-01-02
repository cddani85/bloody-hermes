// Fake endpoints of every platform but Telegram, all on one port, told apart by path prefix.
// `/ctl/...` is how the test makes messages arrive and reads what the gateway sent.
import crypto from 'node:crypto'; import http from 'node:http'; import {accept,body,parse} from './ws.mjs'; import * as apps from './apps.mjs'
const Q={},BZ=[];let bz=[],bzOn=false;let X=[]
const PORT=+(process.env.PORT||18450); let log=[],n=100,mm=[],sse=[],nt=[],mxq=[],mxw=[],since=0,fail=[]
const mxev=[],waq=[];let waw=[]
const srv=http.createServer(async(q,r)=>{const raw=await body(q);const J=(o,s=200,h={})=>{r.writeHead(s,{'content-type':'application/json',...h});r.end(JSON.stringify(o))}
 const u=new URL(q.url,'http://x'),p=u.pathname,auth=q.headers.authorization||''
 if(p==='/ctl/log')return J(log); if(p==='/ctl/clear'){log=[];return J({})}
 if(p==='/ctl/fail'){fail.push(JSON.parse(raw));return J({})}
 if(p==='/ctl/mm'){mm.forEach(c=>c.send(raw.toString()));return J({n:mm.length})}
 if(p==='/ctl/sse'){sse.forEach(x=>x.write('event:receive\ndata:'+raw.toString()+'\n\n'));return J({n:sse.length})}
 if(p==='/ctl/nt'){const at=+(u.searchParams.get('cut')||0),b=Buffer.concat([raw,Buffer.from('\n')]);for(const x of nt){if(at){x.write(b.subarray(0,at));await new Promise(r=>setTimeout(r,120));x.write(b.subarray(at))}else x.write(b)}return J({n:nt.length})}
 if(p==='/ctl/dropsse'){sse.forEach(x=>x.destroy());nt.forEach(x=>x.destroy());sse=[];nt=[];return J({})}
 if(p==='/ctl/mx'){mxev.push(JSON.parse(raw));mxw.splice(0).forEach(f=>f());return J({})}
 const a=parse(q,raw); const rec=()=>log.push({m:q.method,p,q:Object.fromEntries(u.searchParams),a,auth,h:q.headers})
 const f=fail.findIndex(x=>p.match(x.p)&&q.method==x.m);if(f>=0){const x=fail.splice(f,1)[0];return J(x.b,x.s,x.h||{})}
 if(apps.answer({q,r,p,u,a,raw,auth,J,rec,PORT}))return
 // the phone behind the WhatsApp bridge, for the stand-in of its library
 if(p==='/ctl/wa'){waq.push(JSON.parse(raw));waw.splice(0).forEach(f=>f());return J({})}
 if(p==='/ctl/wapull'){const give=()=>J(waq.splice(0));if(waq.length)return give();let t;const g=()=>{clearTimeout(t);waw=waw.filter(x=>x!==g);give()};t=setTimeout(g,5000);waw.push(g);return}
 if(p==='/ctl/bz'){const v=JSON.parse(raw);if(v.get)return J(BZ.filter(x=>x.ch===v.get));BZ.push(v);for(const c of bz)c.tell(v);return J({})} if(p==='/ctl/bzws'){bzOn=JSON.parse(raw).on;for(const c of bz)c.drop();bz=[];return J({})} if(p.startsWith('/bz/')){rec();return J({accepted:true,event_id:'bz'+(++n)})}
 if(p.startsWith('/wa/')||p.startsWith('/dv/')||p.startsWith('/ph/')){rec();return J({})}
 // a queue for each stand-in of a library: the check puts things in, the stand-in waits for them
 if(p.startsWith('/ctl/qpull/')){const k=p.slice(11),o=Q[k]??=[];const end=Date.now()+4000;const t=setInterval(()=>{if(o.length||Date.now()>end||r.destroyed){clearInterval(t);if(!r.destroyed)J(o.splice(0))}},15);return}
 if(p.startsWith('/ctl/q/')){(Q[p.slice(7)]??=[]).push(JSON.parse(raw));return J({})}
 // Microsoft's sign-in and Graph, for the summaries of meetings
 if(p.startsWith('/ms/')){rec();const k=p.slice(4)
  if(k==='identity')return J({access_token:'midtoken',expires_in:3600}); if(k==='token')return J({access_token:a.client_assertion?'certtoken':'gtoken',expires_in:3600}); if(k==='hook')return r.end('1')
  if(auth!=='Bearer gtoken')return J({error:{message:'no'}},401); const g=decodeURIComponent(k)
  if(g.endsWith('/transcripts'))return J({value:g.includes("/M2/")?[]:[{id:'T0',createdDateTime:'2026-01-01'},{id:'T1',createdDateTime:'2026-02-01'}]}); if(g.endsWith('/T9/content')||g.includes('/M2/transcripts'))return J({},404)
  if(g.includes('/transcripts/'))return r.end('WEBVTT\n\n00:00:00.000 --> 00:00:02.000\n<v Ann Lee>We ship it on Friday.</v>\n\n00:00:02.000 --> 00:00:03.000\n<v Bo>I test it.</v>\n')
  if(g.includes('/recordings/')){const w=Buffer.alloc(44+32000);w.write('RIFF',0);w.writeUInt32LE(36+32000,4);w.write('WAVEfmt ',8);w.writeUInt32LE(16,16);w.writeUInt16LE(1,20);w.writeUInt16LE(1,22);w.writeUInt32LE(16000,24);w.writeUInt32LE(32000,28);w.writeUInt16LE(2,32);w.writeUInt16LE(16,34);w.write('data',36);w.writeUInt32LE(32000,40);return r.end(w)}
  if(g.endsWith('/onlineMeetings'))return J({value:[{id:'M1'}]}); if(/onlineMeetings\/M\d$/.test(g))return J({id:'M',subject:g.endsWith('M1')?'Weekly <sync>':'Talk',startDateTime:'2026-02-01T10:00:00Z'})
  if(g==='v1.0/subscriptions'&&q.method==='GET')return J({value:[{id:'OLD',resource:'r',expirationDateTime:new Date(Date.now()+36e5).toISOString()},{id:'FAR',resource:'r',expirationDateTime:new Date(Date.now()+60*36e5).toISOString()}]})
  if(g.includes('/subscriptions'))return J({id:'NEW',expirationDateTime:a.expirationDateTime}); return J({id:'msg1',webUrl:'https://teams.example/1'},201)}
 // xAI's live voice: what comes in over the socket is logged, sound only as loud or not
 if(p==='/xai/v1/realtime/client_secrets'){rec();return auth==='Bearer xkey'?J({value:'eph-'+(++n)}):J({error:'no'},401)}
 if(p==='/ctl/xai'){for(const e of JSON.parse(raw))if(e==='drop'){X.forEach(c=>c.drop())}else X.forEach(c=>c.send(e));return J({n:X.length})}
 // a server of one's own that makes Telegram bots, and Photon's pages
 if(p.startsWith('/tgo/')){rec();if(q.method==='POST')return J({pairing_id:'pp/1',poll_token:'polltok',suggested_username:'ann_bot',deep_link:'https://t.me/newbot/mgr/ann_bot?name=x',expires_at:'2099-01-01T00:00:00Z'})
  if(auth!=='Bearer polltok'||p!=='/tgo/v1/telegram/pairings/pp%2F1')return J({},401);Q.tgo=(Q.tgo||0)+1;return J(Q.tgo<2?{status:'waiting'}:{status:'ready',token:'1:tok',bot_username:'ann_bot',owner_user_id:77})}
 if(p.startsWith('/pho/')){rec();const k=p.slice(4),w=Q.pho??={poll:0,users:[]}
  if(k==='/api/auth/device/code')return a.client_id==='cid'?J({device_code:'dev1',user_code:'ABCD-EFGH',verification_uri:'https://app.photon.codes/device',interval:1,expires_in:600}):J({error:'invalid_client'},400)
  if(k==='/api/auth/device/token'){w.poll++;return w.poll===1?J({error:'authorization_pending'},400):a.device_code==='dev1'?J({access_token:'wrongone',session:{access_token:'phtok'}}):J({error:'expired_token'},400)}
  if(k.startsWith('/api/')&&auth!=='Bearer phtok')return J({message:'no'},401);if(k.startsWith('/projects/')&&auth!=='Basic '+Buffer.from('proj1:newsec').toString('base64'))return J({error:'bad secret'},401)
  if(k==='/api/auth/get-session')return J({user:{id:1}});if(k.startsWith('/api/projects')&&k.endsWith('/regenerate-secret'))return J({projectSecret:'newsec'});if(k.startsWith('/api/projects'))return q.method==='POST'?J({succeed:true,data:{id:'proj1'}}):J({data:[{id:'px',name:'Other'}]})
  if(q.method==='POST'){w.users.push({phoneNumber:a.phoneNumber,assignedPhoneNumber:'+1999',meta:{}});return J({user:{}})};w.seen=(w.seen||0)+1;if(w.seen>3&&w.users[0])w.users[0].meta={opt_in:{at:1}};return J({data:{users:w.users}})}
 // signal-cli
 if(p==='/signal/api/v1/events'){r.writeHead(200,{'content-type':'text/event-stream'});r.write(':\n\n');sse.push(r);q.on('close',()=>{sse=sse.filter(x=>x!==r)});return}
 if(p==='/signal/api/v1/rpc'){const ts=Date.now()*10+(++n%10);log.push({k:a.method,a:a.params,ts});
  // signal-cli tells every linked device what the account sent, its own program too
  if(a.method==='send'&&(a.params.recipient||[])[0]===a.params.account)sse.forEach(x=>x.write('event:receive\ndata:'+JSON.stringify({envelope:{sourceNumber:a.params.account,timestamp:ts,syncMessage:{sentMessage:{destinationNumber:a.params.account,timestamp:ts,message:a.params.message}}}})+'\n\n'))
  return J({jsonrpc:'2.0',id:a.id,result:a.method==='send'?{timestamp:ts}:a.method==='getAttachment'?{data:Buffer.from('signal file').toString('base64')}:{}})}
 // ntfy
 if(p.startsWith('/ntfy/')&&p.endsWith('/json')){log.push({nt:p,auth});r.writeHead(200,{'content-type':'application/x-ndjson'});r.write('{"event":"open"}\n');nt.push(r);return}
 if(p.startsWith('/ntfy')){log.push({m:q.method,p,a:raw.toString(),h:q.headers});return J({id:'n'+(++n)})}
 // mattermost
 if(p.startsWith('/mm/api/v4/')){ if(auth!=='Bearer mtok')return J({message:'no'},401); rec(); const k=p.slice(11)
  if(k==='users/me')return J({id:'m'.repeat(26),username:'hermes'}); if(k==='posts')return J({id:'p'+(++n)},201); if(k==='files')return J({file_infos:[{id:'f'.repeat(26)}]},201)
  if(k.endsWith('/info'))return J({name:'m.txt',mime_type:'text/plain'}); if(k.startsWith('files/'))return r.end('mm file'); return J({})}
 // matrix
 if(p.startsWith('/mx/_matrix/')){const k=decodeURIComponent(p.slice(12)); if(k.endsWith('/login')){rec();return J({access_token:'mxtok',user_id:'@bot:hs'})}
  if(auth!=='Bearer mxtok')return J({errcode:'M_UNKNOWN_TOKEN'},401); if(!k.includes('/sync'))rec()
  if(k.endsWith('whoami'))return J({user_id:'@bot:hs',device_id:'DEV'}); if(k.endsWith('m.room.encryption'))return k.includes('!enc:')?J({algorithm:'m.megolm.v1.aes-sha2'}):J({errcode:'M_NOT_FOUND'},404); if(k.includes('keys/'))return J({device_keys:{}})
  if(k.includes('/event/'))return J({type:'m.room.message',content:{msgtype:'m.text',body:'the earlier words'}})
  if(k.includes('/sync')){const s=+(u.searchParams.get('since')||-1);const give=()=>{const from=s<0?mxev.length:s;const join={},invite={},to=[];for(const e of mxev.slice(from)){if(e.to_device)to.push(e.to_device);else if(e.invite)invite[e.room]={invite_state:{events:[{type:'m.room.member',state_key:'@bot:hs',sender:e.sender,content:{membership:'invite'}}]}};else (join[e.room]??={timeline:{events:[]}}).timeline.events.push(e)}J({next_batch:String(mxev.length),rooms:{join,invite},to_device:{events:to}})}; if(s<0||mxev.length>s)return give(); const t=setTimeout(()=>{mxw=mxw.filter(x=>x!==g);give()},5000);const g=()=>{clearTimeout(t);give()};mxw.push(g);return}
  if(k.endsWith('joined_members'))return J({joined:k.includes('!dm:')?{'@bot:hs':{display_name:'Hermes'},'@ann:hs':{display_name:'Ann'}}:{'@bot:hs':{display_name:'Hermes'},'@ann:hs':{display_name:'Ann'},'@b:hs':{}}})
  if(k.endsWith('m.room.name'))return J({name:'The Room'}); if(k.includes('media/v3/upload'))return J({content_uri:'mxc://hs/abc'}); if(k.includes('/media/download/'))return r.end(k.endsWith('sealed')?Buffer.from('opened file').toString('base64'):'matrix file'); return J({event_id:'$e'+(++n)})}
 // whatsapp cloud
 if(p.startsWith('/graph/')){if(auth!=='Bearer wtok')return J({error:{message:'bad token',code:190}},401);rec();if(p.endsWith('/media'))return J({id:'MED1'});if(p.endsWith('/messages'))return J({messages:[{id:'wamid.'+(++n)}]});if(p.endsWith('/MEDIN'))return J({url:`http://127.0.0.1:${PORT}/graph/dl`,mime_type:'text/plain'});if(p.endsWith('/dl'))return r.end('wa file');return J({})}
 // line
 if(p.startsWith('/line/')){if(auth!==(q.headers.authorization==='Bearer pltok'?'Bearer pltok':'Bearer ltok'))return J({message:'no'},401);rec();if(p.includes('/content'))return r.end('line file');if(p.endsWith('/bot/info'))return J({userId:'UBOT',displayName:'Hermes'});if(p.includes('/profile'))return J({displayName:'Ann'});return J({sentMessages:[{id:'L'+(++n)}]})}
 // google
 if(p==='/goog/token'){rec();return J(a.grant_type==='authorization_code'?{access_token:'x',refresh_token:'rtok'}:a.grant_type==='refresh_token'?{access_token:'utok',expires_in:3600}:{access_token:'gtok',expires_in:3600})}
 if(p==='/goog/certs')return r.end(process.env.CERTS||'{}')
 if(p.startsWith('/gchat/')){if(auth!=='Bearer gtok'&&auth!=='Bearer utok')return J({error:{message:'no'}},401);rec();if(p.startsWith('/gchat/upload/'))return auth==='Bearer utok'?J({attachmentDataRef:{resourceName:'up1'}}):J({error:{message:'service accounts cannot upload'}},403);return J({name:p.slice(10)+'/M'+(++n),acknowledgeable:1})}
 if(p.startsWith('/pubsub/')){rec();if(p.endsWith(':pull')){const m=mxq.splice(0);if(m.length)return J({receivedMessages:m});await new Promise(r=>setTimeout(r,500));return J({})}return J({})}
 if(p==='/ctl/pub'){mxq.push({ackId:'a'+(++n),message:{data:Buffer.from(raw).toString('base64')}});return J({})}
 // teams
 if(p==='/teams/token'){rec();return J({access_token:'ttok',expires_in:3600})}
 if(p.startsWith('/teams/')){if(!/^Bearer (t|cert|mid)tok/.test(auth))return J({},401);rec();return J({id:'T'+(++n)})}
 // bluebubbles
 if(p.startsWith('/bb/')){if(u.searchParams.get('password')!=='bpw'&&u.searchParams.get('guid')!=='bpw')return J({status:401},401);rec();if(p.includes('/attachment/')&&p.endsWith('/download'))return r.end('bb file');if(p.endsWith('/webhook')&&q.method==='GET')return J({status:200,data:[]});return J({status:200,data:{guid:'B'+(++n)}})}
 rec();J({},404)})
// Buzz's relay: it asks who is there, checks the signed event, and sends what is subscribed to.
const sha=x=>crypto.createHash('sha256').update(x).digest('hex')
function relay(q,s){if(!bzOn)return s.destroy();let me='';const subs={},tell=v=>{for(const[i,f]of Object.entries(subs))if(f.kinds.includes(v.kind)&&(f['#h']?f['#h'].includes(v.ch):f['#p'].includes(v.to)))c.send(['EVENT',i,v])}
 const c=accept(q,s,{text:t=>{const m=JSON.parse(t);log.push({bzws:m});if(m[0]==='AUTH'){const e=m[1],ok=sha(JSON.stringify([0,e.pubkey,e.created_at,e.kind,e.tags,e.content]))===e.id&&e.sig.length===128&&e.tags[0][1].startsWith('ws://127.0.0.1:')&&e.tags[1][1]==='chal"1';me=ok?e.pubkey:'';return c.send(['OK',e.id,ok,ok?'':'auth-required: no'])}
  if(!me)return c.close(1008);if(m[0]==='REQ'){if(m[2]['#h']?.[0]==='C2')return c.send(['CLOSED',m[1],'restricted: not a channel member']);subs[m[1]]=m[2];for(const v of BZ)if(m[2]['#h']?.includes(v.ch)&&v.created_at>=(m[2].since||0))c.send(['EVENT',m[1],v])}},close:()=>{bz=bz.filter(x=>x!==c)}});c.tell=tell;bz.push(c);c.send(['AUTH','chal"1'])}
srv.on('upgrade',(q,s)=>{if(q.url==='/')return relay(q,s);if(q.url.startsWith('/xai/')){log.push({xai:{open:q.url,as:q.headers['sec-websocket-protocol']}});const c=accept(q,s,{text:t=>{const m=JSON.parse(t);if(m.type==='input_audio_buffer.append'){const b=Buffer.from(m.audio,'base64');if(b.some(x=>x))log.push({xai:{loud:b.length}});return}log.push({xai:m});if(m.type==='session.update')c.send({type:'session.updated'});if(m.type==='response.create'||m.item?.type==='force_message'){const id='r'+(++n);c.send({type:'response.created',response:{id}});c.send({type:'response.done',response:{id,status:'completed'}})}},close:()=>{X=X.filter(x=>x!==c)}});X.push(c);return}
 if(apps.upgrade(q,s,PORT))return;const c=accept(q,s,{text:t=>{const m=JSON.parse(t);log.push({ws:m});if(m.action==='authentication_challenge'){c.send({status:m.data.token==='mtok'?'OK':'FAIL',seq_reply:m.seq});c.send({event:'hello'})}},close:()=>{mm=mm.filter(x=>x!==c)}});mm.push(c)})
srv.listen(PORT,'127.0.0.1')
