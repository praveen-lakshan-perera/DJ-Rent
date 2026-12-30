// Modelling kit: shared materials, procedural textures and an instancing collector.
// Every repeated part (truss tube, screw plate, petal, chair) becomes one draw call.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const V = (x, y, z) => new THREE.Vector3(x, y, z);
export function rng(seed) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}
export function xf(p, s = 1, r = [0, 0, 0]) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...r));
  return new THREE.Matrix4().compose(V(...p), q, typeof s === 'number' ? V(s, s, s) : V(...s));
}

/* ---------- procedural textures ---------- */
const texCache = {};
/** Normal map read from a texture's own brightness, so weave, veins and pile catch the light. */
export function normalOf(t, k = 2) {
  if (t.userData.normal) return t.userData.normal;
  const s = t.image, w = s.width, h = s.height, src = s.getContext('2d').getImageData(0, 0, w, h).data, c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d'), out = g.createImageData(w, h), L = (x, y) => { const i = (((y + h) % h) * w + ((x + w) % w)) * 4; return (src[i] * 0.3 + src[i + 1] * 0.59 + src[i + 2] * 0.11) / 255; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = (L(x - 1, y) - L(x + 1, y)) * k, b = (L(x, y + 1) - L(x, y - 1)) * k, l = Math.hypot(a, b, 1), i = (y * w + x) * 4; out.data[i] = (a / l) * 127 + 128; out.data[i + 1] = (b / l) * 127 + 128; out.data[i + 2] = 127 / l + 128; out.data[i + 3] = 255; }
  g.putImageData(out, 0, 0);
  const n = new THREE.CanvasTexture(c);
  n.wrapS = n.wrapT = THREE.RepeatWrapping; n.repeat.copy(t.repeat); n.anisotropy = 8;
  return (t.userData.normal = n);
}
let level = 1;
export const setLevel = (n) => (level = n); // 1 = Plan 2 materials, 2 = Plan 3 materials
function tex(name, w, h, draw, { repeat = [1, 1], srgb = true } = {}) {
  if (texCache[name]) return texCache[name];
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h, rng(name.length * 977 + 13));
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return (texCache[name] = t);
}
function speckle(g, w, h, r, n, dark, light, a = 0.1) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = r() < 0.5 ? dark : light;
    g.globalAlpha = r() * a;
    const s = 1 + r() * 3;
    g.fillRect(r() * w, r() * h, s, s);
  }
  g.globalAlpha = 1;
}
export const T = {
  damask: () =>
    tex('damask', 512, 512, (g, w, h, r) => {
      g.fillStyle = '#c4b299'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < w; i += 2) { g.fillStyle = i % 4 ? 'rgba(255,250,235,.05)' : 'rgba(60,40,20,.05)'; g.fillRect(i, 0, 1, h); }
      const motif = (cx, cy, s) => {
        g.save(); g.translate(cx, cy); g.scale(s, s); g.fillStyle = '#dccdb2'; g.strokeStyle = '#a88f68'; g.lineWidth = 2;
        for (const m of [-1, 1]) for (const [x, y, a, b, q] of [[30, -40, 14, 40, 0.5], [52, 6, 12, 36, 1.1], [34, 46, 11, 30, 2.1], [16, 84, 8, 24, 2.7]]) { g.beginPath(); g.ellipse(m * x, y, a, b, m * q, 0, 7); g.fill(); g.stroke(); }
        g.beginPath(); g.ellipse(0, -10, 17, 62, 0, 0, 7); g.fill(); g.stroke(); g.beginPath(); g.arc(0, -92, 13, 0, 7); g.fill(); g.stroke(); g.restore();
      };
      for (const [x, y] of [[128, 128], [384, 384], [128, 640], [384, -128], [-128, 384], [640, 128]]) motif(x, y, 1.05);
      speckle(g, w, h, r, 9000, '#000', '#fff', 0.06);
    }, { repeat: [22, 6.5] }),
  velvet: () =>
    tex('velvet', 256, 256, (g, w, h, r) => { g.fillStyle = '#999'; g.fillRect(0, 0, w, h); speckle(g, w, h, r, 26000, '#444', '#fff', 0.35); }, { repeat: [60, 24], srgb: false }),
  marble: (dark) =>
    tex(dark ? 'marble-dark' : 'marble', 1024, 1024, (g, w, h, r) => {
      g.fillStyle = dark ? '#141214' : '#ece5da';
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 46; i++) {
        g.strokeStyle = dark ? (i % 4 ? '#6d6660' : '#a98d57') : i % 4 ? '#a99f95' : '#c5a874';
        g.globalAlpha = 0.05 + r() * 0.24;
        g.lineWidth = 0.5 + r() * r() * 7;
        g.beginPath();
        let x = r() * w, y = r() * h, a = 0.6 + r() * 0.7;
        g.moveTo(x, y);
        for (let k = 0; k < 26; k++) {
          a += (r() - 0.5) * 0.9;
          x += Math.cos(a) * 38;
          y += Math.sin(a) * 38;
          g.lineTo(x, y);
        }
        g.stroke();
      }
      g.globalAlpha = 1;
      speckle(g, w, h, r, 9000, '#000', '#fff', 0.06);
    }),
  carpet: () =>
    tex('carpet', 512, 512, (g, w, h, r) => {
      g.fillStyle = '#3d1420';
      g.fillRect(0, 0, w, h);
      g.lineWidth = 7;
      for (let y = 0; y <= 2; y++)
        for (let x = 0; x <= 2; x++) {
          const cx = x * 256, cy = y * 256;
          g.strokeStyle = '#8a6a3c';
          for (let k = 0; k < 8; k++) {
            const a = (k * Math.PI) / 4;
            g.beginPath();
            g.ellipse(cx + Math.cos(a) * 58, cy + Math.sin(a) * 58, 52, 19, a, 0, 7);
            g.stroke();
          }
          g.strokeStyle = '#5d2432';
          g.beginPath();
          g.arc(cx, cy, 124, 0, 7);
          g.stroke();
        }
      speckle(g, w, h, r, 30000, '#000', '#b98', 0.28);
    }, { repeat: [10, 13] }),
  concrete: () =>
    tex('concrete', 1024, 1024, (g, w, h, r) => {
      g.fillStyle = '#57544f';
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 90; i++) {
        const x = r() * w, y = r() * h, s = 40 + r() * 190;
        const gr = g.createRadialGradient(x, y, 0, x, y, s);
        gr.addColorStop(0, r() < 0.5 ? 'rgba(20,20,20,.14)' : 'rgba(180,175,165,.09)');
        gr.addColorStop(1, 'transparent');
        g.fillStyle = gr;
        g.fillRect(0, 0, w, h);
      }
      speckle(g, w, h, r, 22000, '#000', '#fff', 0.13);
      g.strokeStyle = 'rgba(0,0,0,.5)';
      g.lineWidth = 3;
      g.strokeRect(0, 0, w, h);
    }, { repeat: [7, 9] }),
  grass: () =>
    tex('grass', 512, 512, (g, w, h, r) => {
      g.fillStyle = '#31491c';
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 16000; i++) {
        g.strokeStyle = ['#23380f', '#4d6b28', '#6a8439', '#39551f'][(r() * 4) | 0];
        g.globalAlpha = 0.5;
        const x = r() * w, y = r() * h;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + (r() - 0.5) * 7, y - 4 - r() * 8);
        g.stroke();
      }
      g.globalAlpha = 1;
    }, { repeat: [70, 70] }),
  wood: () =>
    tex('wood', 512, 512, (g, w, h, r) => {
      for (let p = 0; p < 4; p++) {
        g.fillStyle = ['#6a4527', '#5c3a20', '#75502f', '#623f24'][p];
        g.fillRect(p * 128, 0, 128, h);
        for (let i = 0; i < 40; i++) {
          g.strokeStyle = 'rgba(25,12,5,.25)';
          g.beginPath();
          const x = p * 128 + r() * 128;
          g.moveTo(x, 0);
          g.bezierCurveTo(x + r() * 9, h / 3, x - r() * 9, h / 1.5, x, h);
          g.stroke();
        }
        g.fillStyle = '#1c0f07';
        g.fillRect(p * 128, 0, 2, h);
      }
    }, { repeat: [6, 5] }),
  grille: () =>
    tex('grille', 128, 128, (g, w, h) => {
      g.fillStyle = '#26262a';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#020203';
      for (let y = 0; y < 8; y++)
        for (let x = 0; x < 8; x++) {
          g.beginPath();
          g.arc(x * 16 + (y % 2 ? 8 : 0) + 4, y * 16 + 8, 5.6, 0, 7);
          g.fill();
        }
    }, { repeat: [7, 3] }),
  // Fine grain used as roughness variation so metal and lacquer do not look like plastic.
  rough: () =>
    tex('rough', 512, 512, (g, w, h, r) => {
      g.fillStyle = '#b5b5b5';
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 1500; i++) {
        g.fillStyle = r() < 0.5 ? '#fff' : '#555';
        g.globalAlpha = r() * 0.12;
        g.fillRect(r() * w, r() * h, 20 + r() * 90, 1);
      }
      g.globalAlpha = 1;
      speckle(g, w, h, r, 9000, '#333', '#fff', 0.2);
    }, { repeat: [2, 2], srgb: false }),
  waves: () =>
    tex('waves', 256, 256, (g, w, h) => {
      const img = g.createImageData(w, h);
      const H = (x, y) => {
        const u = (x / w) * 6.2832, v = (y / h) * 6.2832;
        return Math.sin(3 * u + 2 * v) + 0.7 * Math.sin(-2 * u + 5 * v + 1) + 0.5 * Math.sin(7 * u + 3 * v + 2) + 0.35 * Math.sin(4 * u - 9 * v);
      };
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const n = V(H(x - 1, y) - H(x + 1, y), H(x, y - 1) - H(x, y + 1), 0.9).normalize();
          img.data.set([n.x * 127 + 128, n.y * 127 + 128, n.z * 127 + 128, 255], (y * w + x) * 4);
        }
      g.putImageData(img, 0, 0);
    }, { repeat: [60, 60], srgb: false }),
};

/* ---------- materials ---------- */
const matCache = {};
const make = (key, fn) => (matCache[key] ??= fn());
const std = (o) => new THREE.MeshStandardMaterial(o);
export function material(name, hi) {
  return make(name + hi + level, () => {
    if (level === 2) switch (name) {
      case 'alu': return new THREE.MeshStandardMaterial({ color: '#b9bdc4', metalness: 1, roughness: 0.5, roughnessMap: T.rough() });
      case 'wall': return std({ map: T.damask(), normalMap: normalOf(T.damask(), 1.6), roughness: 0.62, color: '#cfcbc6' });
      case 'drape': return new THREE.MeshPhysicalMaterial({ color: '#3a0a16', roughness: 0.85, side: THREE.DoubleSide, sheen: 1, sheenRoughness: 0.35, sheenColor: new THREE.Color('#c2405a'), normalMap: normalOf(T.velvet(), 1.2) });
      case 'drapeBlack': return new THREE.MeshPhysicalMaterial({ color: '#08080a', roughness: 0.95, side: THREE.DoubleSide, sheen: 0.6, sheenRoughness: 0.5, sheenColor: new THREE.Color('#3a3c48'), normalMap: normalOf(T.velvet(), 1.2) });
      case 'crystal': return new THREE.MeshPhysicalMaterial({ color: '#fff8ec', metalness: 0.35, roughness: 0.02, iridescence: 0.7, iridescenceIOR: 1.6, emissive: '#ffcf8a', emissiveIntensity: 0.22 });
      case 'black': return std({ color: '#0d0d0f', metalness: 0.25, roughness: 0.62, roughnessMap: T.rough(), normalMap: normalOf(T.rough(), 0.5) });
      case 'petal': return new THREE.MeshPhysicalMaterial({ color: '#fff', roughness: 0.6, side: THREE.DoubleSide, sheen: 0.7, sheenRoughness: 0.5, sheenColor: new THREE.Color('#ffe9e2') });
    }
    const R = hi ? { roughnessMap: T.rough() } : {};
    switch (name) {
      case 'alu': return std({ color: '#c6c9ce', metalness: hi ? 1 : 0.5, roughness: 0.42, ...R });
      case 'steel': return std({ color: '#6f737a', metalness: hi ? 1 : 0.4, roughness: 0.5, ...R });
      case 'black': return std({ color: '#131315', metalness: 0.15, roughness: 0.75, ...R });
      case 'lacquer': return hi
        ? new THREE.MeshPhysicalMaterial({ color: '#0a0a0b', roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.08 })
        : std({ color: '#111113', roughness: 0.4 });
      case 'gold': return std({ color: '#d0a558', metalness: hi ? 1 : 0.5, roughness: 0.3, ...R });
      case 'white': return std({ color: '#f3ede3', roughness: 0.75 });
      case 'wall': return std({ color: '#d9ccb8', roughness: 0.85 });
      case 'panel': return std({ color: '#e7dccb', roughness: 0.7 });
      case 'grille': return std({ map: hi ? T.grille() : null, color: hi ? '#fff' : '#1d1d20', roughness: 0.6, metalness: 0.3 });
      case 'cloth': return std({ color: '#fff', roughness: 0.92 });
      case 'skin': return std({ color: '#fff', roughness: 0.6 });
      case 'hair': return std({ color: '#120d0a', roughness: 0.55 });
      case 'petal': return std({ color: '#fff', roughness: 0.7, side: THREE.DoubleSide });
      case 'leaf': return std({ color: '#2f5a26', roughness: 0.65, side: THREE.DoubleSide });
      case 'drape': return std({ color: '#2a0d15', roughness: 0.95, side: THREE.DoubleSide });
      case 'drapeBlack': return std({ color: '#0c0b0d', roughness: 1, side: THREE.DoubleSide });
      case 'trunk': return std({ color: '#6d5a45', roughness: 0.95 });
      case 'crystal': return std({ color: '#fff6e4', metalness: 0.6, roughness: 0.06, emissive: '#ffcf8a', emissiveIntensity: 0.28 });
      case 'glass': return new THREE.MeshPhysicalMaterial({ color: '#fff', roughness: 0.05, transparent: true, opacity: 0.22, depthWrite: false });
      case 'glow': return new THREE.MeshBasicMaterial({ color: '#fff' });
    }
    throw new Error('Unknown material ' + name);
  });
}

/* ---------- geometry library ---------- */
const geoCache = {};
export const geo = (key, fn) => {
  if (!geoCache[key]) {
    geoCache[key] = fn();
    geoCache[key].userData.shared = true;
  }
  return geoCache[key];
};
export const G = {
  box: () => geo('box', () => new THREE.BoxGeometry(1, 1, 1)),
  rbox: () => geo('rbox', () => new RoundedBoxGeometry(1, 1, 1, 3, 0.045)),
  tube: () => geo('tube', () => new THREE.CylinderGeometry(1, 1, 1, 10, 1)),
  wire: () => geo('wire', () => new THREE.CylinderGeometry(1, 1, 1, 5, 1, true)),
  cyl: () => geo('cyl', () => new THREE.CylinderGeometry(1, 1, 1, 28)),
  ball: () => geo('ball', () => new THREE.SphereGeometry(1, 16, 12)),
  dot: () => geo('dot', () => new THREE.IcosahedronGeometry(1, 1)),
  gem: () => geo('gem', () => new THREE.OctahedronGeometry(1).scale(0.55, 1, 0.55)),
  ring: () => geo('ring', () => new THREE.TorusGeometry(1, 0.022, 8, 60).rotateX(Math.PI / 2)),
  plane: () => geo('plane', () => new THREE.PlaneGeometry(1, 1)),
  // Line array cabinet: 716 x 305 x 519 mm, tapered toward the back.
  array: () => geo('array', () => {
    const g = new THREE.BoxGeometry(0.716, 0.3, 0.519), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getZ(i) < 0) { p.setY(i, p.getY(i) * 0.72); p.setX(i, p.getX(i) * 0.86); }
    g.computeVertexNormals();
    return g;
  }),
  rose: () => geo('rose', () => {
    const parts = [];
    for (let i = 0; i < 9; i++) {
      const k = i / 9, g = new THREE.SphereGeometry(0.36 + k * 0.62, 4, 3, 0, 1.9, 0.75, 1.15);
      g.rotateY(i * 2.4);
      g.translate(0, -k * 0.22, 0);
      parts.push(g);
    }
    return mergeGeometries(parts);
  }),
  frond: () => geo('frond', () => {
    const v = [], P = (t) => V(0, 0.75 * t - 1.75 * t * t, 3.3 * t);
    for (let i = 1; i < 34; i++) {
      const t = i / 34, a = P(t), b = P(t + 0.022), l = 0.85 * Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.14));
      for (const s of [-1, 1]) v.push(a.x, a.y, a.z, b.x, b.y, b.z, s * l, a.y - l * 0.42, a.z + l * 0.5);
    }
    for (let i = 0; i < 12; i++) {
      const a = P(i / 12), b = P((i + 1) / 12), w = 0.035;
      v.push(a.x - w, a.y, a.z, a.x + w, a.y, a.z, b.x, b.y, b.z);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.computeVertexNormals();
    return g;
  }),
  tablecloth: () => geo('tablecloth', () => {
    const g = new THREE.CylinderGeometry(0.9, 0.98, 0.76, 96, 6, true).translate(0, 0.38, 0), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), a = Math.atan2(z, x), k = 1 + (1 - p.getY(i) / 0.76) * 0.07 * Math.sin(a * 18);
      p.setX(i, x * k);
      p.setZ(i, z * k);
    }
    const top = new THREE.CircleGeometry(0.9, 48).rotateX(-Math.PI / 2).translate(0, 0.76, 0);
    g.computeVertexNormals();
    return mergeGeometries([g, top]);
  }),
  chair: () => geo('chair', () => {
    const b = (x, y, z, w, h, d) => new THREE.BoxGeometry(w, h, d).translate(x, y, z), p = [b(0, 0.45, 0, 0.4, 0.045, 0.4)];
    for (const x of [-0.18, 0.18]) p.push(b(x, 0.46, -0.18, 0.026, 0.92, 0.026), b(x, 0.22, 0.18, 0.026, 0.45, 0.026), b(x, 0.18, 0, 0.018, 0.018, 0.36));
    for (const x of [-0.09, 0, 0.09]) p.push(b(x, 0.68, -0.18, 0.016, 0.4, 0.016));
    p.push(b(0, 0.9, -0.18, 0.4, 0.04, 0.03), b(0, 0.6, -0.18, 0.36, 0.02, 0.02), b(0, 0.2, 0.18, 0.36, 0.018, 0.018));
    return mergeGeometries(p);
  }),
};

/** Pleated curtain hanging from y=h to the floor. */
export function drapeGeometry(w, h, pleat = 0.34, depth = 0.11) {
  const g = new THREE.PlaneGeometry(w, h, Math.ceil(w / 0.05), 8).translate(0, h / 2, 0), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i) / h;
    p.setZ(i, Math.sin((x / pleat) * 6.283 + Math.sin(x * 1.7) * 0.8) * depth * (1.15 - y * 0.5) + Math.sin(x * 0.9) * 0.05);
  }
  g.computeVertexNormals();
  return g;
}

/* ---------- people ---------- */
function limb(a, b, r1, r2) {
  const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r2, r1, d.length(), 7, 1, true);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize()));
  g.translate(...a.clone().add(b).multiplyScalar(0.5).toArray());
  return [g, new THREE.SphereGeometry(r2, 6, 4).translate(b.x, b.y, b.z), new THREE.SphereGeometry(r1, 6, 4).translate(a.x, a.y, a.z)];
}
/** A 1.72 m guest facing +z, split into cloth / skin / hair so each takes its own colour. */
export function person(pose) {
  const make = (part) => {
    const cloth = [], skin = [], hair = [], gown = pose === 'gown' || pose === 'phone';
    const lathe = (pts, sz = 0.62) => new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(...p)), 18).scale(1, 1, sz);
    if (gown) cloth.push(lathe([[0.31, 0.02], [0.27, 0.35], [0.2, 0.75], [0.17, 0.92], [0.125, 1.08], [0.15, 1.24], [0.15, 1.36], [0.05, 1.42]], 0.8));
    else {
      cloth.push(lathe([[0.17, 0.82], [0.175, 0.95], [0.155, 1.08], [0.18, 1.24], [0.2, 1.36], [0.17, 1.44], [0.06, 1.49]]));
      for (const s of [-1, 1]) {
        cloth.push(...limb(V(s * 0.09, 0.9, 0), V(s * 0.1, 0.48, 0.02), 0.09, 0.066), ...limb(V(s * 0.1, 0.48, 0.02), V(s * 0.11, 0.08, 0), 0.066, 0.05));
        hair.push(new THREE.BoxGeometry(0.09, 0.07, 0.26).translate(s * 0.115, 0.035, 0.05));
      }
    }
    const arm = (s, elbow, hand) => {
      const sh = V(s * (gown ? 0.165 : 0.21), gown ? 1.34 : 1.39, 0);
      (gown ? skin : cloth).push(...limb(sh, elbow, 0.052, 0.042), ...limb(elbow, hand, 0.042, 0.032));
      skin.push(new THREE.SphereGeometry(0.045, 8, 6).scale(0.8, 1.2, 0.6).translate(hand.x, hand.y, hand.z));
    };
    if (pose === 'cheer') { arm(-1, V(-0.36, 1.6, 0.06), V(-0.3, 1.9, 0.1)); arm(1, V(0.35, 1.58, 0.1), V(0.24, 1.88, 0.2)); }
    else if (pose === 'phone') { arm(-1, V(-0.25, 1.1, 0.06), V(-0.18, 0.92, 0.2)); arm(1, V(0.3, 1.38, 0.24), V(0.17, 1.72, 0.34)); }
    else if (pose === 'dj') { arm(-1, V(-0.31, 1.14, 0.08), V(-0.3, 1.08, 0.42)); arm(1, V(0.32, 1.15, 0.08), V(0.22, 1.1, 0.42)); }
    else { arm(-1, V(-0.27, 1.12, 0), V(-0.24, 0.86, 0.09)); arm(1, V(0.27, 1.12, 0), V(0.22, 0.88, 0.12)); }
    skin.push(new THREE.CylinderGeometry(0.046, 0.055, 0.12, 10).translate(0, 1.49, 0), new THREE.SphereGeometry(0.1, 16, 12).scale(0.86, 1.18, 0.98).translate(0, 1.63, 0.012));
    hair.push(new THREE.SphereGeometry(0.108, 16, 12, 0, 6.3, 0, 1.75).rotateX(-0.45).scale(0.92, 1.12, 1.02).translate(0, 1.655, -0.008));
    // face: nose and ears in skin, brows, eyes and mouth in the dark part
    skin.push(new THREE.SphereGeometry(0.016, 6, 5).scale(0.8, 1.5, 1).translate(0, 1.622, 0.112));
    for (const s of [-1, 1]) {
      skin.push(new THREE.SphereGeometry(0.02, 6, 5).scale(0.5, 1.3, 0.8).translate(s * 0.087, 1.625, 0));
      hair.push(new THREE.SphereGeometry(0.0105, 6, 4).scale(1.35, 0.7, 0.6).translate(s * 0.034, 1.643, 0.102), new THREE.BoxGeometry(0.032, 0.006, 0.008).rotateZ(-s * 0.12).translate(s * 0.036, 1.664, 0.102));
    }
    hair.push(new THREE.BoxGeometry(0.036, 0.006, 0.006).translate(0, 1.581, 0.097));
    if (gown) hair.push(new THREE.SphereGeometry(0.075, 10, 8).scale(1.1, 1.5, 0.7).translate(0, 1.55, -0.085));
    return mergeGeometries({ cloth, skin, hair }[part].map((g) => (g.index ? g.toNonIndexed() : g)));
  };
  return Object.fromEntries(['cloth', 'skin', 'hair'].map((p) => [p, geo(pose + p, () => make(p))]));
}

/* ---------- instancing collector ---------- */
export class Kit {
  constructor(group, hi) {
    this.group = group;
    this.hi = hi;
    this.sets = new Map();
    this.base = new THREE.Matrix4();
  }
  at(matrix, fn) {
    const keep = this.base;
    this.base = keep.clone().multiply(matrix);
    fn();
    this.base = keep;
  }
  add(g, mat, matrix, color, detail = false) {
    const m = typeof mat === 'string' ? material(mat, this.hi) : mat, key = g.uuid + m.uuid + detail;
    if (!this.sets.has(key)) this.sets.set(key, { g, m, list: [], colors: [], detail });
    const s = this.sets.get(key);
    s.list.push(this.base.clone().multiply(matrix));
    s.colors.push(color ? (color.isColor ? color : new THREE.Color(color)) : null);
  }
  box(mat, p, s, r, color, detail) { this.add(G.box(), mat, xf(p, s, r), color, detail); }
  rbox(mat, p, s, r, color) { this.add(this.hi ? G.rbox() : G.box(), mat, xf(p, s, r), color); }
  cyl(mat, p, r, h, rot, color) { this.add(G.cyl(), mat, xf(p, [r, h, r], rot), color); }
  tube(mat, a, b, r, detail) {
    const d = b.clone().sub(a), l = d.length(), q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.divideScalar(l));
    this.add(detail ? G.wire() : G.tube(), mat, new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, V(r, l, r)), null, detail);
  }
  /** F34 box truss: 290 mm outside, 50 mm chords, 20 mm bracing. */
  truss(a, b) {
    const d = b.clone().sub(a), len = d.length(), z = d.clone().normalize();
    const x = Math.abs(z.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0).cross(z).normalize(), y = z.clone().cross(x), h = 0.12;
    const at = (i, t) => a.clone().addScaledVector(z, t).addScaledVector(x, [-h, h, h, -h][i]).addScaledVector(y, [-h, -h, h, h][i]);
    for (let i = 0; i < 4; i++) this.tube('alu', at(i, 0), at(i, len), 0.025);
    const n = Math.max(1, Math.round(len / (this.hi ? 0.36 : 1))), s = len / n;
    for (let k = 0; k < n; k++)
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        this.tube('alu', at((k + i) % 2 ? i : j, k * s), at((k + i) % 2 ? j : i, (k + 1) * s), 0.01, true);
        if (this.hi && k % 7 === 0) {
          this.tube('alu', at(i, k * s), at(j, k * s), 0.01, true);
          this.tube('steel', at(i, k * s - 0.05), at(i, k * s + 0.05), 0.031, true);
        }
      }
  }
  flush() {
    for (const { g, m, list, colors, detail } of this.sets.values()) {
      const im = new THREE.InstancedMesh(g, m, list.length);
      list.forEach((x, i) => im.setMatrixAt(i, x));
      if (colors.some(Boolean)) colors.forEach((c, i) => im.setColorAt(i, c || new THREE.Color('#fff')));
      im.castShadow = this.hi && !detail && !m.transparent && m.type !== 'MeshBasicMaterial';
      im.receiveShadow = this.hi;
      if (detail) im.layers.set(1); // fine detail is skipped by the floor reflections
      im.computeBoundingSphere();
      this.group.add(im);
    }
    this.sets.clear();
  }
}

export function disposeGroup(group) {
  group.traverse((o) => {
    if (o.isInstancedMesh) o.dispose();
    if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
    if (o.userData.ownMaterial) o.material.dispose();
    if (o.isReflector) o.dispose();
  });
  group.removeFromParent();
}
