/* Petits outils partagés : DOM, dates, annonces. */

export var $ = function (id) {
  return document.getElementById(id);
};

/** Crée un élément : h('button', { class: 'chip', type: 'button' }, 'Texte', enfant...) */
export function h(tag, attrs) {
  var el = document.createElement(tag);
  if (attrs)
    Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'class') el.className = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (k === 'text') el.textContent = v;
      else el.setAttribute(k, v === true ? '' : v);
    });
  for (var i = 2; i < arguments.length; i++) {
    var c = arguments[i];
    if (c === null || c === undefined || c === false) continue;
    (Array.isArray(c) ? c : [c]).forEach(function (x) {
      if (x !== null && x !== undefined && x !== false)
        el.appendChild(typeof x === 'string' ? document.createTextNode(x) : x);
    });
  }
  return el;
}

/** Icône dessinée (app.css, .ic-<nom>), teintée par la couleur du texte ; décorative, donc ignorée des lecteurs d'écran. */
export function ic(nom) {
  return h('span', { class: 'ic ic-' + nom, 'aria-hidden': 'true' });
}

/* Thème choisi sur cet appareil (auto, clair, sombre), commun à l'appli et à la page carte */
var THEME = 'esam-debrief-theme';
export var THEMES = ['auto', 'clair', 'sombre'];
export function lireTheme() {
  var t = 'auto';
  try {
    t = localStorage.getItem(THEME) || 'auto';
  } catch (e) {}
  return THEMES.indexOf(t) < 0 ? 'auto' : t;
}
export function appliquerTheme(t) {
  var root = document.documentElement;
  if (t === 'clair') root.setAttribute('data-theme', 'light');
  else if (t === 'sombre') root.setAttribute('data-theme', 'dark');
  else root.removeAttribute('data-theme');
}
export function garderTheme(t) {
  try {
    localStorage.setItem(THEME, t);
  } catch (e) {}
}

/** La hauteur réelle du bandeau (titre, bandeau hors ligne) cale ce qui colle dessous : onglets, carte. */
export function suivreBandeau() {
  var band = document.querySelector('.band');
  if (!band) return;
  var poser = function () {
    document.documentElement.style.setProperty('--band-h', band.offsetHeight + 'px');
  };
  poser();
  if (typeof ResizeObserver === 'function') new ResizeObserver(poser).observe(band);
  else window.addEventListener('resize', poser);
}

/** Rangée de pastilles à choix unique (filtres) : options [{ v, l }], attribut data-<nom>. */
export function choice(name, label, options, get, set) {
  var lid = 'lbl-' + name;
  var box = h('div', { class: 'chips small', role: 'group', 'aria-labelledby': lid, id: 'f-' + name });
  function draw() {
    box.textContent = '';
    options.forEach(function (o) {
      var attrs = { type: 'button', class: 'chip', 'aria-pressed': get() === o.v ? 'true' : 'false' };
      attrs['data-' + name] = o.v;
      attrs.onclick = function () {
        set(o.v);
        draw();
      };
      box.appendChild(h('button', attrs, o.l));
    });
  }
  draw();
  return h('div', { class: 'f' }, h('p', { class: 'f-l', id: lid }, label), box);
}

export function frDate(iso) {
  var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  return m ? m[3] + '/' + m[2] + '/' + m[1] : '';
}
export function hm(iso) {
  var d = new Date(iso);
  return isNaN(d) ? '' : d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}
export function dateTime(iso) {
  var d = new Date(iso);
  return isNaN(d)
    ? ''
    : d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }) +
        ' ' +
        d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

// Message bref annoncé aux lecteurs d'écran et affiché en bas d'écran, le temps de le lire : 4 s au moins, plus
// longtemps pour un message long (une erreur dit sa cause et comment en sortir)
var toastTimer = 0;
export function toast(msg) {
  var t = $('toast');
  if (!t) return;
  t.hidden = true;
  t.textContent = msg;
  void t.offsetWidth;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(
    function () {
      t.hidden = true;
    },
    Math.min(12000, Math.max(2500, 1200 + String(msg).length * 70))
  );
}

/** Lien « Aller au contenu » : place le focus sur le contenu sans toucher à l'adresse, qui sert au routage. */
export function lienEvitement() {
  var lien = document.querySelector('.skip');
  if (!lien) return;
  lien.addEventListener('click', function (e) {
    e.preventDefault();
    var app = $('app');
    app.focus({ preventScroll: true });
    app.scrollIntoView({ block: 'start' });
  });
}
