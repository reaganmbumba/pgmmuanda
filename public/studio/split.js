/* Je suis KCCiste Studio — « écran partagé » (onglet Culte) : 2 à 8 caméras ou sources à l'écran
 * en même temps (côte à côte, une grande et deux petites, ou mosaïque 2×2). C'est une source
 * comme les autres : on la met en aperçu puis à l'antenne. Le son suit les caméras affichées.
 */
'use strict';
const Split = (() => {
  if (!S.split || typeof S.split !== 'object') S.split = { on: false, layout: 'duo', parts: ['', '', '', '', '', '', '', ''], names: true };
  const sp = S.split;
  if (!Array.isArray(sp.parts)) sp.parts = [];
  while (sp.parts.length < 8) sp.parts.push('');
  const ID = 'split';
  const LAYOUTS = {
    duo: { name: '2 côte à côte', n: 2 },
    duo169: { name: '2 côte à côte (image entière, format 16:9)', n: 2 },
    trio: { name: '1 grande + 2 petites', n: 3 },
    quad: { name: '4 en mosaïque (2 × 2)', n: 4 },
    g6: { name: '6 en mosaïque (3 × 2)', n: 6 },
    b6: { name: '1 grande + 5 petites', n: 6 },
    g8: { name: '8 en mosaïque (4 × 2)', n: 8 },
    b8: { name: '1 grande + 7 petites', n: 8 },
  };
  const n = () => (LAYOUTS[sp.layout] || LAYOUTS.duo).n;

  /** rectangles des cases, en pixels, dans w × h */
  function cells(layout, w, h) {
    const g = Math.max(2, Math.round(w / 200)); // fine séparation dorée
    if (layout === 'duo169') { const cw = (w - g * 3) / 2, ch = cw * 9 / 16, y = (h - ch) / 2; return [[g, y, cw, ch], [g * 2 + cw, y, cw, ch]]; }
    if (layout === 'trio') { const bw = Math.round((w - g) * 2 / 3), sw = w - g - bw, sh = (h - g) / 2; return [[0, 0, bw, h], [bw + g, 0, sw, sh], [bw + g, sh + g, sw, sh]]; }
    // grille de cols × rows cases ; « grande » = la première occupe big × big cases en haut à gauche
    const grid = (cols, rows, big = 1) => {
      const cw = (w - g * (cols - 1)) / cols, ch = (h - g * (rows - 1)) / rows, out = [];
      const at = (c, r, sc = 1, sr = 1) => [c * (cw + g), r * (ch + g), cw * sc + g * (sc - 1), ch * sr + g * (sr - 1)];
      if (big > 1) out.push(at(0, 0, big, big));
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (!(big > 1 && c < big && r < big)) out.push(at(c, r));
      return out;
    };
    if (layout === 'g6') return grid(3, 2);
    if (layout === 'g8') return grid(4, 2);
    if (layout === 'b6') return grid(3, 3, 2);
    if (layout === 'b8') return grid(4, 4, 3);
    if (layout === 'quad') { const cw = (w - g) / 2, ch = (h - g) / 2; return [[0, 0, cw, ch], [cw + g, 0, cw, ch], [0, ch + g, cw, ch], [cw + g, ch + g, cw, ch]]; }
    const cw = (w - g) / 2; return [[0, 0, cw, h], [cw + g, 0, cw, h]];
  }
  const parts = (s) => (s?.parts || []).slice(0, (LAYOUTS[s?.layout] || LAYOUTS.duo).n);

  function draw(ctx, s, w, h, t) {
    const lay = s.layout in LAYOUTS ? s.layout : 'duo';
    // fond doré : il forme les fines séparations entre les cases (bleu pour le format 16:9 centré)
    ctx.fillStyle = lay === 'duo169' ? '#0b1f5c' : '#d9b25a'; ctx.fillRect(0, 0, w, h);
    const list = parts(s);
    cells(lay, w, h).forEach(([x, y, cw, ch], i) => {
      x = Math.round(x); y = Math.round(y); cw = Math.round(cw); ch = Math.round(ch);
      const p = byId(list[i]);
      ctx.save(); ctx.beginPath(); ctx.rect(x, y, cw, ch); ctx.clip(); ctx.translate(x, y);
      if (p && p.kind !== 'split') drawSource(ctx, p, cw, ch, t);
      else placeholder(ctx, cw, ch, `Case ${i + 1} : choisissez une source`);
      if (p && s.names && w >= 640) {
        const fs = Math.max(11, Math.round(Math.min(h / 40, ch / 14))), pad = fs * 0.6, name = p.name.replace(/^[^\p{L}\p{N}]+/u, '').slice(0, 40);
        ctx.font = `700 ${fs}px Archivo, "Segoe UI", sans-serif`; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
        const tw = ctx.measureText(name).width, bh = fs * 1.8, by = ch - bh - pad;
        ctx.fillStyle = 'rgba(11,31,92,.85)'; ctx.fillRect(pad, by, tw + pad * 2, bh);
        ctx.fillStyle = '#f3d27a'; ctx.fillRect(pad, by, Math.max(3, fs / 5), bh);
        ctx.fillStyle = '#fff'; ctx.fillText(name, pad * 2, by + bh / 2 + 1);
      }
      ctx.restore();
    });
  }

  /** une source fait-elle partie de l'écran partagé à l'antenne ? (son, voyant rouge) */
  function shows(id) { const s = byId(ID); return !!s && pgmId === ID && parts(s).includes(id); }
  function playVideos() { const s = byId(ID); for (const id of parts(s)) { const v = byId(id); if (v?.kind === 'video' && v.el.paused) v.el.play().catch(() => {}); } }

  function sync() {
    let s = byId(ID);
    if (sp.on && !s) { s = addSource({ id: ID, kind: 'split', name: '🔲 Écran partagé', el: null }); }
    if (!sp.on && s) { removeSource(ID); s = null; }
    if (s) { s.layout = sp.layout; s.parts = sp.parts.slice(); s.names = sp.names; if (pgmId === ID) { playVideos(); Mixer.follow(); tally(); } }
    render();
  }
  function add() { sp.on = true; save(); sync(); setPreview(ID); switchTab('culte'); $('splitCard')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }

  function render() {
    const box = $('splitBox'); if (!box) return;
    $('splitOn').textContent = sp.on ? 'Retirer l\'écran partagé' : '＋ Créer l\'écran partagé';
    $('splitOn').classList.toggle('gold', !sp.on);
    box.hidden = !sp.on;
    if (!sp.on) return;
    const opts = sources.filter((s) => s.kind !== 'split');
    const html = (v) => '<option value="">— Choisir —</option>' + opts.map((s) => `<option value="${esc(s.id)}" ${s.id === v ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
    $('splitParts').innerHTML = Array.from({ length: n() }, (_, i) => `<label>Case ${i + 1}${/^(trio|b6|b8)$/.test(sp.layout) && i === 0 ? ' (la grande)' : ''}<select data-i="${i}">${html(sp.parts[i])}</select></label>`).join('');
    $('splitParts').querySelectorAll('select').forEach((sel) => sel.onchange = () => { sp.parts[Number(sel.dataset.i)] = sel.value; save(); sync(); });
  }

  function init() {
    if (!$('splitOn')) return;
    const lay = $('splitLayout');
    lay.innerHTML = Object.entries(LAYOUTS).map(([k, L]) => `<option value="${k}">${esc(L.name)}</option>`).join('');
    lay.value = sp.layout in LAYOUTS ? sp.layout : 'duo';
    lay.onchange = () => { sp.layout = lay.value; save(); sync(); };
    $('splitNames').checked = !!sp.names; $('splitNames').onchange = (e) => { sp.names = e.target.checked; save(); sync(); };
    $('splitOn').onclick = () => { if (sp.on) { sp.on = false; save(); sync(); } else add(); };
    // la liste des sources change (téléphone qui arrive, source retirée…)
    let sig = ''; setInterval(() => { const k = sources.map((s) => s.id + s.name).join(); if (k !== sig) { sig = k; render(); } }, 1500);
    sync();
  }
  init();
  return { add, draw, shows, playVideos, LAYOUTS };
})();
