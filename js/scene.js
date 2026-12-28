/* Carte de couverture : affichage du relief en 3D ou vu de dessus (WebGL 2, sans bibliothèque). Le relief porte la
 * photo aérienne et les zones regardées ; les limites des zones sont calculées pour chaque pixel de l'écran, donc
 * nettes à tous les niveaux de zoom. Repère : mètres du plan local (est, nord), altitude. */

var RAD = Math.PI / 180;
var CHAMP = Math.tan(20 * RAD); // demi-champ vertical de la vue 3D
var LOG_MAX = 12; // valeurs codées sur 8 bits en log2(1 + v), jusqu'à 4095

var VS_SOL = `#version 300 es
in vec3 p; uniform mat4 m; out vec2 w;
void main() { gl_Position = m * vec4(p, 1.0); w = p.xy; }`;
var FS_SOL = `#version 300 es
precision highp float;
in vec2 w; out vec4 o;
uniform vec4 cadre, cadreF, cadreD; // ouest, nord, largeur, hauteur
uniform sampler2D fond, detail, zones;
uniform bool avecFond, avecDetail, parCamera, degrade;
uniform vec3 couleurs[5]; uniform float seuils[5]; uniform float opacite;
void main() {
  vec2 uv = vec2((w.x - cadre.x) / cadre.z, (cadre.y - w.y) / cadre.w);
  vec2 ud = vec2((w.x - cadreD.x) / cadreD.z, (cadreD.y - w.y) / cadreD.w);
  vec2 uf = vec2((w.x - cadreF.x) / cadreF.z, (cadreF.y - w.y) / cadreF.w);
  vec3 c = avecFond ? texture(fond, uf).rgb : vec3(0.35);
  vec3 cd = texture(detail, ud).rgb;
  vec2 b = min(ud, 1.0 - ud);
  if (avecDetail) c = mix(c, cd, smoothstep(0.0, 0.03, min(b.x, b.y)));
  vec4 z = texture(zones, uv);
  float vu = parCamera ? z.r + z.g + z.b + z.a : z.g;
  vec3 k = couleurs[0];
  if (parCamera) {
    float m = z.r;
    if (z.g > m) { m = z.g; k = couleurs[1]; }
    if (z.b > m) { m = z.b; k = couleurs[2]; }
    if (z.a > m) { k = couleurs[3]; }
  } else {
    float v = z.r / max(z.g, 0.004);
    // Dégradé : v va de 0 à 1 d'un bout à l'autre des cinq couleurs. Sinon, une couleur par classe.
    if (degrade) for (int i = 0; i < 4; i++) k = mix(k, couleurs[i + 1], clamp(v * 4.0 - float(i), 0.0, 1.0));
    else for (int i = 0; i < 4; i++) if (v >= seuils[i]) k = couleurs[i + 1];
  }
  float l = max(fwidth(vu), 0.0005);
  float dedans = smoothstep(-0.7, 0.7, (vu - 0.5) / l);
  c = mix(c, k, dedans * opacite);
  // Liseré sur la limite des zones vues, d'épaisseur constante à l'écran
  float bord = 1.0 - smoothstep(0.6, 1.8, abs(vu - 0.5) / l);
  c = mix(c, k * 0.45, bord * step(0.02, vu) * step(vu, 0.98) * min(1.0, opacite * 1.6));
  o = vec4(c, 1.0);
}`;
var VS_TRACE = `#version 300 es
in vec3 a; in vec3 b; in vec2 q; in float phase;
uniform mat4 m; uniform vec2 ecran; uniform float large; out float ph;
void main() {
  vec4 ca = m * vec4(a, 1.0), cb = m * vec4(b, 1.0);
  ph = phase;
  if (ca.w < 0.01 || cb.w < 0.01) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec2 d = (cb.xy / cb.w - ca.xy / ca.w) * ecran;
  d = length(d) > 0.001 ? normalize(d) : vec2(1.0, 0.0);
  vec4 c = q.x < 0.5 ? ca : cb;
  vec2 n = vec2(-d.y, d.x) * q.y + d * (q.x - 0.5);
  c.xy += n * large / ecran * c.w;
  gl_Position = c;
}`;
var FS_TRACE = `#version 300 es
precision mediump float;
in float ph; out vec4 o; uniform vec4 teinte, teinteTransit;
void main() { o = ph > 0.5 ? teinte : teinteTransit; }`;

function programme(gl, vs, fs) {
  var p = gl.createProgram();
  [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs]
  ].forEach(function (x) {
    var s = gl.createShader(x[0]);
    gl.shaderSource(s, x[1]);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'affichage 3D');
    gl.attachShader(p, s);
  });
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'affichage 3D');
  var u = {};
  return {
    p: p,
    u: (n) => (n in u ? u[n] : (u[n] = gl.getUniformLocation(p, n))),
    a: (n) => gl.getAttribLocation(p, n)
  };
}

/** Octet d'une valeur (secondes, grossissement) pour la texture des zones ; seuil correspondant pour le dessin. */
export function coder(v) {
  return Math.min(1, Math.log2(1 + v) / LOG_MAX);
}

/** Crée la vue du relief g dans une toile. onVue : appelé quand la vue a fini de bouger ; onDessin : à chaque image ;
 * onClic(x, y) : point du sol touché. Rend null si l'appareil n'a pas WebGL 2. */
export function creerScene(toile, g, on) {
  var gl = toile.getContext('webgl2', { antialias: true, alpha: false });
  if (!gl) return null;
  var sol = programme(gl, VS_SOL, FS_SOL);
  var trace = programme(gl, VS_TRACE, FS_TRACE);
  var largeur = g.w * g.pas;
  var hauteur = g.h * g.pas;
  var cam = { x: g.x0 + largeur / 2, y: g.y1 - hauteur / 2, z: 0, d: 1000, az: 0, inc: 45 * RAD, plat: false };
  var aniso = gl.getExtension('EXT_texture_filter_anisotropic');

  /* ----- Relief ----- */
  function alt(x, y) {
    // Interpolation entre les quatre cases voisines
    var fx = Math.min(g.w - 1.001, Math.max(0, (x - g.x0) / g.pas - 0.5));
    var fy = Math.min(g.h - 1.001, Math.max(0, (g.y1 - y) / g.pas - 0.5));
    var i = Math.floor(fx);
    var j = Math.floor(fy);
    var u = fx - i;
    var v = fy - j;
    var z = (a, b) => {
      var h = g.z[b * g.w + a];
      return h === h ? h : g.zmin;
    };
    return (z(i, j) * (1 - u) + z(i + 1, j) * u) * (1 - v) + (z(i, j + 1) * (1 - u) + z(i + 1, j + 1) * u) * v;
  }
  var pas = Math.max(1, Math.ceil(Math.max(g.w, g.h) / 700));
  var nx = Math.floor((g.w - 1) / pas) + 1;
  var ny = Math.floor((g.h - 1) / pas) + 1;
  var pts = new Float32Array(nx * ny * 3);
  var zmax = -Infinity;
  for (var j = 0, k = 0; j < ny; j++)
    for (var i = 0; i < nx; i++, k += 3) {
      var h = g.z[j * pas * g.w + i * pas];
      pts[k] = g.x0 + (i * pas + 0.5) * g.pas;
      pts[k + 1] = g.y1 - (j * pas + 0.5) * g.pas;
      pts[k + 2] = h === h ? h : g.zmin;
      if (pts[k + 2] > zmax) zmax = pts[k + 2];
    }
  var tri = new Uint32Array((nx - 1) * (ny - 1) * 6);
  for (var y = 0, t = 0; y < ny - 1; y++)
    for (var x = 0; x < nx - 1; x++) {
      var a = y * nx + x;
      tri[t++] = a;
      tri[t++] = a + nx;
      tri[t++] = a + 1;
      tri[t++] = a + 1;
      tri[t++] = a + nx;
      tri[t++] = a + nx + 1;
    }
  var vaoSol = gl.createVertexArray();
  gl.bindVertexArray(vaoSol);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, pts, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(sol.a('p'));
  gl.vertexAttribPointer(sol.a('p'), 3, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, tri, gl.STATIC_DRAW);

  /* ----- Textures ----- */
  function texture(unite) {
    var tx = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unite);
    gl.bindTexture(gl.TEXTURE_2D, tx);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    return tx;
  }
  [0, 1, 2].forEach(texture);
  var cadreF = null;
  var cadreD = null;
  function charger(unite, source, w, hh) {
    gl.activeTexture(gl.TEXTURE0 + unite);
    if (w) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, hh, 0, gl.RGBA, gl.UNSIGNED_BYTE, source);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    redessiner();
  }
  var opacite = 0.5;
  var zones = { couleurs: new Float32Array(15), seuils: new Float32Array(5).fill(9), mode: 'classes' };

  /* ----- Trajectoire ----- */
  var vaoTrace = gl.createVertexArray();
  var tampon = gl.createBuffer();
  var nTrace = 0;

  /* ----- Point de vue ----- */
  function axes() {
    var ca = Math.cos(cam.az);
    var sa = Math.sin(cam.az);
    var inc = cam.plat ? Math.PI / 2 : cam.inc;
    var ci = Math.cos(inc);
    var si = Math.sin(inc);
    var f = [sa * ci, ca * ci, -si];
    return {
      f: f,
      r: [ca, -sa, 0],
      u: [sa * si, ca * si, ci],
      o: [cam.x - f[0] * cam.d, cam.y - f[1] * cam.d, cam.z - f[2] * cam.d]
    };
  }
  function matrice() {
    var x = axes();
    var asp = toile.width / toile.height;
    var dot = (v) => v[0] * x.o[0] + v[1] * x.o[1] + v[2] * x.o[2];
    var r = x.r.concat(-dot(x.r));
    var u = x.u.concat(-dot(x.u));
    var f = x.f.concat(-dot(x.f));
    var m = new Float32Array(16);
    var loin = cam.d + 2 * Math.hypot(largeur, hauteur) + 3000;
    var pres = Math.max(1, cam.d * 0.03);
    for (var c = 0; c < 4; c++) {
      var un = c === 3 ? 1 : 0;
      if (cam.plat) {
        var hh = cam.d * CHAMP;
        m[c * 4] = r[c] / (hh * asp);
        m[c * 4 + 1] = u[c] / hh;
        m[c * 4 + 2] = f[c] / 9000 - (un * cam.d) / 9000;
        m[c * 4 + 3] = un;
      } else {
        m[c * 4] = r[c] / (CHAMP * asp);
        m[c * 4 + 1] = u[c] / CHAMP;
        m[c * 4 + 2] = (f[c] * (loin + pres) - un * 2 * loin * pres) / (loin - pres);
        m[c * 4 + 3] = f[c];
      }
    }
    return m;
  }
  /** Position à l'écran (pixels de la toile) d'un point du terrain, ou null derrière la vue. */
  function projeter(px, py, pz) {
    var m = matrice();
    var w = m[3] * px + m[7] * py + m[11] * pz + m[15];
    if (w <= 0) return null;
    return [
      ((m[0] * px + m[4] * py + m[8] * pz + m[12]) / w / 2 + 0.5) * toile.width,
      (0.5 - (m[1] * px + m[5] * py + m[9] * pz + m[13]) / w / 2) * toile.height
    ];
  }
  function rayon(px, py) {
    var x = axes();
    var a = ((2 * px) / toile.width - 1) * CHAMP * (toile.width / toile.height);
    var b = (1 - (2 * py) / toile.height) * CHAMP;
    var dir = [0, 1, 2].map((q) => x.f[q] + (cam.plat ? 0 : a * x.r[q] + b * x.u[q]));
    var o = cam.plat ? [0, 1, 2].map((q) => x.o[q] + cam.d * (a * x.r[q] + b * x.u[q])) : x.o;
    return { o: o, d: dir };
  }
  /** Point du relief sous un pixel de la toile, ou null (ciel, hors de la zone). */
  function viser(px, py) {
    var r = rayon(px, py);
    if (cam.plat) return { x: r.o[0], y: r.o[1], z: alt(r.o[0], r.o[1]) };
    var fin = cam.d + 2 * Math.hypot(largeur, hauteur);
    var avant = 0;
    for (var s = cam.d * 0.02; s < fin; s += Math.max(g.pas, s * 0.004)) {
      var qx = r.o[0] + r.d[0] * s;
      var qy = r.o[1] + r.d[1] * s;
      var dedans = qx > g.x0 && qx < g.x0 + largeur && qy < g.y1 && qy > g.y1 - hauteur;
      if (dedans && r.o[2] + r.d[2] * s < alt(qx, qy)) {
        for (var n = 0; n < 12; n++) {
          var mi = (avant + s) / 2;
          if (r.o[2] + r.d[2] * mi < alt(r.o[0] + r.d[0] * mi, r.o[1] + r.d[1] * mi)) s = mi;
          else avant = mi;
        }
        qx = r.o[0] + r.d[0] * s;
        qy = r.o[1] + r.d[1] * s;
        return { x: qx, y: qy, z: alt(qx, qy) };
      }
      avant = s;
    }
    return null;
  }
  /** Point du plan horizontal de la cible sous un pixel (déplacements au doigt), borné vers l'horizon. */
  function plan(px, py) {
    var r = rayon(px, py);
    var s = r.d[2] < -0.02 ? (cam.z - r.o[2]) / r.d[2] : 5 * cam.d;
    s = Math.min(s, 5 * cam.d);
    return [r.o[0] + r.d[0] * s, r.o[1] + r.d[1] * s];
  }
  function borner() {
    cam.x = Math.min(g.x0 + largeur, Math.max(g.x0, cam.x));
    cam.y = Math.min(g.y1, Math.max(g.y1 - hauteur, cam.y));
    cam.d = Math.min(4 * Math.max(largeur, hauteur), Math.max(40, cam.d));
    cam.inc = Math.min(88 * RAD, Math.max(8 * RAD, cam.inc));
    if (cam.plat) return;
    // La vue ne passe jamais sous le relief
    for (var n = 0; n < 40; n++) {
      var o = axes().o;
      if (o[2] > alt(o[0], o[1]) + 8 || cam.inc > 87 * RAD) break;
      cam.inc += 2 * RAD;
    }
  }
  /** Recale la cible sur le relief au centre de l'écran, sans que la vue bouge. */
  function ancrer() {
    var c = viser(toile.width / 2, toile.height / 2);
    if (!c) return;
    if (!cam.plat) {
      var o = axes().o;
      cam.d = Math.hypot(c.x - o[0], c.y - o[1], c.z - o[2]);
    }
    cam.x = c.x;
    cam.y = c.y;
    cam.z = c.z;
  }

  /* ----- Dessin ----- */
  var prevu = false;
  var mort = false;
  function redessiner() {
    if (prevu || mort) return;
    prevu = true;
    requestAnimationFrame(dessiner);
  }
  function dessiner() {
    prevu = false;
    if (mort) return;
    var m = matrice();
    gl.viewport(0, 0, toile.width, toile.height);
    gl.clearColor(0.55, 0.66, 0.78, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.useProgram(sol.p);
    gl.uniformMatrix4fv(sol.u('m'), false, m);
    gl.uniform4f(sol.u('cadre'), g.x0, g.y1, largeur, hauteur);
    var cf = cadreF || [0, 0, 1, 1];
    gl.uniform4f(sol.u('cadreF'), cf[0], cf[1], cf[2], cf[3]);
    var cd = cadreD || [0, 0, 1, 1];
    gl.uniform4f(sol.u('cadreD'), cd[0], cd[1], cd[2], cd[3]);
    gl.uniform1i(sol.u('fond'), 0);
    gl.uniform1i(sol.u('detail'), 1);
    gl.uniform1i(sol.u('zones'), 2);
    gl.uniform1i(sol.u('avecFond'), cadreF ? 1 : 0);
    gl.uniform1i(sol.u('avecDetail'), cadreD ? 1 : 0);
    gl.uniform1i(sol.u('parCamera'), zones.mode === 'camera' ? 1 : 0);
    gl.uniform1i(sol.u('degrade'), zones.mode === 'degrade' ? 1 : 0);
    gl.uniform3fv(sol.u('couleurs'), zones.couleurs);
    gl.uniform1fv(sol.u('seuils'), zones.seuils);
    gl.uniform1f(sol.u('opacite'), opacite);
    gl.bindVertexArray(vaoSol);
    gl.drawElements(gl.TRIANGLES, tri.length, gl.UNSIGNED_INT, 0);

    if (nTrace) {
      gl.useProgram(trace.p);
      gl.uniformMatrix4fv(trace.u('m'), false, m);
      gl.uniform2f(trace.u('ecran'), toile.width, toile.height);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindVertexArray(vaoTrace);
      gl.depthMask(false);
      var d = window.devicePixelRatio || 1;
      var passe = function (l, c, ct) {
        gl.uniform1f(trace.u('large'), l * d);
        gl.uniform4fv(trace.u('teinte'), c);
        gl.uniform4fv(trace.u('teinteTransit'), ct);
        gl.drawArrays(gl.TRIANGLES, 0, nTrace);
      };
      gl.disable(gl.DEPTH_TEST);
      if (cam.plat) passe(5, [0.07, 0.07, 0.07, 0.9], [0, 0, 0, 0]);
      passe(2.5, cam.plat ? [1, 1, 1, 1] : [1, 1, 1, 0.18], [1, 1, 1, cam.plat ? 0.45 : 0.1]);
      if (!cam.plat) {
        gl.enable(gl.DEPTH_TEST);
        passe(5, [0.07, 0.07, 0.07, 0.5], [0, 0, 0, 0]);
        passe(2.5, [1, 1, 1, 1], [1, 1, 1, 0.4]);
      }
      gl.depthMask(true);
    }
    on.dessin();
  }

  /* ----- Gestes ----- */
  var fin = 0;
  function bouge() {
    borner();
    redessiner();
    clearTimeout(fin);
    fin = setTimeout(on.vue, 300);
  }
  function pos(e) {
    var r = toile.getBoundingClientRect();
    return [((e.clientX - r.left) * toile.width) / r.width, ((e.clientY - r.top) * toile.height) / r.height];
  }
  function zoomer(f, px, py) {
    var p = plan(px === undefined ? toile.width / 2 : px, py === undefined ? toile.height / 2 : py);
    var avant = cam.d;
    cam.d = Math.min(4 * Math.max(largeur, hauteur), Math.max(40, cam.d / f));
    var q = 1 - cam.d / avant;
    cam.x += (p[0] - cam.x) * q;
    cam.y += (p[1] - cam.y) * q;
    bouge();
  }
  var doigts = new Map();
  var glisse = false;
  toile.addEventListener('pointerdown', function (e) {
    toile.setPointerCapture(e.pointerId);
    if (!doigts.size) {
      glisse = false;
      ancrer();
    }
    doigts.set(e.pointerId, pos(e));
  });
  toile.addEventListener('pointermove', function (e) {
    var a = doigts.get(e.pointerId);
    if (!a) return;
    var b = pos(e);
    var dx = b[0] - a[0];
    var dy = b[1] - a[1];
    if (doigts.size === 1) {
      if (!glisse && Math.hypot(dx, dy) < 8 * (window.devicePixelRatio || 1)) return;
      glisse = true;
      if (!cam.plat && (e.buttons & 2 || e.shiftKey || e.ctrlKey)) {
        cam.az += (dx / toile.width) * Math.PI;
        cam.inc += (dy / toile.height) * 2;
      } else {
        var p = plan(a[0], a[1]);
        var q = plan(b[0], b[1]);
        cam.x += p[0] - q[0];
        cam.y += p[1] - q[1];
      }
    } else {
      glisse = true;
      var o = [...doigts].find((x) => x[0] !== e.pointerId)[1];
      var l0 = Math.hypot(a[0] - o[0], a[1] - o[1]);
      var l1 = Math.hypot(b[0] - o[0], b[1] - o[1]);
      if (l0 > 0 && l1 > 0) zoomer(l1 / l0, (b[0] + o[0]) / 2, (b[1] + o[1]) / 2);
      if (!cam.plat) {
        var r = Math.atan2(b[1] - o[1], b[0] - o[0]) - Math.atan2(a[1] - o[1], a[0] - o[0]);
        cam.az -= Math.atan2(Math.sin(r), Math.cos(r));
        cam.inc += (dy / 2 / toile.height) * 2.4;
      }
    }
    doigts.set(e.pointerId, b);
    bouge();
  });
  function leve(e) {
    var p = doigts.get(e.pointerId);
    if (!p) return;
    doigts.delete(e.pointerId);
    if (doigts.size) return;
    if (glisse) return void ancrer();
    if (e.type === 'pointerup' && e.button === 0) {
      var s = viser(p[0], p[1]);
      if (s) on.clic(s.x, s.y);
    }
  }
  toile.addEventListener('pointerup', leve);
  toile.addEventListener('pointercancel', leve);
  toile.addEventListener('contextmenu', (e) => e.preventDefault());
  toile.addEventListener(
    'wheel',
    function (e) {
      e.preventDefault();
      var p = pos(e);
      zoomer(Math.exp(-e.deltaY / 500), p[0], p[1]);
    },
    { passive: false }
  );
  toile.addEventListener('keydown', function (e) {
    var d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (d && e.shiftKey && !cam.plat) {
      cam.az += d[0] * 0.15;
      cam.inc += d[1] * 0.1;
    } else if (d) {
      var s = cam.d * 0.12;
      cam.x += (d[0] * Math.cos(cam.az) + d[1] * Math.sin(cam.az)) * s;
      cam.y += (-d[0] * Math.sin(cam.az) + d[1] * Math.cos(cam.az)) * s;
    } else if (e.key === '+') return zoomer(1.4);
    else if (e.key === '-') return zoomer(1 / 1.4);
    else if (e.key === 'Enter') {
      var c = viser(toile.width / 2, toile.height / 2);
      if (c) on.clic(c.x, c.y);
      return;
    } else return;
    e.preventDefault();
    bouge();
  });

  return {
    zmax: zmax,
    altitude: alt,
    projeter: projeter,
    dessiner: dessiner,
    zoomer: zoomer,
    /** Ajuste la taille de la toile à l'écran, en pixels réels. */
    dimensionner: function () {
      var r = toile.getBoundingClientRect();
      var d = Math.min(window.devicePixelRatio || 1, Math.sqrt(5e6 / Math.max(1, r.width * r.height)));
      toile.width = Math.max(1, Math.round(r.width * d));
      toile.height = Math.max(1, Math.round(r.height * d));
      redessiner();
      return d;
    },
    /** Cadre la vue sur [ouest, sud, est, nord]. */
    cadrer: function (b) {
      cam.x = (b[0] + b[2]) / 2;
      cam.y = (b[1] + b[3]) / 2;
      cam.z = alt(cam.x, cam.y);
      var asp = toile.width / toile.height;
      cam.d = (Math.max((b[2] - b[0]) / asp, b[3] - b[1]) / 2 / CHAMP) * (cam.plat ? 1.05 : 0.95);
      bouge();
    },
    /** Vue 3D (true) ou de dessus (false) ; revenir au dessus remet le nord en haut. */
    relief: function (oui) {
      ancrer();
      cam.plat = !oui;
      if (!oui) cam.az = 0;
      bouge();
    },
    nord: function () {
      cam.az = 0;
      bouge();
    },
    etat: (e) => (e ? (Object.assign(cam, e), bouge()) : Object.assign({}, cam)),
    /** Zone de sol à afficher en pleine résolution : [ouest, sud, est, nord], bornée au relief. */
    zoneNette: function () {
      var asp = toile.width / toile.height;
      var c = viser(toile.width / 2, toile.height * (cam.plat ? 0.5 : 0.6)) || cam;
      var t = cam.d * CHAMP * (cam.plat ? 1.02 : 1.3);
      var lx = cam.plat ? t * asp : t * Math.max(1, asp);
      return [
        Math.max(g.x0, c.x - lx),
        Math.max(g.y1 - hauteur, c.y - t),
        Math.min(g.x0 + largeur, c.x + lx),
        Math.min(g.y1, c.y + t)
      ];
    },
    /** Photo de toute la zone, puis partie en pleine résolution, avec leur emprise [ouest, sud, est, nord]. */
    fond: function (img, b) {
      cadreF = [b[0], b[3], b[2] - b[0], b[3] - b[1]];
      charger(0, img);
    },
    intensite: function (v) {
      opacite = v;
      redessiner();
    },
    detail: function (img, b) {
      cadreD = b ? [b[0], b[3], b[2] - b[0], b[3] - b[1]] : null;
      if (img) charger(1, img);
      else redessiner();
    },
    /** Zones : octets RGBA de la taille du relief, couleurs [r, g, b] (0 à 255). mode 'classes' : valeurs et seuils
     * codés ; 'camera' : une caméra par canal ; 'degrade' : valeurs de 0 à 1, cinq couleurs fondues. */
    zones: function (octets, couleurs, seuils, mode) {
      zones.couleurs.fill(0);
      couleurs.forEach((c, n) => c.forEach((v, q) => (zones.couleurs[n * 3 + q] = v / 255)));
      zones.seuils.fill(9);
      (seuils || []).forEach((v, n) => (zones.seuils[n] = v));
      zones.mode = mode;
      charger(2, octets, g.w, g.h);
    },
    /** Trajectoires : liste de points { x, y, z, coupe, phase } ; coupe : pas de trait depuis le point précédent. */
    trajectoire: function (l) {
      var v = [];
      for (var n = 1; n < l.length; n++) {
        if (l[n].coupe) continue;
        var A = [l[n - 1].x, l[n - 1].y, l[n - 1].z];
        var B = [l[n].x, l[n].y, l[n].z];
        [
          [0, -1],
          [1, -1],
          [0, 1],
          [0, 1],
          [1, -1],
          [1, 1]
        ].forEach((q) => v.push(A[0], A[1], A[2], B[0], B[1], B[2], q[0], q[1], l[n].phase ? 1 : 0));
      }
      nTrace = v.length / 9;
      gl.bindVertexArray(vaoTrace);
      gl.bindBuffer(gl.ARRAY_BUFFER, tampon);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
      [
        ['a', 3, 0],
        ['b', 3, 12],
        ['q', 2, 24],
        ['phase', 1, 32]
      ].forEach(function (d) {
        gl.enableVertexAttribArray(trace.a(d[0]));
        gl.vertexAttribPointer(trace.a(d[0]), d[1], gl.FLOAT, false, 36, d[2]);
      });
      redessiner();
    },
    detruire: function () {
      mort = true;
      clearTimeout(fin);
      var e = gl.getExtension('WEBGL_lose_context');
      if (e) e.loseContext();
    }
  };
}
