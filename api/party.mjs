// Hands out short-lived passes for a voice party. The LiveKit secret is only ever used here, on the server.
// Needs three environment variables: LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET.
import { createHmac, randomInt, randomUUID } from 'node:crypto';

const MAX = 5, LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no I, L, O, 0 or 1: they are easy to misread
const env = () => ({ url: process.env.LIVEKIT_URL, key: process.env.LIVEKIT_API_KEY, secret: process.env.LIVEKIT_API_SECRET });
const ready = e => !!(e.url && e.key && e.secret);
const reply = (status, body) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

const sign = (e, claims, seconds) => {
  const b = o => Buffer.from(JSON.stringify(o)).toString('base64url'), now = Math.floor(Date.now() / 1000);
  const body = b({ alg: 'HS256', typ: 'JWT' }) + '.' + b({ iss: e.key, nbf: now - 10, exp: now + seconds, ...claims });
  return body + '.' + createHmac('sha256', e.secret).update(body).digest('base64url');
};
const rooms = async (e, method, body, grant = { roomCreate: true, roomList: true }) => {
  const r = await fetch(e.url.replace(/^ws/, 'http').replace(/\/$/, '') + '/twirp/livekit.RoomService/' + method, {
    method: 'POST', signal: AbortSignal.timeout(8000), body: JSON.stringify(body),
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + sign(e, { sub: 'ant-life', video: grant }, 60) }
  });
  if (!r.ok) throw new Error(`LiveKit ${method} answered ${r.status}`);
  return r.json();
};

export const GET = () => reply(200, { ready: ready(env()) });

export const POST = async request => {
  const e = env(); if (!ready(e)) return reply(503, { error: 'Voice is not set up on this site yet.' });
  const origin = request.headers.get('origin'), host = request.headers.get('x-forwarded-host') || request.headers.get('host');
  let from = ''; try { from = new URL(origin).host; } catch { }
  if (!from || from !== host) return reply(403, { error: 'Open the game from its own address.' }); // other sites may not use up our minutes
  let q; try { q = await request.json(); } catch { } if (!q || typeof q !== 'object') return reply(400, { error: 'That request made no sense.' });
  const name = String(q.name ?? '').replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, 16); if (!name) return reply(400, { error: 'Type a name first.' });
  let code = String(q.code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  try {
    if (q.make) {
      code = Array.from({ length: 6 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
      await rooms(e, 'CreateRoom', { name: code, max_participants: MAX, empty_timeout: 900, departure_timeout: 300 });
    } else {
      if (code.length !== 6) return reply(400, { error: 'A party code has 6 letters and numbers.' });
      const room = ((await rooms(e, 'ListRooms', { names: [code] })).rooms || [])[0];
      if (!room) return reply(404, { error: 'No party has that code. Check it, or start a new party.' });
      const here = (await rooms(e, 'ListParticipants', { room: code }, { roomAdmin: true, room: code })).participants || []; // the count on the room itself runs seconds behind
      if (here.length >= MAX) return reply(409, { error: 'That party is full. Five is the most.' });
    }
  } catch (err) { console.error(err.message); return reply(502, { error: 'The voice service did not answer. Try again in a moment.' }); }
  const token = sign(e, {
    sub: randomUUID(), name, video: { room: code, roomJoin: true, canPublish: true, canPublishSources: ['microphone'], canSubscribe: true, canPublishData: true },
    roomConfig: { maxParticipants: MAX, emptyTimeout: 900, departureTimeout: 300 }
  }, 600); // ten minutes to get in; once inside, LiveKit keeps the pass fresh
  return reply(200, { url: e.url, token, code });
};
