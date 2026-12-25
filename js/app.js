/* Point d'entrée : chargement du questionnaire, écrans (accueil et historique, consultation, rôle, à chaud, phases à
 * froid, note, tableau de bord, synchronisation), navigation par l'adresse (#/...), enregistrement automatique, import
 * de notes Obsidian, synchronisation en ligne quand elle est activée. */
import * as M from './model.js';
import * as store from './store.js';
import { toMarkdown, fileName } from './markdown.js';
import { copyText, download, share } from './exporter.js';
import { renderEntete, renderQuestion, renderRemarks, confirmButton, fillPosition } from './form.js';
import { $, h, hm, dateTime, toast, choice } from './util.js';
import { APP_VERSION } from './version.js';
import { CHOIX_ROLE } from './config.js';
import { filterFiches, years, ficheResume, ETATS } from './history.js';
import { douzeDerniersMois } from './tendances.js';
import { tableau } from './tableau.js';
import { readNote, decision } from './importer.js';
import { noteNodes } from './view.js';
import * as cloud from './cloud.js';
import * as cartes from './cartes.js';

var q = null;
var cur = null; // fiche ouverte
var reg = []; // fonctions de mise à jour de l'écran affiché
var saveTimer = 0;
var app = $('app');

/* ---------- Thème ---------- */

var THEME = 'esam-debrief-theme';
var THEMES = ['auto', 'clair', 'sombre'];
function applyTheme(t) {
  var root = document.documentElement;
  if (t === 'clair') root.setAttribute('data-theme', 'light');
  else if (t === 'sombre') root.setAttribute('data-theme', 'dark');
  else root.removeAttribute('data-theme');
  var b = $('themeBtn');
  b.textContent = 'Thème : ' + t;
  b.setAttribute('aria-label', 'Thème ' + t + ', toucher pour changer');
}
function initTheme() {
  var t = 'auto';
  try {
    t = localStorage.getItem(THEME) || 'auto';
  } catch (e) {}
  if (THEMES.indexOf(t) < 0) t = 'auto';
  applyTheme(t);
  $('themeBtn').addEventListener('click', function () {
    t = THEMES[(THEMES.indexOf(t) + 1) % THEMES.length];
    try {
      localStorage.setItem(THEME, t);
    } catch (e) {}
    applyTheme(t);
  });
}

/* ---------- Rôle courant (par fiche, le temps de la session) ---------- */

var ROLES = 'esam-debrief-roles';
var CHOIX = 'esam-debrief-choix-role';

/** Choix du rôle proposé ? Réglage de js/config.js (CHOIX_ROLE), qu'un appareil peut forcer (« 1 » ou « 0 »). */
function choixRole() {
  try {
    var v = localStorage.getItem(CHOIX);
    if (v === '1' || v === '0') return v === '1';
  } catch (e) {}
  return CHOIX_ROLE;
}
function roles() {
  try {
    return JSON.parse(sessionStorage.getItem(ROLES) || '{}');
  } catch (e) {
    return {};
  }
}
function roleOf(id) {
  return roles()[id];
}
function setRole(id, r) {
  var o = roles();
  o[id] = r;
  try {
    sessionStorage.setItem(ROLES, JSON.stringify(o));
  } catch (e) {}
}

/* ---------- Enregistrement ---------- */

function showSaved(ok) {
  var s = $('saved');
  if (!s || !cur) return;
  s.textContent = ok ? 'Enregistré à ' + hm(cur.maj) : "Échec de l'enregistrement : la saisie reste en mémoire";
  s.classList.toggle('err', !ok);
}
function flush() {
  clearTimeout(saveTimer);
  saveTimer = 0;
  if (!cur) return Promise.resolve();
  return store.put(cur).then(
    function () {
      showSaved(true);
      scheduleSync(4000);
    },
    function () {
      showSaved(false);
    }
  );
}
// Copie de secours immédiate, écriture IndexedDB juste après (un peu plus tard pendant la frappe)
function commit(kind) {
  store.draft(cur);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, kind === 'text' ? 400 : 0);
  refresh();
}
document.addEventListener('visibilitychange', function () {
  if (document.visibilityState === 'hidden' && saveTimer) flush();
});
window.addEventListener('pagehide', function () {
  if (saveTimer) flush();
});

function refresh() {
  reg.forEach(function (u) {
    u();
  });
}

var ctx = {
  q: null,
  fiche: function () {
    return cur;
  },
  role: function () {
    return (choixRole() && cur && roleOf(cur.debrief_id)) || 'pilote';
  },
  choixRole: choixRole,
  readOnly: function () {
    return ctx.role() !== 'pilote';
  },
  commit: commit,
  // Lien d'un bandeau vers une question d'une autre phase (F9 vers C2)
  goQuestion: goQuestion
};

/** Ouvre la phase d'une question et la montre (bandeau F9 vers C2, liste « Reste à faire »). */
function goQuestion(phaseId, qid) {
  focusQuestion = qid;
  flush().then(function () {
    var base = '#/f/' + encodeURIComponent(cur.debrief_id);
    go(phaseId === 'chaud' ? base + '/chaud' : base + '/p/' + phaseId);
  });
}
var focusQuestion = null; // question à montrer à l'arrivée sur l'écran suivant

/** Fait défiler jusqu'à la question demandée par un lien de bandeau, et y place le focus. */
function showFocusQuestion() {
  var qid = focusQuestion;
  focusQuestion = null;
  var sec = qid && document.getElementById('q-' + qid);
  if (!sec) return;
  sec.scrollIntoView({ block: 'start' });
  var t = sec.querySelector('.q-t');
  if (t) {
    t.setAttribute('tabindex', '-1');
    t.focus({ preventScroll: true });
  }
}

/* ---------- Navigation ---------- */

function go(hash) {
  if (location.hash === hash) route();
  else location.hash = hash;
}

// Numéro de navigation : un écran chargé en différé (accueil, statistiques) ne s'affiche pas si on a navigué depuis
var navSeq = 0;

function route() {
  navSeq += 1;
  var m = /^#\/f\/([^/]+)\/(role|voir|chaud|export|p\/([^/]+))$/.exec(location.hash);
  reg = [];
  homeRefresh = null;
  if (takeLink()) return Promise.resolve();
  if (location.hash === '#/stats') return flush().then(statsScreen);
  if (location.hash === '#/compte') return flush().then(accountScreen);
  linkMsg = null; // message du lien de connexion : affiché tant que l'écran Synchronisation reste ouvert
  if (!m) return flush().then(home);
  var id = decodeURIComponent(m[1]);
  var view = m[2];
  var phase = m[3];
  var p = cur && cur.debrief_id === id ? Promise.resolve(cur) : flush().then(() => store.get(id));
  var seq = navSeq;
  return p.then(function (f) {
    if (seq !== navSeq) return;
    if (!f) return go('#/');
    cur = f;
    if (view === 'voir') return viewScreen();
    if (!choixRole()) {
      // Sans choix du rôle : l'adresse « /role » (anciens liens) mène droit à la saisie, sans rester dans l'historique
      if (view === 'role') return location.replace('#/f/' + encodeURIComponent(id) + resumeLink());
    } else {
      if (view === 'role') return roleScreen();
      if (!roleOf(id)) return go('#/f/' + encodeURIComponent(id) + '/role');
    }
    if (view === 'chaud') return hotScreen();
    if (view === 'export') return exportScreen();
    return phaseScreen(phase);
  });
}

// Chaque écran remet à zéro les fonctions de mise à jour (reg) avant de se dessiner : voir route()
function screen(nodes, title) {
  app.textContent = '';
  (Array.isArray(nodes) ? nodes : [nodes]).forEach(function (n) {
    if (n) app.appendChild(n);
  });
  document.title = (title ? title + ' - ' : '') + 'Debrief drone ESAM';
  window.scrollTo(0, 0);
}

function ficheTitle(f) {
  return M.ficheTitre(q, f);
}

/* ---------- Accueil : historique des debriefs ---------- */

var FILTRES = 'esam-debrief-filtres';
var homeRefresh = null; // redessine la liste de l'accueil (après une synchronisation)

function loadFiltres() {
  var d = { texte: '', etat: 'tous', annee: '', tri: 'date' };
  try {
    return Object.assign(d, JSON.parse(sessionStorage.getItem(FILTRES) || '{}'));
  } catch (e) {
    return d;
  }
}
function saveFiltres(f) {
  try {
    sessionStorage.setItem(FILTRES, JSON.stringify(f));
  } catch (e) {}
}

/* Cartes de couverture reliées aux fiches (carte.html), relues avec la liste */
var cartesListe = [];
function lireCartes() {
  return cartes.lister().then(
    (l) => (cartesListe = l),
    () => (cartesListe = [])
  );
}
var carteDe = (f) => cartesListe.find((c) => c.debrief_id === f.debrief_id);
var lienCarte = (c) => 'carte.html#c=' + encodeURIComponent(c.carte_id);

function ficheCard(f) {
  var id = f.debrief_id;
  var carte = carteDe(f);
  var del = confirmButton('Supprimer', 'Confirmer la suppression', function () {
    store.del(id).then(function () {
      toast('Fiche supprimée');
      scheduleSync(0);
      reg = [];
      home();
    });
  });
  var resume = ficheResume(q, f);
  // Debrief non terminé : ce qu'il reste à renseigner avant de le clore
  var reste = f.statut === 'termine' ? null : M.resteAFaire(q, f);
  return h(
    'li',
    { class: 'card', 'data-id': id },
    h(
      'div',
      { class: 'card-h' },
      h('strong', { class: 'card-t' }, ficheTitle(f)),
      h('span', { class: 'badge s-' + f.statut }, M.statutLabel(q, f.statut))
    ),
    h(
      'p',
      { class: 'card-m' },
      "Pat'rouille : " + (f.answers.patrouille || 'non renseigné'),
      resume ? [h('br'), resume] : null,
      h('br'),
      'Modifiée le ' + dateTime(f.maj)
    ),
    reste
      ? h(
          'p',
          { class: 'card-r' + (reste.total ? '' : ' ok'), 'data-reste': String(reste.total) },
          reste.total ? M.resteResume(reste) + '.' : 'Tout est renseigné : il reste à clore le debrief.'
        )
      : null,
    h(
      'div',
      { class: 'row' },
      h('a', { class: 'btn sec', href: '#/f/' + encodeURIComponent(id) + '/voir', 'data-act': 'voir' }, 'Consulter'),
      h(
        'button',
        { type: 'button', class: 'btn', 'data-act': 'ouvrir', onclick: () => go(ficheLink(f)) },
        reste ? 'Compléter' : 'Ouvrir'
      ),
      carte ? h('a', { class: 'btn sec', href: lienCarte(carte), 'data-act': 'carte' }, 'Carte') : null,
      del
    )
  );
}

function home() {
  cur = null;
  var seq = navSeq;
  return Promise.all([store.all(), lireCartes()]).then(function (x) {
    var all = x[0];
    if (seq !== navSeq) return;
    var fl = loadFiltres();
    var listBox = h('div', { class: 'hist', id: 'histList' });
    var count = h('p', { class: 'hint', id: 'ficheCount', role: 'status', 'aria-live': 'polite' });
    var filters = h('div', { class: 'filters', id: 'filters' });

    function drawList() {
      var shown = filterFiches(q, all, fl);
      listBox.textContent = '';
      if (!all.length) {
        count.textContent = '';
        listBox.appendChild(h('p', { class: 'hint' }, 'Aucune fiche pour le moment.'));
        return;
      }
      count.textContent =
        shown.length === all.length
          ? all.length + (all.length > 1 ? ' debriefs' : ' debrief')
          : shown.length + ' sur ' + all.length + ' debriefs';
      if (!shown.length) {
        listBox.appendChild(h('p', { class: 'hint', id: 'noMatch' }, 'Aucun debrief ne correspond à ces critères.'));
        return;
      }
      listBox.appendChild(h('ul', { class: 'list', id: 'ficheList' }, shown.map(ficheCard)));
    }
    function change(k, v) {
      fl[k] = v;
      saveFiltres(fl);
      drawList();
    }
    function drawFilters() {
      filters.textContent = '';
      if (all.length < 2 && !fl.texte && fl.etat === 'tous' && !fl.annee) return;
      var search = h('input', {
        type: 'search',
        id: 'search',
        placeholder: 'Animal, lieu, numéro, mot du commentaire',
        autocomplete: 'off',
        value: fl.texte || ''
      });
      search.addEventListener('input', function () {
        change('texte', search.value);
      });
      var ys = years(all);
      filters.appendChild(
        h(
          'details',
          { class: 'block fold', id: 'filterBox', open: fl.texte || fl.etat !== 'tous' || fl.annee ? true : null },
          h('summary', null, 'Rechercher et filtrer'),
          h(
            'div',
            { class: 'fold-b' },
            h('label', { class: 'f-l', for: 'search' }, 'Rechercher'),
            search,
            choice(
              'etat',
              'État',
              ETATS,
              () => fl.etat,
              (v) => change('etat', v)
            ),
            ys.length > 1 || fl.annee
              ? choice(
                  'annee',
                  'Année',
                  [{ v: '', l: 'Toutes' }].concat(
                    ys.map(function (y) {
                      return { v: y, l: y };
                    })
                  ),
                  () => fl.annee,
                  (v) => change('annee', v)
                )
              : null,
            choice(
              'tri',
              'Trier par',
              [
                { v: 'date', l: "Date d'intervention" },
                { v: 'maj', l: 'Dernière modification' }
              ],
              () => fl.tri,
              (v) => change('tri', v)
            )
          )
        )
      );
    }
    drawFilters();
    drawList();
    homeRefresh = function () {
      return Promise.all([store.all(), lireCartes()]).then(function (y) {
        all = y[0];
        if (!filters.childNodes.length) drawFilters();
        drawList();
      });
    };
    screen(
      [
        h('button', { type: 'button', class: 'btn big wide', id: 'newBtn', onclick: newFiche }, '+ Nouvelle fiche'),
        h(
          'div',
          { class: 'row2' },
          h('a', { class: 'btn sec', href: '#/stats', id: 'statsBtn' }, 'Tableau de bord'),
          h('a', { class: 'btn sec', href: '#/compte', id: 'accountBtn' }, 'Synchronisation')
        ),
        h('a', { class: 'btn sec wide', href: 'carte.html', id: 'carteBtn' }, 'Cartes de couverture'),
        syncLine(),
        h('h2', { class: 'sec-t' }, 'Debriefs'),
        filters,
        count,
        listBox,
        importBox()
      ],
      null
    );
  });
}

/** Lien d'ouverture d'une fiche : l'écran du rôle s'il est proposé ; sinon l'adresse « /role », que route() remplace
 * par l'endroit où reprendre la saisie. */
function ficheLink(f) {
  return '#/f/' + encodeURIComponent(f.debrief_id) + '/role';
}

function newFiche() {
  cur = M.newFiche(q, 'pilote');
  setRole(cur.debrief_id, 'pilote');
  store.draft(cur);
  flush().then(function () {
    go('#/f/' + encodeURIComponent(cur.debrief_id) + '/chaud');
  });
  q.entete.forEach(function (f) {
    if (f.defaut === 'position') fillPosition(ctx, f.key, true);
  });
}

/* ---------- Import de notes Obsidian ---------- */

function partialNote(r) {
  return r.partiel ? ' Reprise depuis le frontmatter : les textes libres et les remarques ne sont pas récupérés.' : '';
}

/** Import de plusieurs notes : la plus récente l'emporte, puis un bilan. */
function importMany(files, msg) {
  msg.className = 'msg';
  msg.textContent = 'Lecture de ' + files.length + ' notes...';
  var bilan = { nouvelle: 0, maj: 0, ignoree: 0, partiel: 0, erreurs: [] };
  return files
    .reduce(function (p, file) {
      return p.then(function () {
        return file.text().then(function (t) {
          var r = readNote(q, t);
          if (r.erreur) {
            bilan.erreurs.push(file.name);
            return;
          }
          return store.get(r.fiche.debrief_id).then(function (ex) {
            var d = decision(ex, r.fiche);
            bilan[d] += 1;
            if (d === 'ignoree') return;
            if (r.partiel) bilan.partiel += 1;
            return store.put(r.fiche);
          });
        });
      });
    }, Promise.resolve())
    .then(function () {
      var parts = [];
      if (bilan.nouvelle) parts.push(bilan.nouvelle + (bilan.nouvelle > 1 ? ' nouvelles fiches' : ' nouvelle fiche'));
      if (bilan.maj) parts.push(bilan.maj + ' mise' + (bilan.maj > 1 ? 's' : '') + ' à jour');
      if (bilan.ignoree)
        parts.push(
          bilan.ignoree + ' déjà à jour sur ce téléphone (non modifiée' + (bilan.ignoree > 1 ? 's' : '') + ')'
        );
      msg.textContent = 'Import terminé : ' + (parts.join(', ') || 'aucune fiche') + '.';
      if (bilan.partiel)
        msg.appendChild(
          h(
            'p',
            null,
            bilan.partiel +
              ' sans bloc de reprise, reprise' +
              (bilan.partiel > 1 ? 's' : '') +
              ' depuis le frontmatter : textes libres et remarques non récupérés.'
          )
        );
      if (bilan.erreurs.length)
        msg.appendChild(
          h(
            'p',
            { class: 'err' },
            bilan.erreurs.length +
              ' fichier' +
              (bilan.erreurs.length > 1 ? 's' : '') +
              " sans debrief de l'appli, ignoré" +
              (bilan.erreurs.length > 1 ? 's' : '') +
              ' : ' +
              bilan.erreurs.join(', ')
          )
        );
      msg.className = 'msg ' + (bilan.erreurs.length ? '' : 'ok');
      scheduleSync(0);
      if (homeRefresh) homeRefresh();
    });
}

function importBox() {
  var ta = h('textarea', {
    id: 'importText',
    rows: 4,
    spellcheck: 'false',
    placeholder: 'Colle ici le texte de la note'
  });
  var file = h('input', {
    type: 'file',
    id: 'importFile',
    accept: '.md,text/markdown,text/plain',
    multiple: true,
    class: 'offscreen'
  });
  var dir = h('input', { type: 'file', id: 'importDir', class: 'offscreen' });
  var dirOk = 'webkitdirectory' in dir;
  if (dirOk) dir.webkitdirectory = true;
  var msg = h('div', { class: 'msg', id: 'importMsg', role: 'status', 'aria-live': 'polite' });
  function run(text) {
    msg.textContent = '';
    var r = readNote(q, text);
    if (r.erreur) {
      msg.textContent = "Aucun debrief lisible dans cette note : vérifie qu'elle a été exportée par l'appli.";
      msg.className = 'msg err';
      return;
    }
    var st = r.fiche;
    store.get(st.debrief_id).then(function (existing) {
      if (!existing) return save(st, r);
      msg.className = 'msg';
      msg.appendChild(
        h('p', null, 'Cette fiche existe déjà sur ce téléphone (modifiée le ' + dateTime(existing.maj) + ').')
      );
      msg.appendChild(
        h(
          'div',
          { class: 'row' },
          h('button', { type: 'button', class: 'btn', id: 'importReplace', onclick: () => save(st, r) }, 'Remplacer'),
          h(
            'button',
            {
              type: 'button',
              class: 'btn sec',
              id: 'importIgnore',
              onclick: function () {
                msg.textContent = 'Import ignoré : la fiche du téléphone est conservée.';
              }
            },
            'Ignorer'
          )
        )
      );
    });
  }
  function save(st, r) {
    store.put(st).then(function () {
      toast('Fiche reprise.' + partialNote(r));
      scheduleSync(0);
      go('#/f/' + encodeURIComponent(st.debrief_id) + '/role');
    });
  }
  function mdFiles(list) {
    return Array.prototype.filter.call(list || [], function (f) {
      return /\.(md|markdown|txt)$/i.test(f.name);
    });
  }
  file.addEventListener('change', function () {
    var fs = Array.prototype.slice.call(file.files || []);
    file.value = '';
    if (!fs.length) return;
    if (fs.length > 1) return importMany(fs, msg);
    fs[0].text().then(function (t) {
      ta.value = t;
      run(t);
    });
  });
  dir.addEventListener('change', function () {
    var fs = mdFiles(dir.files);
    dir.value = '';
    if (!fs.length) {
      msg.className = 'msg err';
      msg.textContent = 'Aucune note .md dans ce dossier.';
      return;
    }
    importMany(fs, msg);
  });
  return h(
    'details',
    { class: 'block fold', id: 'importBox' },
    h('summary', null, 'Importer des notes Obsidian'),
    h(
      'div',
      { class: 'fold-b' },
      h(
        'p',
        { class: 'hint' },
        "Pour reprendre ici des debriefs exportés par l'appli : une note collée, un ou plusieurs fichiers .md, ou tout un dossier du coffre Obsidian. Pour plusieurs notes, la version la plus récente de chaque fiche est gardée."
      ),
      h('label', { class: 'f-l', for: 'importText' }, 'Texte de la note'),
      ta,
      h(
        'div',
        { class: 'row' },
        h(
          'button',
          { type: 'button', class: 'btn', id: 'importBtn', onclick: () => run(ta.value) },
          'Importer le texte'
        ),
        h('label', { class: 'btn sec', for: 'importFile' }, 'Ouvrir des fichiers .md'),
        dirOk ? h('label', { class: 'btn sec', for: 'importDir' }, 'Ouvrir un dossier') : null,
        file,
        dir
      ),
      msg
    )
  );
}

/* ---------- Consultation d'une fiche ---------- */

function viewScreen() {
  var id = encodeURIComponent(cur.debrief_id);
  screen(
    [
      h(
        'div',
        { class: 'fbar' },
        h('button', { type: 'button', class: 'btn sec small', id: 'homeBtn', onclick: () => go('#/') }, 'Accueil'),
        h(
          'div',
          { class: 'fbar-t' },
          h('strong', null, ficheTitle(cur)),
          h('span', { class: 'saved' }, M.statutLabel(q, cur.statut) + ', modifiée le ' + dateTime(cur.maj))
        ),
        h('span')
      ),
      h(
        'div',
        { class: 'row2' },
        h('a', { class: 'btn', href: '#/f/' + id + '/role', id: 'editBtn' }, 'Compléter'),
        h('a', { class: 'btn sec', href: '#/f/' + id + '/export', id: 'noteBtn' }, 'Note Obsidian')
      ),
      carteBox(cur),
      resteBox(false),
      h('article', { class: 'block v-note', id: 'viewNote' }, noteNodes(toMarkdown(q, cur)))
    ],
    'Consultation'
  );
}

/** Carte de couverture du debrief consulté : l'ouvrir, relier celle du même jour, ou en ajouter une. */
function carteBox(f) {
  var box = h('div', { class: 'row', id: 'carteFiche' });
  lireCartes().then(function (l) {
    var c = carteDe(f);
    var jour = String(f.answers.date || f.cree || '').slice(0, 10);
    var libre = l.find((x) => !x.debrief_id && x.jour === jour);
    if (c)
      box.appendChild(
        h(
          'a',
          { class: 'btn sec wide', href: lienCarte(c), id: 'voirCarte' },
          'Voir la carte (' + c.vols.length + (c.vols.length > 1 ? ' vols)' : ' vol)')
        )
      );
    else if (libre)
      box.appendChild(
        h(
          'button',
          {
            type: 'button',
            class: 'btn sec wide',
            id: 'relierCarte',
            onclick: function () {
              libre.debrief_id = f.debrief_id;
              libre.maj = new Date().toISOString();
              cartes.ecrire(libre).then(function () {
                toast('Carte reliée au debrief');
                scheduleSync(0);
                box.replaceWith(carteBox(f));
              });
            }
          },
          'Relier la carte du même jour'
        )
      );
    else
      box.appendChild(
        h(
          'a',
          { class: 'btn sec wide', href: 'carte.html#debrief=' + encodeURIComponent(f.debrief_id), id: 'ajouterCarte' },
          'Ajouter la carte des vols'
        )
      );
  });
  return box;
}

/* ---------- Cadre d'une fiche ---------- */

function ficheBar() {
  var saved = h('span', { class: 'saved', id: 'saved', role: 'status' }, 'Enregistré à ' + hm(cur.maj));
  var title = h('strong', null);
  reg.push(function () {
    title.textContent = ficheTitle(cur);
  });
  return h(
    'div',
    { class: 'fbar' },
    h('button', { type: 'button', class: 'btn sec small', id: 'homeBtn', onclick: () => go('#/') }, 'Accueil'),
    h('div', { class: 'fbar-t' }, title, saved),
    choixRole()
      ? h(
          'button',
          {
            type: 'button',
            class: 'role-pill',
            id: 'roleBtn',
            onclick: () => go('#/f/' + encodeURIComponent(cur.debrief_id) + '/role')
          },
          'Rôle : ' + roleLabel(ctx.role())
        )
      : h('span')
  );
}
function roleLabel(v) {
  var r = q.roles.find(function (x) {
    return x.v === v;
  });
  return r ? r.l : v;
}

function tabs(active) {
  var nav = h('nav', { class: 'tabs', 'aria-label': 'Phases du debrief' });
  var sig = null;
  var base = '#/f/' + encodeURIComponent(cur.debrief_id);
  reg.push(function () {
    var ph = M.visiblePhases(q, cur);
    var s = ph
      .map(function (p) {
        var pr = M.phaseProgress(q, cur, p.id);
        return p.id + ':' + pr.done + '/' + pr.total;
      })
      .join(',');
    if (s === sig) return;
    sig = s;
    nav.textContent = '';
    ph.forEach(function (p) {
      var pr = M.phaseProgress(q, cur, p.id);
      var href = p.id === 'chaud' ? base + '/chaud' : base + '/p/' + p.id;
      nav.appendChild(
        h(
          'a',
          {
            href: href,
            class: 'tab' + (pr.done === pr.total ? ' done' : ''),
            'data-phase': p.id,
            'aria-current': p.id === active ? 'page' : null
          },
          h('span', { class: 'tab-l' }, (p.n ? p.n + '. ' : '') + p.court),
          h(
            'span',
            { class: 'tab-p', 'aria-label': pr.done + ' sur ' + pr.total + ' questions' },
            pr.done + '/' + pr.total
          )
        )
      );
    });
    nav.appendChild(
      h('a', { href: base + '/export', class: 'tab note', 'aria-current': active === 'export' ? 'page' : null }, 'Note')
    );
  });
  return nav;
}

function roNotice() {
  var p = h(
    'p',
    { class: 'ro-note', id: 'roNote' },
    'Lecture seule : les réponses du pilote ne sont pas modifiables avec ton rôle. Tu peux ajouter des remarques à la fin de chaque phase.'
  );
  reg.push(function () {
    p.hidden = !ctx.readOnly();
  });
  return p;
}

/* ---------- Rôle ---------- */

function roleScreen() {
  var id = cur.debrief_id;
  var next = resumeLink();
  screen(
    h(
      'section',
      { class: 'block role-pick' },
      h('h2', { class: 'sec-t' }, ficheTitle(cur)),
      h('p', { class: 'f-l', id: 'roleQ' }, 'Quel est ton rôle sur cette fiche ?'),
      h(
        'div',
        { class: 'chips big', role: 'group', 'aria-labelledby': 'roleQ' },
        q.roles.map(function (r) {
          return h(
            'button',
            {
              type: 'button',
              class: 'chip',
              'data-role': r.v,
              'aria-pressed': roleOf(id) === r.v ? 'true' : 'false',
              onclick: function () {
                setRole(id, r.v);
                go('#/f/' + encodeURIComponent(id) + next);
              }
            },
            r.l
          );
        })
      ),
      h(
        'p',
        { class: 'hint' },
        'Seul le pilote modifie les réponses. Les autres rôles ajoutent des remarques à la fin de chaque phase.'
      ),
      h('button', { type: 'button', class: 'btn sec', onclick: () => go('#/') }, "Retour à l'accueil")
    ),
    'Rôle'
  );
}

/** Où reprendre la saisie : à chaud tant qu'il n'est pas terminé, sinon la première phase à froid incomplète,
 * sinon la phase à chaud s'il y reste quelque chose, sinon la note (où le debrief se clôt). */
function resumeLink() {
  if (cur.statut === 'chaud-en-cours') return '/chaud';
  var ph = M.visiblePhases(q, cur).filter(function (p) {
    var pr = M.phaseProgress(q, cur, p.id);
    return pr.done < pr.total;
  });
  var froid = ph.find(function (p) {
    return p.id !== 'chaud';
  });
  if (froid) return '/p/' + froid.id;
  return ph.length ? '/chaud' : '/export';
}

function firstColdLink() {
  var ph = M.visiblePhases(q, cur).filter(function (p) {
    return p.id !== 'chaud';
  });
  var first =
    ph.find(function (p) {
      var pr = M.phaseProgress(q, cur, p.id);
      return pr.done < pr.total;
    }) || ph[0];
  return first ? '/p/' + first.id : '/chaud';
}

/* ---------- À chaud ---------- */

function hotScreen() {
  var body = [ficheBar(), tabs('chaud'), roNotice(), renderEntete(ctx, reg)];
  q.questions
    .filter(function (qu) {
      return qu.phase === 'chaud';
    })
    .forEach(function (qu) {
      body.push(renderQuestion(ctx, qu, reg));
    });
  var done = h(
    'button',
    {
      type: 'button',
      class: 'btn big wide',
      id: 'finishHot',
      onclick: function () {
        if (!ctx.readOnly()) M.finishHot(q, cur);
        store.draft(cur);
        flush().then(function () {
          toast('Debrief à chaud enregistré');
          go('#/');
        });
      }
    },
    'Terminer'
  );
  body.push(h('div', { class: 'actions' }, done));
  screen(body, 'À chaud');
  refresh();
  showFocusQuestion();
}

/* ---------- À froid ---------- */

function phaseScreen(phaseId) {
  var ph = M.visiblePhases(q, cur);
  var i = ph.findIndex(function (p) {
    return p.id === phaseId;
  });
  if (i < 0) return go('#/f/' + encodeURIComponent(cur.debrief_id) + firstColdLink());
  var p = ph[i];
  var base = '#/f/' + encodeURIComponent(cur.debrief_id);
  var body = [ficheBar(), tabs(p.id), roNotice(), h('h2', { class: 'phase-t' }, (p.n ? p.n + '. ' : '') + p.l)];
  q.questions
    .filter(function (qu) {
      return qu.phase === p.id;
    })
    .forEach(function (qu) {
      body.push(renderQuestion(ctx, qu, reg));
    });
  body.push(renderRemarks(ctx, p.id, reg));
  var prev = ph[i - 1];
  var next = ph[i + 1];
  var link = function (x) {
    return x.id === 'chaud' ? base + '/chaud' : base + '/p/' + x.id;
  };
  var nav = h(
    'div',
    { class: 'actions row2' },
    prev ? h('a', { class: 'btn sec', href: link(prev) }, 'Phase précédente') : h('span'),
    next
      ? h('a', { class: 'btn', href: link(next), id: 'nextPhase' }, 'Phase suivante')
      : h('a', { class: 'btn', href: base + '/export', id: 'toNote' }, 'Voir la note')
  );
  body.push(nav);
  screen(body, p.l);
  refresh();
  showFocusQuestion();
}

/* ---------- Reste à faire avant de clore ---------- */

function clore() {
  M.finishAll(q, cur);
  store.draft(cur);
  flush().then(function () {
    toast('Debrief clos');
    reg = [];
    exportScreen();
  });
}

/**
 * Ce qu'il reste à renseigner sur la fiche ouverte, avec un lien vers chaque question, et le bouton pour clore
 * (avecClore). Rien n'est bloquant : clore avec des réponses manquantes demande seulement une confirmation.
 * null pour un debrief terminé et complet.
 */
function resteBox(avecClore) {
  var r = M.resteAFaire(q, cur);
  var termine = cur.statut === 'termine';
  if (termine && !r.total) return null;
  var box = h('section', { class: 'block reste', id: 'resteBox', 'data-reste': String(r.total) });
  box.appendChild(
    h(
      'h3',
      { class: 'st-h' },
      termine ? 'Debrief clos, réponses manquantes' : r.total ? 'Reste à faire avant de clore' : 'Prêt à clore'
    )
  );
  if (!r.total) box.appendChild(h('p', { class: 'msg ok' }, 'Tout est renseigné.'));
  else {
    box.appendChild(
      h(
        'p',
        { class: 'hint' },
        M.resteResume(r) +
          ". Touche une ligne pour y aller. Rien n'est obligatoire : le debrief peut être clos en l'état."
      )
    );
    var ligne = function (phaseId, qid, tag, titre, detail) {
      return h(
        'li',
        null,
        h(
          'button',
          { type: 'button', class: 'reste-q', 'data-reste-q': qid, onclick: () => goQuestion(phaseId, qid) },
          h('span', { class: 'reste-t' }, tag ? h('span', { class: 'q-id' }, tag) : null, tag ? ' ' : null, titre),
          h('span', { class: 'reste-d' }, detail)
        )
      );
    };
    if (r.entete.length)
      box.appendChild(
        h(
          'ul',
          { class: 'reste-l', 'data-reste-phase': 'entete' },
          ligne(
            'chaud',
            'entete',
            null,
            'Fiche',
            'À renseigner : ' +
              r.entete
                .map(function (f) {
                  return f.l;
                })
                .join(', ')
          )
        )
      );
    r.phases.forEach(function (p) {
      box.appendChild(h('h4', { class: 'st-qt' }, p.l + ' (' + p.questions.length + ')'));
      box.appendChild(
        h(
          'ul',
          { class: 'reste-l', 'data-reste-phase': p.id },
          p.questions.map(function (x) {
            return ligne(
              p.id,
              x.id,
              x.id,
              x.titre,
              x.entamee ? 'À compléter : ' + x.manques.join(' ; ') : 'Sans réponse'
            );
          })
        )
      );
    });
  }
  if (avecClore && !termine && !ctx.readOnly()) {
    var btn;
    if (r.total) {
      btn = confirmButton(
        'Clore quand même',
        'Confirmer : clore avec ' + r.total + (r.total > 1 ? ' réponses manquantes' : ' réponse manquante'),
        clore
      );
      btn._ask.id = 'closeBtn';
    } else btn = h('button', { type: 'button', class: 'btn wide', id: 'closeBtn', onclick: clore }, 'Clore le debrief');
    box.appendChild(h('div', { class: 'actions' }, btn));
  }
  return box;
}

/* ---------- Note ---------- */

function exportScreen() {
  var name = fileName(cur);
  var text = toMarkdown(q, cur);
  var msg = h('p', { class: 'msg', id: 'exportMsg', role: 'status', 'aria-live': 'polite' });
  var pre = h('textarea', { id: 'exportText', readonly: true, rows: 12, spellcheck: 'false', 'aria-label': 'Note' });
  pre.value = text;
  function manual() {
    pre.focus();
    pre.select();
    say('Copie automatique impossible : le texte est sélectionné, copie-le à la main.', true);
  }
  function say(t, err) {
    msg.textContent = t;
    msg.className = 'msg' + (err ? ' err' : ' ok');
  }
  screen(
    [
      ficheBar(),
      tabs('export'),
      resteBox(true),
      h('h2', { class: 'phase-t' }, 'Note Obsidian'),
      h('p', { class: 'file' }, name),
      h(
        'div',
        { class: 'grid3' },
        h(
          'button',
          {
            type: 'button',
            class: 'btn',
            id: 'copyBtn',
            onclick: function () {
              copyText(text).then(function (r) {
                if (r === 'ok') say('Copié dans le presse-papiers.');
                else manual();
              });
            }
          },
          'Copier'
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'btn',
            id: 'dlBtn',
            onclick: function () {
              download(text, name).then(function (r) {
                if (r === 'ok') say('Fichier ' + name + ' téléchargé.');
                else manual();
              });
            }
          },
          'Télécharger'
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'btn',
            id: 'shareBtn',
            onclick: function () {
              share(text, name).then(function (r) {
                if (r === 'ok') say('Note partagée.');
                else if (r === 'annule') say('Partage annulé.');
                else if (r === 'telecharge') say('Partage indisponible : fichier téléchargé à la place.');
                else manual();
              });
            }
          },
          'Partager'
        )
      ),
      msg,
      h('label', { class: 'f-l', for: 'exportText' }, 'Aperçu'),
      pre
    ],
    'Note'
  );
  refresh();
}

/* ---------- Synchronisation en ligne ---------- */

var syncTimer = 0;
var syncState = { busy: false, err: '' };
var syncViews = []; // éléments qui affichent l'état de la synchronisation

function syncText() {
  if (!cloud.configured() || !cloud.signedIn())
    return 'Synchronisation entre appareils : non activée. Les fiches restent sur ce téléphone.';
  if (syncState.busy) return 'Synchronisation en cours...';
  if (syncState.err) return syncState.err;
  if (navigator.onLine === false) return 'Hors ligne : synchronisation au retour du réseau.';
  var l = cloud.lastSync();
  return l
    ? 'Synchronisé le ' + dateTime(l) + '.' + (syncState.cartes ? ' ' + syncState.cartes : '')
    : 'Synchronisation à venir.';
}
function drawSync() {
  syncViews = syncViews.filter(function (el) {
    return el.isConnected;
  });
  syncViews.forEach(function (el) {
    el.textContent = syncText();
    el.classList.toggle('err', !!syncState.err && !syncState.busy);
  });
}
function syncLine() {
  var p = h('p', { class: 'sync', id: 'syncState', role: 'status', 'aria-live': 'polite' });
  syncViews.push(p);
  p.textContent = syncText();
  p.classList.toggle('err', !!syncState.err);
  return p;
}

/** « ; cartes : 1 envoyée, 2 reçues » : rien si aucune carte n'a bougé. */
function bilanCartes(c) {
  if (!c) return '';
  var l = [
    [c.envoyees, 'envoyée'],
    [c.recues, 'reçue'],
    [c.supprimees, 'supprimée']
  ].filter((x) => x[0]);
  return l.length ? ' ; cartes : ' + l.map((x) => x[0] + ' ' + x[1] + (x[0] > 1 ? 's' : '')).join(', ') : '';
}

function scheduleSync(delay) {
  if (!cloud.configured() || !cloud.signedIn()) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(runSync, delay || 0);
}

function runSync() {
  clearTimeout(syncTimer);
  if (!cloud.configured() || !cloud.signedIn()) return Promise.resolve(null);
  if (navigator.onLine === false) {
    drawSync();
    return Promise.resolve(null);
  }
  syncState.busy = true;
  drawSync();
  return cloud.sync().then(
    function (r) {
      syncState = { busy: false, err: '', cartes: (r.cartes && r.cartes.erreur) || '' };
      drawSync();
      afterSync(r);
      return r;
    },
    function (e) {
      syncState = { busy: false, err: e.message };
      drawSync();
      return null;
    }
  );
}

/** Fiches reçues ou supprimées par la synchronisation : l'écran affiché est mis à jour. */
function afterSync(r) {
  if (!r || !(r.ids.length || (r.cartes && r.cartes.ids.length))) return;
  if (!cur) {
    if (homeRefresh) homeRefresh();
    else if (location.hash === '#/stats') statsScreen();
    return;
  }
  if (r.ids.indexOf(cur.debrief_id) >= 0 && !saveTimer) {
    var id = cur.debrief_id;
    cur = null;
    store.get(id).then(function (f) {
      if (!f) {
        toast('Cette fiche a été supprimée sur un autre appareil.');
        go('#/');
      } else {
        toast('Fiche mise à jour depuis un autre appareil.');
        route();
      }
    });
  }
}

/* ---------- Tableau de bord ---------- */

var PERIODE = 'esam-debrief-periode';

function statsScreen() {
  cur = null;
  var seq = navSeq;
  return store.all().then(function (all) {
    if (seq !== navSeq) return;
    var periode = '';
    try {
      periode = sessionStorage.getItem(PERIODE) || '';
    } catch (e) {}
    var ys = years(all);
    var recents = douzeDerniersMois(all, M.today());
    // Filtre proposé dès qu'il change quelque chose : plusieurs années, ou des debriefs de plus de 12 mois
    var options = [{ v: '', l: 'Tout' }];
    if (ys.length > 1 || recents.length !== all.length) options.push({ v: '12m', l: '12 derniers mois' });
    if (ys.length > 1)
      ys.forEach(function (y) {
        options.push({ v: y, l: y });
      });
    if (
      !options.some(function (o) {
        return o.v === periode;
      })
    )
      periode = '';
    var body = h('div', { class: 'stats', id: 'statsBody' });
    function draw() {
      var list = periode === '12m' ? recents : filterFiches(q, all, { annee: periode });
      body.textContent = '';
      tableau(q, list).forEach(function (n) {
        body.appendChild(n);
      });
    }
    var filtre =
      options.length > 1
        ? choice(
            'periode',
            'Période',
            options,
            () => periode,
            function (v) {
              periode = v;
              try {
                sessionStorage.setItem(PERIODE, v);
              } catch (e) {}
              draw();
            }
          )
        : null;
    draw();
    screen(
      [
        h(
          'div',
          { class: 'fbar' },
          h('button', { type: 'button', class: 'btn sec small', id: 'homeBtn', onclick: () => go('#/') }, 'Accueil'),
          h('div', { class: 'fbar-t' }, h('strong', null, 'Tableau de bord')),
          h('span')
        ),
        h(
          'p',
          { class: 'hint' },
          cloud.signedIn()
            ? 'Calculé sur les debriefs de ce téléphone, synchronisés avec ceux des autres membres.'
            : 'Calculé sur les debriefs de ce téléphone. Importe tes notes Obsidian ou active la synchronisation pour tout y retrouver.'
        ),
        filtre,
        body
      ],
      'Tableau de bord'
    );
  });
}

/* ---------- Compte et synchronisation ---------- */

var EMAIL = 'esam-debrief-email';
var linkMsg = null; // retour du lien de connexion reçu par e-mail

/** Retour du lien de connexion reçu par e-mail (#access_token=... ou #error=...) : session enregistrée, adresse
 * nettoyée, écran Synchronisation. */
function takeLink() {
  var link = cloud.takeLinkSession(location.hash);
  if (link === null) return false;
  linkMsg = link;
  // Remplace l'adresse (jetons hors de l'historique) ; le changement d'adresse ouvre l'écran Synchronisation
  location.replace(location.pathname + location.search + '#/compte');
  if (link === true) scheduleSync(0);
  return true;
}

function accountScreen() {
  cur = null;
  var msg = h('div', { class: 'msg', id: 'cloudMsg', role: 'status', 'aria-live': 'polite' });
  function say(t, kind) {
    msg.textContent = t;
    msg.className = 'msg' + (kind ? ' ' + kind : '');
  }
  var parts = [
    h(
      'div',
      { class: 'fbar' },
      h('button', { type: 'button', class: 'btn sec small', id: 'homeBtn', onclick: () => go('#/') }, 'Accueil'),
      h('div', { class: 'fbar-t' }, h('strong', null, 'Synchronisation')),
      h('span')
    ),
    h(
      'p',
      { class: 'hint' },
      "Retrouve tes debriefs sur tous tes appareils. Les fiches restent d'abord sur ce téléphone et la saisie fonctionne sans réseau ; dès que le réseau revient, elles sont recopiées dans la base en ligne de l'ESAM (Supabase, hébergée en Europe). Tous les membres voient toutes les fiches."
    )
  ];

  function configForm(open) {
    var c = cloud.config();
    var url = h('input', {
      type: 'url',
      id: 'cloudUrl',
      inputmode: 'url',
      autocomplete: 'off',
      spellcheck: 'false',
      placeholder: 'https://xxxx.supabase.co',
      value: c.url
    });
    var key = h('input', {
      type: 'text',
      id: 'cloudKey',
      autocomplete: 'off',
      spellcheck: 'false',
      placeholder: 'sb_publishable_... ou eyJ...',
      value: c.key
    });
    return h(
      'details',
      { class: 'block fold', id: 'cloudConfig', open: open ? true : null },
      h('summary', null, 'Projet Supabase'),
      h(
        'div',
        { class: 'fold-b' },
        h(
          'p',
          { class: 'hint' },
          'Adresse du projet et clé publique (Project Settings, API Keys). Elles ne sont pas secrètes : seuls les membres connectés accèdent aux fiches.'
        ),
        h('label', { class: 'f-l', for: 'cloudUrl' }, 'Adresse du projet'),
        url,
        h('label', { class: 'f-l', for: 'cloudKey' }, 'Clé publique'),
        key,
        h(
          'button',
          {
            type: 'button',
            class: 'btn',
            id: 'cloudSave',
            onclick: function () {
              var u = url.value.trim().replace(/\/+$/, '');
              if (!cloud.validUrl(u)) return say("L'adresse doit être de la forme https://xxxx.supabase.co", 'err');
              if (!key.value.trim()) return say('Colle la clé publique du projet.', 'err');
              cloud.setConfig(u, key.value);
              toast('Projet enregistré');
              accountScreen();
            }
          },
          'Enregistrer'
        )
      )
    );
  }

  if (!cloud.configured()) {
    parts.push(configForm(true));
  } else if (!cloud.signedIn()) {
    var email = h('input', {
      type: 'email',
      id: 'cloudEmail',
      inputmode: 'email',
      autocomplete: 'email',
      placeholder: 'prenom.nom@exemple.fr'
    });
    try {
      email.value = localStorage.getItem(EMAIL) || '';
    } catch (e) {}
    var code = h('input', {
      type: 'text',
      id: 'cloudCode',
      inputmode: 'numeric',
      autocomplete: 'one-time-code',
      maxlength: '10',
      placeholder: '123456'
    });
    var step2 = h(
      'div',
      { class: 'f', id: 'codeStep', hidden: true },
      h('label', { class: 'f-l', for: 'cloudCode' }, "Code reçu par e-mail, s'il y en a un"),
      code,
      h(
        'button',
        {
          type: 'button',
          class: 'btn',
          id: 'verifyCode',
          onclick: function () {
            if (!/^\d{6,10}$/.test(code.value.replace(/\s+/g, '')))
              return say('Saisis le code à 6 chiffres reçu par e-mail.', 'err');
            say('Connexion...');
            cloud.verifyCode(email.value.trim().toLowerCase(), code.value).then(
              function () {
                toast('Connecté');
                accountScreen();
                runSync();
              },
              function (e) {
                say(e.message, 'err');
              }
            );
          }
        },
        'Se connecter'
      )
    );
    parts.push(
      h(
        'section',
        { class: 'block form', id: 'loginBox' },
        h('h3', { class: 'st-h' }, 'Connexion'),
        h(
          'p',
          { class: 'hint' },
          "Sans mot de passe : un e-mail de connexion est envoyé à ton adresse. Ouvre son lien sur cet appareil, dans le navigateur où tu utilises l'appli (Chrome pour l'appli installée sur Android). Un lien ne sert qu'une fois."
        ),
        h('label', { class: 'f-l', for: 'cloudEmail' }, 'Adresse e-mail'),
        email,
        h(
          'button',
          {
            type: 'button',
            class: 'btn',
            id: 'sendCode',
            onclick: function () {
              var e = email.value.trim().toLowerCase();
              if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return say('Adresse e-mail invalide.', 'err');
              try {
                localStorage.setItem(EMAIL, e);
              } catch (x) {}
              say('Envoi du code...');
              cloud.sendCode(e).then(
                function () {
                  say(
                    'E-mail envoyé à ' + e + ' : ouvre son lien sur cet appareil (regarde aussi les indésirables).',
                    'ok'
                  );
                  step2.hidden = false;
                },
                function (x) {
                  say(x.message, 'err');
                }
              );
            }
          },
          'Recevoir un e-mail de connexion'
        ),
        step2
      )
    );
    parts.push(configForm(false));
  } else {
    var s = cloud.session() || {};
    var who = h('p', { class: 'f-l', id: 'cloudWho' }, 'Connecté' + (s.email ? ' : ' + s.email : ''));
    var member = h('p', { class: 'hint', id: 'cloudMember' });
    parts.push(
      h(
        'section',
        { class: 'block form', id: 'syncBox' },
        who,
        member,
        syncLine(),
        h(
          'div',
          { class: 'row' },
          h(
            'button',
            {
              type: 'button',
              class: 'btn',
              id: 'syncNow',
              onclick: function () {
                runSync().then(function (r) {
                  if (r)
                    say(
                      'Synchronisation faite : ' +
                        r.envoyees +
                        ' envoyée' +
                        (r.envoyees > 1 ? 's' : '') +
                        ', ' +
                        r.recues +
                        ' reçue' +
                        (r.recues > 1 ? 's' : '') +
                        (r.supprimees ? ', ' + r.supprimees + ' supprimée' + (r.supprimees > 1 ? 's' : '') : '') +
                        bilanCartes(r.cartes) +
                        '.',
                      'ok'
                    );
                });
              }
            },
            'Synchroniser maintenant'
          ),
          confirmButton('Se déconnecter', 'Confirmer la déconnexion', function () {
            cloud.signOut().then(function () {
              syncState = { busy: false, err: '' };
              toast('Déconnecté : les fiches restent sur ce téléphone.');
              accountScreen();
            });
          })
        )
      )
    );
    parts.push(configForm(false));
    cloud
      .whoAmI()
      .then(function (e) {
        if (e) who.textContent = 'Connecté : ' + e;
        return cloud.isMember();
      })
      .then(
        function (ok) {
          member.textContent = ok
            ? 'Membre ESAM : accès à toutes les fiches.'
            : "Ton adresse n'est pas encore dans la liste des membres : les fiches ne peuvent pas être synchronisées. Ajoute-la dans la table membres (docs/SUPABASE.md).";
          member.className = ok ? 'hint' : 'msg err';
        },
        function (e) {
          member.textContent = e.message;
        }
      );
  }
  parts.push(msg);
  screen(parts, 'Synchronisation');
  if (linkMsg) {
    say(linkMsg === true ? 'Connecté par le lien reçu par e-mail.' : linkMsg, linkMsg === true ? 'ok' : 'err');
  }
}

/* ---------- Démarrage ---------- */

function initNet() {
  var n = $('net');
  var upd = function () {
    n.hidden = navigator.onLine !== false;
    drawSync();
  };
  window.addEventListener('online', function () {
    upd();
    scheduleSync(0);
  });
  window.addEventListener('offline', upd);
  upd();
}

function start() {
  $('ver').textContent = 'v' + APP_VERSION;
  initTheme();
  initNet();
  fetch('questionnaire.json')
    .then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    })
    .then(function (json) {
      q = json;
      ctx.q = q;
      window.addEventListener('hashchange', route);
      return route().then(function () {
        scheduleSync(500);
      });
    })
    .catch(function () {
      app.textContent = '';
      app.appendChild(
        h(
          'p',
          { class: 'msg err' },
          "Questionnaire introuvable. Ouvre l'appli une première fois avec du réseau pour la préparer hors ligne."
        )
      );
    });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') scheduleSync(0);
  });
  // Pendant l'utilisation : une synchronisation toutes les 5 minutes, pour voir les fiches des autres appareils
  setInterval(function () {
    if (document.visibilityState === 'visible') scheduleSync(0);
  }, 300000);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () {});
}

start();
