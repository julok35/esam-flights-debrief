/* Statistiques sur un ensemble de fiches (sans DOM, testées sous Node) : indicateurs clés avec leur tendance, et
 * répartition des réponses de chaque question fermée, lue dans questionnaire.json (une question ajoutée y apparaît
 * d'elle-même). Une réponse masquée par le parcours ne compte pas ; les pourcentages portent sur les fiches qui ont
 * répondu au champ. */
import {
  fieldVisible,
  effective,
  nonEngage,
  optionsOf,
  gridState,
  gridFilled,
  perOptionRows,
  isEmpty,
  indexFields,
  valeurRetenue
} from './model.js';
import { avecQuasiIncident, quasiIncidentRenseigne } from './coherence.js';
import { tendance, chrono } from './tendances.js';

export function pct(n, d) {
  return d ? Math.round((n * 100) / d) : 0;
}

function strip(s) {
  return String(s || '')
    .replace(/^« /, '')
    .replace(/ »$/, '');
}

function countRows(options, counts, n) {
  return options
    .map(function (o) {
      return { v: o.v, l: o.l, n: counts[o.v] || 0, pct: pct(counts[o.v] || 0, n) };
    })
    .filter(function (r) {
      return r.n > 0;
    });
}

/** Répartition d'un champ à choix (unique, multiple ou case) sur une liste de valeurs déjà retenues. */
function distOf(field, options, values) {
  var counts = {};
  var n = 0;
  values.forEach(function (v) {
    if (isEmpty(v)) return;
    n += 1;
    if (field.type === 'flag') counts.oui = (counts.oui || 0) + 1;
    else
      (Array.isArray(v) ? v : [v]).forEach(function (x) {
        counts[x] = (counts[x] || 0) + 1;
      });
  });
  var opts = field.type === 'flag' ? [{ v: 'oui', l: 'Oui' }] : options;
  return { type: 'dist', multi: field.type === 'multi', n: n, rows: countRows(opts, counts, n) };
}

function numOf(field, values) {
  var xs = values.filter(function (v) {
    return typeof v === 'number' && !isNaN(v);
  });
  if (!xs.length) return { type: 'num', n: 0 };
  var sum = xs.reduce(function (a, b) {
    return a + b;
  }, 0);
  return {
    type: 'num',
    n: xs.length,
    moy: Math.round((sum / xs.length) * 10) / 10,
    min: Math.min.apply(null, xs),
    max: Math.max.apply(null, xs),
    unit: field.unit || ''
  };
}

function fieldStats(q, field, fiches) {
  var vis = fiches.filter(function (f) {
    return fieldVisible(q, field.key, f);
  });
  var vals = vis.map(function (f) {
    return f.answers[field.key];
  });
  if (field.type === 'single' || field.type === 'multi' || field.type === 'flag')
    return distOf(field, optionsOf(q, field), vals);
  if (field.type === 'slider' || field.type === 'counter') return numOf(field, vals);
  if (field.type === 'estimation')
    return numOf(
      field,
      fiches.map(function (f) {
        return valeurRetenue(q, field.source, f);
      })
    );
  if (field.type === 'grid') {
    var filled = vis.filter(function (f) {
      return gridFilled(q, field, f);
    });
    return {
      type: 'grid',
      n: filled.length,
      rows: field.rows.map(function (r) {
        var c = {};
        filled.forEach(function (f) {
          var v = gridState(q, field, f)[r.v].value;
          c[v] = (c[v] || 0) + 1;
        });
        return { v: r.v, l: r.l, counts: countRows(field.values, c, filled.length) };
      })
    };
  }
  if (field.type === 'perOption') {
    var src = indexFields(q)[field.source].field;
    var by = {};
    vis.forEach(function (f) {
      var cur = f.answers[field.key] || {};
      perOptionRows(q, field, f).forEach(function (o) {
        if (!cur[o.v]) return;
        by[o.v] = by[o.v] || {};
        by[o.v][cur[o.v]] = (by[o.v][cur[o.v]] || 0) + 1;
      });
    });
    var rows = src.options
      .filter(function (o) {
        return by[o.v];
      })
      .map(function (o) {
        var tot = Object.keys(by[o.v]).reduce(function (a, k) {
          return a + by[o.v][k];
        }, 0);
        return { v: o.v, l: o.l, counts: countRows(field.options, by[o.v], tot) };
      });
    return { type: 'grid', n: rows.length, rows: rows };
  }
  if (field.type === 'repeat') {
    var items = [];
    vis.forEach(function (f) {
      (f.answers[field.key] || []).forEach(function (it) {
        items.push(it);
      });
    });
    return {
      type: 'repeat',
      n: items.length,
      itemLabel: field.itemLabel,
      fields: field.fields
        .filter(function (sf) {
          return sf.type !== 'text';
        })
        .map(function (sf) {
          var d = distOf(
            sf,
            optionsOf(q, sf),
            items.map(function (it) {
              return it[sf.key];
            })
          );
          d.l = strip(sf.l);
          return d;
        })
    };
  }
  return null;
}

/** Indicateur en taux : valeur, base, phrase lisible, et tendance (derniers debriefs contre les précédents). */
function taux(id, l, base, pred, suffixe) {
  var n = base.filter(pred).length;
  return {
    id: id,
    l: l,
    v: pct(n, base.length) + ' %',
    detail: n + ' sur ' + base.length + (suffixe ? ' ' + suffixe : ''),
    base: base.length,
    tendance: tendance(chrono(base), pred)
  };
}

/** Indicateurs clés, chacun avec sa valeur, sa base, une phrase lisible et sa tendance quand il y a assez de recul. */
export function kpis(q, fiches) {
  var idx = indexFields(q);
  var out = [];
  var total = fiches.length;
  out.push({ id: 'total', l: 'Debriefs', v: String(total), detail: '' });
  var engage = function (f) {
    return !nonEngage(q, f);
  };
  var eng = fiches.filter(engage);
  var k = taux('engages', 'Drone engagé', fiches, engage, '');
  delete k.base; // toujours affiché, même sans fiche
  out.push(k);
  if (idx.c2)
    out.push(
      taux(
        'apport',
        'Vols avec apport',
        eng.filter(function (f) {
          return !isEmpty(effective(q, 'c2', f));
        }),
        function (f) {
          return effective(q, 'c2', f).some(function (v) {
            return v !== 'sans-apport';
          });
        },
        'vols renseignés'
      )
    );
  if (idx.c1)
    // C1 à « Oui » ou quasi-incident décrit en F7 (une fiche à « Non » avec un incident décrit compte aussi)
    out.push(
      taux(
        'quasi',
        'Avec quasi-incident',
        fiches.filter(function (f) {
          return quasiIncidentRenseigne(q, f);
        }),
        function (f) {
          return avecQuasiIncident(q, f);
        },
        'renseignés'
      )
    );
  if (idx.f9_gain)
    out.push(
      taux(
        'gain',
        'Gain de 30 min ou plus',
        fiches.filter(function (f) {
          var v = effective(q, 'f9_gain', f);
          return !isEmpty(v) && v !== 'impossible-a-dire';
        }),
        function (f) {
          return ['30min-1h', 'plus-1h'].indexOf(effective(q, 'f9_gain', f)) >= 0;
        },
        'estimés'
      )
    );
  var term = taux(
    'termines',
    'Debriefs terminés',
    fiches,
    function (f) {
      return f.statut === 'termine';
    },
    ''
  );
  // Les debriefs récents sont naturellement moins souvent terminés : pas de tendance sur cet indicateur
  term.tendance = null;
  out.push(term);
  // Un indicateur sans aucune réponse sur la période n'est pas affiché (pas de « 0 % sur 0 »)
  return out.filter(function (k) {
    return k.base === undefined || k.base > 0;
  });
}

/**
 * Champs à compter pour une question : champs fermés, sauf ceux d'une ancienne version (repris dans l'estimation) ;
 * un champ à estimation (F12) ajoute un bloc « valeur retenue » : la valeur saisie autrefois, sinon l'estimation.
 */
function statFields(qu) {
  var out = [];
  qu.fields.forEach(function (f) {
    if (f.type === 'text' || f.ancien) return;
    out.push(f);
    if (f.estimation)
      out.push({
        key: f.key,
        type: 'estimation',
        source: f,
        l: f.estimation.stat || f.estimation.l,
        unit: f.estimation.unit
      });
  });
  return out;
}

/** Indicateurs, et détail par phase et par question (l'évolution dans le temps est dans tendances.js). */
export function computeStats(q, fiches) {
  return {
    total: fiches.length,
    kpis: kpis(q, fiches),
    phases: q.phases
      .map(function (p) {
        var questions = q.questions
          .filter(function (qu) {
            return qu.phase === p.id;
          })
          .map(function (qu) {
            var blocs = statFields(qu)
              .map(function (f) {
                var s = fieldStats(q, f, fiches);
                if (s) s.l = strip(f.l);
                return s;
              })
              .filter(function (s) {
                return s && s.n > 0;
              });
            return { id: qu.id, titre: strip(qu.titre), blocs: blocs };
          })
          .filter(function (x) {
            return x.blocs.length;
          });
        return { id: p.id, l: (p.n ? p.n + '. ' : '') + p.l, questions: questions };
      })
      .filter(function (p) {
        return p.questions.length;
      })
  };
}
