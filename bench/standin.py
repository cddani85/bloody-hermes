"""A stand-in for the model that answers at once, over the chat completions protocol. `Model.solve` maps what the user said to (steps, final)."""
import http.server, json

def words(c): return c if isinstance(c, str) else ''.join(x.get('text') or '' for x in c or [] if isinstance(x, dict))
class Model(http.server.BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'; wbufsize = -1; disable_nagle_algorithm = True   # or the network waits 40 ms in each step
    def log_message(self, *_): pass
    def say(self, body, kind='application/json'):
        b = body.encode(); self.send_response(200); self.send_header('Content-Type', kind); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b); self.wfile.flush()
    def do_GET(self): self.say(json.dumps({'object': 'list', 'data': [{'id': 'stand-in', 'object': 'model', 'context_length': 200000}]}))
    def do_POST(self):
        j = json.loads(self.rfile.read(int(self.headers.get('Content-Length') or 0)) or b'{}'); ms = j.get('messages') or []; final, calls = 'A title', None
        at = max((i for i, m in enumerate(ms) if m.get('role') == 'user'), default=-1)
        if at >= 0 and j.get('tools'):
            said = words(ms[at].get('content')); step = sum(m.get('role') == 'assistant' for m in ms[at + 1:])
            got = Model.solve(said)
            if got:
                    steps, final = got
                    if step < len(steps): calls = [{'index': i, 'id': f'call_{step}_{i}', 'type': 'function', 'function': {'name': n, 'arguments': json.dumps(a_)}} for i, (n, a_) in enumerate(steps[step])]
        msg = {'role': 'assistant', 'content': None, 'tool_calls': calls} if calls else {'role': 'assistant', 'content': final}; why = 'tool_calls' if calls else 'stop'
        base = {'id': 'c1', 'created': 1, 'model': 'stand-in'}; use = {'prompt_tokens': 1000, 'completion_tokens': 20, 'total_tokens': 1020}
        if not j.get('stream'): return self.say(json.dumps({**base, 'object': 'chat.completion', 'choices': [{'index': 0, 'message': msg, 'finish_reason': why}], 'usage': use}))
        ev = [{'choices': [{'index': 0, 'delta': msg, 'finish_reason': None}]}, {'choices': [{'index': 0, 'delta': {}, 'finish_reason': why}]}, {'choices': [], 'usage': use}]
        self.say(''.join('data: ' + json.dumps({**base, 'object': 'chat.completion.chunk', **e}) + '\n\n' for e in ev) + 'data: [DONE]\n\n', 'text/event-stream')
