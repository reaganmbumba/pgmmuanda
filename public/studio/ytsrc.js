/* Je suis KCCiste Studio — source « YouTube » : une vidéo ou un direct YouTube devient une source
 * de la régie (image + son), qu'on peut passer à l'antenne et rediffuser sur la chaîne.
 * La lecture se fait dans une fenêtre cachée (youtube-source.js) reliée à la régie en WebRTC local.
 */
'use strict';
const YtSrc = (() => {
  const items = new Map(); // id de la source -> { s, pc, state }
  let seq = 0;

  async function add(link) {
    if (!api?.ytSrcOpen) { toast('Disponible seulement dans l\'application PC (Pika-Pende-Studio-Setup.exe).', 'err'); return; }
    if (link == null) {
      link = await modal('Vidéo ou direct YouTube', `<p>Collez le lien d'une vidéo ou d'un direct YouTube. Il devient une source : passez-le à l'antenne pour le rediffuser sur votre chaîne.</p>
        <input id="ytSrcUrl" placeholder="https://www.youtube.com/watch?v=… ou https://youtu.be/…">
        <p class="muted small">Ne rediffusez que vos propres vidéos ou celles dont vous avez l'accord : YouTube peut bloquer un direct qui reprend la vidéo d'un autre.</p>`,
      [{ label: 'Annuler', value: null, cls: 'ghost' }, { label: 'Ajouter', value: 'ok', cls: 'gold' }]).then((v) => (v ? document.getElementById('ytSrcUrl')?.value || '' : null));
      if (!link) return;
    }
    const id = 'yt' + (++seq) + Date.now().toString(36).slice(-4);
    const el = document.createElement('video'); el.muted = true; el.playsInline = true; el.autoplay = true;
    const s = addSource({ id, kind: 'youtube', name: '▶️ YouTube', el, connected: false });
    items.set(id, { s, pc: null, state: null });
    setPreview(id);
    const r = await api.ytSrcOpen(id, link.trim());
    if (!r.ok) { toast(esc(r.error), 'err', 8000); removeSource(id); return; }
    logLine('YouTube : ouverture de ' + r.videoId);
    render();
  }

  /** Liaison locale (même PC) : on demande tout de suite la pleine qualité, sans montée progressive. */
  function hiBitrate(sdp) {
    let video = false;
    return sdp.split('\r\n').map((l) => {
      if (l.startsWith('m=')) video = l.startsWith('m=video');
      if (video && /^a=fmtp:\d+ /.test(l) && !/apt=/.test(l)) return l + ';x-google-start-bitrate=8000;x-google-min-bitrate=4000;x-google-max-bitrate=14000';
      return l;
    }).join('\r\n');
  }
  async function onMsg(m) {
    const it = items.get(m.id); if (!it) return;
    const s = it.s;
    if (m.type === 'offer') {
      if (it.pc) { try { it.pc.close(); } catch {} }
      const pc = new RTCPeerConnection({ iceServers: [] }); it.pc = pc;
      const stream = new MediaStream();
      pc.ontrack = (e) => {
        stream.addTrack(e.track);
        if (e.track.kind === 'video') { s.el.srcObject = stream; s.el.play().catch(() => {}); }
        if (e.track.kind === 'audio') { Mixer.remove(s.id); Mixer.add(s.id, s.name, Mixer.ctx.createMediaStreamSource(new MediaStream([e.track])), 'video', true); }
      };
      pc.onicecandidate = (e) => { if (e.candidate) api.ytSrcSend(s.id, { type: 'ice', candidate: e.candidate.toJSON() }); };
      pc.onconnectionstatechange = () => { s.connected = pc.connectionState === 'connected'; renderTiles(); render(); };
      if (m.title) { s.name = '▶️ ' + m.title.slice(0, 60); renderTiles(); }
      await pc.setRemoteDescription({ type: 'offer', sdp: m.sdp });
      await pc.setLocalDescription(await pc.createAnswer());
      api.ytSrcSend(s.id, { type: 'answer', sdp: hiBitrate(pc.localDescription.sdp) });
    } else if (m.type === 'ice') { await it.pc?.addIceCandidate(m.candidate).catch(() => {}); }
    else if (m.type === 'state') { const was = it.state; it.state = m; if (!was || was.paused !== m.paused) render(); else updateTimes(); }
    else if (m.type === 'error') { toast('YouTube : ' + esc(m.error), 'err', 8000); logLine('YouTube : ' + m.error); }
    else if (m.type === 'closed') { s.connected = false; renderTiles(); }
  }
  if (api?.onYtSrc) api.onYtSrc(onMsg);

  function close(s) {
    const it = items.get(s.id); if (!it) return;
    try { it.pc?.close(); } catch {}
    api?.ytSrcClose(s.id); items.delete(s.id); render();
  }

  const fmt = (x) => { x = Math.floor(x || 0); const h = Math.floor(x / 3600), m = Math.floor(x % 3600 / 60), z = (n) => String(n).padStart(2, '0'); return (h ? h + ':' + z(m) : m) + ':' + z(x % 60); };
  const timeTxt = (st) => !st ? 'chargement…' : st.duration ? `${fmt(st.time)} / ${fmt(st.duration)}` : `● direct · ${fmt(st.time)}`;
  function updateTimes() { for (const [id, it] of items) { const e = document.querySelector(`[data-yt="${id}"] small`); if (e) e.textContent = timeTxt(it.state); } }
  function render() {
    const box = $('ytSrcList'); if (!box) return;
    box.innerHTML = items.size ? '' : '<p class="muted small">Aucune vidéo YouTube dans les sources.</p>';
    for (const [id, it] of items) {
      const row = document.createElement('div'); row.className = 'phone'; row.dataset.yt = id;
      row.innerHTML = `<div class="ph"><span class="dotc ${it.s.connected ? 'on' : ''}"></span><b>${esc(it.s.name)}</b><small>${timeTxt(it.state)}</small></div>
        <div class="row"><button class="btn small" data-c="pp">${it.state && !it.state.paused ? '⏸ Pause' : '▶ Lecture'}</button><button class="btn small" data-c="re">⏮ Du début</button><button class="btn small ghost" data-c="rm">Retirer</button></div>`;
      row.querySelector('[data-c=pp]').onclick = () => api.ytSrcSend(id, { type: it.state && !it.state.paused ? 'pause' : 'play' });
      row.querySelector('[data-c=re]').onclick = () => api.ytSrcSend(id, { type: 'restart' });
      row.querySelector('[data-c=rm]').onclick = () => removeSource(id);
      box.append(row);
    }
  }
  /* clés de flux récupérées après connexion (stream-keys.js) */
  function fetchKey(platform) {
    if (!api?.keyFetch) { toast('Disponible seulement dans l\'application PC (Pika-Pende-Studio-Setup.exe).', 'err'); return; }
    api.keyFetch(platform);
    toast(platform === 'youtube' ? 'Connectez-vous à votre chaîne dans la fenêtre YouTube : la clé se remplit toute seule.' : 'Connectez-vous à Facebook et choisissez une clé de flux permanente : elle se remplit toute seule.', '', 8000);
  }
  if (api?.onStreamKey) api.onStreamKey(({ platform, key }) => {
    const name = platform === 'youtube' ? 'YouTube' : 'Facebook';
    const d = S.dests.find((x) => x.name === name); if (!d) return;
    d.key = key; d.on = true; save(); renderDests();
    toast(`✓ Clé de flux ${name} récupérée et enregistrée sur ce PC.`, 'ok', 6000);
    logLine(`Clé de flux ${name} récupérée.`);
  });
  function init() {
    if ($('keyYt')) { $('keyYt').onclick = () => fetchKey('youtube'); $('keyFb').onclick = () => fetchKey('facebook'); }
    if ($('ytSrcAdd')) $('ytSrcAdd').onclick = () => { const v = $('ytSrcLink').value.trim(); if (!v) { add(); return; } $('ytSrcLink').value = ''; add(v); };
    render();
  }
  init();
  return { add, close };
})();
