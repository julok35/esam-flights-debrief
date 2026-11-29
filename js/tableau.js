/* Tableau de bord : indicateurs avec leur tendance, évolution dans le temps, ce qui revient d'un debrief à l'autre,
 * fiches à vérifier ou à terminer, puis le détail de chaque question. Les calculs sont dans stats.js, tendances.js
 * et coherence.js ; ici, seulement l'affichage. Graphiques en HTML et CSS, sans bibliothèque : une teinte et un
 * gris, chaque valeur aussi écrite en clair. */
import { h, choice, frDate } from './util.js';
import { computeStats } from './stats.js';
import { recurrences, evolution, tendanceSens, tendanceDetail, TENDANCE_MIN, RECURRENCE_MIN } from './tendances.js';
import { aVerifier, pluriel } from './coherence.js';
import { ficheTitre } from './model.js';

function lienFiche(q, f) {
  return h('a', { href: '#/f/' + encodeURIComponent(f.debrief_id) + '/voir' }, ficheTitre(q, f) || 'Sans titre');
}

/* ---------- Barres ---------- */

function bar(label, n, pc, max) {
  var fill = h('span', { class: 'bar-fill' });
  fill.style.width = (max ? Math.max(2, Math.round((n * 100) / max)) : 0) + '%';
  return h(
    'li',
    { class: 'bar' },
    h('span', { class: 'bar-l' }, label),
    h('span', { class: 'bar-v' }, n + (pc === null ? '' : ' (' + pc + ' %)')),
    h('span', { class: 'bar-track', 'aria-hidden': 'true' }, fill)
  );
}
function bars(rows) {
  var max = rows.reduce(function (m, r) {
    return Math.max(m, r.n);
  }, 0);
  var sorted = rows.slice().sort(function (a, b) {
    return b.n - a.n;
  });
  return h(
    'ul',
    { class: 'bars' },
    sorted.map(function (r) {
      return bar(r.l, r.n, r.pct, max);
    })
  );
}

/* ---------- Tendance ---------- */

var FLECHES = { hausse: '↗', baisse: '↘', stable: '→' };

/** « En hausse : 3 des 5 derniers, contre 1 des 5 précédents », précédé d'une flèche (le sens est aussi écrit). */
function tendanceNode(t) {
  if (!t) return null;
  return h(
    'span',
    { class: 'tend t-' + t.sens, 'data-tendance': t.sens },
    h('span', { class: 'tend-i', 'aria-hidden': 'true' }, FLECHES[t.sens]),
    ' ',
    h('strong', null, tendanceSens(t)),
    ' : ' + tendanceDetail(t)
  );
}

/* ---------- Indicateurs ---------- */

function kpiTiles(kpis) {
  return h(
    'div',
    { class: 'kpis', id: 'kpis' },
    kpis.map(function (k) {
      return h(
        'div',
        { class: 'kpi', 'data-kpi': k.id },
        h('span', { class: 'kpi-v' }, k.v),
        h('span', { class: 'kpi-l' }, k.l),
        k.detail ? h('span', { class: 'kpi-d' }, k.detail) : null,
        k.tendance ? h('span', { class: 'kpi-t' }, tendanceNode(k.tendance)) : null
      );
    })
  );
}

/* ---------- Évolution dans le temps ---------- */

var GRAINS = { mois: 'par mois', trimestre: 'par trimestre', annee: 'par année' };
var MESURES = [
  { v: '', l: 'Tous' },
  { v: 'quasi', l: 'Quasi-incident', dont: 'avec quasi-incident' },
  { v: 'nonEngage', l: 'Non engagé', dont: 'sans engagement du drone' }
];
var PLOT_H = 120; // hauteur de la plus haute colonne, en pixels

function evolutionBlock(q, list) {
  var ev = evolution(q, list);
  if (ev.periodes.length < 2) return null;
  var ps = ev.periodes;
  var max = ps.reduce(function (m, p) {
    return Math.max(m, p.n);
  }, 0);
  var mesure = '';
  var choisie = null;
  var plot = h('div', { class: 'evo-plot' });
  var axe = h('div', { class: 'evo-x', 'aria-hidden': 'true' });
  var detail = h('p', { class: 'evo-d', id: 'evoDetail', role: 'status', 'aria-live': 'polite' });
  var legende = h('p', { class: 'evo-leg', 'aria-hidden': 'true' });
  var chiffres = h('ul', { class: 'bars' });
  var cols = 'repeat(' + ps.length + ', minmax(0, 1fr))';
  plot.style.gridTemplateColumns = cols;
  axe.style.gridTemplateColumns = cols;

  function def() {
    return MESURES.find(function (m) {
      return m.v === mesure;
    });
  }
  function phrase(p) {
    var t = p.l + ' : ' + pluriel(p.n, 'debrief', 'debriefs');
    if (mesure && p.n) t += ', dont ' + p[mesure] + ' ' + def().dont;
    return t;
  }
  function draw() {
    plot.textContent = '';
    axe.textContent = '';
    chiffres.textContent = '';
    ps.forEach(function (p) {
      var barre = h('span', { class: 'evo-bar' });
      barre.style.height = (p.n ? Math.max(4, Math.round((p.n * PLOT_H) / max)) : 0) + 'px';
      if (mesure && p.n && p[mesure]) {
        var acc = h('span', { class: 'evo-acc' });
        acc.style.height = Math.round((p[mesure] * 100) / p.n) + '%';
        barre.appendChild(acc);
      }
      plot.appendChild(
        h(
          'button',
          {
            type: 'button',
            class: 'evo-col' + (mesure ? ' part' : ''),
            'data-periode-id': p.id,
            'aria-label': phrase(p),
            'aria-pressed': choisie === p.id ? 'true' : 'false',
            onclick: function () {
              choisie = choisie === p.id ? null : p.id;
              draw();
            }
          },
          // Valeur écrite au-dessus de la colonne tant qu'il y a la place (peu de colonnes)
          ps.length <= 12 && p.n ? h('span', { class: 'evo-n', 'aria-hidden': 'true' }, String(p.n)) : null,
          barre
        )
      );
      axe.appendChild(h('span', { class: 'evo-tick' + (p.fin ? ' fin' : '') }, p.tick));
      chiffres.appendChild(bar(p.l, p.n, null, max));
      if (mesure && p[mesure]) chiffres.lastChild.querySelector('.bar-v').textContent += ', dont ' + p[mesure];
    });
    var sel = ps.find(function (p) {
      return p.id === choisie;
    });
    detail.textContent = sel ? phrase(sel) : 'Touche une colonne pour lire sa valeur.';
    detail.classList.toggle('hint', !sel);
    legende.hidden = !mesure;
    legende.textContent = '';
    if (mesure) {
      legende.appendChild(h('span', { class: 'evo-key base' }));
      legende.appendChild(document.createTextNode(' Debriefs '));
      legende.appendChild(h('span', { class: 'evo-key acc' }));
      legende.appendChild(document.createTextNode(' dont ' + def().dont));
    }
  }
  draw();
  return h(
    'section',
    { class: 'block evo', id: 'statsMois' },
    h('h3', { class: 'st-h' }, 'Évolution'),
    h(
      'p',
      { class: 'hint' },
      'Debriefs ' + GRAINS[ev.grain] + ", selon la date d'intervention. Maximum : " + max + '.'
    ),
    choice(
      'mesure',
      'Mettre en avant',
      MESURES,
      function () {
        return mesure;
      },
      function (v) {
        mesure = v;
        draw();
      }
    ),
    h('div', { class: 'evo-chart' }, plot, axe),
    legende,
    detail,
    h('details', { class: 'evo-table' }, h('summary', null, 'Voir les chiffres'), chiffres)
  );
}

/* ---------- Récurrences ---------- */

/** Une ligne de récurrence : libellé, part des debriefs, barre, tendance, et la liste des debriefs concernés.
 * entete : rappel du sujet (« Ce qui revient ») ; sans lui (listes par thème), seule une tendance nette est écrite. */
function pointRow(q, r, entete) {
  var t = r.tendance && (entete || r.tendance.sens !== 'stable') ? r.tendance : null;
  var fill = h('span', { class: 'bar-fill' });
  fill.style.width = Math.max(2, r.pct) + '%';
  var meta = [];
  if (r.serie >= 2) meta.push('Les ' + r.serie + ' derniers debriefs de suite');
  if (r.detail) meta.push(r.detail);
  if (r.derniere) meta.push('Dernier : ' + frDate(r.derniere));
  return h(
    'li',
    { class: 'rec', 'data-point': r.id },
    entete ? h('span', { class: 'rec-c' }, entete) : null,
    h(
      'div',
      { class: 'bar' },
      h('span', { class: 'bar-l' }, r.l),
      h('span', { class: 'bar-v' }, r.n + ' sur ' + r.base + ' (' + r.pct + ' %)'),
      h('span', { class: 'bar-track', 'aria-hidden': 'true' }, fill)
    ),
    t ? h('p', { class: 'rec-m' }, tendanceNode(t)) : null,
    meta.length ? h('p', { class: 'rec-m' }, meta.join(' · ')) : null,
    h(
      'details',
      { class: 'rec-f' },
      h('summary', null, r.n > 1 ? 'Voir les ' + r.n + ' debriefs' : 'Voir le debrief'),
      h(
        'ul',
        null,
        r.fiches.map(function (f) {
          return h('li', { 'data-id': f.debrief_id }, lienFiche(q, f));
        })
      )
    )
  );
}

function pointsBlock(q, rec, total) {
  var body;
  if (rec.points.length)
    body = h(
      'ul',
      { class: 'recs', id: 'points' },
      rec.points.map(function (r) {
        return pointRow(q, r, r.signal);
      })
    );
  else
    body = h(
      'p',
      { class: 'hint', id: 'pasDePoint' },
      total < RECURRENCE_MIN
        ? 'Il faut au moins ' + RECURRENCE_MIN + ' debriefs pour repérer ce qui revient.'
        : 'Aucun point signalé dans ' + RECURRENCE_MIN + ' debriefs ou plus sur cette période.'
    );
  return h(
    'section',
    { class: 'block', id: 'recurrences' },
    h('h3', { class: 'st-h' }, 'Ce qui revient'),
    h(
      'p',
      { class: 'hint' },
      'Les points signalés dans au moins ' +
        RECURRENCE_MIN +
        ' debriefs, du plus fréquent au moins fréquent. La tendance compare les derniers debriefs aux précédents, à partir de ' +
        TENDANCE_MIN +
        ' debriefs.'
    ),
    body,
    rec.nbPoints > rec.points.length
      ? h(
          'p',
          { class: 'hint' },
          'Et ' + (rec.nbPoints - rec.points.length) + ' autres points récurrents : voir par thème ci-dessous.'
        )
      : null
  );
}

function themesBlock(q, rec) {
  if (!rec.themes.length) return [];
  return [h('h3', { class: 'st-h sep' }, 'Récurrences par thème')].concat(
    rec.themes.map(function (t) {
      return h(
        'details',
        { class: 'block fold', 'data-rec-theme': t.id },
        h('summary', null, t.l),
        h(
          'div',
          { class: 'fold-b' },
          t.signaux.map(function (s) {
            return h(
              'section',
              { class: 'st-q', 'data-signal': s.id },
              h(
                'h4',
                { class: 'st-qt' },
                s.l + ' ',
                h('small', null, '(sur ' + pluriel(s.base, 'debrief renseigné', 'debriefs renseignés') + ')')
              ),
              s.rows.length
                ? h(
                    'ul',
                    { class: 'recs' },
                    s.rows.map(function (r) {
                      return pointRow(q, r, null);
                    })
                  )
                : h('p', { class: 'hint' }, 'Aucun signalement.')
            );
          })
        )
      );
    })
  );
}

/* ---------- Fiches à vérifier ---------- */

/** Incohérences et debriefs non terminés (avec ce qu'il leur reste à renseigner), un lien vers chaque fiche. */
function verifBlock(q, list) {
  var v = aVerifier(q, list);
  function items(rows, kind) {
    return h(
      'ul',
      { 'data-verif': kind },
      rows.map(function (r) {
        return h(
          'li',
          { 'data-id': r.fiche.debrief_id },
          lienFiche(q, r.fiche),
          r.raisons.map(function (x) {
            return h('span', { class: 'raison', 'data-raison': x.id }, x.l);
          })
        );
      })
    );
  }
  var n = v.incoherences.length + v.nonTermines.length;
  return h(
    'section',
    { class: 'block verif', id: 'aVerifier' },
    h('h3', { class: 'st-h' }, 'Fiches à vérifier'),
    n
      ? h(
          'p',
          { class: 'hint' },
          "Rien n'est corrigé automatiquement : ouvre la fiche pour voir ce qui manque, puis la compléter."
        )
      : h('p', { class: 'hint' }, 'Aucune fiche à vérifier sur cette période.'),
    v.incoherences.length
      ? [
          h('h4', { class: 'st-qt' }, 'Incohérences (' + v.incoherences.length + ')'),
          items(v.incoherences, 'incoherences')
        ]
      : null,
    v.nonTermines.length
      ? [
          h('h4', { class: 'st-qt' }, 'Debriefs non terminés (' + v.nonTermines.length + ')'),
          items(v.nonTermines, 'non-termines')
        ]
      : null
  );
}

/* ---------- Détail par question ---------- */

function blocNodes(b, sur) {
  var head = function (txt) {
    return h('p', { class: 'st-l' }, b.l ? b.l + ' ' : '', h('small', null, txt));
  };
  if (b.type === 'dist')
    return [head('(' + b.n + ' ' + sur + (b.multi ? ', plusieurs choix possibles' : '') + ')'), bars(b.rows)];
  if (b.type === 'num')
    return [
      head('(' + b.n + ' ' + sur + ')'),
      h(
        'p',
        { class: 'st-num' },
        'Moyenne ' + String(b.moy).replace('.', ',') + (b.unit ? ' ' + b.unit : '') + ', de ' + b.min + ' à ' + b.max
      )
    ];
  if (b.type === 'grid')
    return [
      head('(' + b.n + ' ' + sur + ')'),
      h(
        'ul',
        { class: 'st-grid' },
        b.rows.map(function (r) {
          return h(
            'li',
            null,
            h('strong', null, r.l),
            ' : ',
            r.counts.length
              ? r.counts
                  .map(function (c) {
                    return c.l + ' ' + c.n;
                  })
                  .join(', ')
              : 'non renseigné'
          );
        })
      )
    ];
  if (b.type === 'repeat')
    return [
      h(
        'p',
        { class: 'st-l' },
        b.n + ' ' + b.itemLabel.toLowerCase() + (b.n > 1 ? 's' : '') + ' détaillé' + (b.n > 1 ? 's' : '')
      )
    ].concat(
      b.fields
        .filter(function (d) {
          return d.n;
        })
        .map(function (d) {
          return h('div', { class: 'st-sub' }, blocNodes(d, 'renseignés'));
        })
    );
  return [];
}

function detailBlock(st) {
  if (!st.phases.length) return [];
  return [h('h3', { class: 'st-h sep' }, 'Toutes les réponses, par phase')].concat(
    st.phases.map(function (p) {
      return h(
        'details',
        { class: 'block fold', 'data-phase': p.id },
        h('summary', null, p.l),
        h(
          'div',
          { class: 'fold-b' },
          p.questions.map(function (qu) {
            return h(
              'section',
              { class: 'st-q', 'data-q': qu.id },
              h('h4', { class: 'st-qt' }, h('span', { class: 'q-id' }, qu.id), ' ', qu.titre),
              qu.blocs.map(function (b) {
                return h('div', { class: 'st-b' }, blocNodes(b, 'fiches'));
              })
            );
          })
        )
      );
    })
  );
}

/** Tout le tableau de bord pour une liste de fiches (déjà filtrée sur la période). */
export function tableau(q, list) {
  var st = computeStats(q, list);
  if (!st.total) return [h('p', { class: 'hint' }, 'Aucun debrief sur cette période.')];
  var rec = recurrences(q, list);
  return [kpiTiles(st.kpis), evolutionBlock(q, list), pointsBlock(q, rec, st.total), verifBlock(q, list)]
    .concat(themesBlock(q, rec), detailBlock(st))
    .filter(Boolean);
}
