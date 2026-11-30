/* Je suis KCCiste Studio — télécommande : un téléphone sur le Wi-Fi de l'église pilote la régie
 * (aperçu, antenne, animations, paroles, offrande, clip, direct). Page : studio/camera/telecommande.html.
 * Les ordres arrivent par le serveur local (server.js, rôle « remote », code secret du QR).
 */
'use strict';
const Remote = (() => {
  let count = 0, lastState = '';
  const thumb = document.createElement('canvas'); thumb.width = 384; thumb.height = 216;
  const key = (k) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
  const click = (id) => { const e = $(id); if (e) e.click(); };

  function state() {
    return {
      type: 'state',
      sources: sources.map((s, i) => ({ id: s.id, n: i + 1, name: s.name, kind: s.kind, on: s.kind === 'standby' || s.kind === 'image' || s.kind === 'video' || s.kind === 'screen' || s.kind === 'device' || s.kind === 'split' || !!s.connected, snd: Mixer.has(s.id) ? !Mixer.isMuted(s.id) : null })),
      pgm: pgmId, pvw: pvwId, live: Live.state(), rec: typeof Rec === 'object' && Rec.on(),
      names: (S.ltList || []).map((p) => p.name + (p.role ? ' · ' + p.role : '')),
      lt: $('ltState')?.classList.contains('on'), ftb,
      deck: $('deckCard') && !$('deckCard').hidden ? ($('deckTitle').textContent + ' · ' + $('deckPos').textContent) : '',
    };
  }
  function push(force) {
    if (!count) return;
    const st = JSON.stringify(state());
    if (force || st !== lastState) { lastState = st; Phones.send('remotes', JSON.parse(st)); }
  }
  // petite image de l'antenne, une fois par seconde, pour l'opérateur
  setInterval(() => {
    if (!count) return;
    const c = thumb.getContext('2d'); c.drawImage($('pgm'), 0, 0, thumb.width, thumb.height);
    Phones.send('remotes', { type: 'thumb', jpg: thumb.toDataURL('image/jpeg', 0.6) });
    push();
  }, 1000);

  const ACTIONS = {
    preview: (a) => byId(a.id) && setPreview(a.id),
    take: (a) => { if (a.id && byId(a.id)) take(a.id, a.mode === 'fade' ? 'fade' : 'cut'); },
    cut: () => take(pvwId, 'cut'), fade: () => take(pvwId, 'fade'),
    ftb: () => click('ftbBtn'),
    mute: (a) => { if (Mixer.has(a.id)) Mixer.setMute(a.id, a.on === undefined ? !Mixer.isMuted(a.id) : !a.on); },
    key: (a) => { if (/^(g|v|f|e|a|q|c|r|k|p|l|o|x|y|ArrowLeft|ArrowRight)$/.test(a.k)) key(a.k); },
    lt: (a) => { if (a.show === false) click('ltHide'); else if (Number.isInteger(a.i) && S.ltList[a.i]) { const p = S.ltList[a.i]; S.ltName = p.name; S.ltRole = p.role; $('ltName').value = p.name; $('ltRole').value = p.role; save(); showLt(); } else showLt(); },
    live: async (a) => { if (a.on && Live.state() === 'off') await Live.start(); else if (!a.on && Live.state() !== 'off') await Live.stop(); },
    rec: async () => { if (typeof Rec === 'object') await Rec.toggle(); },
  };
  async function onMsg(m) {
    if (m.type === 'remote-join') { count++; logLine('Télécommande connectée.'); toast('📲 Une télécommande est connectée.', 'ok', 3000); push(true); return; }
    const a = m.cmd || {};
    if (a.type === 'bye') { count = Math.max(0, count - 1); return; }
    if (a.type === 'hello') { push(true); return; }
    const fn = ACTIONS[a.type]; if (!fn) return;
    try { await fn(a); } catch (e) { logLine('Télécommande : ' + e.message); }
    setTimeout(() => push(true), 150);
  }

  async function showQr() {
    if (!api) return;
    const info = await api.info(); const a = $('addrSel')?.value || info.addresses[0]; const r = info.remote?.[a];
    const box = $('remoteBox'); if (!box) return;
    box.innerHTML = r ? `<img src="${r.qr}" alt="Code QR de la télécommande"><div><p class="small">Scannez avec l'appareil photo d'un téléphone (même Wi-Fi). Le code change à chaque démarrage de la régie.</p><p class="addr small">${esc(r.url)}</p></div>` : '<p class="muted small">Connectez ce PC au Wi-Fi.</p>';
  }
  function init() {
    if (!$('remoteShow')) return;
    $('remoteShow').onclick = () => { const b = $('remoteBox'); b.hidden = !b.hidden; if (!b.hidden) showQr(); };
  }
  init();
  return { onMsg, push };
})();
