/* KCC Pika Pende Studio — VERSION WEB (navigateur).
 *
 * La régie de l'application PC fonctionne telle quelle dans Chrome ou Edge.
 * Ce fichier remplace, dans le navigateur, ce que l'application PC fait avec Node :
 *  - partage d'écran (getDisplayMedia) ;
 *  - enregistrement de l'antenne → fichier .webm dans « Téléchargements » ;
 *  - clips (mémoire des dernières secondes) → .webm + version verticale ;
 *  - codes QR à l'écran (générateur intégré) ;
 *  - garder l'écran allumé (Wake Lock).
 * Ce qui demande l'application PC : téléphones caméras et télécommande (serveur Wi-Fi),
 * diffusion directe vers YouTube / Facebook (ffmpeg), commentaires YouTube, source YouTube.
 * Chargé AVANT regie.js : les fonctions de la régie (addSource, toast, modal…) sont
 * appelées seulement plus tard, quand on clique.
 */
'use strict';
const Web = (() => {
  const APP_PC = 'Pika-Pende-Studio-Setup.exe';
  const z = (n) => String(n).padStart(2, '0');
  const horodatage = () => { const d = new Date(); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}_${z(d.getHours())}h${z(d.getMinutes())}`; };
  function telecharger(blob, nom) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nom;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 120000);
  }

  /* ---------- code QR (bibliothèque qrcode-generator intégrée) ---------- */
  async function qr(texte) {
    try {
      const q = window.qrcode(0, 'M'); q.addData(String(texte || ' '), 'Byte'); q.make();
      const n = q.getModuleCount(), cell = Math.max(4, Math.floor(400 / (n + 8)));
      const c = document.createElement('canvas'); c.width = c.height = (n + 8) * cell;
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#000';
      for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) x.fillRect((k + 4) * cell, (r + 4) * cell, cell, cell);
      return c.toDataURL('image/png');
    } catch (e) { return ''; }
  }

  /* ---------- liens et dossiers ---------- */
  function openUrl(u) { if (window.kcc) return window.kcc.openUrl(u); window.open(u, '_blank', 'noopener'); }
  function openFolder() { toast('Dans la version web, les fichiers arrivent dans le dossier « Téléchargements » du navigateur.', '', 6000); }

  /* ---------- garder l'écran allumé ---------- */
  let verrou = null;
  async function keepAwake(on) {
    try {
      if (on && !verrou && navigator.wakeLock) verrou = await navigator.wakeLock.request('screen');
      if (!on && verrou) { await verrou.release(); verrou = null; }
    } catch (e) {}
  }

  /* ---------- partage d'écran ---------- */
  async function addScreen() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) { toast('Le partage d\'écran n\'est pas disponible dans ce navigateur.', 'err'); return; }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: true });
      const el = document.createElement('video'); el.muted = true; el.playsInline = true; el.srcObject = stream; el.play().catch(() => {});
      const nom = stream.getVideoTracks()[0].label || 'Écran';
      const s = addSource({ id: 'scr' + (++srcSeq), kind: 'screen', name: '🖥️ ' + nom, el, stream });
      stream.getVideoTracks()[0].addEventListener('ended', () => toast('Le partage d\'écran est arrêté.', '', 4000));
      setPreview(s.id);
    } catch (e) { if (e.name !== 'NotAllowedError') toast('Capture d\'écran impossible : ' + e.message, 'err'); }
  }

  /* ---------- enregistrement de l'antenne (fichier .webm) ---------- */
  let rec = null, morceaux = [], debut = 0, minuterie = 0;
  async function recToggle() {
    if (!rec) {
      morceaux = [];
      try { rec = makeRecorder((buf) => morceaux.push(buf)); } catch (e) { toast('Enregistrement impossible : ' + e.message, 'err'); return; }
      rec.start(1000); debut = Date.now();
      $('recBtn').classList.add('on'); $('recBtn').textContent = '⏹ Arrêter l\'enregistrement'; $('recPill').hidden = false;
      minuterie = setInterval(() => { $('recTime').textContent = dur(Date.now() - debut); }, 500);
      logLine('Enregistrement démarré (version web)');
    } else {
      const r = rec; rec = null; clearInterval(minuterie);
      await new Promise((res) => { r.addEventListener('stop', () => setTimeout(res, 600), { once: true }); r.stop(); });
      $('recBtn').classList.remove('on'); $('recBtn').textContent = '⏺ Enregistrer'; $('recPill').hidden = true;
      const nom = `KCC-Pika-Pende_${horodatage()}.webm`;
      telecharger(new Blob(morceaux, { type: 'video/webm' }), nom); morceaux = [];
      toast('Enregistré : ' + nom + ' (dossier Téléchargements).', 'ok', 10000);
      logLine('Enregistrement : ' + nom);
    }
  }
  const recEnCours = () => !!rec;

  /* ---------- clips : on rejoue les morceaux en mémoire et on les ré-enregistre ---------- */
  function duree(blob) {
    return new Promise((res) => {
      const v = document.createElement('video'); v.preload = 'metadata'; v.muted = true; v.src = URL.createObjectURL(blob);
      const fin = (d) => { URL.revokeObjectURL(v.src); res(isFinite(d) ? d : 15); };
      v.onloadedmetadata = () => {
        if (isFinite(v.duration)) return fin(v.duration);
        v.ondurationchange = () => { if (isFinite(v.duration)) fin(v.duration); };
        v.currentTime = 1e101;           // astuce Chrome : calcule la durée réelle d'un .webm enregistré
        setTimeout(() => fin(v.duration), 3000);
      };
      v.onerror = () => fin(15);
    });
  }
  function couvrir(x, el, w, h, contenir) {
    const sw = el.videoWidth, sh = el.videoHeight; if (!sw) return;
    const k = contenir ? Math.min(w / sw, h / sh) : Math.max(w / sw, h / sh);
    x.drawImage(el, (w - sw * k) / 2, (h - sh * k) / 2, sw * k, sh * k);
  }
  async function clipSave({ segments, seconds, vertical, width, height }) {
    try {
      const blobs = segments.map((b) => new Blob([b], { type: 'video/webm' }));
      const durees = await Promise.all(blobs.map(duree));
      const total = durees.reduce((a, b) => a + b, 0);
      let saut = Math.max(0, total - seconds);
      toast(`🎬 Préparation du clip : environ ${Math.round(Math.min(total, seconds))} s, laissez la page ouverte…`, '', 6000);

      const cv = document.createElement('canvas'); cv.width = width; cv.height = height; const cx = cv.getContext('2d');
      const avecVertical = vertical && vertical !== 'non' && vertical !== 'off' && vertical !== 'aucun';
      const cvV = document.createElement('canvas'); cvV.width = 720; cvV.height = 1280; const cxV = cvV.getContext('2d');
      const ac = new AudioContext(); const dest = ac.createMediaStreamDestination();
      const v = document.createElement('video'); v.playsInline = true;
      ac.createMediaElementSource(v).connect(dest);
      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus') ? 'video/webm;codecs=vp9,opus' : 'video/webm';
      const faire = (c) => { const r = new MediaRecorder(new MediaStream([c.captureStream(30).getVideoTracks()[0], ...dest.stream.getAudioTracks()]), { mimeType: mime, videoBitsPerSecond: 8e6 }); const parts = []; r.ondataavailable = (e) => e.data.size && parts.push(e.data); r.parts = parts; return r; };
      const rA = faire(cv), rV = avecVertical ? faire(cvV) : null;
      let actif = true;
      const dessiner = () => {
        if (!actif) return;
        if (v.videoWidth){
          cx.drawImage(v, 0, 0, width, height);
          if (rV){
            cxV.fillStyle = '#000'; cxV.fillRect(0, 0, 720, 1280);
            if (vertical === 'centre') couvrir(cxV, v, 720, 1280, false);
            else { cxV.save(); cxV.filter = 'blur(28px) brightness(.6)'; couvrir(cxV, v, 720, 1280, false); cxV.restore(); couvrir(cxV, v, 720, 1280, true); }
          }
        }
        requestAnimationFrame(dessiner);
      };
      let demarre = false;
      for (let i = 0; i < blobs.length; i++) {
        if (saut >= durees[i]) { saut -= durees[i]; continue; }
        v.src = URL.createObjectURL(blobs[i]);
        await new Promise((res) => { v.onloadeddata = res; v.onerror = res; });
        if (saut > 0){ await new Promise((res) => { v.onseeked = res; v.currentTime = saut; setTimeout(res, 2000); }); saut = 0; }
        if (!demarre){ demarre = true; dessiner(); rA.start(1000); if (rV) rV.start(1000); }
        await v.play().catch(() => {});
        await new Promise((res) => { v.onended = res; setTimeout(res, (durees[i] + 3) * 1000); });
        URL.revokeObjectURL(v.src);
      }
      actif = false;
      const arreter = (r) => new Promise((res) => { if (!r || r.state === 'inactive') return res(); r.onstop = res; r.stop(); });
      await arreter(rA); await arreter(rV); ac.close();
      const nom = `Clip-KCC-Pika-Pende_${horodatage()}.webm`;
      telecharger(new Blob(rA.parts, { type: 'video/webm' }), nom);
      let court = '';
      if (rV){ court = `Clip-vertical-KCC-Pika-Pende_${horodatage()}.webm`; setTimeout(() => telecharger(new Blob(rV.parts, { type: 'video/webm' }), court), 800); }
      return { ok: true, file: nom, short: court };
    } catch (e) { return { ok: false, error: e.message }; }
  }
  const openClips = openFolder;

  /* ---------- diffusion en direct : explication + fenêtre antenne ---------- */
  let fluxFenetre = null;
  function fenetreAntenne() {
    const f = window.open('', 'antenneKCC', 'width=1280,height=720');
    if (!f) { toast('Le navigateur a bloqué la fenêtre : autorisez les fenêtres pop-up pour cette page.', 'err', 7000); return; }
    f.document.open();
    f.document.write('<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>ANTENNE – KCC Pika Pende Studio</title></head><body style="margin:0;background:#000;overflow:hidden"><video autoplay muted playsinline style="width:100vw;height:100vh;object-fit:contain;cursor:zoom-in" title="Double-clic : plein écran" ondblclick="this.requestFullscreen()"></video></body></html>');
    f.document.close();
    if (!fluxFenetre) fluxFenetre = pgm.captureStream(30);
    const v = f.document.querySelector('video'); v.srcObject = fluxFenetre; v.play().catch(() => {});
  }
  async function liveInfo() {
    const choix = await modal('Diffuser en direct sur YouTube', `
      <p>Un navigateur ne peut pas envoyer le direct directement à YouTube ou Facebook. Deux solutions :</p>
      <ol>
        <li><b>L'application PC « KCC Pika Pende Studio »</b> (${APP_PC}) : même régie, avec le bouton « Passer en direct », les téléphones caméras et la télécommande.</li>
        <li><b>Avec OBS Studio</b> : ouvrez la <b>fenêtre antenne</b>, puis dans OBS ajoutez « Capture de fenêtre » sur cette fenêtre et lancez le direct depuis OBS.</li>
      </ol>
      <p class="muted small">Vous pouvez aussi <b>enregistrer</b> l'antenne (bouton « Enregistrer ») et envoyer la vidéo sur YouTube après le culte.</p>`,
      [{ label: 'Fermer', value: null, cls: 'ghost' }, { label: '🖥 Ouvrir la fenêtre antenne', value: 'fen', cls: 'gold' }]);
    if (choix === 'fen') fenetreAntenne();
  }

  /* ---------- onglet Téléphones : explication ---------- */
  function phonesNotice() {
    const pane = document.querySelector('[data-pane="phones"]'); if (!pane) return;
    pane.querySelector('.qrcard')?.setAttribute('hidden', '');
    pane.querySelector('.steps')?.setAttribute('hidden', '');
    const rc = $('remoteShow')?.closest('.card'); if (rc) rc.hidden = true;
    const carte = document.createElement('div'); carte.className = 'card';
    carte.innerHTML = `<h3>🌐 Version web de la régie</h3>
      <p class="small">Les <b>téléphones caméras</b> et la <b>télécommande</b> passent par le Wi-Fi de l'église : ils demandent l'application PC <b>${APP_PC}</b>.</p>
      <p class="small">Ici, utilisez les webcams et caméras USB, l'écran du PC, les images et les vidéos (bouton « ＋ Ajouter une source »), et l'<b>invité à distance</b> plus bas.</p>
      <button class="btn small gold" id="webFenetre">🖥 Ouvrir la fenêtre antenne (2ᵉ écran, OBS)</button>`;
    pane.prepend(carte);
    $('webFenetre').onclick = fenetreAntenne;
  }

  return { qr, openUrl, openFolder, keepAwake, addScreen, recToggle, recEnCours, clipSave, openClips, liveInfo, phonesNotice, fenetreAntenne };
})();
