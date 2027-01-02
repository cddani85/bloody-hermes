// A small Telegram Bot API. `/ctl/...` is how the test makes updates arrive and reads what was sent.
import http from 'node:http'
const PORT=+(process.env.PORT||18410), TOKEN=process.env.TOKEN||'1:tok'; let ups=[],uid=100,mid=1000,log=[],waiters=[],files={},fail=[], about='my own words'
const wake=()=>{waiters.splice(0).forEach(f=>f())}
http.createServer((q,r)=>{const b=[];q.on('data',d=>b.push(d));q.on('end',()=>{const raw=Buffer.concat(b); const J=(o,s=200)=>{r.statusCode=s;r.setHeader('content-type','application/json');r.end(JSON.stringify(o))}
  const u=new URL(q.url,'http://x')
  if(u.pathname==='/ctl/up'){const m=JSON.parse(raw); ups.push({update_id:++uid,...m}); wake(); return J({ok:1,uid})}
  if(u.pathname==='/ctl/log')return J(log)
  if(u.pathname==='/ctl/about')return J(about)
  if(u.pathname==='/ctl/clear'){log=[];return J({})}
  if(u.pathname==='/ctl/fail'){fail.push(JSON.parse(raw));return J({})}
  if(u.pathname==='/ctl/file'){files[u.searchParams.get('id')]=raw;return J({})}
  let m=u.pathname.match(/^\/file\/bot(.+?)\/(.+)$/); if(m){if(m[1]!==TOKEN)return J({},404);const f=files[m[2].split('/').pop().split('.')[0]];r.end(f);return}
  m=u.pathname.match(/^\/bot(.+?)\/(\w+)$/); if(!m||m[1]!==TOKEN)return J({ok:false,error_code:401,description:'Unauthorized'},401)
  const k=m[2]; let a={}; const ct=q.headers['content-type']||''
  if(ct.startsWith('application/json'))a=JSON.parse(raw); else if(ct.startsWith('multipart')){const s=raw.toString('latin1'); for(const x of s.matchAll(/name="([^"]+)"(?:; filename="([^"]+)")?[^]*?\r\n\r\n([^]*?)\r\n--/g))a[x[1]]=x[2]?{file:x[2],size:x[3].length}:x[3]}
  if(k!=='getUpdates')log.push({t:Date.now(),k,a})
  const f=fail.findIndex(x=>x.k===k); if(f>=0){const x=fail.splice(f,1)[0];return J({ok:false,error_code:x.s,description:x.d,parameters:x.p},x.s)}
  if(k==='getMe')return J({ok:true,result:{id:1,is_bot:true,username:'My_Bot',has_topics_enabled:true,allows_users_to_create_topics:true}})
  if(k==='getUpdates'){ const give=()=>J({ok:true,result:ups.filter(x=>x.update_id>=a.offset)}); ups=ups.filter(x=>x.update_id>=a.offset)
    if(ups.length||!a.timeout)return give(); const t=setTimeout(()=>{waiters=waiters.filter(w=>w!==g);give()},a.timeout*1000); const g=()=>{clearTimeout(t);give()}; waiters.push(g); return }
  if(k==='getFile'&&a.file_id.startsWith('path:'))return J({ok:true,result:{file_path:a.file_id.slice(5)}})
  if(k==='getMyShortDescription')return J({ok:true,result:{short_description:about}})
  if(k==='setMyShortDescription'){about=a.short_description;return J({ok:true,result:true})}
  if(k.endsWith('Draft'))return J({ok:true,result:true})
  if(k==='getFile')return J({ok:true,result:{file_path:`photos/${a.file_id}.${a.file_id.startsWith('img')?'jpg':/^v\d/.test(a.file_id)?'oga':'txt'}`}})
  if(k==='sendMessage'&&[...(a.text||'').replace(/<[^>]+>/g,'')].length>4096+200)return J({ok:false,error_code:400,description:'Bad Request: message is too long'},400)
  if(k==='createForumTopic')return String(a.chat_id).startsWith('-100')?J({ok:true,result:{message_thread_id:77,name:a.name}}):J({ok:false,error_code:400,description:'Bad Request: not a forum'},400)
  if(k.startsWith('send')&&k!=='sendChatAction')return J({ok:true,result:{message_id:++mid}})
  J({ok:true,result:true})
})}).listen(PORT,'127.0.0.1')
