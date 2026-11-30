/* Je suis KCCiste Studio — direct programmé (onglet Diffusion) :
 * à l'heure choisie (moins l'avance), la régie passe en direct toute seule avec l'écran d'attente
 * et le compte à rebours, lance le générique à l'heure du culte, enregistre si demandé,
 * et peut arrêter le direct après une durée. Le PC doit rester allumé, régie ouverte.
 */
'use strict';
const Prog = (() => {
  const D = { progOn: false, progAt: '', progLead: '10', progEnd: 'generique', progDur: '0', progRec: true };
  for (const k in D) if (!(k in S)) S[k] = D[k];
  let phase = 'idle'; // idle | waiting | live
  let liveAt = 0, recByUs = false;

  const target = () => { const t = S.progAt ? new Date(S.progAt).getTime() : NaN; return Number.isFinite(t) ? t : 0; };
  const hm = (ts) => new Date(ts).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  function ui() {
    const st = $('progState'); if (!st) return;
    const T = target();
    if (!S.progOn) { st.textContent = 'non programmé'; st.classList.remove('on'); $('progArm').textContent = '⏰ Programmer'; $('progInfo').textContent = ''; return; }
    st.classList.add('on'); $('progArm').textContent = '✕ Annuler la programmation';
    if (phase === 'live') { st.textContent = 'en direct'; $('progInfo').textContent = Number(S.progDur) ? `Arrêt automatique vers ${new Date(T + Number(S.progDur) * 60000).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}.` : 'Le direct continue jusqu\'à ce que vous l\'arrêtiez.'; return; }
    const startAt = T - Number(S.progLead) * 60000, left = startAt - Date.now();
    st.textContent = 'programmé';
    const h = Math.floor(left / 3600000), m = Math.floor(left % 3600000 / 60000), sec = Math.floor(left % 60000 / 1000);
    $('progInfo').textContent = `Culte ${hm(T)}. Passage en direct ${Number(S.progLead) ? Number(S.progLead) + ' min avant, ' : ''}dans ${h ? h + ' h ' : ''}${m} min ${String(sec).padStart(2, '0')} s. Laissez le PC allumé et la régie ouverte.`;
  }
  function arm() {
    if (S.progOn) { S.progOn = false; phase = 'idle'; save(); (api || Web).keepAwake(false); ui(); toast('Programmation annulée.', '', 3000); return; }
    const T = target();
    if (!T) { toast('Choisissez la date et l\'heure du culte.', 'err'); return; }
    if (T - Number(S.progLead) * 60000 < Date.now() - 60000) { toast('Cette heure est déjà passée.', 'err'); return; }
    if (!Live.hasDest()) { switchTab('out'); toast('Avant de programmer : cochez YouTube (ou une autre destination) et sa clé de flux, ci-dessus.', 'err', 8000); return; }
    S.progOn = true; phase = 'waiting'; save(); (api || Web).keepAwake(true); ui();
    logLine('Direct programmé : culte ' + hm(T));
    toast('⏰ Direct programmé. Laissez le PC allumé et la régie ouverte.', 'ok', 6000);
  }
  async function goLive(T) {
    phase = 'live'; liveAt = Date.now(); ui();
    logLine('Direct programmé : passage en direct');
    if (pgmId !== 'standby') take('standby', 'fade');
    if (Live.state() === 'off') await Live.start();
    if (S.progRec && typeof Rec === 'object' && !Rec.on()) { try { await Rec.toggle(); recByUs = true; } catch {} }
    if (typeof Culte === 'object' && T > Date.now() + 5000) Culte.countdownTo(T, S.progEnd);
    else if (S.progEnd === 'generique' && typeof Tv === 'object') Tv.playIntro();
    else if (S.progEnd === 'apercu' && pvwId && pvwId !== pgmId) take(pvwId, 'fade');
  }
  async function finish() {
    logLine('Direct programmé : fin (durée atteinte)');
    if (typeof Tv === 'object') Tv.showEnd();
    await new Promise((r) => setTimeout(r, 15000)); // générique de fin à l'écran
    if (Live.state() !== 'off') await Live.stop();
    if (recByUs && Rec.on()) { await Rec.toggle(); }
    recByUs = false; S.progOn = false; phase = 'idle'; save(); (api || Web).keepAwake(false); ui();
  }
  setInterval(() => {
    if (!S.progOn) return;
    const T = target(), startAt = T - Number(S.progLead) * 60000, now = Date.now();
    if (phase === 'waiting' && now >= startAt) {
      if (now > T + 30 * 60000) { S.progOn = false; phase = 'idle'; save(); (api || Web).keepAwake(false); logLine('Direct programmé manqué (régie fermée à l\'heure prévue).'); ui(); return; }
      goLive(T);
    } else if (phase === 'live' && Number(S.progDur) && now >= T + Number(S.progDur) * 60000) { phase = 'ending'; finish(); }
    ui();
  }, 1000);

  function init() {
    if (!$('progArm')) return;
    bindInput('progAt', 'progAt', 'value', ui); bindInput('progLead', 'progLead', 'value', ui); bindInput('progEnd', 'progEnd');
    bindInput('progDur', 'progDur', 'value', ui); bindInput('progRec', 'progRec', 'checked');
    $('progArm').onclick = arm;
    // régie rouverte avant l'heure : la programmation reprend
    if (S.progOn) { const T = target(); if (T && T + 30 * 60000 > Date.now()) { phase = 'waiting'; (api || Web).keepAwake(true); } else { S.progOn = false; save(); } }
    ui();
  }
  init();
  return { arm, phase: () => phase };
})();
