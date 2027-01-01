// Scripted OpenAI-compatible model. Zero think time by default, so wall time = agent overhead.
import http from 'node:http'; import fs from 'node:fs'
const PORT=+(process.env.PORT||8999), LOG=process.env.LOG, THINK=+(process.env.THINK||0), TOKENS=+(process.env.TOKENS||20)
const scen=JSON.parse(fs.readFileSync(new URL('./scenarios.json',import.meta.url)))
let n=0, stats=[]
const text=c=>typeof c==='string'?c:Array.isArray(c)?c.map(x=>x.text||'').join(''):''
function pick(ms){ let ui=-1,name=null
  for(let i=ms.length-1;i>=0;i--) if(ms[i].role==='user'){const m=/\[scn:([\w-]+)\]/.exec(text(ms[i].content)); if(m){ui=i;name=m[1];break}}
  const steps=ui<0?0:ms.slice(ui+1).filter(m=>m.role==='assistant').length
  return {name,step:steps} }
http.createServer((q,r)=>{
  if(q.url==='/stats'){r.end(JSON.stringify(stats));return}
  if(q.url==='/reset'){stats=[];r.end('ok');return}
  if(q.method==='GET'){r.setHeader('content-type','application/json');r.end(JSON.stringify({object:'list',data:[{id:'mock-model',object:'model',context_length:200000}]}));return}
  const b=[];q.on('data',d=>b.push(d));q.on('end',()=>{
    const t0=process.hrtime.bigint(); const raw=Buffer.concat(b); let j; try{j=JSON.parse(raw)}catch(e){r.statusCode=400;r.end('{"error":{"message":"bad json"}}');return}
    const {name,step}=pick(j.messages||[]); const id='c'+(++n)
    if(LOG) fs.appendFileSync(LOG,JSON.stringify({t:Date.now(),url:q.url,name,step,headers:q.headers,body:j})+'\n')
    stats.push({t:Number(t0)/1e6,bytes:raw.length,name,step,tools:(j.tools||[]).length})
    const sc=scen[name]; const calls=sc&&j.tools?.length?sc.steps[step]:null
    const final=sc?(sc.final||'done').padEnd(0):'title'
    const u={prompt_tokens:raw.length>>2,completion_tokens:TOKENS,total_tokens:(raw.length>>2)+TOKENS}
    const tc=calls&&calls.map((c,i)=>({index:i,id:`call_${id}_${i}`,type:'function',function:{name:c[0],arguments:JSON.stringify(c[1])}}))
    setTimeout(()=>{
      if(j.stream){ r.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-cache'})
        const ev=(d,f=null)=>r.write('data: '+JSON.stringify({id,object:'chat.completion.chunk',created:1,model:'mock-model',choices:[{index:0,delta:d,finish_reason:f}]})+'\n\n')
        ev({role:'assistant',content:''})
        if(tc){ev({tool_calls:tc});ev({},'tool_calls')} else { const w=final.split(/(?<= )/); const reps=sc?.repeat||1; for(let k=0;k<reps;k++) for(const x of w) ev({content:x}); ev({},'stop')}
        r.write('data: '+JSON.stringify({id,object:'chat.completion.chunk',created:1,model:'mock-model',choices:[],usage:u})+'\n\n'); r.end('data: [DONE]\n\n')
      } else { r.setHeader('content-type','application/json'); r.end(JSON.stringify({id,object:'chat.completion',created:1,model:'mock-model',choices:[{index:0,message:{role:'assistant',content:tc?null:final,...(tc?{tool_calls:tc.map(({index,...x})=>x)}:{})},finish_reason:tc?'tool_calls':'stop'}],usage:u}))}
    },THINK)
  })
}).listen(PORT,'127.0.0.1',()=>console.log('up'))
