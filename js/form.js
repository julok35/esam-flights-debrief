/* Moteur de formulaire : dessine les questions de questionnaire.json une fois, puis chaque modification appelle les
 * fonctions de mise à jour (reg) au lieu de tout redessiner, pour garder le focus et la position dans la page.
 * Les blocs dont la structure change (fiches F7, capacités F14, remarques) se redessinent seuls quand il le faut. */
import * as M from './model.js';
import { h, ic, toast } from './util.js';
import { currentPosition } from './geo.js';
import { estimationTexte } from './markdown.js';
import { incoherenceC1F7, incoherenceC2F9, pluriel } from './coherence.js';

var seq = 0;
function nid(p) {
  seq += 1;
  return (p || 'f') + seq;
}

/** Affichage conditionnel : apparition en fondu (sans saut brutal), disparition immédiate. */
export function setVisible(el, vis) {
  if (vis && el.hidden) {
    el.hidden = false;
    el.classList.remove('appear');
    void el.offsetWidth;
    el.classList.add('appear');
  } else if (!vis && !el.hidden) el.hidden = true;
}

function topBinding(ctx, key) {
  return {
    get: function () {
      return ctx.fiche().answers[key];
    },
    tap: function (v) {
      return M.tap(ctx.q, ctx.fiche(), key, v);
    },
    set: function (v) {
      M.setValue(ctx.q, ctx.fiche(), key, v);
    }
  };
}

function itemBinding(ctx, key, id, sub) {
  function item() {
    return (ctx.fiche().answers[key] || []).find(function (x) {
      return x.id === id;
    });
  }
  return {
    get: function () {
      var it = item();
      return it && it[sub];
    },
    tap: function (v) {
      return M.tapItem(ctx.q, ctx.fiche(), key, id, sub, v);
    },
    set: function (v) {
      M.setItemValue(ctx.q, ctx.fiche(), key, id, sub, v);
    }
  };
}

/* ---------- Champs ---------- */

function chips(ctx, field, options, b, labelId, reg) {
  var one = field.type === 'single' || field.type === 'flag';
  // Choix unique : pastilles en pilule ; plusieurs choix possibles : coins carrés, comme une case à cocher
  var group = h('div', { class: 'chips' + (one ? '' : ' multi'), role: 'group', 'aria-labelledby': labelId });
  var btns = options.map(function (o, i) {
    // Une option exclusive (« Rien », « Non engagé ») efface les autres : elle commence une nouvelle rangée
    if (o.exclusive && i > 0 && !options[i - 1].exclusive) group.appendChild(h('span', { class: 'chips-sep' }));
    var btn = h(
      'button',
      {
        type: 'button',
        class: 'chip' + (o.exclusive ? ' excl' : ''),
        'data-v': o.v,
        onclick: function () {
          if (ctx.readOnly()) return;
          var r = b.tap(o.v);
          if (r.refused) toast(field.max + ' choix au maximum : retire un choix pour en ajouter un autre.');
          ctx.commit();
        }
      },
      o.l
    );
    group.appendChild(btn);
    return btn;
  });
  reg.push(function () {
    var v = b.get();
    var arr = Array.isArray(v) ? v : [];
    var full = field.max && arr.length >= field.max;
    var ro = ctx.readOnly();
    btns.forEach(function (btn, i) {
      var o = options[i];
      var on = field.type === 'flag' ? !!v : one ? v === o.v : arr.indexOf(o.v) >= 0;
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.classList.toggle('maxed', !!full && !on);
      btn.disabled = ro;
    });
  });
  return group;
}

function slider(ctx, field, b, labelId, reg) {
  var input = h('input', {
    type: 'range',
    min: field.min,
    max: field.max,
    step: field.step,
    value: field.min,
    'aria-labelledby': labelId
  });
  var out = h('output', { class: 'sl-val', 'aria-live': 'polite' });
  function set() {
    if (ctx.readOnly()) return;
    b.set(Number(input.value));
    ctx.commit();
  }
  input.addEventListener('input', set);
  // Toucher le curseur sans le déplacer (valeur déjà sous le doigt) compte aussi comme une réponse
  input.addEventListener('change', function () {
    if (b.get() === undefined) set();
  });
  input.addEventListener('pointerup', function () {
    if (b.get() === undefined) set();
  });
  var wrap = h('div', { class: 'slider' }, input, out);
  reg.push(function () {
    var v = b.get();
    var unset = v === undefined || v === null;
    if (!unset && String(v) !== input.value) input.value = v;
    if (unset) input.value = field.min;
    input.setAttribute('aria-valuetext', unset ? 'Non renseigné' : v + ' ' + field.unit);
    input.style.setProperty('--part', (unset ? 0 : (100 * (v - field.min)) / (field.max - field.min)) + '%');
    wrap.classList.toggle('unset', unset);
    out.textContent = unset ? 'Non renseigné' : v + ' ' + field.unit;
    input.disabled = ctx.readOnly();
  });
  return wrap;
}

/** Compteur avec + et -, par pas de field.step (1 par défaut), unité affichée si le champ en a une. */
function counter(ctx, field, b, labelId, reg) {
  var pas = field.step || 1;
  var val = h('output', { class: 'ct-val', 'aria-live': 'polite', 'aria-labelledby': labelId });
  function step(d) {
    if (ctx.readOnly()) return;
    var v = b.get();
    var n;
    if (v === undefined || v === null) n = d > 0 ? Math.max(field.min, pas) : field.min;
    else n = Math.min(field.max, Math.max(field.min, v + d * pas));
    b.set(n);
    ctx.commit();
  }
  var minus = h(
    'button',
    { type: 'button', class: 'ct-btn', 'aria-label': 'Moins', onclick: () => step(-1) },
    ic('minus')
  );
  var plus = h('button', { type: 'button', class: 'ct-btn', 'aria-label': 'Plus', onclick: () => step(1) }, ic('plus'));
  reg.push(function () {
    var v = b.get();
    var unset = v === undefined || v === null;
    val.textContent = unset ? 'Non renseigné' : String(v) + (field.unit ? ' ' + field.unit : '');
    val.classList.toggle('unset', unset);
    var ro = ctx.readOnly();
    minus.disabled = ro || (!unset && v <= field.min);
    plus.disabled = ro || (!unset && v >= field.max);
  });
  return h('div', { class: 'counter' }, minus, val, plus);
}

/** Texte libre : enregistré en continu (dictée du clavier possible). editable : remarques, modifiables par tous. */
export function textInput(ctx, field, b, id, reg, editable) {
  var el = field.multiline
    ? h('textarea', { id: id, rows: 3, autocapitalize: 'sentences' })
    : h('input', {
        id: id,
        type: field.type === 'date' ? 'date' : 'text',
        autocapitalize: 'sentences',
        inputmode: field.inputmode
      });
  el.addEventListener('input', function () {
    if (!editable && ctx.readOnly()) return;
    b.set(el.value);
    ctx.commit('text');
  });
  reg.push(function () {
    var v = b.get() || '';
    if (document.activeElement !== el && el.value !== v) el.value = v;
    el.disabled = !editable && ctx.readOnly();
  });
  return el;
}

function grid(ctx, field, reg) {
  var q = ctx.q;
  var rows = field.rows.map(function (r) {
    var lid = nid('gl');
    var btns = field.values.map(function (v) {
      return h(
        'button',
        {
          type: 'button',
          class: 'seg',
          'data-v': v.v,
          onclick: function () {
            if (ctx.readOnly()) return;
            M.setGrid(q, ctx.fiche(), field.key, r.v, v.v);
            ctx.commit();
          }
        },
        v.l
      );
    });
    var obsId = nid('go');
    var obsB = {
      get: function () {
        return (ctx.fiche().answers[field.key + '_obs'] || {})[r.v];
      },
      set: function (t) {
        M.setObservation(q, ctx.fiche(), field.key, r.v, t);
      }
    };
    var obs = field.observer
      ? h(
          'div',
          { class: 'g-obs', hidden: true },
          h('label', { for: obsId, class: 'f-l' }, 'Observation : ' + r.l),
          textInput(ctx, { type: 'text' }, obsB, obsId, reg)
        )
      : null;
    var tag = h('span', { class: 'g-tag' });
    var row = h(
      'div',
      { class: 'g-row', 'data-row': r.v },
      h('span', { class: 'g-l', id: lid }, r.l, tag),
      h('div', { class: 'segs n' + field.values.length, role: 'group', 'aria-labelledby': lid }, btns),
      obs
    );
    return { r: r, row: row, btns: btns, obs: obs, tag: tag };
  });
  reg.push(function () {
    var st = M.gridState(q, field, ctx.fiche());
    var ro = ctx.readOnly();
    rows.forEach(function (x) {
      var s = st[x.r.v];
      x.btns.forEach(function (btn, i) {
        var on = field.values[i].v === s.value;
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        btn.classList.toggle('implicit', on && !s.explicit);
        btn.disabled = ro;
      });
      x.row.classList.toggle('hl', s.highlighted);
      var defaut = !s.explicit && !s.highlighted && !s.prefilled;
      x.tag.textContent = s.highlighted
        ? ' Signalé à chaud'
        : s.prefilled
          ? ' Prérempli à chaud'
          : defaut
            ? ' par défaut'
            : '';
      x.tag.classList.toggle('defaut', defaut);
      if (x.obs) setVisible(x.obs, s.value === field.observer);
    });
  });
  return h(
    'div',
    { class: 'grid' },
    rows.map(function (x) {
      return x.row;
    })
  );
}

/**
 * Bouton à confirmation intégrée à la page. À la demande, « Annuler » prend la place du bouton d'origine et reçoit
 * le focus : un double appui annule au lieu de confirmer. opts : icone (bouton à icône seule, label lu par les
 * lecteurs d'écran), classe (style du bouton d'origine), detail (conséquence écrite au-dessus des deux boutons).
 */
function confirmButton(label, confirmLabel, onConfirm, isDisabled, opts) {
  opts = opts || {};
  var wrap = h('div', { class: 'confirm' });
  var ask = h(
    'button',
    {
      type: 'button',
      class: opts.classe || (opts.icone ? 'btn sec icone' : 'btn ter'),
      'aria-label': opts.icone ? label : null,
      title: opts.icone ? label : null,
      onclick: function () {
        if (isDisabled && isDisabled()) return;
        ask.hidden = true;
        box.hidden = false;
        wrap.classList.add('open');
        var d = typeof opts.detail === 'function' ? opts.detail() : opts.detail;
        detail.textContent = d || '';
        detail.hidden = !d;
        no.focus();
      }
    },
    opts.icone ? ic(opts.icone) : label
  );
  var yes = h('button', { type: 'button', class: 'btn danger', onclick: onConfirm }, confirmLabel);
  var no = h(
    'button',
    {
      type: 'button',
      class: 'btn sec',
      onclick: function () {
        box.hidden = true;
        ask.hidden = false;
        wrap.classList.remove('open');
        ask.focus();
      }
    },
    'Annuler'
  );
  var detail = h('p', { class: 'confirm-d', hidden: true });
  var box = h('div', { class: 'confirm-box', hidden: true }, detail, no, yes);
  wrap.appendChild(ask);
  wrap.appendChild(box);
  wrap._ask = ask;
  return wrap;
}
export { confirmButton };

function repeat(ctx, field, reg) {
  var q = ctx.q;
  var list = h('div', { class: 'rep-list' });
  var sig = null;
  var inner = [];
  var add = h(
    'button',
    {
      type: 'button',
      class: 'btn sec',
      onclick: function () {
        if (ctx.readOnly()) return;
        M.addItem(q, ctx.fiche(), field.key);
        ctx.commit();
      }
    },
    ic('plus'),
    field.addLabel
  );
  function build(items) {
    list.textContent = '';
    inner = [];
    items.forEach(function (it, i) {
      var head = h('h4', { class: 'rep-t' }, field.itemLabel + ' ' + (i + 1));
      var del = confirmButton(
        'Supprimer',
        'Supprimer définitivement',
        function () {
          M.removeItem(q, ctx.fiche(), field.key, it.id);
          ctx.commit();
        },
        ctx.readOnly,
        { icone: 'corbeille' }
      );
      var card = h('div', { class: 'rep-card', 'data-item': it.id }, h('div', { class: 'rep-h' }, head, del));
      if (it.seed) card.appendChild(h('p', { class: 'hint' }, 'Signalé à chaud (C1).'));
      field.fields.forEach(function (sf) {
        card.appendChild(fieldBlock(ctx, sf, itemBinding(ctx, field.key, it.id, sf.key), inner, null));
      });
      inner.push(function () {
        del._ask.disabled = ctx.readOnly();
      });
      list.appendChild(card);
    });
  }
  reg.push(function () {
    var items = ctx.fiche().answers[field.key] || [];
    var s = items
      .map(function (x) {
        return x.id;
      })
      .join(',');
    if (s !== sig) {
      sig = s;
      build(items);
    }
    inner.forEach(function (u) {
      u();
    });
    add.disabled = ctx.readOnly();
  });
  return h('div', { class: 'rep' }, list, add);
}

function perOption(ctx, field, reg) {
  var q = ctx.q;
  var box = h('div', { class: 'perop' });
  var sig = null;
  var inner = [];
  reg.push(function () {
    var rows = M.perOptionRows(q, field, ctx.fiche());
    var s = rows
      .map(function (o) {
        return o.v;
      })
      .join(',');
    if (s !== sig) {
      sig = s;
      box.textContent = '';
      inner = [];
      if (rows.length) box.appendChild(h('p', { class: 'f-l' }, field.l));
      rows.forEach(function (o) {
        var lid = nid('po');
        var b = {
          get: function () {
            return (ctx.fiche().answers[field.key] || {})[o.v];
          },
          tap: function (v) {
            M.tapPerOption(q, ctx.fiche(), field.key, o.v, v);
            return {};
          }
        };
        box.appendChild(
          h(
            'div',
            { class: 'po-row', 'data-opt': o.v },
            h('span', { class: 'po-l', id: lid }, o.l),
            chips(ctx, { type: 'single' }, field.options, b, lid, inner)
          )
        );
      });
    }
    inner.forEach(function (u) {
      u();
    });
  });
  return box;
}

/** Champ d'une ancienne version du questionnaire (F12 en 2.0) : valeur affichée en lecture seule, rien à saisir. */
function ancien(ctx, field, b, reg) {
  var p = h('p', { class: 'ancien-val' });
  reg.push(function () {
    var v = b.get();
    p.textContent = field.l + ' : ' + v + (field.unit ? ' ' + field.unit : '') + ' (ancienne version)';
  });
  return p;
}

/** Valeur estimée affichée sous le champ (F12 : volume déduit de la durée de vol). */
function estimationLine(ctx, field, reg) {
  var p = h('p', { class: 'f-est', 'aria-live': 'polite' });
  reg.push(function () {
    var est = M.estimation(ctx.q, field, ctx.fiche());
    p.hidden = est === null;
    p.textContent = est === null ? '' : estimationTexte(field, est);
  });
  return p;
}

/** Aides attachées à une option (C2 « Sans apport »), affichées sous les pastilles. */
function optionAides(options) {
  return options
    .filter(function (o) {
      return o.aide;
    })
    .map(function (o) {
      return h('p', { class: 'hint opt-aide', 'data-aide': o.v }, h('strong', null, o.l + ' : '), o.aide);
    });
}

/** Un champ avec son libellé. visKey : clé dont dépend l'affichage (champ de premier niveau), null sinon. */
function fieldBlock(ctx, field, b, reg, visKey) {
  var q = ctx.q;
  var lid = nid('l');
  var label = h('p', { class: 'f-l', id: lid });
  var body;
  var t = field.type;
  if (field.ancien) {
    t = 'ancien';
    body = ancien(ctx, field, b, reg);
  } else if (t === 'single' || t === 'multi')
    body = [chips(ctx, field, M.optionsOf(q, field), b, lid, reg)].concat(optionAides(M.optionsOf(q, field)));
  else if (t === 'flag') body = chips(ctx, field, [{ v: true, l: field.l, exclusive: true }], b, undefined, reg);
  else if (t === 'slider') body = slider(ctx, field, b, lid, reg);
  else if (t === 'counter') body = counter(ctx, field, b, lid, reg);
  else if (t === 'grid') body = grid(ctx, field, reg);
  else if (t === 'repeat') body = repeat(ctx, field, reg);
  else if (t === 'perOption') body = perOption(ctx, field, reg);
  else {
    var iid = nid('t');
    label = h('label', { class: 'f-l', for: iid, id: lid });
    body = textInput(ctx, field, b, iid, reg);
  }
  var wrap = h(
    'div',
    { class: 'f f-' + t, 'data-key': field.key },
    t === 'flag' || t === 'perOption' || t === 'ancien' ? null : label,
    field.aide ? h('p', { class: 'hint' }, field.aide) : null,
    body,
    field.estimation ? estimationLine(ctx, field, reg) : null
  );
  reg.push(function () {
    label.textContent = insecables(M.fieldLabel(field, ctx.fiche()));
    label.hidden = !label.textContent;
    if (visKey) setVisible(wrap, M.fieldVisible(q, visKey, ctx.fiche()));
  });
  if (t === 'flag') wrap.classList.add('f-flag');
  return wrap;
}

/**
 * Remplit un champ avec la position du téléphone. silent : préremplissage à la création, sans message d'erreur
 * et sans écraser ce qui a été saisi entre-temps.
 */
export function fillPosition(ctx, key, silent) {
  var f = ctx.fiche();
  return currentPosition(!silent).then(
    function (pos) {
      if (ctx.fiche() !== f || ctx.readOnly() || (silent && f.answers[key])) return;
      M.setValue(ctx.q, f, key, pos);
      ctx.commit();
      if (!silent) toast('Position reprise.');
    },
    function (e) {
      if (!silent) toast(e.message);
    }
  );
}

function positionButton(ctx, key, reg) {
  var b = h(
    'button',
    {
      type: 'button',
      class: 'btn sec',
      'data-geo': key,
      onclick: function () {
        if (ctx.readOnly()) return;
        b.disabled = true;
        b.textContent = 'Position en cours...';
        fillPosition(ctx, key, false).then(function () {
          b.disabled = ctx.readOnly();
          b.textContent = 'Ma position';
        });
      }
    },
    'Ma position'
  );
  reg.push(function () {
    if (b.textContent === 'Ma position') b.disabled = ctx.readOnly();
  });
  return b;
}

export function renderEntete(ctx, reg) {
  return h(
    'section',
    { class: 'q entete', id: 'q-entete' },
    h('h2', { class: 'q-t' }, 'Fiche'),
    ctx.q.entete.map(function (f) {
      var id = nid('e');
      return h(
        'div',
        { class: 'f f-' + f.key, 'data-key': f.key },
        h('label', { class: 'f-l', for: id }, f.l, f.aide ? h('small', null, ' (' + f.aide.toLowerCase() + ')') : null),
        textInput(ctx, f, topBinding(ctx, f.key), id, reg),
        f.defaut === 'position' ? positionButton(ctx, f.key, reg) : null
      );
    })
  );
}

/** Affichage seulement : la ponctuation double et les guillemets ne passent pas seuls à la ligne. Les données et la
 * note exportée gardent le texte du questionnaire. */
function insecables(s) {
  return String(s || '')
    .replace(/ ([?!:;»])/g, '\u00a0$1')
    .replace(/« /g, '«\u00a0');
}

export function renderQuestion(ctx, qu, reg) {
  var q = ctx.q;
  var sec = h(
    'section',
    { class: 'q', id: 'q-' + qu.id, 'data-q': qu.id },
    h('h2', { class: 'q-t' }, h('span', { class: 'q-id' }, qu.id), ' ', insecables(qu.titre)),
    qu.aide ? h('p', { class: 'hint' }, qu.aide) : null
  );
  var alerte = coherenceAlerte(ctx, qu, reg);
  qu.fields.forEach(function (f) {
    sec.appendChild(fieldBlock(ctx, f, topBinding(ctx, f.key), reg, f.key));
    // Bandeau placé juste sous le champ concerné (F9 : sous les effets), sinon en fin de question
    if (alerte && alerte.apres === f.key) sec.appendChild(alerte.node);
  });
  if (alerte && !alerte.apres) sec.appendChild(alerte.node);
  reg.push(function () {
    setVisible(sec, M.questionVisible(q, qu, ctx.fiche()));
  });
  return sec;
}

/* ---------- Bandeaux de cohérence (C1 / F7, C2 / F9) : rien n'est corrigé sans l'accord de l'utilisateur ---------- */

function coherenceAlerte(ctx, qu, reg) {
  if (qu.id === 'C1') return { node: alerteC1F7(ctx, reg) };
  if (qu.id === 'F9') return { node: alerteC2F9(ctx, reg), apres: 'f9_effets' };
  return null;
}

/** C1 passée à « Non » alors que F7 décrit des quasi-incidents : supprimer les fiches F7, ou repasser C1 à « Oui ». */
function alerteC1F7(ctx, reg) {
  var q = ctx.q;
  var txt = h('p', null);
  var suppr = h('button', {
    type: 'button',
    class: 'btn danger',
    id: 'c1f7Suppr',
    onclick: function () {
      if (ctx.readOnly()) return;
      M.clearItems(q, ctx.fiche(), 'f7');
      ctx.commit();
      toast('Quasi-incidents supprimés.');
    }
  });
  var garder = h(
    'button',
    {
      type: 'button',
      class: 'btn',
      id: 'c1f7Garder',
      onclick: function () {
        if (ctx.readOnly()) return;
        M.setValue(q, ctx.fiche(), 'c1', 'oui');
        ctx.commit();
      }
    },
    'Garder et repasser C1 à Oui'
  );
  var box = h(
    'div',
    { class: 'alerte', id: 'alerteC1F7', role: 'group', 'aria-label': 'Quasi-incidents décrits', hidden: true },
    txt,
    h('div', { class: 'alerte-a' }, suppr, garder)
  );
  reg.push(function () {
    var n = incoherenceC1F7(q, ctx.fiche());
    setVisible(box, n > 0);
    if (!n) return;
    txt.textContent =
      'C1 est à « Non », mais la phase Vol (F7) contient ' +
      pluriel(n, 'quasi-incident décrit', 'quasi-incidents décrits') +
      '.';
    suppr.textContent =
      n > 1 ? 'Supprimer les ' + n + ' quasi-incidents décrits' : 'Supprimer le quasi-incident décrit';
    var ro = ctx.readOnly();
    suppr.disabled = ro;
    garder.disabled = ro;
  });
  return box;
}

/** C2 « Sans apport » alors que des effets sont cochés en F9 : proposition de revoir C2, sans rien changer. */
function alerteC2F9(ctx, reg) {
  var box = h(
    'div',
    { class: 'alerte', id: 'alerteC2F9', role: 'note', hidden: true },
    h(
      'p',
      null,
      'À chaud, C2 indique « Sans apport », alors que des effets sont cochés ici. Une recherche négative qui écarte une zone est une levée de doute.'
    ),
    h(
      'div',
      { class: 'alerte-a' },
      h(
        'button',
        {
          type: 'button',
          class: 'btn',
          id: 'revoirC2',
          onclick: function () {
            if (ctx.goQuestion) ctx.goQuestion('chaud', 'C2');
          }
        },
        'Revoir C2 (À chaud)'
      )
    )
  );
  reg.push(function () {
    setVisible(box, incoherenceC2F9(ctx.q, ctx.fiche()));
  });
  return box;
}

/** Remarques en fin de phase : modifiables quel que soit le rôle. Avec le choix du rôle (ctx.choixRole), ce sont
 * les remarques du second, chacune avec son rôle ; sans lui, de simples remarques du pilote. */
export function renderRemarks(ctx, phaseId, reg) {
  var q = ctx.q;
  var choix = !ctx.choixRole || ctx.choixRole();
  var list = h('div', { class: 'rem-list' });
  var sig = null;
  var inner = [];
  var add = h(
    'button',
    {
      type: 'button',
      class: 'btn sec',
      onclick: function () {
        // Sans choix du rôle, c'est le pilote qui écrit ; sinon la remarque est celle du second
        var role = !choix ? 'pilote' : ctx.role() === 'pilote' ? 'copilote' : ctx.role();
        var r = M.addRemark(q, ctx.fiche(), phaseId, role);
        ctx.commit();
        var ta = list.querySelector('[data-rem="' + r.id + '"] textarea');
        if (ta) ta.focus();
      }
    },
    ic('plus'),
    'Ajouter une remarque'
  );
  reg.push(function () {
    var rems = ctx.fiche().remarques[phaseId] || [];
    var s = rems
      .map(function (r) {
        return r.id;
      })
      .join(',');
    if (s !== sig) {
      sig = s;
      list.textContent = '';
      inner = [];
      rems.forEach(function (r) {
        var lid = nid('rr');
        var tid = nid('rt');
        var roleB = {
          get: function () {
            var x = (ctx.fiche().remarques[phaseId] || []).find(function (y) {
              return y.id === r.id;
            });
            return x && x.role;
          },
          tap: function (v) {
            M.setRemark(q, ctx.fiche(), phaseId, r.id, { role: v });
            return {};
          }
        };
        var txtB = {
          get: function () {
            var x = (ctx.fiche().remarques[phaseId] || []).find(function (y) {
              return y.id === r.id;
            });
            return x && x.texte;
          },
          set: function (v) {
            M.setRemark(q, ctx.fiche(), phaseId, r.id, { texte: v });
          }
        };
        var free = Object.assign({}, ctx, {
          readOnly: function () {
            return false;
          }
        });
        list.appendChild(
          h(
            'div',
            { class: 'rem-card', 'data-rem': r.id },
            choix ? h('p', { class: 'f-l', id: lid }, 'Rôle') : null,
            choix ? chips(free, { type: 'single' }, ctx.q.roles, roleB, lid, inner) : null,
            h('label', { class: 'f-l', for: tid }, 'Remarque'),
            textInput(free, { type: 'text', multiline: true }, txtB, tid, inner, true),
            confirmButton('Supprimer la remarque', 'Supprimer définitivement', function () {
              M.removeRemark(q, ctx.fiche(), phaseId, r.id);
              ctx.commit();
            })
          )
        );
      });
    }
    inner.forEach(function (u) {
      u();
    });
    // Sans remarque, le bouton suffit : le titre et l'aide n'apparaissent qu'avec la première
    titre.hidden = aide.hidden = !rems.length && !choix;
  });
  var titre = h('h2', { class: 'q-t' }, choix ? 'Remarques du second' : 'Remarques');
  var aide = h(
    'p',
    { class: 'hint' },
    choix ? 'Ce que tu as vu, sans modifier les réponses du pilote.' : 'Facultatif.'
  );
  return h('section', { class: 'q remarks', 'data-remarks': phaseId }, titre, aide, list, add);
}
