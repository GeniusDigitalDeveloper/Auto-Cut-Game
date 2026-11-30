// Pelayan halaman upload tiruan untuk ujian autopost: node tests/mock/server.mjs <port> <folder-hasil>
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const dir = path.dirname(new URL(import.meta.url).pathname);
const [port = 8899, out = dir] = process.argv.slice(2);
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/result') {
    let b = ''; req.on('data', c => b += c);
    req.on('end', () => { fs.appendFileSync(path.join(out, `result-${u.searchParams.get('p')}.jsonl`), b + '\n'); res.end('ok'); });
    return;
  }
  const f = path.join(dir, path.basename(u.pathname));
  if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': f.endsWith('.json') ? 'application/json' : 'text/html' });
  fs.createReadStream(f).pipe(res);
}).listen(+port, '127.0.0.1');
