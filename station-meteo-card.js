import { LitElement, html, css } from "https://unpkg.com/lit?module";

/* ================================================================== */
/* Cartes météo : station-meteo-card + bandeau-card dans un seul fichier. */
/*   type: custom:station-meteo-card                                    */
/*   type: custom:bandeau-card                                          */
/* Les deux partagent le même moteur de fond animé et la même logique.  */
/* ================================================================== */

const QUALITY = { high: 0.6, medium: 0.4, low: 0.28 };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const isNum = (v) => typeof v === 'number' && !Number.isNaN(v);
const lerp = (a, b, k) => a + (b - a) * k;

const SKY_VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.0,1.0);}';

const SKY_FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 uRes;
uniform float uUnit;
uniform float uTime;
uniform float uDrift;
uniform vec3 uSkyTop;
uniform vec3 uSkyBot;
uniform vec3 uLit;
uniform vec3 uShadow;
uniform vec3 uFogCol;
uniform float uCover;
uniform float uDark;
uniform float uFog;
uniform float uSunVis;
uniform float uMoonVis;
uniform float uStars;
uniform vec2 uSun;
uniform vec2 uMoon;
uniform vec2 uMoonL;
uniform vec2 uCloudK;
uniform float uFlash;
uniform vec2 uFlashPos;

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
const mat2 M = mat2(1.6, 1.2, -1.2, 1.6);
float fbm(vec2 p) {
  float v = 0.0; float a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = M * p; a *= 0.5; }
  return v;
}
float fbm3(vec2 p) {
  float v = 0.0; float a = 0.5;
  for (int i = 0; i < 3; i++) { v += a * noise(p); p = M * p; a *= 0.5; }
  return v;
}
float cloudN(vec2 p, float t) {
  vec2 q = vec2(fbm3(p + vec2(0.0, t * 0.09)), fbm3(p + vec2(5.2, 1.3) - vec2(0.0, t * 0.07)));
  return fbm(p + 1.1 * q);
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 p = gl_FragCoord.xy / uUnit;
  vec3 col = mix(uSkyBot, uSkyTop, smoothstep(0.0, 1.0, uv.y));

  if (uStars > 0.01) {
    vec2 g = p * 70.0;
    vec2 id = floor(g);
    float h = hash(id);
    if (h > 0.972) {
      vec2 f = fract(g) - 0.5 - (vec2(hash(id + 1.7), hash(id + 3.1)) - 0.5) * 0.6;
      float tw = 0.55 + 0.45 * sin(uTime * (1.0 + h * 4.0) + h * 50.0);
      col += vec3(0.9, 0.95, 1.0) * smoothstep(0.1, 0.0, length(f)) * tw * uStars * smoothstep(0.2, 0.7, uv.y);
    }
  }

  vec2 mp = uMoon;
  float md = length(p - mp);
  float illum = 0.5 * (1.0 + uMoonL.y); // fraction éclairée : 0 nouvelle lune, 1 pleine lune
  if (uMoonVis > 0.01) {
    col += uMoonVis * vec3(0.55, 0.62, 0.8) * 0.22 * (0.15 + 0.85 * illum) * exp(-md * 7.0);
    float disk = smoothstep(0.042, 0.037, md);
    vec2 q = (p - mp) / 0.042;
    float zz = sqrt(max(0.0, 1.0 - dot(q, q)));
    float lit = smoothstep(-0.03, 0.05, dot(vec3(q, zz), vec3(uMoonL.x, 0.0, uMoonL.y)));
    float tex = 0.8 + 0.2 * fbm((p - mp) * 30.0 + 3.0);
    vec3 moonC = mix(col * 0.6 + vec3(0.02, 0.025, 0.04), vec3(0.96, 0.94, 0.86) * tex, lit); // face sombre = ciel assombri
    col = mix(col, moonC, disk * uMoonVis);
  }

  vec2 sp = uSun;
  float sd = length(p - sp);
  float sDisk = smoothstep(0.045, 0.032, sd);
  col = mix(col, vec3(1.0, 0.72, 0.12), clamp(uSunVis * 0.30 * exp(-sd * 5.5), 0.0, 1.0));  // voile chaud, limité autour du soleil
  col = mix(col, vec3(1.0, 0.80, 0.15), clamp(uSunVis * 0.90 * exp(-sd * 15.0), 0.0, 1.0)); // halo jaune-orangé
  col = mix(col, vec3(1.0, 0.87, 0.25), sDisk * uSunVis);                                   // disque jaune franc

  float t = uTime;
  vec2 cs = vec2(1.3, 2.1) * uCloudK; // échelle des nuages (aplatis en hauteur sur les cartes basses)
  vec2 cp = p * cs;
  vec2 dv = vec2(uDrift * uCloudK.x, 0.0);
  float cov = clamp(uCover * (0.8 + 0.3 * uv.y), 0.0, 1.0);
  float th = mix(0.86, 0.1, cov);
  float nFar = cloudN(cp * 1.6 + dv * 0.55 + vec2(0.0, 7.0), t);
  float thF = mix(0.86, 0.1, cov * 0.92);
  float dFar = smoothstep(thF, thF + 0.3, nFar);
  vec2 np = cp + dv;
  float nNear = cloudN(np, t * 1.3);
  float dNear = smoothstep(th, th + 0.28, nNear);
  vec2 lp = (uSunVis > uMoonVis) ? sp : mp;
  vec2 toL = normalize(lp - p + vec2(0.0001)) * 0.05;
  float nL = cloudN(np + toL * cs, t * 1.3);
  float dLight = smoothstep(th, th + 0.28, nL);
  float sh = clamp(0.32 + (nL - nNear) * 4.5 + uDark * 0.45 + (1.0 - uv.y) * 0.15 * uDark, 0.0, 1.0);

  vec3 farC = mix(uLit, uShadow, 0.3 + uDark * 0.4) * (0.85 + 0.3 * nFar);
  col = mix(col, mix(farC, col, 0.2), dFar * 0.85);
  vec3 nearC = mix(uLit, uShadow, sh) * (0.8 + 0.4 * nNear);
  nearC += uSunVis * vec3(1.0, 0.88, 0.65) * 0.5 * exp(-sd * 4.0) * (1.0 - dLight);
  nearC += uMoonVis * vec3(0.6, 0.68, 0.85) * 0.25 * (0.15 + 0.85 * illum) * exp(-md * 5.0) * (1.0 - dLight);
  col = mix(col, nearC, dNear);

  vec2 fp = uFlashPos;
  col += uFlash * vec3(0.75, 0.8, 1.0) * (0.2 + 1.0 * max(dNear, dFar)) * exp(-length(p - fp) * 1.6);

  if (uFog > 0.01) {
    float f = fbm(p * vec2(1.4, 3.5) + vec2(uDrift * 0.6, t * 0.01));
    float amt = uFog * clamp(0.35 + (1.0 - uv.y) * 0.75, 0.0, 1.0) * (0.55 + 0.6 * f);
    col = mix(col, uFogCol, clamp(amt, 0.0, 0.95));
  }

  col += (hash(gl_FragCoord.xy + fract(uTime)) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}`;

/* d = jour, n = nuit */
const GLP = {
  clear: {
    d: { top: [0.27, 0.54, 0.91], bot: [0.70, 0.85, 0.97], lit: [1, 1, 1], sh: [0.62, 0.68, 0.78], cover: 0.22, dark: 0 },
    n: { top: [0.015, 0.025, 0.07], bot: [0.07, 0.1, 0.2], lit: [0.2, 0.23, 0.3], sh: [0.05, 0.06, 0.09], cover: 0.1, dark: 0.2 },
  },
  partly: {
    d: { top: [0.30, 0.55, 0.88], bot: [0.70, 0.83, 0.94], lit: [1, 1, 1], sh: [0.55, 0.6, 0.7], cover: 0.56, dark: 0.05 },
    n: { top: [0.02, 0.03, 0.08], bot: [0.08, 0.1, 0.18], lit: [0.22, 0.25, 0.32], sh: [0.05, 0.06, 0.09], cover: 0.52, dark: 0.2 },
  },
  cloudy: {
    d: { top: [0.42, 0.5, 0.58], bot: [0.68, 0.72, 0.77], lit: [0.88, 0.9, 0.93], sh: [0.46, 0.5, 0.57], cover: 0.88, dark: 0.3 },
    n: { top: [0.04, 0.05, 0.07], bot: [0.13, 0.13, 0.16], lit: [0.34, 0.32, 0.33], sh: [0.07, 0.08, 0.1], cover: 0.86, dark: 0.15 },
  },
  rain: {
    d: { top: [0.3, 0.36, 0.43], bot: [0.52, 0.57, 0.63], lit: [0.66, 0.7, 0.75], sh: [0.3, 0.33, 0.38], cover: 0.96, dark: 0.55 },
    n: { top: [0.03, 0.04, 0.05], bot: [0.11, 0.11, 0.13], lit: [0.27, 0.26, 0.28], sh: [0.05, 0.05, 0.07], cover: 0.94, dark: 0.3 },
  },
  storm: {
    d: { top: [0.15, 0.18, 0.23], bot: [0.33, 0.37, 0.43], lit: [0.46, 0.49, 0.54], sh: [0.14, 0.16, 0.2], cover: 1, dark: 0.8 },
    n: { top: [0.02, 0.02, 0.03], bot: [0.08, 0.08, 0.1], lit: [0.2, 0.2, 0.23], sh: [0.03, 0.03, 0.05], cover: 1, dark: 0.45 },
  },
  snow: {
    d: { top: [0.55, 0.62, 0.7], bot: [0.84, 0.87, 0.9], lit: [0.94, 0.95, 0.97], sh: [0.62, 0.66, 0.72], cover: 0.92, dark: 0.25 },
    n: { top: [0.08, 0.1, 0.14], bot: [0.2, 0.23, 0.29], lit: [0.3, 0.33, 0.4], sh: [0.12, 0.14, 0.18], cover: 0.92, dark: 0.3 },
  },
  fog: {
    d: { top: [0.6, 0.64, 0.68], bot: [0.8, 0.82, 0.84], lit: [0.88, 0.89, 0.9], sh: [0.62, 0.65, 0.68], cover: 0.55, dark: 0.2 },
    n: { top: [0.06, 0.07, 0.08], bot: [0.15, 0.15, 0.17], lit: [0.3, 0.3, 0.31], sh: [0.1, 0.1, 0.12], cover: 0.55, dark: 0.2 },
  },
};

class SkyGL {
  constructor(canvas) {
    this.c = canvas;
    this.cur = null;
    this.tgt = null;
    this.drift = Math.random() * 50;
    this.flash = 0;
    this.flashPos = [0.5, 60];
    this.scale = 0.4;
    this.frames = 0;
    this.reason = '';
    let gl = null;
    try {
      gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
    } catch (e) {
      gl = null;
    }
    if (!gl) this.reason = 'WebGL refusé par le navigateur';
    this.ok = !!gl && this._init(gl);
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.ok = false;
      this.reason = 'contexte WebGL perdu';
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.ok = this._init(this.gl);
    });
  }

  _init(gl) {
    this.gl = gl;
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        console.warn('station-meteo-card: shader', gl.getShaderInfoLog(s));
        return null;
      }
      return s;
    };
    const vs = sh(gl.VERTEX_SHADER, SKY_VERT);
    const fs = sh(gl.FRAGMENT_SHADER, SKY_FRAG);
    if (!vs || !fs) {
      this.reason = 'shader refusé par le GPU';
      return false;
    }
    const pr = gl.createProgram();
    gl.attachShader(pr, vs);
    gl.attachShader(pr, fs);
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) {
      this.reason = 'shader refusé par le GPU';
      return false;
    }
    gl.useProgram(pr);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, 'a');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.u = {};
    ['uRes', 'uUnit', 'uTime', 'uDrift', 'uSkyTop', 'uSkyBot', 'uLit', 'uShadow', 'uFogCol', 'uCover', 'uDark', 'uFog', 'uSunVis', 'uMoonVis', 'uStars', 'uSun', 'uMoon', 'uMoonL', 'uCloudK', 'uFlash', 'uFlashPos'].forEach(
      (n) => (this.u[n] = gl.getUniformLocation(pr, n)),
    );
    if (this.w) this.resize(this.w, this.h, this.scale);
    return true;
  }

  resize(w, h, scale) {
    this.w = w;
    this.h = h;
    this.scale = scale;
    this.c.width = Math.max(1, Math.round(w * scale));
    this.c.height = Math.max(1, Math.round(h * scale));
    if (this.ok) this.gl.viewport(0, 0, this.c.width, this.c.height);
  }

  setTarget(p, instant) {
    this.tgt = p;
    if (!this.cur || instant) this.cur = JSON.parse(JSON.stringify(p));
  }

  render(t, dt) {
    if (!this.ok || !this.cur) return;
    const k = 1 - Math.exp(-dt * 0.7);
    const c = this.cur;
    for (const key of Object.keys(this.tgt)) {
      const v = this.tgt[key];
      if (Array.isArray(v)) c[key] = c[key].map((x, i) => lerp(x, v[i], k));
      else c[key] = lerp(c[key], v, k);
    }
    this.drift += dt * c.wind * 0.012;
    if (this.drift > 200) this.drift -= 200;
    const gl = this.gl;
    const u = this.u;
    gl.uniform2f(u.uRes, this.c.width, this.c.height);
    const W = this.w || 1;
    const H = this.h || 1;
    const toP = (xf, topPx) => [(xf * W) / 700, (H - topPx) / 700];
    gl.uniform1f(u.uUnit, (700 * this.c.height) / H);
    gl.uniform1f(u.uTime, t % 1000);
    gl.uniform1f(u.uDrift, this.drift);
    gl.uniform3fv(u.uSkyTop, c.top);
    gl.uniform3fv(u.uSkyBot, c.bot);
    gl.uniform3fv(u.uLit, c.lit);
    gl.uniform3fv(u.uShadow, c.sh);
    gl.uniform3fv(u.uFogCol, c.fogCol);
    gl.uniform1f(u.uCover, c.cover);
    gl.uniform1f(u.uDark, c.dark);
    gl.uniform1f(u.uFog, c.fog);
    gl.uniform1f(u.uSunVis, c.sunVis);
    gl.uniform1f(u.uMoonVis, c.moonVis);
    gl.uniform1f(u.uStars, c.stars);
    // cartes basses : soleil et lune restent dans le cadre (inchangé sur une grande carte)
    const sTop = Math.min(55, H * 0.3);
    const sSpan = Math.min(175, Math.max(20, H - sTop - 25));
    gl.uniform2fv(u.uSun, toP(c.sun[0], sTop + (1 - c.sun[1]) * sSpan));
    gl.uniform2fv(u.uMoon, toP(c.moon[0], Math.min(85, H * 0.45)));
    gl.uniform2fv(u.uMoonL, c.moonL);
    // cartes basses (< 520 px) : nuages aplatis en hauteur pour qu'on en voie autant que sur une grande carte
    const ck = isNum(this.cloudK) && this.cloudK > 0 ? this.cloudK : clamp(520 / H, 1, 4);
    gl.uniform2f(u.uCloudK, 1, ck);
    gl.uniform1f(u.uFlash, this.flash);
    gl.uniform2fv(u.uFlashPos, toP(this.flashPos[0], this.flashPos[1]));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (++this.frames === 6) {
      const px = new Uint8Array(4);
      gl.readPixels(this.c.width >> 1, this.c.height >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      if (px[3] === 0 || gl.isContextLost()) {
        this.ok = false;
        this.reason = 'le GPU ne dessine rien';
      }
    }
  }
}

function buildScene(cond, night, windKmh) {
  const w = isNum(windKmh) ? windKmh : 0;
  const s = {
    sky: 'cloudy', stars: 0, rain: 0, snow: 0, hail: 0, glass: 0, lightning: false,
    slant: Math.min(w / 120, 0.45),
  };
  switch (cond) {
    case 'sunny': Object.assign(s, { sky: 'clear' }); break;
    case 'clear-night': Object.assign(s, { sky: 'clear' }); break;
    case 'partlycloudy': Object.assign(s, { sky: 'partly' }); break;
    case 'cloudy': Object.assign(s, { sky: 'cloudy' }); break;
    case 'windy': Object.assign(s, { sky: 'partly', slant: Math.max(s.slant, 0.35) }); break;
    case 'windy-variant': Object.assign(s, { sky: 'cloudy', slant: Math.max(s.slant, 0.35) }); break;
    case 'fog': Object.assign(s, { sky: 'fog' }); break;
    case 'rainy': Object.assign(s, { sky: 'rain', rain: 140, glass: 18 }); break;
    case 'pouring': Object.assign(s, { sky: 'storm', rain: 340, glass: 34 }); break;
    case 'lightning': Object.assign(s, { sky: 'storm', lightning: true, rain: 30 }); break;
    case 'lightning-rainy': Object.assign(s, { sky: 'storm', lightning: true, rain: 260, glass: 26 }); break;
    case 'snowy': Object.assign(s, { sky: 'snow', snow: 160 }); break;
    case 'snowy-rainy': Object.assign(s, { sky: 'snow', snow: 90, rain: 90, glass: 10 }); break;
    case 'hail': Object.assign(s, { sky: 'storm', hail: 140, rain: 60, glass: 12 }); break;
    default: Object.assign(s, { sky: 'cloudy' });
  }
  if (night && (s.sky === 'clear' || s.sky === 'partly')) s.stars = s.sky === 'clear' ? 140 : 70;
  return s;
}

/* nf : 0 = plein jour, 1 = pleine nuit (valeurs intermédiaires pendant le crépuscule) */
function skyParams(cond, nf, windKmh, sun, moonPhase) {
  const ma = 2 * Math.PI * (isNum(moonPhase) ? moonPhase : 0.5);
  const night = nf > 0.5;
  const s = buildScene(cond, night, windKmh);
  const P = GLP[s.sky];
  const mix = (k) => {
    const a = P.d[k];
    const b = P.n[k];
    return Array.isArray(a) ? a.map((v, i) => lerp(v, b[i], nf)) : lerp(a, b, nf);
  };
  const elev = sun && isNum(sun.elevation) ? sun.elevation : night ? -20 : 30;
  const az = sun && isNum(sun.azimuth) ? sun.azimuth : 200;
  const clearish = s.sky === 'clear' || s.sky === 'partly';
  const sunUp = clamp((elev + 2) / 6, 0, 1);
  let bot = mix('bot');
  const twi = clearish && elev > -6 && elev < 8 ? 1 - Math.abs(elev - 1) / 7 : 0;
  if (twi > 0) bot = bot.map((v, i) => lerp(v, [0.98, 0.62, 0.42][i], clamp(twi, 0, 1) * 0.75));
  const wind = (1.3 + (isNum(windKmh) ? windKmh : 0) / 10) * (cond === 'windy' || cond === 'windy-variant' ? 2 : 1);
  const fog = { fog: 0.85, rainy: 0.12, pouring: 0.3, 'lightning-rainy': 0.2, snowy: 0.2, 'snowy-rainy': 0.25, hail: 0.15 }[cond] || 0;
  const dayCover = clearish ? 1 : s.sky === 'cloudy' ? 0.5 : 0.2;
  return {
    top: mix('top'),
    bot,
    lit: mix('lit'),
    sh: mix('sh'),
    fogCol: [0.86, 0.88, 0.89].map((v, i) => lerp(v, [0.18, 0.19, 0.22][i], nf)),
    cover: mix('cover'),
    dark: mix('dark'),
    fog,
    sunVis: (1 - nf) * dayCover * sunUp,
    moonVis: nf * (clearish ? 1 : s.sky === 'cloudy' ? 0.5 : 0),
    stars: nf * (s.sky === 'clear' ? 1 : s.sky === 'partly' ? 0.8 : s.sky === 'cloudy' ? 0.3 : 0),
    sun: [clamp((az - 90) / 180, 0.08, 0.92), clamp(elev / 50, 0, 1)],
    moon: [0.78, 0],
    moonL: [Math.sin(ma), -Math.cos(ma)],
    wind,
  };
}

function makeSprite(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  return c;
}

const RAIN_LAYERS = [
  { len: 9, sp: 520, a: 0.13, w: 0.6, share: 0.5 },
  { len: 17, sp: 780, a: 0.22, w: 1, share: 0.32 },
  { len: 32, sp: 1100, a: 0.32, w: 1.6, share: 0.18 },
];
const SNOW_LAYERS = [
  { r: 1.1, sp: 22, a: 0.55, amp: 6, share: 0.5 },
  { r: 2.3, sp: 40, a: 0.8, amp: 14, share: 0.35 },
  { r: 5, sp: 70, a: 0.85, amp: 26, share: 0.15 },
];

class WeatherFx {
  constructor(canvas, glCanvas, flash, opts) {
    this.c = canvas;
    this.ctx = canvas.getContext('2d');
    this.flash = flash;
    this.fps = opts.fps || 30;
    this.scale = opts.scale || 0.4;
    this.sky = opts.webgl ? new SkyGL(glCanvas) : null;
    if (this.sky && !this.sky.ok) {
      console.warn('station-meteo-card: WebGL indisponible :', this.sky.reason);
      this.sky = null;
    }
    this.w = 0;
    this.h = 0;
    this.scene = null;
    this.rain = [];
    this.snow = [];
    this.hail = [];
    this.stars = [];
    this.splashes = [];
    this.drops = [];
    this.trails = [];
    this.bolt = null;
    this.nextStrike = 0;
    this.running = false;
    this.last = 0;
    this.t = 0;
    this._loop = this._loop.bind(this);
    this.flake = makeSprite(32, (g, s) => {
      const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      gr.addColorStop(0, 'rgba(255,255,255,1)');
      gr.addColorStop(0.35, 'rgba(255,255,255,.85)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, s, s);
    });
    this.dropSprite = makeSprite(64, (g, s) => {
      const r = s / 2 - 2;
      const c = s / 2;
      const body = g.createRadialGradient(c - r * 0.3, c - r * 0.35, r * 0.1, c, c, r);
      body.addColorStop(0, 'rgba(255,255,255,.22)');
      body.addColorStop(0.7, 'rgba(210,225,240,.10)');
      body.addColorStop(1, 'rgba(255,255,255,.28)');
      g.fillStyle = body;
      g.beginPath();
      g.arc(c, c, r, 0, 6.283);
      g.fill();
      g.strokeStyle = 'rgba(0,0,0,.22)';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(c, c + 1, r - 1, 0.15 * Math.PI, 0.85 * Math.PI);
      g.stroke();
      g.fillStyle = 'rgba(255,255,255,.85)';
      g.beginPath();
      g.ellipse(c - r * 0.35, c - r * 0.4, r * 0.22, r * 0.12, -0.6, 0, 6.283);
      g.fill();
    });
  }

  resize(w, h) {
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = w;
    this.h = h;
    this.c.width = Math.round(w * dpr);
    this.c.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (this.sky) this.sky.resize(w, h, this.scale);
    this._populate();
  }

  setScene(scene) {
    this.scene = scene;
    this.nextStrike = 0;
    this._populate();
  }

  setSky(params, instant) {
    if (this.sky) this.sky.setTarget(params, instant);
    this._sync();
  }

  _needed() {
    const s = this.scene;
    return !!this.sky || (!!s && (s.rain || s.snow || s.hail || s.stars || s.lightning));
  }

  _pick(layers) {
    let r = Math.random();
    for (let i = 0; i < layers.length; i++) {
      if (r < layers[i].share) return i;
      r -= layers[i].share;
    }
    return layers.length - 1;
  }

  _populate() {
    const s = this.scene;
    if (!s || !this.w) return;
    const k = clamp((this.w * this.h) / (600 * 900), 0.35, 2.5);
    this.rain = [];
    this.snow = [];
    this.hail = [];
    this.splashes = [];
    for (let i = 0; i < Math.round(s.rain * 1.4 * k); i++) {
      const z = this._pick(RAIN_LAYERS);
      const L = RAIN_LAYERS[z];
      this.rain.push(this._spawn({ z, len: L.len * (0.75 + Math.random() * 0.5), sp: L.sp * (0.85 + Math.random() * 0.3), gy: this.h * (0.82 + Math.random() * 0.18) }, true));
    }
    for (let i = 0; i < Math.round(s.snow * 1.3 * k); i++) {
      const z = this._pick(SNOW_LAYERS);
      const L = SNOW_LAYERS[z];
      this.snow.push(this._spawn({ z, r: L.r * (0.7 + Math.random() * 0.6), sp: L.sp * (0.8 + Math.random() * 0.4), a: L.a, amp: L.amp, ph: Math.random() * 6.283 }, true));
    }
    for (let i = 0; i < Math.round(s.hail * k); i++) {
      this.hail.push(this._spawn({ r: 1.3 + Math.random() * 2, sp: 560 + Math.random() * 300, vy: 0, gy: this.h * (0.85 + Math.random() * 0.15), b: 0 }, true));
    }
    this.glassMax = Math.round((s.glass || 0) * clamp(k, 0.6, 1.6));
    if (!this.glassMax) {
      this.drops = [];
      this.trails = [];
    }
    this.stars = [];
    if (!this.sky) {
      for (let i = 0; i < Math.round(s.stars * k); i++) {
        this.stars.push({ x: Math.random() * this.w, y: Math.random() * this.h * 0.55, r: 0.4 + Math.random() * 1.3, ph: Math.random() * 6.283, sp: 0.5 + Math.random() * 1.8 });
      }
    }
    this._sync();
  }

  _spawn(p, init) {
    const sl = this.scene.slant;
    const extra = this.h * Math.abs(sl);
    p.x = Math.random() * (this.w + extra) - (sl > 0 ? extra : 0);
    p.y = init ? Math.random() * this.h : -40 - Math.random() * 80;
    return p;
  }

  _makeBolt() {
    const segs = [];
    const grow = (x, y, ang, len, w, depth) => {
      const pts = [[x, y]];
      const n = Math.max(4, Math.round(len / 16));
      const step = len / n;
      for (let i = 0; i < n; i++) {
        ang += (Math.random() - 0.5) * 0.8;
        ang = clamp(ang, -1.1, 1.1);
        x += Math.sin(ang) * step;
        y += Math.cos(ang) * step;
        pts.push([x, y]);
        if (depth < 2 && Math.random() < (depth ? 0.05 : 0.09)) {
          grow(x, y, ang + (Math.random() < 0.5 ? -1 : 1) * (0.4 + Math.random() * 0.6), len * (0.2 + Math.random() * 0.3), w * 0.55, depth + 1);
        }
      }
      segs.push({ pts, w });
    };
    const x0 = this.w * (0.12 + Math.random() * 0.76);
    grow(x0, -10, (Math.random() - 0.5) * 0.4, this.h * (0.45 + Math.random() * 0.35), 2.6, 0);
    return { segs, x0 };
  }

  _strike(t) {
    const sheet = Math.random() < 0.4;
    const b = sheet ? { segs: [], x0: this.w * Math.random() } : this._makeBolt();
    b.t0 = t;
    b.sheet = sheet;
    this.bolt = b;
    if (this.sky) this.sky.flashPos = [b.x0 / this.w, sheet ? 30 + Math.random() * 150 : 20];
  }

  _boltAlpha(age) {
    if (age < 0.06) return 1;
    if (age < 0.11) return 0.25;
    if (age < 0.17) return 0.9;
    return Math.max(0, 1 - (age - 0.17) / 0.35);
  }

  start() {
    this.enabled = true;
    this._sync();
  }

  stop() {
    this.enabled = false;
    this._sync();
  }

  _sync() {
    const want = this.enabled !== false && this._needed() && this.w > 0;
    if (want && !this.running) {
      this.running = true;
      this.last = 0;
      this.raf = requestAnimationFrame(this._loop);
    } else if (!want && this.running) {
      this.running = false;
      cancelAnimationFrame(this.raf);
    }
    if (!want && this.w) this.ctx.clearRect(0, 0, this.w, this.h);
  }

  _loop(ts) {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this._loop);
    if (this.last && ts - this.last < 1000 / this.fps - 2) return;
    const dt = this.last ? Math.min(0.1, (ts - this.last) / 1000) : 0;
    this.last = ts;
    this.t = ts / 1000;
    try {
      this._frame(this.t, dt);
    } catch (e) {
      console.error('station-meteo-card:', e);
    }
  }

  _frame(t, dt) {
    const ctx = this.ctx;
    const s = this.scene;

    let fa = 0;
    if (s && s.lightning && dt > 0) {
      if (!this.nextStrike) this.nextStrike = t + 1.5 + Math.random() * 3;
      if (t >= this.nextStrike) {
        this._strike(t);
        this.nextStrike = t + 3 + Math.random() * 8;
      }
    }
    if (this.bolt) {
      const age = t - this.bolt.t0;
      if (age > 0.55 || age < 0) this.bolt = null;
      else fa = this._boltAlpha(age) * (this.bolt.sheet ? 0.7 : 1);
    }

    if (this.sky && !this.sky.ok) {
      console.warn('station-meteo-card: retour au fond statique :', this.sky.reason);
      this.sky = null;
      if (this.onSkyLost) this.onSkyLost();
      return;
    }
    if (this.sky) {
      this.sky.flash = fa * 0.85;
      this.sky.render(t, dt);
    } else if (fa > 0) {
      this.flash.style.opacity = String(fa * 0.5);
    } else if (this.flash.style.opacity !== '0') {
      this.flash.style.opacity = '0';
    }

    ctx.clearRect(0, 0, this.w, this.h);
    if (!s) return;

    if (this.stars.length) {
      ctx.fillStyle = '#fff';
      for (const st of this.stars) {
        ctx.globalAlpha = 0.3 + 0.7 * Math.abs(Math.sin(t * st.sp + st.ph));
        ctx.beginPath();
        ctx.arc(st.x, st.y, st.r, 0, 6.283);
        ctx.fill();
      }
    }

    if (this.bolt && this.bolt.segs.length && fa > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const pass of [0, 1]) {
        for (const sg of this.bolt.segs) {
          ctx.globalAlpha = fa * (pass ? 1 : 0.35);
          ctx.strokeStyle = pass ? '#f4f7ff' : '#9fb6ff';
          ctx.lineWidth = pass ? sg.w : sg.w * 6;
          ctx.shadowColor = '#8fa8ff';
          ctx.shadowBlur = pass ? 8 : 30;
          ctx.beginPath();
          sg.pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    const sl = s.slant;
    ctx.lineCap = 'round';

    if (this.rain.length) {
      for (let z = 0; z < RAIN_LAYERS.length; z++) {
        const L = RAIN_LAYERS[z];
        ctx.globalAlpha = L.a;
        ctx.strokeStyle = '#dbeafc';
        ctx.lineWidth = L.w;
        ctx.beginPath();
        for (const p of this.rain) {
          if (p.z !== z) continue;
          p.y += p.sp * dt;
          p.x += p.sp * sl * dt;
          const ground = z === 0 ? this.h + p.len : p.gy;
          if (p.y > ground) {
            if (z > 0 && dt > 0 && this.splashes.length < 90 && Math.random() < 0.6) this.splashes.push({ x: p.x, y: p.gy, t0: t, z });
            this._spawn(p, false);
          }
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.len * sl, p.y - p.len);
        }
        ctx.stroke();
      }
      ctx.strokeStyle = '#e6f1ff';
      ctx.lineWidth = 1;
      this.splashes = this.splashes.filter((sp) => {
        const age = t - sp.t0;
        if (age > 0.28 || age < 0) return false;
        const k = age / 0.28;
        const r = (sp.z === 2 ? 7 : 4) * (0.3 + k);
        ctx.globalAlpha = (1 - k) * (sp.z === 2 ? 0.45 : 0.3);
        ctx.beginPath();
        ctx.ellipse(sp.x, sp.y, r, r * 0.32, 0, Math.PI, 2 * Math.PI);
        ctx.stroke();
        return true;
      });
    }

    for (const p of this.snow) {
      p.y += p.sp * dt;
      p.x += (p.sp * sl * 1.5 + Math.sin(t * 0.9 + p.ph) * p.amp * 0.6) * dt;
      if (p.y - p.r > this.h) this._spawn(p, false);
      if (p.x > this.w + 20) p.x = -20;
      else if (p.x < -20) p.x = this.w + 20;
      const d = p.r * (p.z === 2 ? 4.2 : 3);
      ctx.globalAlpha = p.a;
      ctx.drawImage(this.flake, p.x - d / 2, p.y - d / 2, d, d);
    }

    if (this.hail.length) {
      ctx.fillStyle = '#f2f6fb';
      for (const p of this.hail) {
        if (p.b === 0) {
          p.y += p.sp * dt;
          p.x += p.sp * sl * dt;
          if (p.y > p.gy) {
            p.b = 1;
            p.vy = -p.sp * 0.22;
          }
        } else {
          p.vy += 1600 * dt;
          p.y += p.vy * dt;
          if (p.y > p.gy + 4) {
            p.b = 0;
            this._spawn(p, false);
          }
        }
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, 6.283);
        ctx.fill();
      }
    }

    if (this.glassMax) this._glass(t, dt);
    ctx.globalAlpha = 1;
  }

  _glass(t, dt) {
    const ctx = this.ctx;
    if (dt > 0 && this.drops.length < this.glassMax && Math.random() < dt * this.glassMax * 0.15) {
      this.drops.push({ x: Math.random() * this.w, y: Math.random() * this.h * 0.95, r: 1.5 + Math.random() * Math.random() * 6, vy: 0, slide: false, born: t, lastTrail: 0 });
    }
    this.trails = this.trails.filter((tr) => {
      const age = t - tr.t0;
      if (age > 5 || age < 0) return false;
      ctx.globalAlpha = 0.6 * (1 - age / 5);
      ctx.drawImage(this.dropSprite, tr.x - tr.r, tr.y - tr.r, tr.r * 2, tr.r * 2);
      return true;
    });
    this.drops = this.drops.filter((d) => {
      if (!d.slide && d.r > 3.2 && dt > 0 && Math.random() < dt * 0.06) {
        d.slide = true;
        d.vy = 20;
      }
      if (d.slide) {
        d.vy = Math.min(d.vy + 120 * dt, 90 + d.r * 12);
        d.y += d.vy * dt;
        d.x += Math.sin(t * 3 + d.born) * 6 * dt;
        if (d.y - d.lastTrail > 7) {
          d.lastTrail = d.y;
          if (this.trails.length < 400) this.trails.push({ x: d.x + (Math.random() - 0.5) * 1.5, y: d.y - d.r, r: Math.max(0.8, d.r * (0.25 + Math.random() * 0.2)), t0: t });
        }
        if (d.y - d.r > this.h) return false;
      }
      const grow = clamp((t - d.born) * 3, 0.05, 1);
      const r = d.r * grow;
      ctx.globalAlpha = 0.9;
      ctx.drawImage(this.dropSprite, d.x - r, d.y - r * 1.05, r * 2, r * 2.1);
      return true;
    });
  }
}


/* ================================================================== */
/* Vignette radar : mosaïque de tuiles centrée sur la maison           */
/* ================================================================== */

const RADAR_VIEW = 160; // px de carte affichés (réduits ensuite à la taille de la vignette)

// tuiles (256 px, projection Web Mercator) à superposer pour couvrir RADAR_VIEW px autour de lat/lon
function radarMosaic(lat, lon, zoom) {
  const T = 256;
  const V = RADAR_VIEW;
  const n = 2 ** zoom;
  const world = n * T;
  const latR = (clamp(lat, -85, 85) * Math.PI) / 180;
  const cx = ((lon + 180) / 360) * world;
  const cy = ((1 - Math.log(Math.tan(latR) + 1 / Math.cos(latR)) / Math.PI) / 2) * world;
  const x0 = cx - V / 2;
  const y0 = cy - V / 2;
  const tiles = [];
  for (let ty = Math.floor(y0 / T); ty <= Math.floor((y0 + V) / T); ty++) {
    if (ty < 0 || ty >= n) continue;
    for (let tx = Math.floor(x0 / T); tx <= Math.floor((x0 + V) / T); tx++) {
      tiles.push({ x: ((tx % n) + n) % n, y: ty, left: tx * T - x0, top: ty * T - y0 });
    }
  }
  return { tiles, size: V };
}

/* ================================================================== */
/* Base commune aux deux cartes                                        */
/* ================================================================== */

class MeteoBase extends LitElement {

  static properties = {
    hass: {},
    config: {},
    graphEntity: {},
    historyData: {}
  };

  // valeurs par défaut, surchargées par chaque carte
  static defaults = { fps: 30, quality: 'medium' };

  setConfig(config) {
    this.config = config;
    this._sceneKey = null;
    if (this._fx) {
      this._fx.fps = config.fps || this.constructor.defaults.fps;
      this._toggleFx();
    }
  }

  /* ---------- Fond animé ---------- */

  get _animEnabled() {
    return this.config && this.config.animated_background !== false;
  }

  // condition météo, jour/nuit (progressif), vent, phase de lune
  _ctx() {
    const c = this.config || {};
    const hass = this.hass;
    const cond = hass?.states?.[c.weather]?.state || 'cloudy';
    const sunState = hass?.states?.[c.sun_entity || 'sun.sun'];
    const tw = isNum(c.twilight) && c.twilight > 0 ? c.twilight : 5; // degrés de part et d'autre de l'horizon
    const elev = parseFloat(sunState?.attributes?.elevation);
    let nf;
    if (typeof c.force_night === 'boolean') nf = c.force_night ? 1 : 0;
    else if (cond === 'clear-night') nf = 1;
    else if (!Number.isNaN(elev)) nf = clamp(0.5 - elev / (2 * tw), 0, 1);
    else if (sunState) nf = sunState.state === 'below_horizon' ? 1 : 0;
    else {
      const h = new Date().getHours();
      nf = h < 7 || h >= 19 ? 1 : 0;
    }
    nf = nf * nf * (3 - 2 * nf); // adoucit début et fin
    const wind = c.wind ? parseFloat(hass?.states?.[c.wind]?.state) : NaN;
    return { cond: c.force_condition || cond, night: nf > 0.5, nf, wind: Number.isNaN(wind) ? 0 : wind, sun: sunState?.attributes, moonPhase: this._moonPhase() };
  }

  // phase lunaire : 0 = nouvelle lune, 0.25 = premier quartier, 0.5 = pleine lune, 0.75 = dernier quartier
  // toujours calculée d'après la date : même rendu sur les deux cartes, quelle que soit leur config
  _moonPhase() {
    const c = this.config || {};
    if (isNum(c.force_moon_phase)) return ((c.force_moon_phase % 1) + 1) % 1; // pour tester (0 à 1)
    const days = Date.now() / 86400000 + 2440587.5 - 2451550.1; // jours depuis la nouvelle lune du 6 janvier 2000
    return (((days / 29.530588853) % 1) + 1) % 1;
  }

  _isDark() {
    if (!this._animEnabled || !this.hass) return false;
    const { cond, night } = this._ctx();
    if (night) return true;
    return ['rainy', 'pouring', 'lightning', 'lightning-rainy', 'hail', 'snowy-rainy'].includes(cond);
  }

  firstUpdated() {
    this._initFx();
  }

  _initFx() {
    const root = this.renderRoot;
    const canvas = root.querySelector('canvas.fx');
    const gl = root.querySelector('canvas.glsky');
    const flash = root.querySelector('.flash');
    const bg = root.querySelector('.bg');
    if (!canvas || !gl || !flash || !bg) return;
    const d = this.constructor.defaults;
    const q = this.config?.quality || d.quality;
    this._fx = new WeatherFx(canvas, gl, flash, {
      fps: this.config?.fps || d.fps,
      scale: QUALITY[q] || QUALITY[d.quality],
      webgl: q !== 'css',
    });
    gl.style.display = this._fx.sky ? 'block' : 'none';
    this._fx.onSkyLost = () => {
      gl.style.display = 'none';
      this._sceneKey = null;
      this._applyFx();
    };
    this._ro = new ResizeObserver((entries) => {
      const r = entries[0].contentRect;
      this._fx.resize(r.width, r.height);
    });
    this._ro.observe(bg);
    this._toggleFx();
    this._applyFx();
  }

  updated(changed) {
    if (changed.has('hass') || changed.has('config')) this._applyFx();
  }

  _toggleFx() {
    if (!this._fx) return;
    const bg = this.renderRoot.querySelector('.bg');
    if (bg) bg.style.display = this._animEnabled ? 'block' : 'none';
    if (this._animEnabled && this.isConnected) this._fx.start();
    else this._fx.stop();
  }

  _applyFx() {
    if (!this._fx || !this._animEnabled || !this.hass) return;
    const { cond, night, nf, wind, sun, moonPhase } = this._ctx();
    const key = `${cond}|${night}|${Math.round(wind / 15)}`;
    const first = this._sceneKey === null || this._sceneKey === undefined;
    if (key !== this._sceneKey) {
      this._sceneKey = key;
      this._fx.setScene(buildScene(cond, night, wind));
    }
    if (this._fx.sky) {
      this._fx.sky.cloudK = this.config?.cloud_scale; // facultatif : 1 = désactive l'adaptation à la hauteur
      this._fx.setSky(skyParams(cond, nf, wind, sun, moonPhase), first);
    }
  }

  connectedCallback() {
    super.connectedCallback();
    if (this._fx) this._toggleFx();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    if (this._fx) this._fx.stop();
  }

  /* ---------- Fonctions communes ---------- */

  getState(e) {
    const state = this.hass.states[e]?.state;

    if (
      state === undefined ||
      state === null ||
      state === "unknown" ||
      state === "unavailable"
    ) {
      return "888";
    }

    return state;
  }

  getTempClass(temp) {
    const t = parseFloat(temp);
    if (t <= 10) return "temp-cold";
    if (t <= 23) return "temp-good";
    if (t <= 28) return "temp-warm";
    return "temp-hot";
  }

  getTempFont(temp) {
    const t = parseFloat(temp);
    if (isNaN(t)) return "88.8°";

    if (t < 0) {
      return Math.abs(t) < 10 ? "-8.8°" : "-88.8°";
    }
    return t < 10 ? "8.8°" : "88.8°";
  }

  getWeatherIcon(state) {
    const map = {
      clear: "1",
      "clear-night": "1",
      cloudy: "2",
      fog: "☁",
      hail: "4",
      lightning: "8",
      "lightning-rainy": "6",
      partlycloudy: "9",
      pouring: "4",
      rainy: "3",
      snowy: "5",
      "snowy-rainy": "5",
      sunny: "1",
      windy: "B",
      "windy-variant": "B",
      exceptional: "C",

    };
    return map[state] || "C";
  }

  // Actions au clic (comme les tap_action de HA) :
  //   more-info, navigate, url, toggle, perform-action (service), fire-dom-event (pop-up browser_mod...), none
  // defaultEntity : entité utilisée quand l'action n'en précise pas
  handleTapAction(actionConfig, defaultEntity) {
    if (!actionConfig) return;

    const action = typeof actionConfig === 'string' ? { action: "more-info", entity: actionConfig } : actionConfig;
    const entityId = action.entity || action.entity_id || defaultEntity;

    switch (action.action) {
      case "none":
        break;

      case "more-info":
        if (!entityId) return;
        this.dispatchEvent(new CustomEvent("hass-more-info", {
          detail: { entityId: entityId },
          bubbles: true,
          composed: true
        }));
        break;

      case "navigate":
        if (action.navigation_path) {
          window.history.pushState(null, "", action.navigation_path);
          window.dispatchEvent(new Event("location-changed"));
        }
        break;

      case "url":
        if (action.url_path) window.open(action.url_path, action.new_tab === false ? "_self" : "_blank");
        break;

      case "toggle":
        if (entityId) this.hass.callService("homeassistant", "toggle", { entity_id: entityId });
        break;

      case "fire-dom-event":
        // utilisé par browser_mod pour ouvrir un pop-up : voir "browser_mod:" dans la config de l'action
        this.dispatchEvent(new CustomEvent("ll-custom", {
          detail: action,
          bubbles: true,
          composed: true
        }));
        break;

      case "call-service":
      case "perform-action": {
        const serviceName = action.perform_action || action.service;
        if (!serviceName) return;
        const [domain, service] = serviceName.split(".");
        this.hass.callService(domain, service, action.data || action.service_data || {}, action.target);
        break;
      }
    }
  }
}

/* ================================================================== */
/* Carte station météo : type: custom:station-meteo-card               */
/* ================================================================== */

class StationMeteoCard extends MeteoBase {

  static defaults = { fps: 30, quality: 'medium' };

  static properties = {
    _radar: { state: true },
  };

  /* ---------- Vignette radar (RainViewer) ---------- */

  setConfig(config) {
    super.setConfig(config);
    if (this.isConnected) this._radarRestart();
  }

  connectedCallback() {
    super.connectedCallback();
    this._radarRestart();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this._radarStop();
  }

  _radarStop() {
    clearInterval(this._radarTimer);
    clearTimeout(this._radarRetry);
    this._radarTimer = null;
  }

  _radarRestart() {
    this._radarStop();
    if (!this.config || this.config.radar_image === false) return;
    this._radarLoad();
    const m = this.config.radar_refresh_minutes;
    this._radarTimer = setInterval(() => this._radarLoad(), (isNum(m) && m > 0 ? m : 10) * 60000);
  }

  // dernière image radar disponible (RainViewer : images passées, une toutes les 10 min)
  async _radarLoad() {
    try {
      const r = await fetch('https://api.rainviewer.com/public/weather-maps.json', { cache: 'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      const past = j?.radar?.past;
      if (!past?.length) throw new Error('aucune image radar');
      const last = past[past.length - 1];
      this._radar = { host: j.host || 'https://tilecache.rainviewer.com', path: last.path, time: last.time };
    } catch (e) {
      console.warn('station-meteo-card: radar indisponible :', e);
      if (!this._radar?.path) {
        // pas encore d'image : on réessaie dans 1 min (sinon on garde simplement la dernière image connue)
        this._radar = { error: String(e) };
        clearTimeout(this._radarRetry);
        this._radarRetry = setTimeout(() => this._radarLoad(), 60000);
      }
    }
  }

  _renderRadar(c) {
    const r = this._radar;
    const lat = isNum(c.radar_lat) ? c.radar_lat : this.hass?.config?.latitude;
    const lon = isNum(c.radar_lon) ? c.radar_lon : this.hass?.config?.longitude;
    const action = () => this.handleTapAction(c.radar_action);
    if (c.radar_image === false || !r?.path || !isNum(lat) || !isNum(lon)) {
      return html`
        <div class="mini-icon" @click=${action}>
          <ha-icon icon="mdi:radar"></ha-icon>
        </div>`;
    }
    const z = clamp(Math.round(isNum(c.radar_zoom) ? c.radar_zoom : 6), 3, 7); // le radar gratuit s'arrête au zoom 7
    const { tiles, size } = radarMosaic(lat, lon, z);
    const base = c.radar_basemap || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
    const at = r.time ? new Date(r.time * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
    return html`
      <div class="radar-group" title="Radar RainViewer${at ? ' de ' + at : ''} · fond © OpenStreetMap" @click=${action}>
        <div class="radar-thumb">
          <div class="radar-map" style="width:${size}px;height:${size}px;transform:scale(${64 / size})">
            ${tiles.map((t) => html`
              <img class="rb" alt="" draggable="false" referrerpolicy="origin" style="left:${t.left}px;top:${t.top}px"
                   src="${base.replace('{z}', z).replace('{x}', t.x).replace('{y}', t.y)}">
              <img class="rr" alt="" draggable="false" style="left:${t.left}px;top:${t.top}px"
                   src="${r.host}${r.path}/256/${z}/${t.x}/${t.y}/2/1_1.png">`)}
            <div class="radar-dot" style="left:${size / 2 - 5}px;top:${size / 2 - 5}px"></div>
          </div>
        </div>
      </div>`;
  }

  static styles = css`
    ha-card {
      border-radius: 20px !important;
      overflow: hidden !important;
      border: none !important;
    }

    .screen {
      position: relative !important;
      max-width: 500px !important;
      margin: 0 auto !important;
      padding: 15px !important;
      border-radius: 20px !important;
      overflow: hidden !important;
      background: linear-gradient(#a8c8e8 0%, #dfeaf5 55%, #7fb3d5 100%) !important;
      border: 1px rgba(0,0,0,0.4) outset !important;
      box-shadow: 2px 2px 4px 0px rgba(0,0,0,0.5) !important;
    }

    /* ===== FOND ANIMÉ ===== */
    .bg {
      position: absolute;
      inset: 0;
      z-index: 0;
      overflow: hidden;
      pointer-events: none;
      border-radius: inherit;
    }
    .bg canvas {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
    }
    .bg canvas.glsky { display: none; }
    .flash {
      position: absolute;
      inset: 0;
      background: rgb(225,232,255);
      opacity: 0;
      mix-blend-mode: screen;
    }
    .content {
      position: relative;
      z-index: 1;
    }

    /* ===== TEMP STYLE ===== */
    :host {
      --temp-color: #111;
      display: block;
      line-height: var(--ha-line-height-normal, 1.5);
    }

    .temp-cold { --temp-color: #00BFFF; }
    .temp-good { --temp-color: #008000; }
    .temp-warm { --temp-color: #FF8C00; }
    .temp-hot  { --temp-color: #FF0000; }

    /* ===== MODE SOMBRE (nuit, pluie, orage) : textes clairs ===== */
    .screen.dark { color: #fff; }
    .screen.dark .temp-cold { --temp-color: #5fd6ff; }
    .screen.dark .temp-good { --temp-color: #6ee26e; }
    .screen.dark .temp-warm { --temp-color: #ffb347; }
    .screen.dark .temp-hot  { --temp-color: #ff6b6b; }
    .screen.dark .rain-info,
    .screen.dark .feels,
    .screen.dark .label,
    .screen.dark .labelgust,
    .screen.dark .tempbox { color: #fff; opacity: 1; }
    .screen.dark .mini-icon ha-icon { color: #fff; }
    .screen.dark .cell { border-color: rgba(255,255,255,0.3); background: rgba(22,32,46,0.35); }
    .screen.dark .tempbox { background: rgba(22,32,46,0.35); border-color: rgba(255,255,255,0.3); }
    .screen.dark .big::before { color: rgba(255,255,255,0.05); }
    .screen.dark .compass circle[stroke] { stroke: #fff; }

    /* lisibilité sur fond animé */
    .screen.anim .cell { background: rgba(255,255,255,0.22); -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); }
    .screen.anim.dark .cell { background: rgba(22,32,46,0.35); }
    .screen.anim .tempbox { -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); }

    /* transitions douces jour / nuit */
    .screen, .screen .cell, .screen .tempbox, .screen .label, .screen .labelgust,
    .screen .rain-info, .screen .feels {
      transition: color 3s, background 3s, border-color 3s;
    }

    .big {
      display: grid;
      place-items: center;

      font-family: 'DSEG7', monospace;
      font-size: 90px;
      cursor: pointer;

      color: var(--temp-color);
    }

    /* couche fond */
    .big::before {
      content: attr(data-bg);
      grid-area: 1 / 1;
      color: rgba(0,0,0,0.03);
    }

    /* couche valeur */
    .big span {
      grid-area: 1 / 1;
    }

    .info-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 0 10px;
      margin-top: 5px;
    }

    .rain-info {
      font-size: 14px;
      opacity: 0.8;
      color: #111;
    }

    .feels {
      text-align: right;
      font-size: 14px;
      opacity: 0.8;
    }

    /* ===== ICON ===== */
    .top {
      position: relative;
      height: 100px;
    }

    .icon {
      font-family: 'DSEGWeather', monospace !important;
      position: absolute;
      left: 50%;
      top: -30px;
      transform: translateX(-50%);
      font-size: 110px;
    }

    /* ===== HEADER ROW (Vigilance/Tempbox/Radar) ===== */
    .header-row {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 15px;
      margin: 10px 0;
    }
    .vigilance-group {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      width: 64px;
      height: 64px;
    }

    .vigilance-dot {
      position: absolute;
      top: 0;
      right: 0;
      width: 11px;
      height: 11px;
      border-radius: 50%;
      border: 3px solid #dfeaf5;
      box-shadow: 0 0 5px rgba(0,0,0,0.3);
      pointer-events: none;
    }

    .vigilance-dot.alert {
      animation: pulse 2s infinite;
    }

    @keyframes pulse {
      0% { transform: scale(1); box-shadow: 0 0 0 0 rgba(231, 76, 60, 0.7); }
      70% { transform: scale(1.2); box-shadow: 0 0 0 10px rgba(231, 76, 60, 0); }
      100% { transform: scale(1); box-shadow: 0 0 0 0 rgba(231, 76, 60, 0); }
    }

    .tempbox {
      margin: 0 !important;
      width: 180px;
      text-align: center;
      background: rgba(255,255,255,0.25);
      border-radius: 12px;
      padding: 8px;
      border: 1px dashed rgba(0,0,0,0.2);
    }

    .mini-icon {
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 5px;
      border-radius: 50%;
      transition: background 0.3s;
      width: 50px !important;
      height: 50px !important;
    }

    .mini-icon ha-icon {
      --mdc-icon-size: 50px;
      color: #333;
    }

    .mini-icon:hover {
      background: rgba(255, 255, 255, 0.4);
    }

    /* ===== BAR & CURSOR ===== */
    .bar {
      height: 6px;
      background: linear-gradient(to right, #4aa3ff, #fff, #ff3b3b);
      border-radius: 4px;
      margin: 5px 0;
      position: relative;
    }

    .cursor {
      position: absolute;
      top: -3px;
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: white;
      border: 2px solid black;
      transform: translateX(-50%);
    }

    .cursor.below { background: #4aa3ff; }
    .cursor.above { background: #ff3b3b; }

    /* ===== ROWS & CELLS ===== */
    .row {
      display: grid;
      padding: 10px 0;
      gap: 10px;
    }

    .row.two { grid-template-columns: 1fr 1fr; }
    .row.four { grid-template-columns: repeat(2, 1fr); }

    .cell {
      text-align: center;
      border-radius: 12px;
      border: 1px dashed rgba(0,0,0,0.2);
    }

    .label {
      font-size: 17px;
      opacity: 0.7;
    }

    .labelgust {
      font-size: 14px;
      opacity: 0.7;
    }

    .value {
      font-family: 'DSEG7', monospace;
      font-size: 30px;
      cursor: pointer;
    }

    .value span { cursor: pointer; }

    .gust {
      font-family: 'DSEG7', monospace;
      font-size: 23px;
      opacity: 0.5;
      cursor: pointer;
    }

    .gust span { cursor: pointer; }

    .windbox {
      display: grid;
      text-align: center;
      align-items: center;
      padding: 1px;
      border-radius: 12px;
      grid-template-columns: 1fr 1fr;
    }

    /* ===== COMPASS ===== */
    .compass {
      width: 60px;
      margin: auto;
    }

    /* ===== VIGNETTE RADAR ===== */
    .radar-group {
      width: 64px;
      height: 64px;
      flex: none;
      cursor: pointer;
    }
    .radar-thumb {
      position: relative;
      width: 64px;
      height: 64px;
      border-radius: 50%;
      overflow: hidden;
      background: #f2efe9; /* couleur du fond OSM, le temps que les tuiles chargent */
      box-shadow: 0 0 5px rgba(0,0,0,0.3);
    }
    .radar-map {
      position: absolute;
      left: 0;
      top: 0;
      transform-origin: 0 0;
    }
    .radar-map img {
      position: absolute;
      width: 256px;
      height: 256px;
      max-width: none;
      user-select: none;
    }
    .radar-map img.rr { opacity: 0.9; }
    .radar-dot {
      position: absolute;
      width: 10px;
      height: 10px;
      box-sizing: border-box;
      border-radius: 50%;
      background: #e74c3c;
      border: 2px solid #fff;
      box-shadow: 0 0 3px rgba(0,0,0,0.5);
    }

  `;

  getVigilanceColor(entityId) {
    const state = this.hass.states[entityId]?.state;
    if (!state) return '#bdc3c7';

    const s = state.toString().toLowerCase().trim();

    if (['green', 'vert'].includes(s)) return '#008000';
    if (['yellow', 'jaune'].includes(s)) return '#FFFF00';
    if (['orange'].includes(s)) return '#FFA500';
    if (['red', 'rouge'].includes(s)) return '#FF0000';

    return '#bdc3c7';
  }

  // Image de vigilance : entité "image." (intégration Météo-France)
  // entity_picture contient déjà l'URL /api/image_proxy/... avec le bon token
  getVigilanceImage() {
    const id = this.config.vigilance_image || 'image.meteo_vigilance_meteo_france_carte_aujourd_hui';
    const st = this.hass.states[id];
    if (!st) return '';
    if (st.attributes.entity_picture) return st.attributes.entity_picture;
    const tok = st.attributes.access_token;
    return `/api/image_proxy/${id}${tok ? `?token=${tok}` : ''}`;
  }

  getNextRainText(entityId) {
    const entity = this.hass.states[entityId];
    if (!entity || !entity.attributes || !entity.attributes["1_hour_forecast"]) {
      return "N/A";
    }

    const forecast = entity.attributes["1_hour_forecast"];
    const minutes = Object.keys(forecast);

    for (const min of minutes) {
      if (forecast[min] !== "Temps sec") {
        return `Pluie dans ${min.replace(" min", "")} min`;
      }
    }

    return "Temps sec";
  }


  getCompass(dir) {

    const map = { n:0, ne:45, e:90, se:135, s:180, sw:225, w:270, nw:315 };
    let rot = map[(dir||"").toLowerCase()] ?? parseFloat(dir) ?? 0;
    rot = (rot + 180) % 360;

    return html`
      <svg class="compass" viewBox="0 0 100 100">
        <circle cx="50" cy="50" r="35" stroke="black" fill="none"/>

        <g transform="rotate(${rot},50,50)">
          <polygon points="50,70 42,90 58,90" fill="red"/>
        </g>

        <circle cx="50" cy="50" r="4" fill="black"/>
      </svg>
    `;
  }

  render() {

    const c = this.config;
    const temp = this.getState(c.temperature);
    const min = parseFloat(this.getState(c.temp_min));
    const max = parseFloat(this.getState(c.temp_max));

    let percent = ((temp - min) / (max - min || 1)) * 100;

    const isBelow = percent < 0;
    const isAbove = percent > 100;

    percent = Math.min(100, Math.max(0, percent));

    const anim = this._animEnabled;
    const dark = this._isDark();

    return html`
      <ha-card>
        <div class="screen ${anim ? 'anim' : ''} ${dark ? 'dark' : ''}">

          <!-- FOND ANIMÉ -->
          <div class="bg">
            <canvas class="glsky"></canvas>
            <canvas class="fx"></canvas>
            <div class="flash"></div>
          </div>

          <div class="content">

          <!-- ICON -->
          <div class="top">
            <div class="icon"
                style="cursor:pointer"
                @click=${() => this.handleTapAction(c.weather_action || { action: "more-info", entity: c.weather }, c.weather)}>
              ${this.getWeatherIcon(this.hass.states[c.weather]?.state)}
            </div>
          </div>

          <!-- TEMP -->
          <div class="big ${this.getTempClass(temp)}"
               data-bg="${this.getTempFont(temp)}"
               style="cursor:pointer"
               @click=${() => this.handleTapAction(c.temperature_action || { action: "more-info", entity: c.temperature }, c.temperature)}>

            <span>${temp}°</span>
          </div>

          <div class="info-row">
            <div class="rain-info" @click=${() => this.handleTapAction(c.rain)}>
              ☔ ${this.getNextRainText(c.next_rain_entity)}
            </div>
            <div class="feels">
              Ressenti ${this.getState(c.feels_like)}°
            </div>
          </div>

          <!-- LIGNE MIN/MAX -->
          <div class="header-row">
            <div class="vigilance-group">
              <div class="mini-icon" @click=${() => this.handleTapAction(c.vigilance_action)}>
                <img src="${this.getVigilanceImage()}" style="width: 64px !important; height: 64px !important; border-radius: 50%;">
              </div>
              <div class="vigilance-dot" style="background-color: ${this.getVigilanceColor(c.vigilance)};"></div>
            </div>

            <div class="tempbox">
              <div>${min}°</div>
              <div class="bar">
                <div class="cursor ${isBelow ? 'below' : ''} ${isAbove ? 'above' : ''}"
                     style="left:${percent}%"></div>
              </div>
              <div>${max}°</div>
            </div>

            ${this._renderRadar(c)}
          </div>

          <!-- ROW -->
          <div class="row two">

            <div class="cell">
              <div class="label">HUM</div>
              <div class="value"
                style="cursor:pointer"
                @click=${() => this.handleTapAction(c.humidity)}>
                ${this.getState(c.humidity)}%
              </div>
            </div>

            <div class="cell">
              <div class="label">PLUIE</div>
              <div class="value"
                style="cursor:pointer"
                @click=${() => this.handleTapAction(c.rain)}>
                ${this.getState(c.rain)}
              </div>
            </div>

          </div>

          <div class="row four">
            <div class="cell">
              <div class="label">DIR</div>
              ${this.getCompass(this.getState(c.wind_dir))}
            </div>

            <div class="cell">
              <div class="windbox">
                <div class="label">VENT</div>
                <div class="labelgust">RAFALE</div>
              </div>

              <div class="windbox">
                <div class="value">
                  <span @click=${() => this.handleTapAction(c.wind)}>
                    ${this.getState(c.wind)}
                  </span>
                </div>

                <div class="gust">
                  <span @click=${() => this.handleTapAction(c.gust)}>
                    ${this.getState(c.gust)}
                  </span>
                </div>
              </div>
            </div>

          </div>

          </div>
        </div>
      </ha-card>
    `;
  }
}

/* ================================================================== */
/* Carte bandeau : type: custom:bandeau-card                           */
/* ================================================================== */

class BandeauCard extends MeteoBase {

  static defaults = { fps: 20, quality: 'low' };

  static styles = css`

    ha-card {
      border-radius: 20px;
      overflow: hidden;
      border: none;

    }


    .screen {
      position: relative;
      max-width: none; /* pleine largeur ; option max_width dans la config pour limiter */
      margin: 0 auto;
      padding: 5px;
      border-radius: 20px;
      overflow: hidden;
      background: linear-gradient(#a8c8e8 0%, #dfeaf5 55%, #7fb3d5 100%);
      box-shadow: 2px 2px 4px 0px rgba(0,0,0,0.5) !important;
      border: 1px rgba(0,0,0,0.4) outset;
    }

    /* ===== FOND ANIMÉ ===== */
    .bg {
      position: absolute;
      inset: 0;
      z-index: 0;
      overflow: hidden;
      pointer-events: none;
      border-radius: inherit;
    }
    .bg canvas {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
    }
    .bg canvas.glsky { display: none; }
    .flash {
      position: absolute;
      inset: 0;
      background: rgb(225,232,255);
      opacity: 0;
      mix-blend-mode: screen;
    }
    .content {
      position: relative;
      z-index: 1;
    }

    /* ===== TEMP STYLE ===== */
    :host {
      --temp-color: #111;

    }

    .temp-cold { --temp-color: #00BFFF; }
    .temp-good { --temp-color: #008000; }
    .temp-warm { --temp-color: #FF8C00; }
    .temp-hot  { --temp-color: #FF0000; }

    /* ===== MODE SOMBRE (nuit, pluie, orage) ===== */
    .screen.dark .temp-cold { --temp-color: #5fd6ff; }
    .screen.dark .temp-good { --temp-color: #6ee26e; }
    .screen.dark .temp-warm { --temp-color: #ffb347; }
    .screen.dark .temp-hot  { --temp-color: #ff6b6b; }
    .screen.dark { color: #fff; }
    .screen.dark .title,
    .screen.dark .infos,
    .screen.dark .icon { color: #fff; opacity: 1; }
    .screen.dark .tempbox { color: #111; }
    .screen.dark .big::before { color: rgba(255,255,255,0.05); }


    /* transitions douces jour / nuit */
    .screen, .screen .title, .screen .infos, .screen .icon {
      transition: color 3s;
    }

    .big {
      display: grid;
      place-items: center;

      font-family: 'DSEG7', monospace;
      font-size: 50px;
      cursor: pointer;

      color: var(--temp-color);
    }

    /* couche fond */
    .big::before {
      content: attr(data-bg);
      grid-area: 1 / 1;
      color: rgba(0,0,0,0.03);
    }

    /* couche valeur */
    .big span {
      grid-area: 1 / 1;
    }

    /* ===== ROWS ===== */
    .row {
      display: grid;
      padding: 0px 5px;
      gap: 10px;
    }


    .title {
      font-family: 'DSEG14_B_I', monospace;
      font-size: 23px;
      opacity: 0.9;
      text-align: center;
    }

    /* ===== ICON ===== */
    .row.title {
      position: relative;
      grid-template-columns: 1fr;
    }

    /* ===== ICON ===== */
    .row.top {
      position: relative;
      grid-template-columns: 1fr 1fr 1fr;
      align-items: center;
    }

    .icon {
      font-family: 'DSEGWeather', monospace !important;
      position: relative;
      text-align: center;
      font-size: 70px;
      line-height: 1;
    }

    /* ===== MIN MAX ===== */
    .tempbox {
      display: grid;
      text-align: center;
      align-items: center;
      align-self: center;
      font-family: 'DSEG7', monospace;
      font-size: 11px;
      background: linear-gradient(.25turn, rgba(0,0,255,0.55) 0%, rgba(255,255,255,1) 50%, rgba(255,0,0,0.55) 100%);
      border-radius: 12px;
      padding: 8px;
      border: 1px dashed black;
      grid-template-columns: 1fr 1fr 1fr;
    }

    .cursor {
      position: absolute;
      top: -3px;
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: white;
      border: 2px solid black;
      transform: translateX(-50%);
    }

    .row.infos {
      position: relative;
      grid-template-columns: 3fr 2fr;
      align-items: center;
    }

    .infos {
      font-family: 'DSEG14_B_I', monospace;
      font-size: 14px;
      opacity: 0.7;
      text-align: center;
    }

  `;

  render() {

    const c = this.config;
    const temp = this.getState(c.temperature);
    const min = parseFloat(this.getState(c.temp_min));
    const max = parseFloat(this.getState(c.temp_max));

    const dark = this._isDark();

    return html`
      <ha-card>
        <div class="screen ${dark ? 'dark' : ''}" style="${c.max_width ? 'max-width:' + c.max_width : ''}">

          <!-- FOND ANIMÉ -->
          <div class="bg">
            <canvas class="glsky"></canvas>
            <canvas class="fx"></canvas>
            <div class="flash"></div>
          </div>

          <div class="content">

          <!-- LIGNE TITLE -->
          <div class="row title">

            <!-- TITLE -->
            <div class="title">
              <div>
                ${c.title}
              </div>
            </div>
          </div>

          <!-- LIGNE INFOS -->
          <div class="row infos">

            <!-- DATE -->
            <div class="infos">
              <div>
                ${this.getState(c.date)}
              </div>
            </div>

            <!-- EPHEMERIDE -->
            <div class="infos">
              <div>
                ${this.getState(c.saint)}
              </div>
            </div>

          </div>



          <!-- LIGNE TEMP & ICON -->
          <div class="row top">

            <!-- TEMP -->
            <div class="big ${this.getTempClass(temp)}"
                 data-bg="${this.getTempFont(temp)}"
                 style="cursor:pointer"
                 @click=${() => this.handleTapAction(c.temperature_action || { action: "more-info", entity: c.temperature }, c.temperature)}>

              <span>${temp}°</span>
            </div>

            <!-- ICON -->
            <div class="icon"
                style="cursor:pointer"
                @click=${() => this.handleTapAction(c.weather_action || { action: "more-info", entity: c.weather }, c.weather)}>
              ${this.getWeatherIcon(this.hass.states[c.weather]?.state)}
            </div>

            <!-- MIN/MAX -->
            <div class="tempbox">
              <div>${min}°</div>
              <div>/</div>
              <div>${max}°</div>
            </div>

          </div>

          </div>

        </div>
      </ha-card>
    `;
  }
}

if (!customElements.get('station-meteo-card')) customElements.define('station-meteo-card', StationMeteoCard);
if (!customElements.get('bandeau-card')) customElements.define('bandeau-card', BandeauCard);
