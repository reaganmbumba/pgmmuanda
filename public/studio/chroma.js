/* Je suis KCCiste Studio — incrustation (fond vert, bleu ou d'une autre couleur unie).
 * La couleur du fond d'une caméra est retirée (WebGL, rapide) et remplacée par un arrière-plan :
 * le fond de l'écran d'attente (animé, photo ou vidéo) ou une autre source (image, vidéo, écran).
 */
'use strict';
const Chroma = (() => {
  const D = { keyColor: 'vert', keyRgb: [0, 177, 64], keySim: 0.12, keySmooth: 0.08, keySpill: 0.6, keyBg: 'fond' };
  for (const k in D) if (!(k in S)) S[k] = structuredClone(D[k]);
  const PRESET = { vert: [0, 177, 64], bleu: [0, 71, 187] };
  let picking = false;

  /* ---------- WebGL : un petit programme par source ---------- */
  const VS = 'attribute vec2 p; varying vec2 uv; void main(){ uv = vec2((p.x+1.0)/2.0, 1.0-(p.y+1.0)/2.0); gl_Position = vec4(p,0.0,1.0); }';
  const FS = `precision mediump float; varying vec2 uv; uniform sampler2D tex; uniform vec2 key; uniform float sim, smoothv, spill;
    vec2 cbcr(vec3 c){ return vec2(dot(c, vec3(-0.168736,-0.331264,0.5)), dot(c, vec3(0.5,-0.418688,-0.081312))); }
    void main(){
      vec4 c = texture2D(tex, uv);
      float d = distance(cbcr(c.rgb), key);
      float a = smoothstep(sim, sim + smoothv, d);
      // reflets de la couleur du fond sur la personne : on les grise
      float s = (1.0 - smoothstep(sim, sim + smoothv + 0.12, d)) * spill;
      float l = dot(c.rgb, vec3(0.299,0.587,0.114));
      vec3 rgb = mix(c.rgb, vec3(l), s);
      gl_FragColor = vec4(rgb * a, a);
    }`;
  function makeGl(s) {
    const cv = document.createElement('canvas');
    const gl = cv.getContext('webgl', { premultipliedAlpha: true, preserveDrawingBuffer: true, alpha: true });
    if (!gl) return null;
    const sh = (type, src) => { const o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o); return o; };
    const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return null;
    gl.useProgram(pr);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const tx = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tx);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const u = (n) => gl.getUniformLocation(pr, n);
    return { cv, gl, uKey: u('key'), uSim: u('sim'), uSmooth: u('smoothv'), uSpill: u('spill'), t: -1 };
  }
  const cbcr = ([r, g, b]) => [(-0.168736 * r - 0.331264 * g + 0.5 * b) / 255, (0.5 * r - 0.418688 * g - 0.081312 * b) / 255];

  /** Image de la source sans son fond (canvas transparent), mise à jour une fois par image. */
  function keyed(s, t) {
    if (!s._kg) s._kg = makeGl(s) || 'x';
    const k = s._kg; if (k === 'x') return s.el;
    if (k.t === t) return k.cv;
    const [sw, sh] = srcSize(s.el); const sc = Math.min(1, 1280 / sw);
    const w = Math.round(sw * sc), h = Math.round(sh * sc);
    if (k.cv.width !== w || k.cv.height !== h) { k.cv.width = w; k.cv.height = h; }
    const gl = k.gl; gl.viewport(0, 0, w, h);
    try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, s.el); } catch { return s.el; }
    const rgb = S.keyColor === 'choisie' ? S.keyRgb : PRESET[S.keyColor] || PRESET.vert;
    gl.uniform2fv(k.uKey, cbcr(rgb)); gl.uniform1f(k.uSim, Number(S.keySim)); gl.uniform1f(k.uSmooth, Number(S.keySmooth)); gl.uniform1f(k.uSpill, Number(S.keySpill));
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    k.t = t;
    return k.cv;
  }

  let depth = 0;
  /** Dessine l'arrière-plan choisi à la place du fond de couleur. */
  function drawBg(ctx, s, w, h, t) {
    const bg = S.keyBg !== 'fond' ? byId(S.keyBg) : null;
    if (bg && bg.id !== s.id && depth < 1) { depth++; try { drawSource(ctx, bg, w, h, t); } finally { depth--; } }
    else Fonds.draw(ctx, w, h, t);
  }
  const wants = (s) => !!(s && s.keyOn && !picking && isReady(s.el));

  /* ---------- formulaire ---------- */
  const keyable = () => sources.filter((s) => ['phone', 'device', 'remote', 'video', 'youtube'].includes(s.kind));
  function renderSel() {
    const sel = $('keySrc'), bg = $('keyBg'); if (!sel) return;
    const cur = sel.value, list = keyable();
    sel.innerHTML = list.length ? list.map((s) => `<option value="${esc(s.id)}">${s.keyOn ? '🟩 ' : ''}${esc(s.name)}</option>`).join('') : '<option value="">Aucune caméra pour l\'instant</option>';
    if (list.some((s) => s.id === cur)) sel.value = cur;
    bg.innerHTML = '<option value="fond">Fond de l\'écran d\'attente (animé, photo ou vidéo)</option>' + sources.filter((s) => ['image', 'video', 'screen', 'youtube'].includes(s.kind)).map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('');
    bg.value = byId(S.keyBg) || S.keyBg === 'fond' ? S.keyBg : 'fond';
    const s = byId(sel.value); $('keyOn').checked = !!s?.keyOn;
    $('keyRgbBox').hidden = S.keyColor !== 'choisie';
    $('keySwatch').style.background = `rgb(${S.keyRgb.join(',')})`;
  }
  function pick() {
    const s = byId($('keySrc').value); if (!s) { toast('Ajoutez d\'abord la caméra.', 'err'); return; }
    setPreview(s.id); picking = true;
    toast('Cliquez sur le fond, dans l\'image d\'APERÇU (à gauche).', '', 6000);
    $('pvw').style.cursor = 'crosshair';
  }
  function onPvwClick(e) {
    if (!picking) return;
    const c = $('pvw'), r = c.getBoundingClientRect();
    const x = Math.round((e.clientX - r.left) * c.width / r.width), y = Math.round((e.clientY - r.top) * c.height / r.height);
    const d = c.getContext('2d').getImageData(Math.max(0, x - 3), Math.max(0, y - 3), 7, 7).data;
    let R = 0, G = 0, B = 0, n = 0; for (let i = 0; i < d.length; i += 4) { R += d[i]; G += d[i + 1]; B += d[i + 2]; n++; }
    S.keyRgb = [Math.round(R / n), Math.round(G / n), Math.round(B / n)]; S.keyColor = 'choisie'; $('keyColor').value = 'choisie';
    picking = false; c.style.cursor = '';
    const s = byId($('keySrc').value); if (s) s.keyOn = true;
    save(); renderSel(); toast('Couleur du fond choisie : l\'incrustation est allumée.', 'ok', 3000);
  }

  function init() {
    if (!$('keySrc')) return;
    bindInput('keyColor', 'keyColor', 'value', renderSel);
    bindInput('keySim', 'keySim'); bindInput('keySmooth', 'keySmooth'); bindInput('keySpill', 'keySpill');
    $('keyBg').onchange = (e) => { S.keyBg = e.target.value; save(); };
    $('keySrc').onfocus = renderSel; $('keyBg').onfocus = renderSel;
    $('keySrc').onchange = renderSel;
    $('keyOn').onchange = (e) => { const s = byId($('keySrc').value); if (!s) { e.target.checked = false; toast('Ajoutez d\'abord la caméra.', 'err'); return; } s.keyOn = e.target.checked; renderSel(); };
    $('keyPick').onclick = pick;
    $('pvw').addEventListener('click', onPvwClick);
    let sig = ''; setInterval(() => { const n = sources.map((s) => s.id).join(); if (n !== sig) { sig = n; renderSel(); } }, 1500);
    renderSel();
  }
  init();
  return { wants, keyed, drawBg };
})();
