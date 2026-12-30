// Sculpts the Plan 3 guests as signed distance fields and meshes them offline.
// Run: node scripts/bake-people.mjs   ->  platform-ui/public/3d/people.json
// Each guest is a set of parts (skin, main cloth, second cloth, hair, shoes, accent), meshed with
// surface nets. Normals and ambient occlusion are read from the full-detail field, so even the
// light version used at the back of the room keeps its folds.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';

const OUT = fileURLToPath(new URL('../platform-ui/public/3d/', import.meta.url));
const { sin, cos, abs, min, max, sqrt, hypot, atan2, exp, floor } = Math;
const SKIN = 0, MAIN = 1, SECOND = 2, HAIR = 3, SHOE = 4, ACCENT = 5;

/* ---------- field helpers ---------- */
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const step = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };
const smax = (a, b, k) => -smin(-a, -b, k);
const hash = (x, y, z) => { let h = (x * 374761393 + y * 668265263 + z * 1274126177) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function noise(x, y, z) {
  const i = floor(x), j = floor(y), k = floor(z); let u = x - i, v = y - j, w = z - k;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
  const L = (a, b, t) => a + (b - a) * t;
  return L(L(L(hash(i, j, k), hash(i + 1, j, k), u), L(hash(i, j + 1, k), hash(i + 1, j + 1, k), u), v), L(L(hash(i, j, k + 1), hash(i + 1, j, k + 1), u), L(hash(i, j + 1, k + 1), hash(i + 1, j + 1, k + 1), u), v), w) * 2 - 1;
}
const ell = (x, y, z, cx, cy, cz, a, b, c) => {
  const px = x - cx, py = y - cy, pz = z - cz, k0 = hypot(px / a, py / b, pz / c), k1 = hypot(px / (a * a), py / (b * b), pz / (c * c));
  return k1 < 1e-6 ? -min(a, b, c) : (k0 * (k0 - 1)) / k1;
};
/** Capsule whose radius blends from r1 to r2. */
const cone = (x, y, z, a, b, r1, r2) => {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2];
  const t = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz), 0, 1);
  return hypot(px - bx * t, py - by * t, pz - bz * t) - (r1 + (r2 - r1) * t);
};
const box = (x, y, z, cx, cy, cz, a, b, c, r) => {
  const qx = abs(x - cx) - a + r, qy = abs(y - cy) - b + r, qz = abs(z - cz) - c + r;
  return hypot(max(qx, 0), max(qy, 0), max(qz, 0)) + min(max(qx, qy, qz), 0) - r;
};
const lerp3 = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/* ---------- anatomy ---------- */
function headSkin(x, y, z, f) {
  let d = ell(x, y, z, 0, 1.662, -0.004, 0.073, 0.093, 0.092);
  d = smin(d, ell(x, y, z, 0, 1.592, 0.024, f ? 0.05 : 0.056, 0.066, 0.064), 0.045);
  d = smin(d, ell(x, y, z, 0, 1.548, 0.058, 0.02, 0.016, 0.018), 0.03); // chin
  const ax = abs(x);
  d = smin(d, ell(ax, y, z, 0.043, 1.612, 0.05, 0.024, 0.024, 0.026), 0.03); // cheek
  d = smax(d, -ell(ax, y, z, 0.032, 1.648, 0.1, 0.021, 0.013, 0.016), 0.018); d = smin(d, cone(ax, y, z, [0.014, 1.664, 0.084], [0.048, 1.664, 0.068], 0.006, 0.005), 0.012); // eye socket
  d = smin(d, ell(ax, y, z, 0.031, 1.645, 0.076, 0.0135, 0.011, 0.012), 0.006); // eyelid
  d = smin(d, cone(x, y, z, [0, 1.652, 0.084], [0, 1.614, 0.103], 0.0075, 0.0125), 0.014); // nose
  d = smin(d, ell(ax, y, z, 0.009, 1.61, 0.094, 0.008, 0.007, 0.009), 0.008);
  d = smin(d, ell(x, y, z, 0, 1.583, 0.083, 0.024, 0.0065, 0.012), 0.008); // lips
  d = smin(d, ell(x, y, z, 0, 1.5735, 0.081, 0.02, 0.007, 0.012), 0.006);
  d = smin(d, ell(ax, y, z, 0.076, 1.63, -0.004, 0.009, 0.03, 0.018), 0.008); // ear
  d = smin(d, cone(x, y, z, [0, 1.42, -0.022], [0, 1.57, -0.004], f ? 0.05 : 0.059, f ? 0.045 : 0.054), 0.03);
  return d;
}
function hand(x, y, z, H) {
  // palm frame: d = fingers direction, s = across the palm, n = palm normal
  const { p, d, s, curl = 0.3 } = H, n = [d[1] * s[2] - d[2] * s[1], d[2] * s[0] - d[0] * s[2], d[0] * s[1] - d[1] * s[0]];
  const q = [x - p[0], y - p[1], z - p[2]];
  if (hypot(...q) > 0.3) return hypot(...q) - 0.22;
  const a = q[0] * s[0] + q[1] * s[1] + q[2] * s[2], b = q[0] * d[0] + q[1] * d[1] + q[2] * d[2], c = q[0] * n[0] + q[1] * n[1] + q[2] * n[2];
  let r = ell(a, b, c, 0, 0.045, 0, 0.039, 0.052, 0.017);
  for (let i = 0; i < 4; i++) {
    const u = -0.029 + i * 0.0193, l = [0.066, 0.078, 0.073, 0.056][i], k = [u * 1.15, 0.088, 0], m = [u * 1.35, 0.088 + l * 0.52, curl * 0.022], e = [u * 1.4, 0.088 + l * (1 - curl * 0.35), curl * 0.06];
    r = smin(r, min(cone(a, b, c, k, m, 0.0098, 0.0088), cone(a, b, c, m, e, 0.0088, 0.0072)), 0.007);
  }
  return smin(r, min(cone(a, b, c, [-0.028, 0.022, 0.004], [-0.055, 0.055, 0.018], 0.0125, 0.0105), cone(a, b, c, [-0.055, 0.055, 0.018], [-0.058, 0.085, 0.024], 0.0105, 0.0085)), 0.012);
}
const norm = (v) => { const l = hypot(...v); return v.map((c) => c / l); };
const sub = (a, b) => a.map((v, i) => v - b[i]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** Arms: elbow and wrist per side. palm gives the direction across the palm. */
const POSES = {
  relax: { L: [[-0.268, 1.1, -0.035], [-0.262, 0.862, 0.045]], R: [[0.268, 1.1, -0.035], [0.262, 0.862, 0.045]], s: [0, 0, 1] },
  clap: { L: [[-0.27, 1.13, 0.07], [-0.062, 1.24, 0.295]], R: [[0.27, 1.13, 0.07], [0.062, 1.25, 0.295]], d: [0, 0.9, 0.3], s: [0, 0.3, -1] },
  cheer: { L: [[-0.36, 1.58, 0.05], [-0.31, 1.83, 0.075]], R: [[0.37, 1.53, 0.09], [0.27, 1.77, 0.14]], s: [1, 0, 0.1], curl: 0.12 },
  fist: { L: [[-0.27, 1.12, 0.03], [-0.19, 0.99, 0.23]], R: [[0.34, 1.58, 0.07], [0.27, 1.83, 0.1]], s: [1, 0, 0.1], curl: 1.4 },
  phone: { L: [[-0.255, 1.16, 0.1], [-0.052, 1.44, 0.325]], R: [[0.255, 1.16, 0.1], [0.052, 1.44, 0.325]], d: [0, 1, 0.1], s: [0, 0.1, -1], curl: 0.9 },
  glass: { L: [[-0.268, 1.1, -0.035], [-0.25, 0.87, 0.07]], R: [[0.262, 1.11, 0.02], [0.17, 1.17, 0.265]], s: [0, 1, 0.1], curl: 0.9 },
  dj: { L: [[-0.3, 1.13, 0.05], [-0.27, 1.045, 0.3]], R: [[0.36, 1.2, 0.12], [0.18, 1.5, 0.1]], s: [1, 0, 0], curl: 0.3 },
};

function guest({ sex, pose, wear, hair, lean = 0 }) {
  const f = sex === 'f', P = POSES[pose], sh = f ? [0.158, 1.375, -0.012] : [0.196, 1.395, -0.012];
  const arms = [-1, 1].map((s) => {
    const [e, w] = s < 0 ? P.L : P.R, dir = norm(P.d && !(pose === 'glass') ? P.d : sub(w, e));
    let across = norm(sub(P.s, dir.map((v) => v * (P.s[0] * dir[0] + P.s[1] * dir[1] + P.s[2] * dir[2]))));
    if (s < 0) across = across.map((v) => -v);
    return { s, a: [s * sh[0], sh[1], sh[2]], e, w, h: { p: w, d: dir, s: across, curl: P.curl } };
  });
  const arm = (x, y, z, r, from = 0, to = 2) => {
    let d = 9;
    for (const A of arms) {
      if (from < 1) d = min(d, cone(x, y, z, from ? lerp3(A.a, A.e, from) : A.a, to < 1 ? lerp3(A.a, A.e, to) : A.e, r[0], r[1]));
      if (to > 1) d = smin(d, cone(x, y, z, A.e, to < 2 ? lerp3(A.e, A.w, to - 1) : A.w, r[1], r[2]), 0.02);
    }
    return d;
  };
  const folds = (x, y, z, a) => a * (noise(x * 15 + 3, y * 9, z * 15) * 0.65 + noise(x * 31, y * 24 + abs(x) * 30, z * 31) * 0.35);
  // hips shift over one leg so nobody stands at attention
  const hip = lean * 0.03, kneeL = [-0.088 + hip * 0.4, 0.49, 0.03 + max(0, lean) * 0.05], kneeR = [0.088 + hip * 0.4, 0.49, 0.03 + max(0, -lean) * 0.05];
  const parts = [];
  const add = (id, fn, cell = 1) => parts.push({ id, fn, cell });

  /* skin */
  const bare = f || wear === 'tee';
  add(SKIN, (x, y, z) => {
    let d = headSkin(x, y, z, f);
    for (const A of arms) d = min(d, hand(x, y, z, A.h));
    d = smin(d, arm(x, y, z, f ? [0.041, 0.035, 0.026] : [0.05, 0.043, 0.031], bare ? 0 : 1.8, 2), 0.022);
    if (f) {
      d = smin(d, ell(x, y, z, 0, 1.335, -0.012, 0.15, 0.09, 0.074), 0.045);
      d = smin(d, cone(abs(x), y, z, [0.03, 1.42, -0.02], [0.155, 1.378, -0.014], 0.036, 0.042), 0.03);
      if (wear === 'saree') d = smin(d, ell(x, y, z, 0, 1.08, 0, 0.122, 0.16, 0.088), 0.04);
    }
    return d;
  }, 0.58);

  /* clothes */
  if (wear === 'suit' || wear === 'shirt') {
    const jacket = wear === 'suit';
    const torso = (x, y, z, o = 0) => {
      const px = x - hip * step(1.35, 0.9, y);
      let d = ell(px, y, z, 0, 1.275, -0.006, 0.178, 0.2, 0.116);
      d = smin(d, cone(abs(px), y, z, [0.03, 1.425, -0.02], [0.176, 1.392, -0.014], 0.056, 0.058), 0.05);
      d = smin(d, ell(px, y, z, 0, 1.08, 0.004, 0.143, 0.2, 0.108), 0.09);
      d = smin(d, ell(px, y, z, 0, 0.86, -0.004, 0.166 + (1 - min(1, y)) * 0.05, 0.36, 0.126 + (1 - min(1, y)) * 0.04), 0.07);
      return d - o;
    };
    if (jacket) {
      add(MAIN, (x, y, z) => {
        let d = torso(x, y, z, 0.012);
        d = smin(d, arm(x, y, z, [0.066, 0.056, 0.0455], 0, 1.93), 0.035);
        d += folds(x, y, z, 0.0052);
        const v = (1.43 - y) * 0.34; // open front shows the shirt
        if (z > 0) d = smax(d, -max(abs(x) - clamp(0.078 - v, 0, 0.09), 1.17 - y), 0.006);
        if (z > 0.02) { const l = abs(abs(x) - clamp(0.1 - v * 0.72, 0.012, 0.12)); d -= 0.0055 * (1 - step(0.018, 0.026, l)) * step(1.12, 1.15, y) * step(1.44, 1.4, y); if (y < 1.13) d += 0.006 * exp(-((x - 0.012) ** 2) / 0.00002); }
        if (z < 0) d += 0.02 * exp(-(x * x) / 0.00004) * step(0.95, 0.86, y); // back vent
        d += 0.003 * exp(-(x * x) / 0.00002) * (z < 0 ? 1 : 0); // back seam
        d = smax(d, 0.755 + 0.012 * noise(x * 9, 1, z * 9) - y, 0.008);
        const c = max(abs(hypot(x, (z + 0.012) * 0.95) - 0.071 - (1.47 - y) * 0.25) - 0.006, abs(y - 1.452 + z * 0.22) - 0.026);
        return z > 0.05 ? d : smin(d, c, 0.008);
      });
      add(SECOND, (x, y, z) => {
        let d = max(torso(x, y, z, 0.001), 1.1 - y, -z);
        d = min(d, max(abs(hypot(x, z + 0.008) - 0.0625) - 0.005, abs(y - 1.482 + z * 0.3) - 0.02));
        for (const A of arms) d = min(d, cone(x, y, z, lerp3(A.e, A.w, 0.9), lerp3(A.e, A.w, 0.985), 0.041, 0.038));
        return d;
      }, 0.5);
      add(ACCENT, (x, y, z) => { // tie
        if (z < 0.04) return 1;
        const w = 0.012 + (1.44 - y) * 0.055, t = torso(x, y, z, 0.006);
        return max(abs(x) - w, abs(t) - 0.005, 1.14 - y, y - 1.455);
      }, 0.75);
    } else {
      add(MAIN, (x, y, z) => {
        let d = torso(x, y, z, 0.008);
        d = smin(d, arm(x, y, z, [0.06, 0.051, 0.041], 0, 1.93), 0.035) + folds(x, y, z, 0.0068);
        if (z > 0) d -= 0.0025 * (1 - step(0.012, 0.016, abs(x)));
        d = smax(d, 0.83 + 0.012 * noise(x * 9, 1, z * 9) - y, 0.008);
        return smin(d, max(abs(hypot(x, z + 0.008) - 0.066) - 0.006, abs(y - 1.468 + z * 0.35) - 0.022), 0.006);
      });
    }
    add(jacket ? MAIN : SECOND, (x, y, z) => {
      let d = ell(x, y, z, hip, 0.88, -0.004, 0.152, 0.13, 0.118);
      for (const [s, k] of [[-1, kneeL], [1, kneeR]]) {
        const a = [s * 0.104, 0.1, -0.012];
        let l = smin(cone(x, y, z, [s * 0.083 + hip, 0.86, 0], k, 0.093, 0.07), cone(x, y, z, k, a, 0.07, 0.062), 0.03);
        l += 0.006 * noise(x * 14, y * 13 + s * 5, z * 14) + 0.005 * sin(y * 95 + z * 30) * step(0.24, 0.12, y);
        d = smin(d, l, 0.022);
      }
      return max(d, 0.05 - y);
    });
    add(SHOE, (x, y, z) => { let d = 9; for (const s of [-1, 1]) { const px = x - s * (0.106 + z * 0.12); d = min(d, smax(smin(ell(px, y, z, 0, 0.035, 0.085, 0.046, 0.045, 0.1), ell(px, y, z, 0, 0.05, -0.035, 0.038, 0.06, 0.055), 0.03), 0.004 - y, 0.006)); } return d; });
  }
  if (wear === 'tee') {
    add(MAIN, (x, y, z) => {
      let d = smin(ell(x, y, z, 0, 1.265, -0.006, 0.178, 0.21, 0.12), cone(abs(x), y, z, [0.03, 1.415, -0.02], [0.176, 1.388, -0.014], 0.056, 0.056), 0.05);
      d = smin(d, ell(x, y, z, 0, 0.99, 0, 0.165, 0.25, 0.125), 0.08);
      d = smin(d, arm(x, y, z, [0.068, 0.062, 0.05], 0, 0.72), 0.03) + folds(x, y, z, 0.009);
      d = smax(d, 0.84 - y, 0.01);
      return smax(d, -(hypot(x, y - 1.5, z * 0.8) - 0.075), 0.008);
    });
    add(SECOND, (x, y, z) => { let d = ell(x, y, z, 0, 0.88, 0, 0.15, 0.12, 0.118); for (const s of [-1, 1]) d = smin(d, cone(x, y, z, [s * 0.083, 0.86, 0], [s * 0.11, 0.08, 0], 0.09, 0.062), 0.02); return max(d + folds(x, y, z, 0.006), 0.05 - y); });
    add(SHOE, (x, y, z) => min(...[-1, 1].map((s) => max(ell(x - s * 0.115, y, z, 0, 0.04, 0.05, 0.05, 0.055, 0.135), -y))));
    add(ACCENT, (x, y, z) => { // headphones
      const band = max(abs(hypot(x, (y - 1.648) * 0.92) - 0.1) - 0.0075, abs(z + 0.005) - 0.014, 1.65 - y);
      return min(band, ell(abs(x), y, z, 0.092, 1.632, -0.004, 0.02, 0.041, 0.037));
    }, 0.7);
  }
  const femaleTorso = (x, y, z) => {
    let d = ell(x, y, z, 0, 1.235, -0.004, 0.139, 0.15, 0.092);
    d = smin(d, ell(abs(x), y, z, 0.064, 1.262, 0.052, 0.062, 0.058, 0.052), 0.035);
    d = smin(d, ell(x, y, z, 0, 1.075, 0, 0.114, 0.15, 0.084), 0.06);
    return smin(d, ell(x, y, z, hip, 0.915, -0.012, 0.158, 0.13, 0.122), 0.07);
  };
  if (wear === 'gown') {
    add(MAIN, (x, y, z) => {
      const px = x - hip, th = atan2(px, z), k = step(0.96, 0.05, y), flare = 0.13 + 0.235 * k ** 1.35;
      const w = 1 + k * (0.075 * sin(th * 9 + 1.7 * sin(th * 2) + noise(px * 3, y * 1.5, z * 3)) + 0.03 * sin(th * 23 + y * 3));
      const skirt = max((hypot(px * 0.96, z * 1.06 + 0.02 * k) - flare * w) * 0.72, y - 0.95, 0.006 - y);
      let d = smin(femaleTorso(x, y, z) - 0.006, skirt, 0.05);
      d += 0.0032 * sin((x * 0.75 + y) * 88 + z * 26 + 2 * noise(x * 6, y * 6, z * 6)) * step(0.94, 1.0, y) * step(1.18, 1.08, y);
      return smax(d, y - (1.335 - 0.055 * exp(-(x * x) / 0.0016) * (z > 0 ? 1 : 0) - (z < 0 ? 0.13 * exp(-(x * x) / 0.006) : 0)), 0.006);
    });
    add(ACCENT, (x, y, z) => { // belt and earrings
      const b = max(femaleTorso(x, y, z) - 0.0115, abs(y - 1.035) - 0.0135);
      return min(b, ell(abs(x), y, z, 0.079, 1.578, 0, 0.006, 0.02, 0.006));
    }, 0.75);
  }
  if (wear === 'saree') {
    add(SECOND, (x, y, z) => { // blouse
      let d = smin(femaleTorso(x, y, z) - 0.006, cone(abs(x), y, z, [0.05, 1.36, -0.012], [0.155, 1.378, -0.012], 0.05, 0.045), 0.03);
      d = smin(d, arm(x, y, z, [0.05, 0.046, 0.04], 0, 0.52), 0.02) + folds(x, y, z, 0.002);
      d = smax(d, 1.165 - y, 0.006);
      return smax(d, -(hypot(x * 0.9, y - 1.46, (z - (z > 0 ? 0.05 : -0.06)) * 0.7) - 0.115), 0.006);
    });
    const skirt = (x, y, z) => {
      const px = x - hip, th = atan2(px, z), k = step(0.98, 0.02, y), front = exp(-((px + 0.02) ** 2) / 0.004) * (z > 0 ? 1 : 0);
      const r = 0.126 + 0.055 * step(0.98, 0.86, y) - 0.012 * step(0.75, 0.4, y) + 0.07 * step(0.3, 0, y);
      const w = 0.004 * sin(th * 7 + y * 12) * k + front * 0.011 * sin(px * 125) + 0.004 * noise(px * 9, y * 7, z * 9);
      return max((hypot(px * 0.93, z * 1.1) - r - w - front * 0.014) * 0.75, y - 0.985, 0.008 - y);
    };
    // pallu: across the chest, over the left shoulder, falling down the back
    const drape = (x, y, z) => {
      const u = (x + 0.155) * 0.62 + (1.4 - y) * 0.78, sheet = smin(femaleTorso(x, y, z), cone(abs(x), y, z, [0.04, 1.37, -0.012], [0.15, 1.38, -0.012], 0.05, 0.048), 0.03) - 0.018 - 0.0045 * sin(((x + 0.15) * 0.78 - (1.4 - y) * 0.62) * 105);
      const cx = -0.115 + (1.4 - y) * 0.03, width = 0.062 + (1.4 - y) * 0.1;
      const zz = -0.075 - 0.07 * step(1.4, 1.2, y) - 0.05 * step(1.15, 0.9, y) + 0.012 * sin((x - cx) * 105 + y * 3);
      const fall = max(abs(z - zz) * 0.7 - 0.0125, abs(x - cx) - width, y - 1.415, 0.42 - y);
      const front = max(sheet, abs((x + 0.155) * 0.78 - (1.4 - y) * 0.62) - 0.082, z < -0.03 ? -z - 0.03 : 0, 0.97 - y, -u - 0.05);
      const top = max(cone(x, y, z, [-0.11, 1.375, -0.06], [-0.11, 1.375, 0.05], 0.069, 0.064), abs(x + 0.115) - 0.055, 1.36 - y);
      return smin(smin(front, top, 0.012), fall, 0.012);
    };
    add(MAIN, (x, y, z) => min(skirt(x, y, z), drape(x, y, z)), 0.85);
    add(ACCENT, (x, y, z) => { // zari border, hem, bangles, necklace, earrings
      const cx = -0.115 + (1.4 - y) * 0.03, width = 0.062 + (1.4 - y) * 0.1;
      const edge = max(drape(x, y, z) - 0.004, min(abs(abs(x - cx) - width + 0.01) - 0.012, abs(y - 0.45) - 0.028), z + 0.04);
      const hem = max(skirt(x, y, z) - 0.0025, y - 0.075);
      const neck = max(abs(hypot(x, (z + 0.01) * 0.95) - 0.077) - 0.004, abs(y - 1.418 + z * 0.55) - 0.005);
      let d = min(edge, hem, neck, ell(abs(x), y, z, 0.079, 1.578, 0, 0.0065, 0.018, 0.0065));
      for (const A of arms) d = min(d, max(cone(x, y, z, lerp3(A.e, A.w, 0.84), lerp3(A.e, A.w, 0.96), 0.0335, 0.0315)));
      return d;
    }, 0.72);
  }

  /* hair */
  const scalp = (x, y, z, o) => ell(x, y, z, 0, 1.667, -0.01, 0.075 + o, 0.094 + o, 0.093 + o);
  if (hair === 'short') add(HAIR, (x, y, z) => {
    let d = scalp(x, y, z, 0.013) + 0.0032 * noise(x * 120, y * 45, z * 90) + 0.004 * noise(x * 38, y * 24, z * 38);
    d = smax(d, (z - 0.052) * 0.7 + (1.708 - y) * 0.72, 0.012);
    return smax(d, 1.585 - y - max(0, z) * 0.9, 0.01);
  }, 0.7);
  if (hair === 'long') add(HAIR, (x, y, z) => {
    const s = 0.0042 * sin(x * 150 + 5 * noise(x * 9, y * 5, 2)) + 0.004 * noise(x * 52, y * 7, z * 52);
    let d = smax(scalp(x, y, z, 0.017), (z - 0.05) * 0.75 + (1.7 - y) * 0.6, 0.012);
    d = smin(d, ell(x, y, z, 0, 1.5, -0.078, 0.09, 0.21, 0.042), 0.045);
    d = smin(d, cone(abs(x), y, z, [0.077, 1.655, -0.02], [0.085, 1.45, -0.04], 0.02, 0.024), 0.03);
    return d + s;
  }, 0.75);
  if (hair === 'bun') {
    add(HAIR, (x, y, z) => {
      let d = smax(scalp(x, y, z, 0.012), (z - 0.045) * 0.75 + (1.695 - y) * 0.62, 0.012) + 0.002 * sin(atan2(x, y - 1.7) * 60);
      const a = atan2(x, y - 1.622);
      return smin(d, ell(x, y, z, 0, 1.622, -0.125, 0.056, 0.053, 0.044) + 0.0035 * sin(a * 3 + hypot(x, y - 1.622) * 190), 0.014);
    }, 0.7);
    add(ACCENT + 1, (x, y, z) => { // jasmine around the bun
      let d = 9;
      for (let i = 0; i < 19; i++) { const a = (i / 19) * 6.2832; d = min(d, ell(x, y, z, sin(a) * 0.061, 1.622 + cos(a) * 0.058, -0.107 - 0.006 * (i % 2), 0.0115, 0.0115, 0.0095)); }
      return d;
    }, 0.62);
  }
  if (pose === 'phone') { add(SHOE, (x, y, z) => box(x, y, z, 0, 1.53, 0.342, 0.079, 0.039, 0.0045, 0.004), 0.5); add(ACCENT + 2, (x, y, z) => box(x, y, z, 0, 1.53, 0.337, 0.074, 0.035, 0.0025, 0.002), 0.5); }
  if (pose === 'glass') add(ACCENT, (x, y, z) => min(max(hypot(x - 0.115, z - 0.31) - 0.026, abs(y - 1.225) - 0.06), max(hypot(x - 0.115, z - 0.31) - 0.03, abs(y - 1.165) - 0.004)), 0.7);
  return parts;
}

/* ---------- surface nets ---------- */
function mesh(parts, cell) {
  const pos = [], nrm = [], meta = [], idx = [];
  const all = (x, y, z) => { let d = 9; for (const p of parts) d = min(d, p.fn(x, y, z)); return d; };
  const B = [[-0.55, 0.6], [-0.02, 2.12], [-0.5, 0.62]];
  parts.forEach(({ id, fn, cell: k }, pi) => {
    const h = cell * k, n = B.map(([a, b]) => Math.ceil((b - a) / h) + 1), [nx, ny, nz] = n, C = 5;
    const F = new Float32Array(nx * ny * nz).fill(9), at = (i, j, l) => (l * ny + j) * nx + i;
    const X = (i) => B[0][0] + i * h, Y = (j) => B[1][0] + j * h, Z = (l) => B[2][0] + l * h;
    for (let l = 0; l < nz; l += C) for (let j = 0; j < ny; j += C) for (let i = 0; i < nx; i += C) {
      const d = fn(X(i + C / 2), Y(j + C / 2), Z(l + C / 2));
      if (abs(d) > h * C * 1.9) { const s = d < 0 ? -9 : 9; if (s < 0) for (let c = l; c < min(l + C, nz); c++) for (let b = j; b < min(j + C, ny); b++) F.fill(s, at(i, b, c), at(min(i + C, nx) - 1, b, c) + 1); continue; }
      for (let c = l; c < min(l + C, nz); c++) for (let b = j; b < min(j + C, ny); b++) for (let a = i; a < min(i + C, nx); a++) F[at(a, b, c)] = fn(X(a), Y(b), Z(c));
    }
    const V = new Int32Array(nx * ny * nz).fill(-1), start = pos.length / 3;
    for (let l = 0; l < nz - 1; l++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const v = [0, 1, 2, 3, 4, 5, 6, 7].map((q) => F[at(i + (q & 1), j + ((q >> 1) & 1), l + (q >> 2))]);
      let neg = 0; for (const q of v) if (q < 0) neg++;
      if (!neg || neg === 8) continue;
      let sx = 0, sy = 0, sz = 0, c = 0;
      for (let q = 0; q < 8; q++) for (const b of [1, 2, 4]) if (!(q & b)) {
        const a = v[q], e = v[q | b];
        if (a < 0 === e < 0) continue;
        const t = a / (a - e);
        sx += (q & 1) + (b === 1 ? t : 0); sy += ((q >> 1) & 1) + (b === 2 ? t : 0); sz += (q >> 2) + (b === 4 ? t : 0); c++;
      }
      V[at(i, j, l)] = pos.length / 3;
      pos.push(X(i) + (sx / c) * h, Y(j) + (sy / c) * h, Z(l) + (sz / c) * h);
    }
    // normals and occlusion from the field, not the triangles
    const keep = [];
    for (let v = start; v < pos.length / 3; v++) {
      const [x, y, z] = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]], e = 0.0022;
      const g = norm([fn(x + e, y, z) - fn(x - e, y, z), fn(x, y + e, z) - fn(x, y - e, z), fn(x, y, z + e) - fn(x, y, z - e)].map((q) => q || 1e-9));
      let o = 0; for (let i = 1; i <= 5; i++) { const r = 0.018 * i * i * 0.55 + 0.008; o += max(0, r - all(x + g[0] * r, y + g[1] * r, z + g[2] * r)) / r * 0.75 ** i; }
      let hid = 9; parts.forEach((p, q) => { if (q !== pi) hid = min(hid, p.fn(x, y, z)); });
      nrm.push(...g); meta.push(id, clamp(1 - o * 0.62, 0.08, 1)); keep.push(hid > -h * 0.8);
    }
    const tri = (a, b, c) => { if (keep[a - start] || keep[b - start] || keep[c - start]) idx.push(a, b, c); };
    const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; flip ? (tri(a, c, b), tri(a, d, c)) : (tri(a, b, c), tri(a, c, d)); };
    for (let l = 1; l < nz - 1; l++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const a = F[at(i, j, l)] < 0;
      if (a !== F[at(i + 1, j, l)] < 0) quad(V[at(i, j - 1, l - 1)], V[at(i, j, l - 1)], V[at(i, j, l)], V[at(i, j - 1, l)], !a);
      if (a !== F[at(i, j + 1, l)] < 0) quad(V[at(i - 1, j, l - 1)], V[at(i - 1, j, l)], V[at(i, j, l)], V[at(i, j, l - 1)], !a);
      if (a !== F[at(i, j, l + 1)] < 0) quad(V[at(i - 1, j - 1, l)], V[at(i, j - 1, l)], V[at(i, j, l)], V[at(i - 1, j, l)], !a);
    }
  });
  // drop vertices that no triangle uses
  const map = new Map(), out = { pos: [], nrm: [], meta: [], idx: [] };
  for (const v of idx) {
    if (!map.has(v)) { map.set(v, map.size); out.pos.push(...pos.slice(v * 3, v * 3 + 3)); out.nrm.push(...nrm.slice(v * 3, v * 3 + 3)); out.meta.push(meta[v * 2], meta[v * 2 + 1]); }
    out.idx.push(map.get(v));
  }
  return out;
}

const CAST = {
  suitRelax: { sex: 'm', wear: 'suit', pose: 'relax', hair: 'short', lean: 0.8 },
  suitClap: { sex: 'm', wear: 'suit', pose: 'clap', hair: 'short', lean: -0.6 },
  suitGlass: { sex: 'm', wear: 'suit', pose: 'glass', hair: 'short', lean: -1 },
  shirtCheer: { sex: 'm', wear: 'shirt', pose: 'cheer', hair: 'short', lean: 0.5 },
  shirtPhone: { sex: 'm', wear: 'shirt', pose: 'phone', hair: 'short', lean: -0.7 },
  gownRelax: { sex: 'f', wear: 'gown', pose: 'relax', hair: 'long', lean: 0.8 },
  gownFist: { sex: 'f', wear: 'gown', pose: 'fist', hair: 'long', lean: -0.6 },
  sareeClap: { sex: 'f', wear: 'saree', pose: 'clap', hair: 'bun', lean: 0.6 },
  sareePhone: { sex: 'f', wear: 'saree', pose: 'phone', hair: 'bun', lean: -0.6 },
  dj: { sex: 'm', wear: 'tee', pose: 'dj', hair: 'short' },
};
const CELLS = [0.0175, 0.039]; // near guests, far guests

function bake(name) {
  const parts = guest(CAST[name]);
  return CELLS.map((cell) => {
    const m = mesh(parts, cell), n = m.pos.length / 3;
    if (n > 65535) throw new Error(name + ' too dense');
    const p = new Int16Array(n * 4), q = new Int8Array(n * 4), u = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) { p[i * 4 + k] = Math.round(m.pos[i * 3 + k] * 8192); q[i * 4 + k] = Math.round(m.nrm[i * 3 + k] * 127); }
      u[i * 4] = m.meta[i * 2]; u[i * 4 + 1] = Math.round(m.meta[i * 2 + 1] * 255);
    }
    return { n, tris: m.idx.length / 3, pos: p, nrm: q, meta: u, idx: new Uint16Array(m.idx) };
  });
}

if (!isMainThread) parentPort.on('message', (name) => parentPort.postMessage({ name, lods: bake(name) }));
else {
  // One figure per worker, leaving cores free for whatever else the machine is doing.
  const queue = Object.keys(CAST), done = {}, size = Math.min(6, Math.max(1, availableParallelism() - 2), queue.length);
  const todo = queue.length;
  await new Promise((resolve, reject) => {
    for (let i = 0; i < size; i++) {
      const w = new Worker(new URL(import.meta.url)), next = () => (queue.length ? w.postMessage(queue.shift()) : w.terminate());
      w.on('error', reject);
      w.on('message', ({ name, lods }) => {
        done[name] = lods;
        console.log(name, lods.map((l) => `${l.n} verts ${l.tris} tris`).join(' | '));
        if (Object.keys(done).length === todo) resolve();
        next();
      });
      next();
    }
  });
  const chunks = [], info = { scale: 1 / 8192, meshes: {} };
  let off = 0;
  const push = (a) => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), o = off, pad = (4 - (b.length % 4)) % 4; chunks.push(b, Buffer.alloc(pad)); off += b.length + pad; return o; };
  for (const name of Object.keys(CAST)) info.meshes[name] = { female: CAST[name].sex === 'f', wear: CAST[name].wear, lods: done[name].map((l) => ({ n: l.n, tris: l.tris, pos: push(l.pos), nrm: push(l.nrm), meta: push(l.meta), idx: push(l.idx) })) };
  // one JSON file: some hosts will not serve a raw .bin to public visitors
  writeFileSync(OUT + 'people.json', JSON.stringify({ ...info, data: Buffer.concat(chunks).toString('base64') }));
  console.log((off / 1e6).toFixed(2), 'MB');
}