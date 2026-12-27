// Voice, and the messages of a colony war, for a party of up to five, through LiveKit. Stays hidden wherever the site has no /api/party.
{
const $ = id => document.getElementById(id), KEYS = ['KeyC', 'KeyT'], MAX = 5;
const LIB = 'https://cdn.jsdelivr.net/npm/livekit-client@2.26.3/dist/livekit-client.umd.js', SUM = 'sha384-g+JnYDMRw2v8aUuqGfwPsYxX6Zm+G0OyBebeLZJV60vNdvpbiNvrywpMOVpM5j0b';
const el = (tag, text, props) => { const e = document.createElement(tag); if (text) e.textContent = text; return Object.assign(e, props); }; // names from other players only ever go in as text
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { } return null; };
let L = null, room = null, code = '', busy = false, note = '', noteT = 0, isOpen = false, invited = (new URLSearchParams(location.search).get('party') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
const quiet = new Set(); // people this player has muted
const touch = () => document.body.classList.contains('touch');

/* ---------- the microphone: off until asked for ---------- */
let held = false, latched = false, on = false, syncing = false, asked = false, tail = 0;
const wants = () => !!room && room.state === 'connected' && (held || latched);
const sync = async () => {
  if (syncing) return; syncing = true;
  try {
    while (room && on !== wants()) {
      const r = room, w = wants(), first = w && !asked; if (first) tell('Your browser may ask to use the microphone.', 20);
      await r.localParticipant.setMicrophoneEnabled(w); if (r !== room) break; on = w;
      if (first) { asked = true; tell(wants() ? 'You are live.' : 'Microphone ready.', 3); }
    }
  } catch (e) {
    held = latched = false; on = false;
    tell(e.name === 'NotAllowedError' ? 'The microphone is blocked. Allow it in your browser’s site settings, then try again.' : e.name === 'NotFoundError' ? 'No microphone found. You can still listen.' : 'The microphone did not start. Try again.', 9);
  }
  syncing = false; draw();
};
const talk = down => { if (!room) return; clearTimeout(tail); if (down) { held = true; sync(); draw(); } else if (held) tail = setTimeout(() => { held = false; sync(); draw(); }, 180); }; // the short tail keeps the last word
const latch = v => { latched = v; if (!v) held = false; clearTimeout(tail); sync(); draw(); };

/* ---------- joining and leaving ---------- */
const load = () => window.LivekitClient ? Promise.resolve() : new Promise((ok, no) => { const s = el('script', '', { src: LIB, integrity: SUM, crossOrigin: 'anonymous' }); s.onload = ok; s.onerror = () => { s.remove(); no(new Error('The voice library did not load. Check your connection.')); }; document.head.append(s); });
const people = () => room ? [room.localParticipant, ...room.remoteParticipants.values()] : [];
const hush = p => { for (const pub of p.trackPublications.values()) if (pub.track) for (const a of pub.track.attachedElements) a.muted = quiet.has(p.identity); };
const reset = () => { document.querySelectorAll('audio.voice').forEach(a => a.remove()); clearTimeout(tail); room = null; code = ''; held = latched = on = asked = false; quiet.clear(); };
const leave = async () => { const r = room; reset(); draw(); if (r) await r.disconnect(); };
const join = async make => {
  if (busy) return; const name = $('pname').value.trim(), want = $('pcode').value; if (!name) { fail('Type a name first.'); $('pname').focus(); return; }
  store('ant-name', name); busy = true; fail(''); draw(); let r = null;
  try {
    const [q] = await Promise.all([fetch('api/party', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, code: want, make }) }), load()]);
    const pass = await q.json().catch(() => ({})); if (!q.ok) throw new Error(pass.error || 'The site did not answer. Try again.');
    L = window.LivekitClient; const E = L.RoomEvent;
    r = new L.Room({ audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    r.on(E.TrackSubscribed, (t, pub, p) => { if (t.kind !== 'audio') return; const a = t.attach(); a.className = 'voice'; a.hidden = true; document.body.append(a); hush(p); });
    r.on(E.TrackUnsubscribed, t => t.detach().forEach(a => a.remove()));
    r.on(E.ParticipantConnected, p => { tell(p.name + ' joined the party.', 4); draw(); });
    r.on(E.ParticipantDisconnected, p => { quiet.delete(p.identity); tell(p.name + ' left the party.', 4); draw(); });
    for (const e of [E.ActiveSpeakersChanged, E.TrackMuted, E.TrackUnmuted, E.TrackPublished, E.TrackUnpublished, E.AudioPlaybackStatusChanged]) r.on(e, () => draw());
    r.on(E.DataReceived, (bytes, p, kind, topic) => { if (topic === 'war' && p && p.identity) dispatchEvent(new CustomEvent('ant-net', { detail: { from: p.identity.slice(0, 8), bytes } })); });
    for (const e of [E.SignalReconnecting, E.Reconnecting]) r.on(e, () => tell('Connection lost. Reconnecting…', 90)); r.on(E.Reconnected, () => { tell('Back in the party.', 3); sync(); });
    r.on(E.Disconnected, () => { if (r !== room) return; reset(); fail('You were disconnected from the party.'); tell('You were disconnected from the party.', 8); });
    r.startAudio().catch(() => { }); // while the click still counts as permission to play sound
    await r.connect(pass.url, pass.token); room = r; code = pass.code; invited = '';
    tell(touch() ? 'Hold the pink button to talk, or tap it to stay on.' : `Hold ${document.body.dataset.talk || 'C'} to talk.`, 7);
  } catch (e) { if (r) r.disconnect(); fail(/full|max/i.test(e.message) ? 'That party is full. Five is the most.' : e instanceof TypeError || L && e instanceof L.ConnectionError ? 'Could not reach the party. Check your connection and try again.' : e.message); }
  busy = false; draw();
};
const share = async b => {
  const url = location.origin + location.pathname + '?party=' + code;
  try { if (touch() && navigator.share) await navigator.share({ title: 'Ant Colony', text: 'Join my party in Ant Colony', url }); else { await navigator.clipboard.writeText(url); b.textContent = 'Link copied'; } }
  catch (e) { if (e.name !== 'AbortError') tell('Send your friends this code: ' + code, 10); }
};

/* ---------- what you see ---------- */
const fail = t => { $('perr').textContent = t; };
const tell = (t, s) => { note = t; clearTimeout(noteT); noteT = setTimeout(() => { note = ''; draw(); }, s * 1000); draw(); };
const state = p => p === (room && room.localParticipant) ? (on ? 'live' : '') : quiet.has(p.identity) ? 'off' : p.isSpeaking ? 'live' : '';
const draw = () => {
  const inn = !!room, live = inn && on; $('party').hidden = !inn; $('ptalk').hidden = !inn; $('ptalk').classList.toggle('live', live);
  $('ptalk').setAttribute('aria-pressed', live); $('ptalk').querySelector('span').textContent = live ? 'Talking' : 'Talk'; $('pnote').textContent = note; $('pnote').hidden = !note;
  $('plist').replaceChildren(...people().map((p, i) => { const li = el('li', p.name + (i ? '' : ' (you)')); li.className = state(p); return li; }));
  $('popen').textContent = inn ? 'Party ' + code : 'Play with friends'; const pm = $('pmenu'); if (pm) pm.textContent = inn ? 'Party ' + code : 'Play with friends';
  $('pout').hidden = inn; $('pin').hidden = !inn; $('ph').textContent = inn ? 'Party ' + code : 'Play with friends';
  $('pjoin').disabled = $('pmake').disabled = busy; $('pjoin').textContent = busy ? 'Connecting…' : 'Join party';
  $('phear').hidden = !inn || room.canPlaybackAudio; if (!inn || !isOpen) return;
  $('popenmic').checked = latched; $('pcount').textContent = `${people().length} of ${MAX} here`;
  const rows = $('pwho'), had = document.activeElement && document.activeElement.dataset.who;
  rows.replaceChildren(...people().map((p, i) => {
    const li = el('li'), n = el('span', p.name + (i ? '' : ' (you)')); li.className = state(p); li.append(n);
    if (i) { const b = el('button', quiet.has(p.identity) ? 'Unmute' : 'Mute', { className: 'two' }); b.dataset.who = p.identity; b.setAttribute('aria-label', b.textContent + ' ' + p.name); b.onclick = () => { quiet.has(p.identity) ? quiet.delete(p.identity) : quiet.add(p.identity); hush(p); draw(); }; li.append(b); }
    return li;
  }));
  if (had) for (const b of rows.querySelectorAll('button')) if (b.dataset.who === had) b.focus();
};
let back = null;
const open = () => { back = document.activeElement; isOpen = true; $('pwrap').hidden = false; $('pcopy').textContent = touch() && navigator.share ? 'Send invite link' : 'Copy invite link'; if (!$('pname').value) $('pname').value = store('ant-name') || ''; if (invited) $('pcode').value = invited; draw(); const f = room ? $('pcopy') : $('pname'); if (!touch()) f.focus(); };
const close = () => { isOpen = false; $('pwrap').hidden = true; if (back && back.isConnected) back.focus({ preventScroll: true }); };

/* ---------- wiring ---------- */
const typing = e => e.target.closest && e.target.closest('input:not([type=checkbox]),select,textarea');
addEventListener('keydown', e => {
  if (isOpen) { if (e.code === 'Escape') close(); if (e.code === 'Tab') { const f = [...$('pcard').querySelectorAll('button,input')].filter(x => !x.disabled && x.offsetParent), a = f[0], z = f[f.length - 1]; if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } } }
  if (KEYS.includes(e.code) && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !typing(e)) talk(true);
  if (isOpen) e.stopPropagation(); // the game must not hear keys meant for this card
}, true);
addEventListener('keyup', e => { if (KEYS.includes(e.code)) talk(false); }, true); addEventListener('blur', () => talk(false));
addEventListener('ant-talk', e => talk(e.detail)); // from a gamepad
document.addEventListener('visibilitychange', () => { if (document.hidden) talk(false); });
{ // hold to talk, or a quick tap to stay on
  const b = $('ptalk'); let t = 0, was = false, id = null;
  b.addEventListener('pointerdown', e => { if (id !== null) return; id = e.pointerId; b.setPointerCapture(id); t = performance.now(); was = latched; if (latched) latch(false); else talk(true); });
  const up = e => { if (e.pointerId !== id) return; id = null; if (was) return; if (e.type === 'pointerup' && performance.now() - t < 280) latch(true); talk(false); };
  b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('contextmenu', e => e.preventDefault());
  b.addEventListener('click', e => { if (e.detail === 0) latch(!latched); }); // keyboard and screen readers
}
$('popen').onclick = open; $('pback').onclick = $('pback2').onclick = close; $('pmake').onclick = () => join(true); $('pform').onsubmit = e => { e.preventDefault(); join(false); };
$('pleave').onclick = leave; $('pcopy').onclick = e => share(e.currentTarget); $('popenmic').onchange = e => latch(e.target.checked); $('phear').onclick = () => room && room.startAudio().then(draw, () => { });
let ready = false;
addEventListener('ant-menu', () => { if (!ready) return; const b = el('button', '', { id: 'pmenu', className: 'two', onclick: open }); $('card').querySelector('.row:last-child').append(b); draw(); });
if (location.protocol.startsWith('http') && window.RTCPeerConnection) fetch('api/party').then(r => r.ok ? r.json() : null).then(d => { if (!d || !d.ready) return; ready = true; $('popen').hidden = false; if (invited) open(); }).catch(() => { });
window.antParty = { get room() { return room; }, get code() { return code; }, get on() { return on; },
  get id() { return room && room.state === 'connected' ? room.localParticipant.identity.slice(0, 8) : ''; }, // short names keep the packets small
  name(id) { const p = people().find(p => p.identity.slice(0, 8) === id); return p ? p.name : ''; },
  send(bytes, sure, to) { if (!room || room.state !== 'connected' || !room.remoteParticipants.size) return; const o = { reliable: !!sure, topic: 'war' }; if (to) { const p = people().find(p => p.identity.slice(0, 8) === to); if (!p) return; o.destinationIdentities = [p.identity]; } room.localParticipant.publishData(bytes, o).catch(() => { }); } };
addEventListener('ant-note', e => tell(e.detail, 7)); $('pwar').onclick = () => { close(); dispatchEvent(new Event('ant-war')); };
}
