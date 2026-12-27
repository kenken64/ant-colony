// Runs the game on this computer: node dev.mjs          uses the LiveKit values in .env.local
//                                 node dev.mjs --local   uses a LiveKit test server started with: livekit-server --dev
import http from 'node:http'; import fs from 'node:fs';
const root = new URL('./', import.meta.url), port = +process.env.PORT || 5173;
if (process.argv.includes('--local')) Object.assign(process.env, { LIVEKIT_URL: 'ws://127.0.0.1:7880', LIVEKIT_API_KEY: 'devkey', LIVEKIT_API_SECRET: 'secret' });
else if (fs.existsSync(new URL('.env.local', root))) process.loadEnvFile(new URL('.env.local', root));
const api = await import('./api/party.mjs');
const FILES = { '/': 'index.html', '/index.html': 'index.html', '/game.js': 'game.js', '/party.js': 'party.js', '/textures.js': 'textures.js', '/sounds.js': 'sounds.js', '/logo.webp': 'logo.webp', '/icon.png': 'icon.png' }; // only these are ever served
http.createServer(async (q, s) => {
  const path = q.url.split('?')[0];
  try {
    if (path === '/api/party') {
      const body = []; for await (const c of q) body.push(c);
      const f = api[q.method]; if (!f) return s.writeHead(405).end();
      const r = await f(new Request('http://' + q.headers.host + q.url, { method: q.method, headers: q.headers, body: q.method === 'POST' ? Buffer.concat(body) : undefined }));
      return s.writeHead(r.status, Object.fromEntries(r.headers)).end(await r.text());
    }
    const file = FILES[path] || (/^\/(tex|snd)\/[\w-]+\.\w+\.(webp|mp3)$/.test(path) && fs.existsSync(new URL('.' + path, root)) ? path.slice(1) : ''); if (!file) return s.writeHead(404).end();
    s.writeHead(200, { 'content-type': path.endsWith('.js') ? 'text/javascript' : path.endsWith('.webp') ? 'image/webp' : path.endsWith('.mp3') ? 'audio/mpeg' : path.endsWith('.png') ? 'image/png' : 'text/html; charset=utf-8', 'cache-control': 'no-store' }); fs.createReadStream(new URL(file, root)).pipe(s);
  } catch (e) { console.error(e); s.writeHead(500).end(); }
}).listen(port, '127.0.0.1', () => console.log('Ant Colony: http://localhost:' + port));
