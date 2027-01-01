"""bench.py AGENT SCENARIO N [PORT]  ->  one JSON line. AGENT: hermes | hermes-cold | blood"""
import sys,os,time,json,subprocess,urllib.request,glob,shutil,statistics as st
agent,scn,n=sys.argv[1],sys.argv[2],int(sys.argv[3]); port=int(sys.argv[4]) if len(sys.argv)>4 else 8999
HZ=os.sysconf('SC_CLK_TCK'); H='/root/src/hermes-agent/.venv/bin/hermes'
slow=port!=8999
env=dict(os.environ,OPENAI_API_KEY='sk-mock')
env['HERMES_HOME']='/root/bench/hh'+('_slow' if slow else ''); env['BHERMES_HOME']='/root/bench/bh'+('_slow' if slow else '')
W='/root/bench/run_'+agent.split('-')[0]; os.makedirs(W,exist_ok=True)
def get(p): return urllib.request.urlopen('http://127.0.0.1:%d/%s'%(port,p)).read()
def hermes_pids():
    out=[]
    for d in glob.glob('/proc/[0-9]*'):
        try:
            c=open(d+'/cmdline','rb').read().decode(errors='replace').split('\0')
            e=open(d+'/environ','rb').read().decode(errors='replace')
        except OSError: continue
        if 'hermes_cli.main' in c and 'HERMES_HOME='+env['HERMES_HOME']+'\0' in e+'\0': out.append(int(d[6:]))
    return out
def cpu(pids):
    t=0
    for p in pids:
        try: f=open('/proc/%d/stat'%p).read().rsplit(')',1)[1].split(); t+=sum(int(x) for x in f[11:15])
        except OSError: pass
    return t/HZ
def pss(pids):
    t=0
    for p in pids:
        try: t+=int([l for l in open('/proc/%d/smaps_rollup'%p) if l.startswith('Pss:')][0].split()[1])
        except OSError: pass
    return t/1024
_s=json.load(open('/root/bench/scenarios.json'))[scn]; WANT=len(_s['steps'])+1; FINAL=_s['final']
def run():
    open(W+'/small.txt','w').write('one\ntwo\n')
    for f in glob.glob(W+'/bench_*.txt'): os.remove(f)
    if agent=='hermes-cold': subprocess.run([H,'gateway','stop'],env=env,capture_output=True); time.sleep(.3)
    get('reset'); before=hermes_pids() if agent!='blood' else []; c0=cpu(before)
    cmd=[H if agent!='blood' else '/root/bhermes/bhermes','-z','[scn:%s] go'%scn,'--yolo']
    t=time.perf_counter(); p=subprocess.Popen(cmd,cwd=W,env=env,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
    out=p.stdout.read(); _,code,ru=os.wait4(p.pid,0); wall=time.perf_counter()-t
    after=hermes_pids() if agent!='blood' else []
    every=json.loads(get('stats')); rows=[r for r in every if r['name']==scn]; kids=sum(r['name']=='kid' for r in every)
    gaps=[b['t']-a['t'] for a,b in zip(rows,rows[1:])]
    return dict(wall=wall*1e3,cpu=(ru.ru_utime+ru.ru_stime+max(0,cpu(after)-c0))*1e3,mem=ru.ru_maxrss/1024+pss(after),
      ok=code==0 and len(rows)==WANT and kids==(16 if scn=='kids8' else 0) and out.decode().strip()==FINAL,gaps=gaps,calls=len(rows),bytes0=rows[0]['bytes'] if rows else 0,first=rows[0]['t'] if rows else 0)
if agent=='hermes': run()   # warm the background gateway
rs=[run() for _ in range(n)]
m=lambda k:round(st.median(r[k] for r in rs),2)
g=[x for r in rs for x in r['gaps']]
print(json.dumps(dict(agent=agent,scn=scn,n=n,ok=sum(r['ok'] for r in rs),wall_ms=m('wall'),min=round(min(r['wall'] for r in rs),1),max=round(max(r['wall'] for r in rs),1),cpu_ms=m('cpu'),mem_mb=m('mem'),calls=rs[0]['calls'],step_ms=round(st.median(g),2) if g else None,step_last=round(st.median(x for r in rs for x in r['gaps'][-10:]),2) if g else None,req_bytes=rs[0]['bytes0'])))
