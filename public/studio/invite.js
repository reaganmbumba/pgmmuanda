/* Je suis KCCiste Studio — invité à distance.
 *
 * Un prédicateur ou un frère dans une autre ville rejoint le direct depuis un simple lien,
 * sur son téléphone, par internet (pas besoin du Wi-Fi de l'église) :
 *   https://jesuiskcciste.com/invite-direct?t=JETON&n=NOM
 * - Son image et sa voix passent par le relais vidéo du site (Cloudflare Realtime, /api/live/*),
 *   ce qui marche même derrière les box et les réseaux mobiles.
 * - La régie et l'invité se trouvent sur le canal Supabase Realtime « studio-invite-JETON ».
 * - La régie renvoie à l'invité le son du direct sans sa propre voix (pas d'écho), et lui dit
 *   quand il est à l'antenne.
 */
'use strict';
const Invite = (() => {
  const SB_URL = 'https://anawpwprqvzxgzcpqqwu.supabase.co';
  const SB_KEY = 'sb_publishable_hnpwDEfVVCC0BhYkxOgdwQ_E745c7rK'; // clé publique du site
  const SITE = 'https://jesuiskcciste.com';
  const ICE = { iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }], bundlePolicy: 'max-bundle' };
  let client = null;
  const guests = new Map(); // id de la source -> invité

  function sb() {
    if (!client) {
      if (!window.supabase?.createClient) throw new Error('Module de connexion absent');
      client = window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    }
    return client;
  }
  function newToken() {
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789', a = new Uint8Array(22);
    crypto.getRandomValues(a); return Array.from(a, (x) => abc[x % abc.length]).join('');
  }
  const regieName = () => (document.title || '').replace(/\s+\d[\d.]*$/, '').trim() || 'Régie';
  const linkFor = (g) => `${SITE}/invite-direct?t=${g.token}&n=${encodeURIComponent(regieName())}`;

  /** Appel au relais du site (fait par l'application, sans restriction de navigateur). */
  async function relay(path, body) {
    if (api?.relay) { const r = await api.relay(path, body); if (!r.ok) throw new Error(r.error || 'relais'); return r.data; }
    const r = await fetch(`${SITE}/api/live/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.detail || j.error || String(r.status)); return j;
  }

  function send(g, payload) { try { g.ch?.send({ type: 'broadcast', event: 'sig', payload: { from: 'regie', ...payload } }); } catch {} }
  function setState(g, txt) { g.state = txt; render(); }

  /* --- réception de l'image et de la voix de l'invité --- */
  async function watch(g, session) {
    closeWatch(g);
    const j = await relay('watch', { sessionId: session, tracks: ['invite-video', 'invite-audio'] });
    const pc = new RTCPeerConnection(ICE); g.pc = pc;
    const s = g.src, stream = new MediaStream();
    pc.ontrack = (e) => {
      stream.addTrack(e.track);
      if (e.track.kind === 'video') { s.el.srcObject = stream; s.el.play().catch(() => {}); }
      if (e.track.kind === 'audio') Mixer.add(s.id, '🌍 ' + s.name, Mixer.ctx.createMediaStreamSource(new MediaStream([e.track])), 'remote', true);
    };
    pc.onconnectionstatechange = () => {
      const st = pc.connectionState;
      if (st === 'connected') { s.connected = true; renderTiles(); setState(g, 'connecté'); toast(`✓ ${esc(s.name)} a rejoint le direct.`, 'ok', 4000); }
      if ((st === 'failed' || st === 'disconnected') && g.pc === pc) { s.connected = false; renderTiles(); setState(g, 'connexion perdue, nouvel essai…'); g.session = ''; }
    };
    await pc.setRemoteDescription({ type: 'offer', sdp: j.sdp });
    await pc.setLocalDescription(await pc.createAnswer());
    await relay('answer', { sessionId: j.sessionId, sdp: pc.localDescription.sdp });
    s.stream = stream;
  }
  function closeWatch(g) { if (g.pc) { try { g.pc.close(); } catch {} g.pc = null; } Mixer.remove(g.src.id); g.src.connected = false; }

  /* --- retour son vers l'invité : tout le direct sauf sa voix --- */
  async function retour(g) {
    if (g.retourSession) return g.retourSession;
    if (!g.bus) g.bus = Mixer.busExcept(g.src.id);
    const pc = new RTCPeerConnection(ICE); g.rpc = pc;
    const t = pc.addTransceiver(g.bus.track, { direction: 'sendonly' });
    await pc.setLocalDescription(await pc.createOffer());
    const j = await relay('guest', { sdp: pc.localDescription.sdp, tracks: [{ mid: t.mid, trackName: 'invite-retour' }] });
    await pc.setRemoteDescription({ type: 'answer', sdp: j.sdp });
    g.retourSession = j.sessionId;
    return j.sessionId;
  }

  async function onSig(g, m) {
    if (!m || m.from !== 'guest' || typeof m.gid !== 'string') return;
    if (m.type === 'bye') { if (m.gid === g.gid) { closeWatch(g); g.gid = ''; g.session = ''; renderTiles(); setState(g, 'l\'invité a quitté'); } return; }
    if (m.type !== 'hello' || !/^[A-Za-z0-9_-]{8,128}$/.test(m.session || '')) return;
    g.lastSeen = Date.now();
    const name = String(m.name || '').trim().slice(0, 60);
    if (name && name !== g.src.name) { g.src.name = name; renderTiles(); Mixer.renderChans(); }
    if (m.gid === g.gid && m.session === g.session) { if (g.welcomed) send(g, { type: 'welcome', gid: g.gid, retour: g.retourSession || null }); return; }
    if (g.busy) return; g.busy = true;
    try {
      g.gid = m.gid; g.session = m.session; g.welcomed = false;
      setState(g, 'connexion de l\'invité…');
      await watch(g, m.session);
      let r = null; try { r = await retour(g); } catch (e) { logLine('Invité : retour son impossible (' + e.message + ')'); }
      g.welcomed = true;
      send(g, { type: 'welcome', gid: g.gid, retour: r });
      sendTally(g);
    } catch (e) {
      g.session = ''; setState(g, 'échec : ' + e.message); logLine('Invité à distance : ' + e.message);
    } finally { g.busy = false; }
  }

  function sendTally(g) { if (g.gid) send(g, { type: 'tally', gid: g.gid, state: onAir(g.src.id) ? 'program' : g.src.id === pvwId ? 'preview' : 'off', live: Live.isLive() }); }
  function tally() { for (const g of guests.values()) sendTally(g); }

  async function add() {
    let ch;
    const g = { token: newToken(), gid: '', session: '', state: 'en attente de l\'invité', pc: null, rpc: null, bus: null, retourSession: '' };
    const el = document.createElement('video'); el.muted = true; el.playsInline = true; el.autoplay = true;
    g.src = addSource({ id: 'inv' + g.token.slice(0, 8), kind: 'remote', name: '🌍 Invité à distance', el, connected: false });
    guests.set(g.src.id, g);
    try {
      ch = sb().channel('studio-invite-' + g.token, { config: { broadcast: { self: false } } });
      g.ch = ch;
      ch.on('broadcast', { event: 'sig' }, ({ payload }) => { onSig(g, payload); });
      ch.subscribe((st) => { if (st === 'SUBSCRIBED') setState(g, g.gid ? g.state : 'en attente de l\'invité'); else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT') setState(g, 'pas de connexion internet au site'); });
    } catch (e) { setState(g, 'connexion au site impossible : ' + e.message); }
    setPreview(g.src.id);
    showLink(g);
    render();
  }

  async function showLink(g) {
    const url = linkFor(g);
    const qr = await (api || Web).qr(url);
    const wa = 'https://wa.me/?text=' + encodeURIComponent(`Vous êtes invité dans notre culte en direct (${regieName()}). Ouvrez ce lien sur votre téléphone, mettez des écouteurs et touchez « Rejoindre le direct » :\n${url}`);
    const v = await modal('Invité à distance', `<p>Envoyez ce lien à l'invité (WhatsApp, SMS…). Il l'ouvre sur son téléphone, n'importe où avec internet, et touche <b>Rejoindre le direct</b>. Il apparaît alors dans les sources.</p>
      <div class="invq">${qr ? `<img src="${qr}" alt="">` : ''}<input id="invUrl" readonly value="${esc(url)}"></div>
      <p class="muted small">Conseillez-lui de mettre des écouteurs : il entendra le direct, sans sa propre voix. Le lien ne sert qu'à ce direct ; retirez la source à la fin.</p>`,
    [{ label: 'Fermer', value: null, cls: 'ghost' }, { label: '💬 WhatsApp', value: 'wa' }, { label: '📋 Copier le lien', value: 'copy', cls: 'gold' }]);
    if (v === 'copy') { try { await navigator.clipboard.writeText(url); toast('Lien copié.', 'ok', 2500); } catch { toast('Copie impossible : sélectionnez le lien.', 'err'); } }
    if (v === 'wa') Web.openUrl(wa);
  }

  function close(s) {
    const g = guests.get(s.id); if (!g) return;
    if (g.gid) send(g, { type: 'kick', gid: g.gid });
    closeWatch(g);
    try { g.rpc?.close(); } catch {}
    g.bus?.close();
    try { if (g.ch) setTimeout(() => sb().removeChannel(g.ch), 300); } catch {}
    guests.delete(s.id); render();
  }

  function render() {
    const box = $('inviteList'); if (!box) return;
    if (!guests.size) { box.innerHTML = '<p class="muted small">Aucun invité. Bouton « ＋ Invité à distance » ci-dessus ou dans « Ajouter une source ».</p>'; return; }
    box.innerHTML = '';
    for (const g of guests.values()) {
      const el = document.createElement('div'); el.className = 'phone';
      el.innerHTML = `<div class="ph"><span class="dotc ${g.src.connected ? 'on' : ''}"></span><b>${esc(g.src.name)}</b><small>${esc(g.state)}</small></div>
        <div class="row"><button class="btn small" data-c="link">🔗 Lien</button><button class="btn small ghost" data-c="rm">Retirer</button></div>`;
      el.querySelector('[data-c=link]').onclick = () => showLink(g);
      el.querySelector('[data-c=rm]').onclick = () => removeSource(g.src.id);
      box.append(el);
    }
  }

  // l'invité a fermé sa page sans « Quitter » : son image s'arrête ; on le signale
  setInterval(() => { for (const g of guests.values()) if (g.gid && g.lastSeen && Date.now() - g.lastSeen > 45000 && g.src.connected) setState(g, 'l\'invité ne répond plus'); }, 10000);

  const btn = $('inviteAdd'); if (btn) btn.onclick = () => add();
  render();
  return { add, close, tally, render };
})();
