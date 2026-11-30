/* Je suis KCCiste Studio — onglet « Culte » :
 *  - Clip : mémoire des dernières secondes de l'antenne → MP4 + version verticale (Shorts) ;
 *  - paroles des chants du recueil, versets bibliques, paroles du Prophète, en diapos (← →) ;
 *  - bandeau des numéros d'offrande ;
 *  - commentaires du direct YouTube à l'écran ;
 *  - compte à rebours avant le culte, avec musique ;
 *  - vidéos de pause en boucle.
 * Données : data/cantiques.js (CANTIQUES), data/paroles.js (PAROLES), data/bible.js (BIBLE).
 */
'use strict';
const Culte = (() => {
  const DEF = { clipMem: true, clipSec: '60', clipShort: 'flou', offTitle: 'OFFRANDES ET DÎMES', offLines: '', ytLink: '', ytAuto: false, ytDur: '12', cdMin: '10', cdMusic: '', cdEnd: 'generique', chantLang: '' };
  for (const k in DEF) if (!(k in S)) S[k] = DEF[k];
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const setState = (id, on, txt) => { const e = $(id); if (e) { e.textContent = txt; e.classList.toggle('on', on); } };

  /* ================= Clip ================= */
  const Clip = (() => {
    let rec = null, timer = 0, segs = [], busy = false;
    function seg() {
      const r = new MediaRecorder(outStream(), { mimeType: pickMime(), videoBitsPerSecond: 3e6, audioBitsPerSecond: 160000 });
      const parts = [], t0 = Date.now();
      r.ondataavailable = (e) => { if (e.data && e.data.size) parts.push(e.data); };
      r.onstop = () => {
        try { r.stream.getVideoTracks().forEach((t) => t.stop()); } catch {}
        if (parts.length) segs.push({ blob: new Blob(parts, { type: r.mimeType }), t0, t1: Date.now() });
        const keep = Date.now() - (Number(S.clipSec) + 25) * 1000; segs = segs.filter((s) => s.t1 > keep);
        if (r.done) r.done();
      };
      r.start(1000);
      return r;
    }
    function rotate() { const old = rec; rec = seg(); if (old && old.state !== 'inactive') old.stop(); }
    function on() {
      if (rec || typeof MediaRecorder === 'undefined') return;
      try { rec = seg(); timer = setInterval(rotate, 15000); ui(); } catch (e) { logLine('Clip : mémoire impossible (' + e.message + ')'); }
    }
    function off() { clearInterval(timer); if (rec && rec.state !== 'inactive') rec.stop(); rec = null; segs = []; ui(); }
    function ui() { setState('clipState', false, busy ? 'enregistrement…' : rec ? 'mémoire allumée' : 'mémoire éteinte'); }
    async function saveClip() {
      if (busy) return;
      if (!rec) { S.clipMem = true; $('clipMem').checked = true; save(); on(); toast('La mémoire était éteinte : elle est allumée. Le prochain clip sera possible dans une minute.', 'err', 7000); return; }
      busy = true; ui();
      try {
        // termine le morceau en cours (et en commence un autre tout de suite)
        const old = rec; rec = seg(); clearInterval(timer); timer = setInterval(rotate, 15000);
        await new Promise((res) => { old.done = res; old.stop(); setTimeout(res, 3000); });
        const need = Number(S.clipSec), from = Date.now() - (need + 16) * 1000;
        const list = segs.filter((s) => s.t1 > from).sort((a, b) => a.t0 - b.t0);
        if (!list.length) { toast('Rien en mémoire pour l\'instant : réessayez dans quelques secondes.', 'err'); return; }
        toast('🎬 Clip en préparation…', '', 3000);
        const segments = await Promise.all(list.map((s) => s.blob.arrayBuffer()));
        const r = await (api || Web).clipSave({ segments, seconds: need, vertical: S.clipShort, width: W, height: H });
        if (!r.ok) { toast('Clip impossible : ' + esc(r.error), 'err', 8000); return; }
        logLine('Clip : ' + r.file + (r.short ? ' + ' + r.short : ''));
        toast('🎬 Clip enregistré' + (r.short ? ' (+ version verticale pour les Shorts)' : '') + '.', 'ok', 9000, { label: 'Ouvrir le dossier', fn: () => (api || Web).openClips() });
      } catch (e) { toast('Clip impossible : ' + esc(e.message), 'err'); }
      finally { busy = false; ui(); }
    }
    return { on, off, save: saveClip, ui };
  })();

  /* ================= Diapos : chant, verset, parole ================= */
  let deck = null; // { kind:'chant'|'verset'|'parole', title, slides:[{text, ref}], i }
  let lyrOn = false, lyrAt = 0, lyrOut = 0, lyrChangeAt = 0, lyrTop = 0;

  /** Coupe un texte en morceaux de max caractères, aux espaces (au mieux après une ponctuation). */
  function chunk(text, max) {
    const out = []; let rest = String(text).trim();
    while (rest.length > max) {
      let cut = -1;
      for (const p of ['. ', '; ', ': ', ', ', ' ']) { const i = rest.lastIndexOf(p, max); if (i > max * 0.45) { cut = i + p.length - 1; break; } }
      if (cut < 0) cut = max;
      out.push(rest.slice(0, cut + 1).trim()); rest = rest.slice(cut + 1).trim();
    }
    if (rest) out.push(rest);
    return out;
  }

  function chantSlides(lines) {
    const clean = lines.map((l) => String(l).replace(/^\s*(solo|tous|chœur|choeur|refrain|ref\.?)\s*:\s*/i, '').trim()).filter(Boolean);
    const out = [];
    for (let i = 0; i < clean.length;) {
      const a = clean[i], b = clean[i + 1];
      if (b && a.length <= 58 && b.length <= 58) { out.push({ text: a + '\n' + b }); i += 2; } else { out.push({ text: a }); i += 1; }
    }
    return out;
  }
  function openChant(h) {
    const [n, lang, title, lines] = h;
    deck = { kind: 'chant', title: `N° ${n} · ${title}`, sub: lang === 'K' ? 'Kikongo' : 'Lingala', slides: chantSlides(lines), i: 0 };
    renderDeck(); showDeck();
  }
  function openCardDeck(kind, title, slides) {
    deck = { kind, title, slides, i: 0 }; renderDeck(); showDeck();
  }

  function deckShown() { return deck && (deck.kind === 'chant' ? lyrOn : $('cardState')?.classList.contains('on')); }
  function pushCard() {
    const s = deck.slides[deck.i];
    S.cardText = s.text; S.cardRef = s.ref || ''; $('cardText').value = S.cardText; $('cardRef').value = S.cardRef; save();
    $('cardShow').click();
  }
  function showDeck() {
    if (!deck) return;
    if (deck.kind === 'chant') { if (!lyrOn) { lyrOn = true; lyrOut = 0; lyrAt = performance.now(); } }
    else pushCard();
    renderDeck();
  }
  function hideDeck() {
    if (!deck) return;
    if (deck.kind === 'chant') { if (lyrOn) { lyrOn = false; lyrOut = performance.now(); } }
    else $('cardHide').click();
    renderDeck();
  }
  function go(d) {
    if (!deck) return;
    const j = Math.max(0, Math.min(deck.slides.length - 1, deck.i + d)); if (j === deck.i) return;
    lyrChangeAt = performance.now();
    deck.i = j;
    if (deck.kind !== 'chant' && deckShown()) pushCard();
    renderDeck();
  }
  function renderDeck() {
    const box = $('deckCard'); if (!box) return;
    box.hidden = !deck; if (!deck) return;
    $('deckTitle').textContent = deck.title;
    const s = deck.slides[deck.i];
    $('deckText').textContent = s.text + (s.ref ? '\n— ' + s.ref : '');
    $('deckPos').textContent = `${deck.i + 1} / ${deck.slides.length}`;
    const on = deckShown(); setState('deckState', !!on, on ? 'à l\'écran' : 'masqué');
    $('deckNext').textContent = deck.i + 1 < deck.slides.length ? 'Suivant ▶' : 'Fin';
  }

  /* --- recherche de chants --- */
  function searchChants() {
    const q = norm($('chantQ').value.trim()), lang = S.chantLang;
    const list = typeof CANTIQUES === 'object' ? CANTIQUES : [];
    let res = list.filter((h) => !lang || h[1] === lang);
    if (/^\d+$/.test(q)) res = res.filter((h) => String(h[0]) === q).concat(res.filter((h) => String(h[0]).startsWith(q) && String(h[0]) !== q));
    else if (q) res = res.filter((h) => norm(h[2]).includes(q) || h[3].some((l) => norm(l).includes(q)));
    const box = $('chantRes'); box.innerHTML = '';
    if (!list.length) { box.innerHTML = '<p class="muted small">Recueil absent.</p>'; return; }
    if (!res.length) { box.innerHTML = '<p class="muted small">Aucun chant trouvé.</p>'; return; }
    for (const h of res.slice(0, 40)) {
      const b = document.createElement('button'); b.className = 'res';
      b.innerHTML = `<b>${h[0]}</b> ${esc(h[2])} <span class="muted small">${h[1] === 'K' ? 'kikongo' : 'lingala'}</span>`;
      b.onclick = () => openChant(h);
      box.append(b);
    }
  }

  /* --- Bible --- */
  let bookKeys = null;
  function findBook(name) {
    const list = typeof BIBLE === 'object' ? BIBLE : [];
    if (!bookKeys) bookKeys = list.map((b) => [b[0], ...b[1].split(' ')].map((x) => norm(x).replace(/[^a-z0-9]/g, '')));
    const k = norm(name).replace(/[^a-z0-9]/g, ''); if (!k) return -1;
    let i = bookKeys.findIndex((ks) => ks.includes(k));
    if (i < 0 && k.length >= 3) i = bookKeys.findIndex((ks) => ks[0].startsWith(k));
    return i;
  }
  /** « Jean 3:16-18 », « Jn 3.16 », « 1 Co 13:4-7 », « Ps 23 » → { book, chap, v1, v2 } (numéros à partir de 1). */
  function parseRef(str) {
    const m = /^\s*([1-3]?\s*[^\d\s][^\d]*?)\s*(\d+)(?:\s*[:.,]\s*(\d+)(?:\s*[-–]\s*(\d+))?)?\s*$/.exec(String(str || ''));
    if (!m) return null;
    const b = findBook(m[1]); if (b < 0) return null;
    return { book: b, chap: Number(m[2]), v1: m[3] ? Number(m[3]) : 0, v2: m[4] ? Number(m[4]) : m[3] ? Number(m[3]) : 0 };
  }
  function verseSlides(ref) {
    const bk = BIBLE[ref.book], ch = bk[2][ref.chap - 1]; if (!ch) return null;
    const a = ref.v1 || 1, z = Math.min(ch.length, ref.v2 || ch.length); if (a > ch.length || z < a) return null;
    const slides = []; let cur = [], from = a;
    const flush = (to) => { if (cur.length) slides.push({ text: cur.join(' '), ref: `${bk[0]} ${ref.chap}:${from}${to > from ? '-' + to : ''}` }); cur = []; };
    for (let v = a; v <= z; v++) {
      const t = ch[v - 1]; if (!t) continue;
      if (t.length > 300) { flush(v - 1); for (const piece of chunk(t, 280)) slides.push({ text: piece, ref: `${bk[0]} ${ref.chap}:${v}` }); from = v + 1; continue; }
      if (cur.length && cur.join(' ').length + t.length > 280) { flush(v - 1); from = v; }
      cur.push(t);
    }
    flush(z);
    return { title: `${bk[0]} ${ref.chap}${ref.v1 ? ':' + ref.v1 + (ref.v2 > ref.v1 ? '-' + ref.v2 : '') : ''}`, slides };
  }
  function goVerse() {
    if (typeof BIBLE !== 'object') { toast('Bible absente.', 'err'); return; }
    const r = parseRef($('versRef').value);
    if (!r) { toast('Référence non reconnue. Exemple : Jean 3:16-18 ou Ps 23.', 'err'); return; }
    const v = verseSlides(r);
    if (!v || !v.slides.length) { toast('Ce verset n\'existe pas dans ce livre.', 'err'); return; }
    openCardDeck('verset', '📖 ' + v.title, v.slides);
  }

  /* --- paroles du Prophète --- */
  function searchParoles() {
    const q = norm($('parQ').value.trim()), list = typeof PAROLES === 'object' ? PAROLES : [];
    const box = $('parRes'); box.innerHTML = '';
    for (const p of list.filter((x) => !q || norm(x[1]).includes(q) || norm(x[2]).includes(q)).slice(0, 30)) {
      const b = document.createElement('button'); b.className = 'res';
      b.innerHTML = `${esc(p[1].slice(0, 110))}${p[1].length > 110 ? '…' : ''} <span class="muted small">${esc(p[2])}</span>`;
      b.onclick = () => openCardDeck('parole', '🕊️ Parole du Prophète', chunk(p[1], 300).map((t) => ({ text: t, ref: p[2] })));
      box.append(b);
    }
    if (!box.children.length) box.innerHTML = '<p class="muted small">Rien trouvé.</p>';
  }

  /* ================= Offrande ================= */
  let offOn = false, offAt = 0, offOut = 0;
  function toggleOff(force) {
    const want = force ?? !offOn;
    if (want && !S.offLines.trim()) { toast('Écrivez d\'abord les numéros (un par ligne).', 'err'); return; }
    if (want === offOn) return;
    offOn = want; if (offOn) { offAt = performance.now(); offOut = 0; } else offOut = performance.now();
    setState('offState', offOn, offOn ? 'à l\'écran' : 'masqué');
  }

  /* ================= Commentaires YouTube ================= */
  const chat = []; let ytRunning = false, bubble = null, bubbleAt = 0, bubbleOut = 0, bubbleUntil = 0; const queue = [];
  function showComment(m) {
    bubble = m; bubbleAt = performance.now(); bubbleOut = 0; bubbleUntil = Date.now() + Number(S.ytDur) * 1000;
    setState('ytState', true, 'à l\'écran');
  }
  function hideComment() { if (bubble && !bubbleOut) { bubbleOut = performance.now(); bubbleUntil = 0; } setState('ytState', false, ytRunning ? 'lecture en cours' : 'arrêté'); queue.length = 0; }
  function renderChat() {
    const box = $('ytList'); if (!box) return;
    box.innerHTML = chat.length ? '' : `<p class="muted small">${ytRunning ? 'En attente des premiers commentaires…' : 'Collez le lien du direct puis « Lire ».'}</p>`;
    for (const m of chat.slice(-40).reverse()) {
      const b = document.createElement('button'); b.className = 'res';
      b.innerHTML = `<b class="g">${esc(m.author)}</b>${m.amount ? ' <span class="amt">' + esc(m.amount) + '</span>' : ''} ${esc(m.text)}`;
      b.title = 'Afficher à l\'écran'; b.onclick = () => showComment(m);
      box.append(b);
    }
  }
  async function ytStart() {
    if (!api?.ytChatStart) { toast('Disponible seulement dans l\'application PC (Pika-Pende-Studio-Setup.exe).', 'err'); return; }
    if (!S.ytLink.trim()) { toast('Collez le lien du direct YouTube.', 'err'); return; }
    setState('ytState', false, 'connexion…');
    const r = await api.ytChatStart(S.ytLink.trim());
    if (!r.ok) { ytRunning = false; setState('ytState', false, 'arrêté'); toast(esc(r.error), 'err', 8000); return; }
    ytRunning = true; chat.length = 0; renderChat(); setState('ytState', false, 'lecture en cours');
    $('ytStart').textContent = '■ Arrêter';
  }
  async function ytStop() { ytRunning = false; await api?.ytChatStop(); setState('ytState', false, 'arrêté'); $('ytStart').textContent = '▶ Lire les commentaires'; renderChat(); }
  if (api?.onYtChat) api.onYtChat((d) => {
    if (d.error) { logLine('Commentaires YouTube : ' + d.error); return; }
    const seen = new Set(chat.map((m) => m.id));
    const fresh = (d.messages || []).filter((m) => !seen.has(m.id));
    chat.push(...fresh); if (chat.length > 300) chat.splice(0, chat.length - 300);
    if (S.ytAuto && !d.videoId) queue.push(...fresh);
    renderChat();
  });
  setInterval(() => {
    if (bubble && bubbleUntil && Date.now() > bubbleUntil) { bubbleOut = performance.now(); bubbleUntil = 0; setState('ytState', false, ytRunning ? 'lecture en cours' : 'arrêté'); }
    if (S.ytAuto && queue.length && (!bubble || bubbleOut) && (!bubbleOut || performance.now() - bubbleOut > 800)) showComment(queue.shift());
  }, 300);

  /* ================= Compte à rebours avant le culte ================= */
  let cdTarget = 0, cdFaded = false;
  function cdMusicOptions() {
    const sel = $('cdMusic'); if (!sel) return;
    sel.innerHTML = '<option value="">Sans musique</option>' + S.music.map((m) => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('');
    sel.value = S.music.some((m) => m.id === S.cdMusic) ? S.cdMusic : '';
  }
  let cdEnd = null; // action à zéro imposée par la programmation du direct (prog.js)
  async function cdStart(target, endAction) {
    cdTarget = target || Date.now() + Number(S.cdMin) * 60000; cdFaded = false; cdEnd = endAction || null;
    if (pgmId !== 'standby') take('standby', 'fade');
    const m = S.music.find((x) => x.id === S.cdMusic);
    if (m && typeof Music === 'object') { await Music.play(m); Music.setLoop(true); }
    $('cdStart').textContent = '■ Arrêter';
    toast(`Compte à rebours lancé : ${Math.round((cdTarget - Date.now()) / 60000)} min sur l'écran d'attente.`, 'ok', 3000);
  }
  function cdStop(fin) {
    cdTarget = 0; $('cdStart').textContent = '▶ Lancer';
    setState('cdState', false, 'arrêté');
    if (!fin && typeof Music === 'object' && Music.playing()) Music.stop();
    if (typeof Music === 'object') Music.setLoop(!!S.musicLoop);
  }
  setInterval(() => {
    if (!cdTarget) return;
    const left = cdTarget - Date.now();
    setState('cdState', true, countdownText() || '00:00');
    if (left <= 2500 && !cdFaded) { cdFaded = true; if (typeof Music === 'object' && Music.playing()) Music.stop(); }
    if (left <= 0) {
      const end = cdEnd || S.cdEnd;
      cdStop(true);
      if (end === 'generique' && typeof Tv === 'object') Tv.playIntro();
      else if (end === 'apercu' && pvwId && pvwId !== pgmId) take(pvwId, 'fade');
      toast('⛪ C\'est l\'heure du culte !', 'ok', 5000);
    }
  }, 250);

  /* ================= Vidéos en boucle ================= */
  let vidSig = '';
  function renderLoops(force) {
    const vids = sources.filter((s) => s.kind === 'video');
    const sig = vids.map((s) => s.id + (s.el.loop ? 1 : 0)).join(',');
    if (sig === vidSig && !force) return; vidSig = sig;
    const box = $('loopList'); if (!box) return;
    box.innerHTML = vids.length ? '' : '<p class="muted small">Aucune vidéo dans les sources.</p>';
    for (const s of vids) {
      const row = document.createElement('div'); row.className = 'mrow';
      row.innerHTML = `<span class="mname" title="${esc(s.name)}">${esc(s.name)}</span><label class="check small"><input type="checkbox" ${s.el.loop ? 'checked' : ''}> 🔁 en boucle</label>`;
      row.querySelector('input').onchange = (e) => { s.el.loop = e.target.checked; if (s.el.loop && pgmId === s.id && s.el.paused) s.el.play().catch(() => {}); vidSig = ''; };
      box.append(row);
    }
  }
  setInterval(renderLoops, 1500);
  async function addPause() {
    const before = new Set(sources.map((s) => s.id));
    await addVideo();
    const s = sources.find((x) => !before.has(x.id) && x.kind === 'video');
    if (s) { s.el.loop = true; s.name = s.name.replace('🎞️', '🔁'); renderTiles(); renderLoops(true); toast('Vidéo de pause ajoutée : elle tourne en boucle à l\'antenne.', 'ok', 4000); }
  }

  /* ================= dessin sur l'antenne ================= */
  function fitFont(ctx, txt, size, weight, maxW) {
    let s = size; ctx.font = F(s, weight);
    while (s > size * 0.6 && ctx.measureText(txt).width > maxW) { s -= 1; ctx.font = F(s, weight); }
    return s;
  }
  function drawLyrics(ctx, t) {
    lyrTop = 0;
    if (!deck || deck.kind !== 'chant' || (!lyrOn && !lyrOut)) return;
    let k = ease(clamp01((t - lyrAt) / 400));
    if (lyrOut) { k = 1 - clamp01((t - lyrOut) / 350); if (k <= 0) { lyrOut = 0; return; } }
    const lines = deck.slides[deck.i].text.split('\n');
    const w = W * 0.86, lh = 46 * U, h = (lines.length * 46 + 56) * U;
    const x = (W - w) / 2, y = H - (S.tickerOn ? 50 : 0) * U - 26 * U - h + (1 - k) * 24 * U;
    lyrTop = y;
    ctx.save(); ctx.globalAlpha = k;
    rr(ctx, x, y, w, h, 16 * U); ctx.fillStyle = 'rgba(5,11,34,.84)'; ctx.fill();
    ctx.strokeStyle = 'rgba(243,210,122,.75)'; ctx.lineWidth = 1.5 * U; ctx.stroke();
    ctx.font = F(14, 800); ctx.fillStyle = '#f3d27a'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText('🎵 ' + deck.title, x + 20 * U, y + 20 * U, w - 40 * U);
    // fondu entre deux diapos
    const ck = clamp01((t - lyrChangeAt) / 250);
    ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 6 * U;
    ctx.globalAlpha = k * ck;
    lines.forEach((l, i) => { fitFont(ctx, l, 34, 700, w - 60 * U); ctx.fillText(l, W / 2, y + 44 * U + lh / 2 + i * lh); });
    ctx.restore();
  }
  function drawOffering(ctx, t) {
    if (!offOn && !offOut) return;
    let k = ease(clamp01((t - offAt) / 450));
    if (offOut) { k = 1 - ease(clamp01((t - offOut) / 400)); if (k <= 0) { offOut = 0; return; } }
    const lines = S.offLines.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 6);
    ctx.save(); ctx.font = F(24, 700);
    const w = Math.min(W * 0.46, Math.max(320 * U, ...lines.map((l) => ctx.measureText(l).width + 56 * U)));
    const h = (62 + lines.length * 40 + 16) * U, m = 30 * U;
    const x = W - m - w + (1 - k) * (w + m), y = 128 * U; // sous le logo du coin
    ctx.globalAlpha = Math.min(1, k * 1.4);
    rr(ctx, x, y, w, h, 14 * U); ctx.fillStyle = 'rgba(5,11,34,.92)'; ctx.fill(); ctx.strokeStyle = '#d9b25a'; ctx.lineWidth = 2 * U; ctx.stroke();
    rr(ctx, x, y, w, 50 * U, 14 * U); ctx.fillStyle = '#d9b25a'; ctx.fill(); ctx.fillRect(x, y + 30 * U, w, 20 * U);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = F(20, 800); ctx.fillStyle = '#0b1530';
    ctx.fillText('🙏 ' + (S.offTitle || 'OFFRANDES'), x + w / 2, y + 26 * U, w - 30 * U);
    ctx.textAlign = 'left'; ctx.fillStyle = '#fff';
    lines.forEach((l, i) => { fitFont(ctx, l, 24, 700, w - 44 * U); ctx.fillText(l, x + 24 * U, y + (62 + 20 + i * 40) * U, w - 44 * U); });
    ctx.restore();
  }
  const hue = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
  function drawComment(ctx, t) {
    if (!bubble) return;
    let k = ease(clamp01((t - bubbleAt) / 400));
    if (bubbleOut) { k = 1 - clamp01((t - bubbleOut) / 350); if (k <= 0) { bubble = null; bubbleOut = 0; return; } }
    const m = bubble, maxW = W * 0.42;
    ctx.save(); ctx.font = F(22, 600);
    const lines = wrap(ctx, m.text || '', maxW).slice(0, 3);
    ctx.font = F(17, 800); const aw = ctx.measureText(m.author + (m.amount ? '  ' + m.amount : '')).width;
    ctx.font = F(22, 600);
    const tw = Math.max(aw, ...lines.map((l) => ctx.measureText(l).width));
    const pad = 18 * U, av = 46 * U, w = av + tw + pad * 3, h = Math.max(av + pad * 2, (34 + lines.length * 30) * U + pad);
    const bottom = lyrTop ? lyrTop - 14 * U : H - (S.tickerOn ? 50 : 0) * U - 150 * U; // au-dessus des paroles ou du bandeau du nom
    const x = 30 * U - (1 - k) * (w + 30 * U), y = bottom - h;
    ctx.globalAlpha = k;
    rr(ctx, x, y, w, h, 16 * U); ctx.fillStyle = m.amount ? 'rgba(120,70,0,.94)' : 'rgba(255,255,255,.96)'; ctx.fill();
    ctx.fillStyle = '#e5484d'; rr(ctx, x, y, 6 * U, h, 3 * U); ctx.fill();
    // pastille avec l'initiale
    ctx.fillStyle = `hsl(${hue(m.author)},55%,45%)`; ctx.beginPath(); ctx.arc(x + pad + av / 2, y + pad + av / 2, av / 2, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = F(22, 800); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText((m.author.replace(/^@/, '')[0] || '?').toUpperCase(), x + pad + av / 2, y + pad + av / 2 + 1 * U);
    ctx.textAlign = 'left'; const tx = x + pad * 2 + av;
    ctx.font = F(17, 800); ctx.fillStyle = m.amount ? '#ffd27a' : '#b7791f'; ctx.fillText(m.author + (m.amount ? '  💰 ' + m.amount : ''), tx, y + pad + 10 * U);
    ctx.font = F(22, 600); ctx.fillStyle = m.amount ? '#fff' : '#0b1530';
    lines.forEach((l, i) => ctx.fillText(l, tx, y + pad + (40 + i * 30) * U));
    ctx.restore();
  }
  function draw(ctx, t) { drawLyrics(ctx, t); drawOffering(ctx, t); drawComment(ctx, t); }

  /* ================= branchement ================= */
  function init() {
    if (!$('clipBtn')) return;
    bindInput('clipMem', 'clipMem', 'checked', () => (S.clipMem ? Clip.on() : Clip.off()));
    bindInput('clipSec', 'clipSec'); bindInput('clipShort', 'clipShort');
    $('clipBtn').onclick = Clip.save; $('clipOpen').onclick = () => (api || Web).openClips();
    bindInput('chantLang', 'chantLang', 'value', searchChants);
    $('chantQ').oninput = searchChants; searchChants();
    $('versGo').onclick = goVerse; $('versRef').addEventListener('keydown', (e) => { if (e.key === 'Enter') goVerse(); });
    $('parQ').oninput = searchParoles; searchParoles();
    $('deckPrev').onclick = () => go(-1); $('deckNext').onclick = () => go(1);
    $('deckShow').onclick = showDeck; $('deckHide').onclick = hideDeck;
    $('deckClose').onclick = () => { hideDeck(); deck = null; renderDeck(); };
    bindInput('offTitle', 'offTitle'); bindInput('offLines', 'offLines');
    $('offShow').onclick = () => toggleOff(true); $('offHide').onclick = () => toggleOff(false);
    bindInput('ytLink', 'ytLink'); bindInput('ytAuto', 'ytAuto', 'checked'); bindInput('ytDur', 'ytDur');
    $('ytStart').onclick = () => (ytRunning ? ytStop() : ytStart());
    $('ytHide').onclick = hideComment;
    $('ytSend').onclick = () => { const txt = $('ytManual').value.trim(); if (!txt) return; const [a, ...r] = txt.split(':'); showComment(r.length ? { author: a.trim(), text: r.join(':').trim() } : { author: 'Message', text: txt }); };
    bindInput('cdMin', 'cdMin'); bindInput('cdEnd', 'cdEnd');
    cdMusicOptions(); $('cdMusic').onfocus = cdMusicOptions; $('cdMusic').onchange = (e) => { S.cdMusic = e.target.value; save(); };
    $('cdStart').onclick = () => (cdTarget ? cdStop() : cdStart());
    $('loopAdd').onclick = addPause;
    renderLoops(true); renderDeck(); renderChat();
    setState('offState', false, 'masqué'); setState('cdState', false, 'arrêté'); setState('ytState', false, 'arrêté');
    if (S.clipMem) setTimeout(Clip.on, 2500); else Clip.ui();
    // la carte verset est aussi fermée par son propre bouton : on suit son état
    $('cardHide').addEventListener('click', () => setTimeout(renderDeck, 0));

    document.addEventListener('keydown', (e) => {
      if (e.target.closest('input,textarea,select') || !$('modal').hidden || e.ctrlKey || e.altKey || e.metaKey) return;
      const k = e.key.toLowerCase();
      if (k === 'x') Clip.save();
      else if (k === 'l') (deckShown() ? hideDeck() : showDeck());
      else if (k === 'o') toggleOff();
      else if (k === 'y') (bubble && !bubbleOut ? hideComment() : chat.length && showComment(chat[chat.length - 1]));
      else if (e.key === 'ArrowRight' || e.key === 'PageDown') { if (deck) { go(1); e.preventDefault(); } }
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { if (deck) { go(-1); e.preventDefault(); } }
    });
  }
  init();
  return { draw, countdownTarget: () => cdTarget, countdownTo: (ts, end) => cdStart(ts, end), parseRef, verseSlides, chantSlides, chunk, clip: () => Clip.save() };
})();
