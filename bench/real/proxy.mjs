// Sits between an agent and the model server. Passes everything through and logs one JSON line per model call.
// PORT=9100 UPSTREAM=http://127.0.0.1:9200 LOG=calls.jsonl node proxy.mjs
import http from 'node:http'; import fs from 'node:fs';
const up = new URL(process.env.UPSTREAM), log = process.env.LOG;
http.createServer((q, s) => {
  const b = []; q.on('data', d => b.push(d)).on('end', () => {
    const body = Buffer.concat(b), t0 = Date.now(), out = [];
    const r = http.request({ host: up.hostname, port: up.port, path: q.url, method: q.method, headers: { ...q.headers, host: up.host } }, a => {
      s.writeHead(a.statusCode, a.headers);
      a.on('data', d => { out.push(d); s.write(d); }).on('end', () => { s.end(); done(a.statusCode); });
    });
    let logged = false;
    const done = code => { if (!logged && (logged = true) && q.url.includes('chat/completions')) fs.appendFileSync(log, JSON.stringify({ t0, ms: Date.now() - t0, code, req: JSON.parse(body), res: Buffer.concat(out).toString() }) + '\n'); };
    r.on('error', e => { s.writeHead(502); s.end(String(e)); done(502); });
    // An agent may hang up once it has the whole answer. Only an earlier hang-up is a failed call.
    s.on('close', () => { if (!s.writableFinished) { const all = Buffer.concat(out).includes('data: [DONE]'); r.destroy(); done(all ? 200 : 499); } });
    r.end(body);
  });
}).listen(+process.env.PORT, '127.0.0.1');
