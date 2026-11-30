/* Je suis KCCiste Studio — « look » de l'image des caméras (onglet Habillage) :
 * étalonnage façon iPhone ou cinéma, appliqué aux caméras (téléphones, webcam, invité)
 * dans l'aperçu, l'antenne, l'enregistrement et les clips. Les textes et logos ne sont pas touchés.
 */
'use strict';
const Look = (() => {
  if (!('look' in S)) S.look = 'iphone';
  if (!('lookStrength' in S)) S.lookStrength = 1;
  if (!('lookBars' in S)) S.lookBars = false;
  if (!('lookOnVideo' in S)) S.lookOnVideo = false;

  // filtre CSS de base (intensité 1), puis couleurs, vignette et grain
  const LOOKS = {
    naturel: { name: 'Naturel (sans retouche)' },
    iphone: { name: 'iPhone : couleurs vives et nettes', contrast: 1.1, saturate: 1.28, brightness: 1.04, warm: 0.06, vignette: 0.12 },
    cinema: { name: 'Cinéma Hollywood : bleu-orangé, contrasté', contrast: 1.18, saturate: 0.92, brightness: 0.96, warm: 0.2, lift: 'rgb(8,30,40)', vignette: 0.42, grain: 0.07 },
    dore: { name: 'Doré chaleureux (lumière d\'église)', contrast: 1.06, saturate: 1.12, brightness: 1.03, sepia: 0.16, warm: 0.14, vignette: 0.22 },
    doux: { name: 'Doux et lumineux (portrait)', contrast: 0.96, saturate: 1.08, brightness: 1.08, warm: 0.08, glow: 0.22, vignette: 0.15 },
    nb: { name: 'Noir et blanc cinéma', contrast: 1.25, grayscale: 1, brightness: 1.0, vignette: 0.45, grain: 0.09 },
  };
  const lerp = (a, b, k) => a + (b - a) * k;

  function wants(s) {
    if (!s || S.look === 'naturel') return false;
    return s.kind === 'phone' || s.kind === 'device' || s.kind === 'remote' || (S.lookOnVideo && (s.kind === 'video' || s.kind === 'youtube'));
  }
  function filterOf(L, k) {
    const f = [];
    if (L.contrast) f.push(`contrast(${lerp(1, L.contrast, k).toFixed(3)})`);
    if (L.saturate) f.push(`saturate(${lerp(1, L.saturate, k).toFixed(3)})`);
    if (L.brightness) f.push(`brightness(${lerp(1, L.brightness, k).toFixed(3)})`);
    if (L.sepia) f.push(`sepia(${(L.sepia * k).toFixed(3)})`);
    if (L.grayscale) f.push(`grayscale(${(L.grayscale * k).toFixed(3)})`);
    return f.join(' ') || 'none';
  }

  // grain : quelques tuiles de bruit fabriquées une fois, qui alternent
  let tiles = null;
  function grainTiles() {
    if (tiles) return tiles;
    tiles = [0, 1, 2, 3].map(() => {
      const c = document.createElement('canvas'); c.width = c.height = 192;
      const x = c.getContext('2d'), d = x.createImageData(192, 192);
      for (let i = 0; i < d.data.length; i += 4) { const v = 128 + (Math.random() - 0.5) * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
      x.putImageData(d, 0, 0); return c;
    });
    return tiles;
  }

  /** Dessine la source (drawFn) avec le look choisi, dans le rectangle 0,0,w,h. */
  function draw(ctx, s, w, h, t, drawFn) {
    const L = LOOKS[S.look] || LOOKS.naturel, k = Math.max(0, Math.min(1, Number(S.lookStrength)));
    ctx.save(); ctx.filter = filterOf(L, k); drawFn(); ctx.restore();
    ctx.save();
    // lumière douce (effet « portrait »)
    if (L.glow) { ctx.globalCompositeOperation = 'screen'; ctx.globalAlpha = L.glow * k; ctx.filter = `blur(${Math.round(w / 90)}px)`; drawFn(); ctx.filter = 'none'; }
    // tons chauds dans la peau et les lumières
    if (L.warm) { ctx.globalCompositeOperation = 'soft-light'; ctx.globalAlpha = L.warm * k; ctx.fillStyle = 'rgb(255,150,70)'; ctx.fillRect(0, 0, w, h); }
    // noirs relevés vers le bleu-vert (le « teal » du cinéma)
    if (L.lift) { ctx.globalCompositeOperation = 'lighten'; ctx.globalAlpha = k; ctx.fillStyle = L.lift; ctx.fillRect(0, 0, w, h); }
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    if (L.vignette) {
      const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.hypot(w, h) * 0.56);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${(L.vignette * k).toFixed(3)})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    }
    if (L.grain && w >= 640) {
      const tl = grainTiles()[Math.floor(t / 42) % 4];
      ctx.globalCompositeOperation = 'overlay'; ctx.globalAlpha = L.grain * k;
      ctx.fillStyle = ctx.createPattern(tl, 'repeat'); ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    }
    // bandes noires du format cinéma 2,39:1
    if (S.lookBars) { const bh = Math.max(0, (h - w / 2.39) / 2); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, bh); ctx.fillRect(0, h - bh, w, bh); }
    ctx.restore();
  }

  function init() {
    const sel = $('look'); if (!sel) return;
    sel.innerHTML = Object.entries(LOOKS).map(([k, L]) => `<option value="${k}">${esc(L.name)}</option>`).join('');
    bindInput('look', 'look'); bindInput('lookStrength', 'lookStrength');
    bindInput('lookBars', 'lookBars', 'checked'); bindInput('lookOnVideo', 'lookOnVideo', 'checked');
  }
  init();
  return { wants, draw, LOOKS };
})();
