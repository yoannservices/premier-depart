// Menu de Premier Départ : un seul objet, le registre de garde (papier réglé). Accueil = titre, Jouer, les 4 types de
// départ, puis les pages Matériel, Carrière, Conseils, Réglages. Pause, réglages, matériel et carrière sont des pages
// du même registre. Alerte = récepteur d'alerte et ticket de départ. Même #menu partout (gamepad.js le cible).
import { UPGRADES, GRADES } from '../economy/Economy.js';
import { OPTIONS, LEVELS, Q, get, setOption, setLevel, setShared, levelName, levelKey } from '../settings.js';

const TITLE = 'Premier Départ';
// types de départ ; null = tirage au sort (mission.pref vide, comme avant)
const DOORS = [
  ['feu', 'Feu d\'habitation', 'FPT, lance et ARI'],
  ['sap', 'Secours à personne', 'VSAV et bilan'],
  ['immeuble', 'Feu d\'immeuble', 'FPT et échelle EPA'],
  [null, 'Au hasard', 'le centre tire au sort'],
];
const ENGIN = { feu: 'FPT', sap: 'VSAV', immeuble: 'FPT + EPA' };
const PAGES = [['shop', 'Matériel'], ['career', 'Carrière'], ['help', 'Conseils'], ['gfx', 'Réglages']];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const opt = (attrs, label, on) => `<button ${attrs} class="${on ? 'sel' : ''}" aria-pressed="${on}">${label}</button>`;
const row = (label, note, items) => `<div class="opt"><div><b>${label}</b>${note ? `<small>${note}</small>` : ''}</div><span class="seg">${items.join('')}</span></div>`;
const pages = (cur) => `<ul class="lines">${PAGES.map(([t, n]) => `<li><button class="line" data-tab="${t}"${cur === t ? ' aria-current="page"' : ''}><span>${n}</span></button></li>`).join('')}</ul>`;

// lignes de data-controls (loader.js) : « # Titre » ouvre une section, « touche : action » sinon
const controlLines = () => (document.querySelector('script[data-controls]')?.dataset.controls || '').split('|').filter(Boolean);
function keySections() {
  const sections = [];
  for (const line of controlLines()) {
    if (line.startsWith('#') || !sections.length) sections.push({ title: line.startsWith('#') ? line.slice(1).trim() : 'Commandes', rows: [] });
    if (line.startsWith('#')) continue;
    const i = line.indexOf(':');
    sections[sections.length - 1].rows.push(i < 0 ? ['', line] : [line.slice(0, i).trim(), line.slice(i + 1).trim()]);
  }
  return sections.map((s) => `<section><h3>${esc(s.title)}</h3><dl>${s.rows.map(([k, v]) => `<dt>${k ? `<kbd>${esc(k)}</kbd>` : ''}</dt><dd>${esc(v)}</dd>`).join('')}</dl></section>`).join('');
}

export class Menu {
  constructor(game) {
    this.g = game; this.el = document.getElementById('menu'); this.open = false; this.tab = 'main'; this.screen = 'main';
    this.needReload = false; this.ticket = null;
    this.el.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const a = b.dataset;
      if (a.door !== undefined) this.depart(a.door || null);
      if (a.act === 'jouer') this.depart(null);
      if (a.act === 'partir') { this.g.started = true; this.screen = 'main'; this.toggle(false); }
      if (a.tab) { this.tab = a.tab; this.render(); this.el.querySelector('.panel')?.scrollTo(0, 0); }
      if (a.act === 'resume') this.toggle(false);
      if (a.act === 'reload') location.reload();
      if (a.buy) { const err = this.g.economy.buy(a.buy); this.g.toast(err ?? `${UPGRADES[a.buy].name} : acheté`, err ? 'warn' : 'ok'); this.g.applyUpgrades(); this.render(); }
      if (a.level) { const before = this.reloadKeys(); setLevel(a.level); this.afterGfx(before); }
      if (a.opt) { const before = this.reloadKeys(); setOption(a.opt, JSON.parse(a.v)); this.afterGfx(before); }
      if (a.shared) { const before = this.reloadKeys(); setShared(a.shared, JSON.parse(a.v)); this.afterGfx(before); }
      if (a.act === 'reset') { if (b.dataset.sure) { this.g.economy.reset(); this.g.applyUpgrades(); this.render(); this.g.toast('Nouvelle carrière', 'ok'); } else { b.dataset.sure = '1'; b.textContent = 'Confirmer : tout effacer'; } }
    });
    for (const ev of ['keydown', 'keyup']) this.el.addEventListener(ev, (e) => { if (e.key !== 'Escape' && e.key !== 'Tab') e.stopPropagation(); });
    // bouton Pause de l'écran de jeu (la touche Échap reste le même chemin)
    document.getElementById('pausebtn')?.addEventListener('click', (e) => { e.currentTarget.blur(); if (!this.open) this.toggle(true); });
  }
  reloadKeys() { return Object.keys(OPTIONS).filter((k) => OPTIONS[k].reload).map((k) => get(k)).join(); }
  afterGfx(before) { this.g.applyGfx(); if (this.reloadKeys() !== before) this.needReload = true; this.render(); }

  // la barre du site n'apparaît que sur l'accueil
  syncHome() { document.body.classList.toggle('home', this.open && this.screen === 'main' && this.tab === 'main' && !this.g.started); }

  toggle(v = !this.open) {
    this.open = v; this.el.style.display = v ? 'flex' : 'none';
    document.documentElement.classList.toggle('menu-open', v);   // le HUD se cache sous un menu
    if (v) { this.tab = 'main'; this.screen = 'main'; this.render(); document.exitPointerLock?.(); this.el.querySelector('.primary, .line')?.focus({ preventScroll: true }); }
    else { document.activeElement?.blur?.(); this.syncHome(); }
  }

  // départ : récepteur d'alerte et ticket ; « Partir » lance le jeu
  depart(type) {
    this.g.mission.pref = type;
    const door = DOORS.find(([t]) => t === type) ?? DOORS[3];
    this.ticket = { no: String(Math.floor(1000 + Math.random() * 9000)), time: new Date().toTimeString().slice(0, 5), label: door[1], engin: ENGIN[type] ?? 'à désigner' };
    this.screen = 'alert'; this.render();
    this.g.audio.ticket(); this.g.audio.alarm();
  }

  settingsRows() {
    const lv = levelName(), gm = document.documentElement.dataset.guide === '1';
    const rows = [
      row('Qualité graphique', lv === 'auto' ? `Auto : ${LEVELS[levelKey()].name} en cours` : '', [['auto', 'Auto'], ['haut', 'Haut'], ['moyen', 'Moyen'], ['bas', 'Bas']].map(([k, n]) => opt(`data-level="${k}"`, n, lv === k))),
      row('Ombres', '', [[true, 'Oui'], [false, 'Non']].map(([v, n]) => opt(`data-shared="shadows" data-v='${v}'`, n, Q.shadows === v))),
      row('Distance d\'affichage', '', [['court', 'Courte'], ['normal', 'Normale'], ['long', 'Longue']].map(([v, n]) => opt(`data-shared="dist" data-v='${JSON.stringify(v)}'`, n, Q.dist === v))),
      row('Petits objets lointains', '', [[true, 'Oui'], [false, 'Non']].map(([v, n]) => opt(`data-shared="small" data-v='${v}'`, n, Q.small === v))),
      row('Images par seconde', '', [[false, '60'], [true, '30']].map(([v, n]) => opt(`data-shared="fps30" data-v='${v}'`, n, Q.fps30 === v))),
      ...(gm ? [row('Guidage de conduite', '', [['both', 'Les deux'], ['haut', 'Flèche'], ['sol', 'Tracé'], ['none', 'Rien']].map(([v, n]) => opt(`data-shared="guide" data-v='${JSON.stringify(v)}'`, n, Q.guide === v)))] : []),
      ...Object.entries(OPTIONS).map(([k, o]) => row(o.label, o.reload ? 'Au rechargement' : '', o.values.map(([v, n]) => opt(`data-opt="${k}" data-v='${JSON.stringify(v)}'`, n, get(k) === v)))),
    ];
    return rows.join('');
  }

  homeView() {
    return `<main class="reg">
      <header class="reg-head"><span>Registre de garde</span><h1><small class="genre" style="display:block;font-size:max(14px,.32em);letter-spacing:.04em;line-height:1.6">Pompier</small>${TITLE}</h1></header>
      <div class="reg-body">
        <button class="primary" data-act="jouer">Jouer</button>
        <h2 class="sec">Départ</h2>
        <ul class="lines">${DOORS.map(([t, n, s], i) => `<li><button class="line" data-door="${t ?? ''}"><span>${i + 1}. ${n}</span><small>${s}</small></button></li>`).join('')}</ul>
        <h2 class="sec">Pages</h2>
        ${pages(null)}
      </div>
    </main>`;
  }

  pauseView() {
    return `<main class="reg">
      <header class="reg-head"><span>Pause</span><h1><small class="genre" style="display:block;font-size:max(14px,.32em);letter-spacing:.04em;line-height:1.6">Pompier</small>${TITLE}</h1></header>
      <div class="reg-body">
        <button class="primary" data-act="resume">Retour à l'intervention</button>
        <h2 class="sec">Pages</h2>
        ${pages(null)}
        ${this.needReload ? '<button class="line" data-act="reload"><span>Recharger pour appliquer les réglages</span></button>' : ''}
        <h2 class="sec">Partie</h2>
        <ul class="lines"><li><button class="line danger" data-act="reset"><span>Nouvelle carrière</span></button></li></ul>
      </div>
    </main>`;
  }

  alertView() {
    const d = this.ticket;
    return `<div class="alert-view">
      <div class="recepteur" role="status"><small>Récepteur d'alerte</small><b>18</b><span>${esc(d.label)}</span></div>
      <article class="bon"><p class="bon-head">Ticket de départ</p>
        <dl><dt>Numéro</dt><dd>${d.no}</dd><dt>Heure</dt><dd>${d.time}</dd><dt>Ordre</dt><dd>${esc(d.label)}</dd><dt>Engin</dt><dd>${d.engin}</dd></dl></article>
      <button class="primary" data-act="partir">Partir</button>
    </div>`;
  }

  sheet(t) {
    const e = this.g.economy;
    const back = `<footer class="reg-foot"><button class="line" data-tab="main"><span>Retour</span></button></footer>`;
    let title, body = '';
    if (t === 'gfx') { title = 'Réglages'; body = `<div class="opts">${this.settingsRows()}</div>` + (this.needReload ? '<button class="primary" data-act="reload">Recharger pour appliquer</button>' : ''); }
    if (t === 'shop') {
      title = 'Matériel';
      body = `<p class="sum">Argent : <b>${Math.round(e.d.money)} €</b> · Grade : ${e.grade}</p>` + Object.entries(UPGRADES).map(([id, u]) => {
        const n = e.d.up[id], full = n >= u.max, lock = e.gradeIndex < u.grade;
        return `<div class="item"><div><b>${u.name}</b>${u.max > 1 ? ` (${n}/${u.max})` : ''}<small>${u.desc}${lock ? ` · ${GRADES[u.grade].name} requis` : ''}</small></div>
          <button class="price" data-buy="${id}" ${full || lock ? 'disabled' : ''}>${full ? 'Acquis' : `${u.price} €`}</button></div>`;
      }).join('');
    }
    if (t === 'career') {
      title = 'Carrière';
      body = `<dl class="stats-list"><dt>Grade</dt><dd>${e.grade}</dd><dt>Expérience</dt><dd>${e.d.xp} XP</dd><dt>Interventions</dt><dd>${e.d.missions}</dd><dt>Victimes sauvées</dt><dd>${e.d.saved}</dd></dl>
        <p class="note">Grades : ${GRADES.map((g) => `${g.name} (${g.xp} XP)`).join(' · ')}</p>
        <button class="line danger" data-act="reset"><span>Nouvelle carrière</span></button>`;
    }
    if (t === 'help') {
      title = 'Conseils';
      body = `<div class="help-grid"><div class="help-text">
        <p>Incendie : FPT, lance et ARI. Victimes à sortir de la fumée, au sol ou aux balcons (nacelle de l'EPA, F à l'arrière).</p>
        <p>Secours à personne : VSAV, bilan (F maintenu), brancard, urgences.</p>
        <p>Binôme : 1 lance · 2 reconnaissance · 3 ventiler · 4 regroupement. Reste accroupi (X) sous la fumée.</p></div>
        <div class="keys">${keySections()}</div></div>`;
    }
    return `<main class="reg reg-page${t === 'help' ? ' reg-wide' : ''}">
      <header class="reg-head"><span>${TITLE}</span><h1>${title}</h1></header>
      <div class="reg-body">${body}</div>${back}</main>`;
  }

  render() {
    const t = this.tab;
    let view;
    if (this.screen === 'alert') view = this.alertView();
    else if (t === 'main') view = this.g.started ? this.pauseView() : this.homeView();
    else view = this.sheet(t);
    this.el.innerHTML = `<div class="panel">${view}</div>`;
    this.syncHome();
  }
}
