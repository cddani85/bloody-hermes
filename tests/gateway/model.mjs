// A model whose answer depends on the last thing the person said: "run CMD", "file PATH", "slow", ...
import http from 'node:http'
const PORT=+(process.env.PORT||18400); const reqs=[]
const T=c=>typeof c==='string'?c:Array.isArray(c)?c.map(x=>x.text||'').join(''):''
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
http.createServer((q,r)=>{
  if(q.url==='/log'){r.end(JSON.stringify(reqs));return}
  if(q.method==='GET'){r.setHeader('content-type','application/json');r.end('{"data":[{"id":"m"}]}');return}
  const b=[];q.on('data',d=>b.push(d));q.on('end',async()=>{
    const j=JSON.parse(Buffer.concat(b)); reqs.push(j); j._path=q.url; j._auth=q.headers.authorization
    const ms=j.messages; let ui=ms.length-1; while(ui>=0&&ms[ui].role!=='user')ui--
    let text=T(ms[ui]?.content); const bare=text.replace(/^\[.*?\]\s*/s,'')
    const res=ms.slice(ui+1).filter(m=>m.role==='tool').map(m=>T(m.content))
    const ut=ms.filter(m=>m.role==='user').map(m=>T(m.content))
    const all=ut.join('\n')
    const call=(n,a)=>({tool:[n,a]})
    const card=(ms.find(m=>m.role==='user'&&/work kanban task (\S+)/.test(T(m.content)))&&1)
    const pick=()=>{ if(card){ if(all.includes('blue one')||reqs.filter(x=>x.model===j.model).length>12) return ms.some(m=>m.role==='tool'&&T(m.content).includes('"ok":true'))?{t:'bye'}:call('kanban_complete',{summary:'done, '+(all.includes('blue one')?'blue':'no comment')}); return call('terminal',{command:`sleep 1; echo ${reqs.length}`}) }
      const m=(text.match(/(?:^|\n|\] )(run|long|slow|file|ask|two|fail|silent|call) ?(.*)$/s)||[])
      if(text.includes('OUT-OF-BAND')) return {t:'steered: '+text.split('\n')[1]}
      if(text.startsWith('TRANSCRIPT')) return {t:'SUMMARY of talk'}
      if(m[1]==='run') return res.length?{t:'result: '+res[res.length-1].slice(0,300)}:{pre:'Let me run that.',...call('terminal',{command:m[2]})}
      if(m[1]==='call') {const [,n,a]=m[2].match(/^(\w+) ?(.*)$/s); return res.length?{t:'got: '+res[res.length-1].slice(0,900)}:call(n,JSON.parse(a||'{}'))}
      if(m[1]==='two') return res.length<2?call('terminal',{command:`sleep 1; echo step${res.length+1}`}):{t:'both done'}
      if(m[1]==='ask') return res.length?{t:'you chose: '+res[0].slice(0,300)}:call('clarify',{question:'Which one?',choices:['Red','Blue']})
      if(m[1]==='long') return {t:Array.from({length:+(m[2]||200)},(_,i)=>`Line **${i}** of a long answer.`).join('\n')}
      if(m[1]==='slow') return {t:Array.from({length:30},(_,i)=>`word${i}`).join(' '),d:100}
      if(m[1]==='file') return {t:`Here it is.\nMEDIA:${m[2]}`}
      if(m[1]==='silent') return {t:'[SILENT]'}
      if(m[1]==='fail') return {err:+(m[2]||401)}
      return {t:`echo ${ut.length}: ${text}`} }
    const p=pick(); if(p.err){r.statusCode=p.err;r.end('{"error":{"message":"secret-detail boom"}}');return}
    r.writeHead(200,{'content-type':'text/event-stream'}); const id='c'+reqs.length
    const ev=(d,f=null)=>r.write('data: '+JSON.stringify({id,object:'chat.completion.chunk',choices:[{index:0,delta:d,finish_reason:f}]})+'\n\n')
    const say=async t=>{for(const w of t.split(/(?<= )/)){ev({content:w}); if(p.d)await sleep(p.d)}}
    if(p.pre)await say(p.pre)
    if(p.tool){ev({tool_calls:[{index:0,id:'call_'+id,type:'function',function:{name:p.tool[0],arguments:JSON.stringify(p.tool[1])}}]});ev({},'tool_calls')} else {await say(p.t);ev({},'stop')}
    r.write('data: '+JSON.stringify({id,choices:[],usage:{prompt_tokens:1234,completion_tokens:20}})+'\n\n');r.end('data: [DONE]\n\n')
  })
}).listen(PORT,'127.0.0.1')
