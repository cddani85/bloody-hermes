"""Build src/schemas.blood from tool schemas captured from Hermes Agent (MIT).
usage: gen_schemas.py captured-request-log.jsonl out.blood"""
import json, sys
reqs = [json.loads(l) for l in open(sys.argv[1])]
tools = {}
for r in reqs:
    for t in r['body'].get('tools', []):
        tools[t['function']['name']] = t['function']
    for m in r['body']['messages']:
        if m['role'] == 'tool' and m['content'].startswith('{"tools": {"todo_list"'):
            for n, f in json.loads(m['content'])['tools'].items():
                tools[n] = {'name': n, **f}
def drop(n, *ps):
    for p in ps: tools[n]['parameters']['properties'].pop(p, None)
def rep(n, a, b):
    assert a in tools[n]['description'], (n, a)
    tools[n]['description'] = tools[n]['description'].replace(a, b)
drop('terminal', 'pty', 'notify', 'heartbeat', 'persist_on_release')
tools['terminal']['parameters']['properties']['timeout']['description'] = 'Max seconds (default 180, max 600). Finishing early returns at once, so set it generously.'
rep('terminal', 'call them in parallel or loop in execute_code', 'call them in parallel')
rep('read_file', " Documents auto-extract to readable text: .ipynb, Office (.docx/.xlsx/.pptx and legacy .doc/.ppt/.xls), PDF (text layer), OpenDocument, RTF, EPUB, SQLite (.db/.sqlite: schema, row counts, first rows). Cannot read images/binary — use vision_analyze for images.", " Cannot read images or binary documents.")
rep('search_files', 'Ripgrep-backed, faster than shell equivalents.', 'Respects .gitignore.')
rep('patch', '(9 strategies) ', '')
rep('web_extract', ' Also works with PDF URLs (arxiv papers, documents) — pass the PDF link directly.', '')
rep('web_extract', ', use a browser tool instead', ', say so')
rep('write_file', '.py/.json/.yaml/.toml and other linted languages; only NEW errors introduced by this write are surfaced (pre-existing errors are filtered out)', '.py/.json/.yaml')
rep('delegate_task', '- Mechanical multi-step work with no reasoning needed -> execute_code\n', '')
rep('delegate_task', '- Durable work that must survive this session -> cronjob or terminal(background=True, notify=True, persist_on_release=True); /stop, /new, or process exit halts running subagents (whole tree); each returns an \'interrupted\' completion with partial output.\n', '')
rep('delegate_task', ', memory, or cronjob_manage', ' or memory')
rep('delegate_task', ' unless pinned via delegation.provider / delegation.model in config.yaml', '')
for p in ('images',): tools['delegate_task']['parameters']['properties']['tasks']['items']['properties'].pop(p, None)
rep('delegate_task', ' Results list the checks it ran, recorded by Hermes; run only what is missing, failed or stale.', ' Results list the tools it used.')
drop('session_search', 'profile')
SS = tools['session_search']['parameters']['properties']
SS['detail']['description'] = "Discovery shape only. 'adaptive' returns the window around the match for the top-ranked result and only the exact anchor message for lower-ranked results. 'full' returns the complete anchored window for every result."
SS['query']['description'] = SS['query']['description'].replace("that session's compression lineage", 'that session')
SS['session_id']['description'] = SS['session_id']['description'].replace("search its compression lineage; each hit's session_id is the one to scroll", 'search inside it')
SS['exclude_session_ids']['description'] = 'Discovery shape only. Session ids already inspected this task. Those sessions are omitted so a later query explores instead of repeating the same hit.'
tools['session_search']['description'] = "Search or read past conversations (FTS5). `query` = top matching sessions with snippets; `session_id` + `around_message_id` = window of messages around an anchor; `session_id` alone = read a session; no args = recent sessions. Results are actual DB messages, no LLM. Use for questions about past conversations: 'what did we do about X', 'where did we leave Y'."
pm = tools['process_manage']; pm['description'] = 'Poll, wait on, or kill terminal(background=true) processes. poll: status + recent output. log: full output. wait: block until exit or timeout. kill: terminate. list: all background processes.'
pm['parameters'] = {'type': 'object', 'properties': {'action': {'type': 'string', 'enum': ['list', 'poll', 'log', 'wait', 'kill']}, 'session_id': {'type': 'string', 'description': 'Process id returned by terminal. Required except for list.'}, 'timeout': {'type': 'integer', 'description': 'wait only: max seconds (default 180).'}}, 'required': ['action']}
order = ['delegate_task','memory','patch','process_manage','read_file','search_files','session_search','skill_manage','skill_view','skills_list','terminal','todo_list','web_extract','write_file']
child = [n for n in order if n not in ('delegate_task', 'memory')]
def enc(ns): return json.dumps([{'type': 'function', 'function': tools[n]} for n in ns], ensure_ascii=False, separators=(',', ':'))
with open(sys.argv[2], 'w') as f:
    f.write('/// Generated by scripts/gen_schemas.py from Hermes Agent tool schemas (MIT, Nous Research). Do not edit.\nnamespace bhermes\n\n')
    for name, ns in (('TOOLS', order), ('CHILD_TOOLS', child)):
        s = enc(ns); assert '"###' not in s
        f.write(f'pub const {name}: str = r###"{s}"###\n\n')
print({n: len(json.dumps(tools[n])) for n in order})
