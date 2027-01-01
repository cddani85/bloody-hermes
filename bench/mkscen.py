import json
p='/root/bench/scenarios.json';d=json.load(open(p))
R='/root/src/hermes-agent'
d['term20']={'steps':[[['terminal',{'command':'echo step %d'%i}]] for i in range(20)],'final':'term done'}
fs=[]
for i in range(8):
    f='bench_%d.txt'%i
    fs+=[[['write_file',{'path':f,'content':'alpha %d\nbeta\ngamma\n'%i}]],[['read_file',{'path':f}]],[['patch',{'path':f,'old_string':'beta','new_string':'BETA %d'%i}]],[['read_file',{'path':f}]]]
d['files32']={'steps':fs,'final':'files done'}
d['search5']={'steps':[[['search_files',{'pattern':q,'path':R,'output_mode':'count','limit':1000}]] for q in ['def run_','import asyncio','TODO','class \\w+Error','subprocess']],'final':'search done'}
d['kid']={'steps':[[['terminal',{'command':'echo kid'}]]],'final':'kid done'}
d['kids8']={'steps':[[['delegate_task',{'tasks':[{'goal':'[scn:kid] job %d'%i} for i in range(8)]}]]],'final':'kids done'}
d['long150']={'steps':[[['read_file',{'path':'small.txt'}]] for i in range(150)],'final':'long done'}
json.dump(d,open(p,'w'))
