// Hintergrund des Desktops: eine ruhige Landeskarte, im Browser gezeichnet.
//   Höhenmodell aus Rauschen (fest, gleiches Bild bei jedem Start), Schummerung von Nordwesten wie auf der
//   Landeskarte, Höhenlinien (jede fünfte kräftiger) als Vektoren, Seen in den tiefsten Lagen mit Uferlinie.
//   Gerechnet wird einmal für eine feste Fläche; skaliert wird mit «cover», darum bei Grössenänderung nichts neu.

export const B = 1600, H = 1000;        // virtuelle Fläche
const S = 5;                              // Rasterweite in Pixeln
const NX = B / S + 1, NY = H / S + 1;
const STUFEN = 22;                        // Höhenlinien
const SEE = 0.2;                        // Wasserspiegel (Anteil der Höhe)

export const FARBEN = {
  tag: { papier: [241, 242, 238], schatten: [124, 132, 150], see: [210, 228, 239], linie: "#A8784A", linieA: .5, ufer: "#5B98BE" },
  nacht: { papier: [24, 35, 44], schatten: [6, 10, 16], see: [17, 45, 64], linie: "#6E9BB5", linieA: .34, ufer: "#4C8DB5" },
};

// Gradientenrauschen (Perlin), mit Startwert
function rauschen(seed) {
  const p = new Uint8Array(512); const r = new Uint8Array(256);
  for (let i = 0; i < 256; i++) r[i] = i;
  let s = seed >>> 0 || 1; const zz = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 255; i > 0; i--) { const j = Math.floor(zz() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  for (let i = 0; i < 512; i++) p[i] = r[i & 255];
  const g = (h, x, y) => { const u = h & 1 ? x : -x, v = h & 2 ? y : -y; return (h & 4 ? u + v * 0.5 : v + u * 0.5); };
  const f = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  return (x, y) => {
    const X = Math.floor(x) & 255, Y = Math.floor(y) & 255; x -= Math.floor(x); y -= Math.floor(y);
    const u = f(x), v = f(y), a = p[X] + Y, b = p[X + 1] + Y;
    const l1 = g(p[a], x, y) + u * (g(p[b], x - 1, y) - g(p[a], x, y));
    const l2 = g(p[a + 1], x, y - 1) + u * (g(p[b + 1], x - 1, y - 1) - g(p[a + 1], x, y - 1));
    return l1 + v * (l2 - l1);
  };
}

/** Höhenmodell 0…1 auf dem Raster */
export function hoehen(seed = 11) {
  const n = rauschen(seed), h = new Float32Array(NX * NY);
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const x = i * S / 520, y = j * S / 430;
    let v = 0, a = 1, f = 1;
    for (let o = 0; o < 4; o++) { v += a * n(x * f + o * 17.3, y * f - o * 9.1); a *= o ? 0.3 : 0.4; f *= 2.1; }
    // Gelände fällt nach links unten ab: dort liegt der See (unter Gruss und Wegweiser bleibt es ruhig)
    v -= 0.85 * Math.pow((1 - i / (NX - 1)) * (j / (NY - 1)), 1.3) - 0.18 * (i / (NX - 1)) * (1 - j / (NY - 1));
    const k = j * NX + i; h[k] = v; if (v < lo) lo = v; if (v > hi) hi = v;
  }
  for (let k = 0; k < h.length; k++) h[k] = (h[k] - lo) / (hi - lo);
  return h;
}

/** Schummerung und Seen als Bild (kleines Canvas, wird weich hochskaliert) */
export function relief(canvas, h, farben) {
  canvas.width = NX; canvas.height = NY;
  const c = canvas.getContext("2d"), img = c.createImageData(NX, NY), d = img.data;
  const lx = -0.6, ly = -0.6, lz = 0.53; // Licht von Nordwesten
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const k = j * NX + i;
    const dx = (h[j * NX + Math.min(NX - 1, i + 2)] - h[j * NX + Math.max(0, i - 2)]) * 10;
    const dy = (h[Math.min(NY - 1, j + 2) * NX + i] - h[Math.max(0, j - 2) * NX + i]) * 10;
    const len = Math.hypot(dx, dy, 1);
    let licht = (-dx * lx - dy * ly + lz) / len;           // 0…1
    licht = Math.max(0, Math.min(1, (licht - 0.2) / 0.62));
    const see = h[k] < SEE;
    const p = see ? farben.see : farben.papier, sch = farben.schatten;
    const t = see ? 0 : (1 - licht) * 0.36;                 // Anteil Schatten
    const o = k * 4;
    d[o] = p[0] + (sch[0] - p[0]) * t; d[o + 1] = p[1] + (sch[1] - p[1]) * t; d[o + 2] = p[2] + (sch[2] - p[2]) * t; d[o + 3] = 255;
  }
  c.putImageData(img, 0, 0);
}

// Marching Squares: Liniensegmente einer Höhe, zu Linienzügen verbunden
function linienzuege(h, stufe) {
  const segs = [];
  const p = (i, j, a, b, va, vb) => { const t = (stufe - va) / (vb - va); return [(a[0] + (b[0] - a[0]) * t) * S, (a[1] + (b[1] - a[1]) * t) * S]; };
  for (let j = 0; j < NY - 1; j++) for (let i = 0; i < NX - 1; i++) {
    const v0 = h[j * NX + i], v1 = h[j * NX + i + 1], v2 = h[(j + 1) * NX + i + 1], v3 = h[(j + 1) * NX + i];
    const c = (v0 > stufe) | ((v1 > stufe) << 1) | ((v2 > stufe) << 2) | ((v3 > stufe) << 3);
    if (c === 0 || c === 15) continue;
    const e = [
      () => p(i, j, [i, j], [i + 1, j], v0, v1), () => p(i, j, [i + 1, j], [i + 1, j + 1], v1, v2),
      () => p(i, j, [i + 1, j + 1], [i, j + 1], v2, v3), () => p(i, j, [i, j + 1], [i, j], v3, v0),
    ];
    const T = { 1: [[3, 0]], 2: [[0, 1]], 3: [[3, 1]], 4: [[1, 2]], 5: [[3, 0], [1, 2]], 6: [[0, 2]], 7: [[3, 2]], 8: [[2, 3]], 9: [[0, 2]], 10: [[0, 1], [2, 3]], 11: [[1, 2]], 12: [[1, 3]], 13: [[0, 1]], 14: [[0, 3]] }[c];
    for (const [a, b] of T) segs.push([e[a](), e[b]()]);
  }
  // verbinden
  const key = (q) => `${Math.round(q[0] * 4)},${Math.round(q[1] * 4)}`;
  const anf = new Map();
  segs.forEach((s, k) => { for (const q of s) { const x = key(q); if (!anf.has(x)) anf.set(x, []); anf.get(x).push(k); } });
  const benutzt = new Uint8Array(segs.length), zuege = [];
  for (let k = 0; k < segs.length; k++) {
    if (benutzt[k]) continue;
    benutzt[k] = 1; const zug = [segs[k][0], segs[k][1]];
    for (const richtung of [1, 0]) {
      for (;;) {
        const ende = richtung ? zug[zug.length - 1] : zug[0];
        const n = (anf.get(key(ende)) || []).find((x) => !benutzt[x]);
        if (n === undefined) break;
        benutzt[n] = 1; const s = segs[n]; const weiter = key(s[0]) === key(ende) ? s[1] : s[0];
        richtung ? zug.push(weiter) : zug.unshift(weiter);
      }
    }
    if (zug.length > 3) zuege.push(zug);
  }
  return zuege;
}
const pfad = (zuege) => zuege.map((z) => "M" + z.map((q) => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join("L")).join("");

/** Höhenlinien und Uferlinien als SVG-Inhalt */
export function linienSvg(h, farben) {
  let duenn = "", dick = "";
  for (let s = 1; s < STUFEN; s++) {
    const stufe = SEE + (s / STUFEN) * (1 - SEE);
    const d = pfad(linienzuege(h, stufe));
    if (s % 5 === 0) dick += d; else duenn += d;
  }
  const ufer = pfad(linienzuege(h, SEE));
  return `<path d="${duenn}" fill="none" stroke="${farben.linie}" stroke-opacity="${farben.linieA}" stroke-width=".7" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>`
    + `<path d="${dick}" fill="none" stroke="${farben.linie}" stroke-opacity="${Math.min(1, farben.linieA * 1.4)}" stroke-width="1.35" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>`
    + `<path d="${ufer}" fill="none" stroke="${farben.ufer}" stroke-opacity=".8" stroke-width="1.1" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>`;
}
