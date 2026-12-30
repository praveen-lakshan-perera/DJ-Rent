// Venue sets. Tier 2 uses the single studio; Tier 3 adds ballroom, hall and coastal lawn.
import * as THREE from 'three';
import { V, xf, rng, T, G, drapeGeometry, material, normalOf } from './kit.js';

const mesh = (g, m, p, r = [0, 0, 0]) => {
  const o = new THREE.Mesh(g, m);
  o.position.set(...p);
  o.rotation.set(...r);
  o.receiveShadow = true;
  return o;
};
const own = (o) => ((o.userData.ownMaterial = true), o);
const glowColor = (hex, k) => new THREE.Color(hex).multiplyScalar(k);

export function flowers(kit, p, r, n, seed, tint = ['#fff4e8', '#f4d5cf', '#e9b7b0', '#a5203a']) {
  const R = rng(seed), grow = 1 / Math.sqrt(Math.min(1, kit.density));
  n = Math.round(n * kit.density);
  for (let i = 0; i < n; i++) {
    const a = R() * 6.283, u = R(), e = Math.acos(1 - u * 1.25), s = (0.055 + R() * 0.05) * grow;
    const q = [p[0] + Math.sin(e) * Math.cos(a) * r[0], p[1] + Math.cos(e) * r[1], p[2] + Math.sin(e) * Math.sin(a) * r[2]];
    kit.add(G.rose(), 'petal', xf(q, s, [Math.sin(a) * e * 0.8, R() * 6, -Math.cos(a) * e * 0.8]), tint[(R() * tint.length) | 0]);
    if (i % 2) kit.add(G.gem(), 'leaf', xf([q[0] * 1 + (R() - 0.5) * 0.12, q[1] - 0.04, q[2] + (R() - 0.5) * 0.12], [0.07, 0.17, 0.02], [R() * 3, R() * 6, R() * 3]), null, true);
  }
}

function tables(kit, spots) {
  spots.forEach(([x, z], k) => kit.at(xf([x, 0, z]), () => {
    kit.add(G.tablecloth(), 'white', xf([0, 0, 0]));
    kit.cyl('gold', [0, 0.775, 0], 0.13, 0.03);
    kit.cyl('gold', [0, 1.02, 0], 0.022, 0.5);
    flowers(kit, [0, 1.25, 0], [0.3, 0.24, 0.3], 42, 90 + k * 7);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 6.283, c = Math.cos(a), s = Math.sin(a);
      kit.add(G.chair(), 'gold', xf([c * 1.32, 0, s * 1.32], 1, [0, -a - Math.PI / 2, 0]));
      kit.box('white', [c * 1.3, 0.485, s * 1.3], [0.37, 0.05, 0.37], [0, -a, 0]);
      kit.add(G.cyl(), 'white', xf([c * 0.66, 0.768, s * 0.66], [0.135, 0.012, 0.135]), null, true);
      kit.add(G.cyl(), 'gold', xf([c * 0.66, 0.764, s * 0.66], [0.155, 0.008, 0.155]), null, true);
      kit.add(G.cyl(), 'glass', xf([Math.cos(a + 0.3) * 0.58, 0.86, Math.sin(a + 0.3) * 0.58], [0.032, 0.11, 0.032]), null, true);
      if (i % 2) {
        kit.add(G.cyl(), 'white', xf([c * 0.32, 0.81, s * 0.32], [0.025, 0.08, 0.025]), null, true);
        kit.add(G.dot(), 'glow', xf([c * 0.32, 0.875, s * 0.32], [0.012, 0.026, 0.012]), glowColor('#ffb35c', 5), true);
      }
    }
  }));
}

function chandelier(kit, x, y, z, s) {
  kit.at(xf([x, y, z], s), () => {
    kit.tube('gold', V(0, 0, 0), V(0, 2, 0), 0.025);
    kit.add(G.ball(), 'gold', xf([0, 0.1, 0], 0.13));
    [[1.35, 0, 54], [0.98, 0.42, 40], [0.58, 0.82, 26]].forEach(([r, h, n]) => {
      kit.add(G.ring(), 'gold', xf([0, h, 0], [r, r, r]));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.283, c = Math.cos(a) * r, d = Math.sin(a) * r;
        for (let k = 0; k < 3; k++) kit.add(G.gem(), 'crystal', xf([c, h - 0.1 - k * 0.12, d], [0.045, 0.062, 0.045], [0, a + k, 0]), null, true);
        kit.add(G.gem(), 'crystal', xf([c * (0.8 - (i % 3) * 0.2), h - 0.42 - (i % 3) * 0.1, d * (0.8 - (i % 3) * 0.2)], [0.04, 0.075, 0.04]), null, true);
        if (i % 4 === 0) {
          kit.add(G.cyl(), 'white', xf([c, h + 0.07, d], [0.016, 0.12, 0.016]), null, true);
          kit.add(G.dot(), 'glow', xf([c, h + 0.165, d], [0.024, 0.045, 0.024]), glowColor('#ffc27a', 7));
          kit.tube('gold', V(0, 0.1, 0), V(c, h, d), 0.009, true);
        }
      }
    });
    kit.add(G.gem(), 'crystal', xf([0, -0.55, 0], [0.13, 0.22, 0.13]));
  });
}

function ballroom(kit, group, ceiling, st) {
  const W = 26, H = 9.8, z0 = -9.5, z1 = 25, D = z1 - z0, zc = (z0 + z1) / 2, wall = material('wall', true);
  const carpet = new THREE.MeshStandardMaterial({ map: T.carpet(), normalMap: normalOf(T.carpet(), 1.4), roughness: 1 });
  group.add(own(mesh(new THREE.PlaneGeometry(W, D), carpet, [0, 0, zc], [-Math.PI / 2, 0, 0])));
  group.add(mesh(new THREE.PlaneGeometry(D, H), wall, [-W / 2, H / 2, zc], [0, Math.PI / 2, 0]), mesh(new THREE.PlaneGeometry(D, H), wall, [W / 2, H / 2, zc], [0, -Math.PI / 2, 0]));
  group.add(mesh(new THREE.PlaneGeometry(W, H), wall, [0, H / 2, z1], [0, Math.PI, 0]), mesh(new THREE.PlaneGeometry(W, H), wall, [0, H / 2, z0]));
  const drape = mesh(drapeGeometry(W, H - 0.6), material('drape', true), [0, 0, z0 + 0.35]);
  group.add(drape);
  const n = 8, step = D / n;
  for (const s of [-1, 1]) {
    const x = s * (W / 2 - 0.1);
    kit.box('panel', [x, 0.55, zc], [0.14, 1.1, D]);
    kit.box('gold', [x - s * 0.05, 1.12, zc], [0.12, 0.05, D]);
    kit.box('panel', [x, 0.12, zc], [0.2, 0.24, D]);
    kit.box('panel', [x, H - 0.5, zc], [0.5, 0.35, D]);
    kit.box('panel', [x - s * 0.1, H - 0.22, zc], [0.8, 0.28, D]);
    kit.box('gold', [x - s * 0.18, H - 0.7, zc], [0.12, 0.05, D]);
    for (let i = 0; i <= n; i++) {
      const z = z0 + i * step;
      kit.rbox('panel', [x - s * 0.1, H / 2, z], [0.3, H, 0.7]);
      for (const k of [-0.2, 0, 0.2]) kit.box('wall', [x - s * 0.255, H / 2, z + k], [0.03, H - 2.8, 0.07], undefined, undefined, true);
      kit.rbox('gold', [x - s * 0.14, H - 0.95, z], [0.44, 0.24, 0.86]);
      kit.rbox('panel', [x - s * 0.14, 0.32, z], [0.44, 0.64, 0.86]);
      if (i === n) continue;
      const m = z + step / 2, a = step - 1.5;
      for (const y of [1.6, H - 1.5]) kit.box('gold', [x - s * 0.01, y, m], [0.05, 0.05, a]);
      for (const k of [-1, 1]) kit.box('gold', [x - s * 0.01, (H + 0.1) / 2, m + (k * a) / 2], [0.05, H - 3.1, 0.05]);
      // wall sconce
      kit.box('gold', [x - s * 0.08, 3.3, m], [0.05, 0.5, 0.12]);
      for (const k of [-0.18, 0.18]) {
        kit.tube('gold', V(x - s * 0.08, 3.2, m), V(x - s * 0.26, 3.3, m + k), 0.014);
        kit.cyl('white', [x - s * 0.26, 3.4, m + k], 0.022, 0.18);
        kit.add(G.dot(), 'glow', xf([x - s * 0.26, 3.54, m + k], [0.035, 0.06, 0.035]), glowColor('#ffbd74', 5));
      }
    }
  }
  // coffered ceiling with warm cove light
  const ck = kit.ceil, cx = 6, cz = 8;
  ceiling.add(mesh(new THREE.PlaneGeometry(W, D), material('panel', true), [0, H, zc], [Math.PI / 2, 0, 0]));
  for (let i = 0; i <= cx; i++) ck.box('panel', [-W / 2 + (i * W) / cx, H - 0.16, zc], [0.5, 0.34, D]);
  for (let j = 0; j <= cz; j++) ck.box('panel', [0, H - 0.17, z0 + (j * D) / cz], [W, 0.34, 0.5]);
  for (let i = 0; i < cx; i++) for (let j = 0; j < cz; j++) {
    const x = -W / 2 + ((i + 0.5) * W) / cx, z = z0 + ((j + 0.5) * D) / cz, a = W / cx - 0.7, b = D / cz - 0.7;
    for (const s of [-1, 1]) {
      ck.box('glow', [x + (s * a) / 2, H - 0.05, z], [0.05, 0.03, b], undefined, glowColor('#ffb566', st.night ? 0.55 : 1.9), true);
      ck.box('glow', [x, H - 0.05, z + (s * b) / 2], [a, 0.03, 0.05], undefined, glowColor('#ffb566', st.night ? 0.55 : 1.9), true);
      ck.box('gold', [x + (s * a) / 2, H - 0.33, z], [0.05, 0.03, b + 0.1], undefined, undefined, true);
      ck.box('gold', [x, H - 0.33, z + (s * b) / 2], [a + 0.1, 0.03, 0.05], undefined, undefined, true);
    }
  }
  for (const z of [5, 13, 20.5]) chandelier(ck, 0, 7.3, z, 1.15);
  for (const x of [-9, 9]) for (const z of [4, 12, 20]) chandelier(ck, x, 7.5, z, 0.7);
  tables(kit, [[-9.6, 4.4], [9.6, 4.4], [-9.8, 8.4], [9.8, 8.4], [-9.6, 12.4], [9.6, 12.4], [-8.6, 16.6], [8.6, 16.6], [-4.4, 18.6], [4.4, 18.6], [0, 21.2]]);
  return { floor: [13, 11, 7.2], floorTex: T.marble(true), trim: 'gold', fog: ['#1a0e0c', 0.008], glow: '#ffbf7d', height: H };
}

function hall(kit, group, ceiling, st) {
  const W = 30, H = 11, z0 = -10, z1 = 28, D = z1 - z0, zc = (z0 + z1) / 2;
  const floor = new THREE.MeshStandardMaterial({ map: T.concrete(), normalMap: normalOf(T.concrete(), 1.2), roughness: 0.5 });
  group.add(own(mesh(new THREE.PlaneGeometry(W, D), floor, [0, 0, zc], [-Math.PI / 2, 0, 0])));
  const wall = () => own(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ color: '#4a4c50', roughness: 0.75, metalness: 0.3 })));
  for (const [p, r, w] of [[[-W / 2, H / 2, zc], Math.PI / 2, D], [[W / 2, H / 2, zc], -Math.PI / 2, D], [[0, H / 2, z1], Math.PI, W]]) {
    const m = wall();
    m.position.set(...p); m.rotation.y = r; m.scale.set(w, H, 1); m.receiveShadow = true;
    group.add(m);
  }
  group.add(mesh(drapeGeometry(W, H - 1), material('drapeBlack', true), [0, 0, z0 + 0.3]));
  for (const s of [-1, 1]) {
    for (let z = z0; z < z1; z += 0.4) kit.box('steel', [s * (W / 2 - 0.05), H / 2 + 1.2, z], [0.08, H - 2.4, 0.14], undefined, undefined, true);
    kit.box('black', [s * (W / 2 - 0.08), 1.2, zc], [0.12, 2.4, D]);
    for (let z = z0 + 2; z < z1; z += 6) { kit.box('steel', [s * (W / 2 - 0.35), H / 2, z], [0.12, H, 0.4]); kit.box('steel', [s * (W / 2 - 0.55), H / 2, z], [0.4, H, 0.05]); }
    kit.box('glow', [s * (W / 2 - 0.2), 2.75, 12], [0.06, 0.24, 0.6], undefined, glowColor('#28d07a', 1.6));
    kit.box('black', [s * (W / 2 - 0.12), 1.2, 12], [0.1, 2.4, 2.2]);
  }
  const ck = kit.ceil;
  ceiling.add(mesh(new THREE.PlaneGeometry(W, D), material('steel', true), [0, H, zc], [Math.PI / 2, 0, 0]));
  for (let x = -W / 2; x < W / 2; x += 0.6) ck.box('steel', [x, H - 0.05, zc], [0.2, 0.1, D], undefined, undefined, true);
  for (let z = z0 + 2; z < z1; z += 6) {
    ck.tube('steel', V(-W / 2, H - 0.3, z), V(W / 2, H - 0.3, z), 0.06);
    ck.tube('steel', V(-W / 2, H - 1.3, z), V(W / 2, H - 1.3, z), 0.06);
    for (let x = -W / 2; x < W / 2; x += 1.5) { ck.tube('steel', V(x, H - 1.3, z), V(x + 0.75, H - 0.3, z), 0.03); ck.tube('steel', V(x + 0.75, H - 0.3, z), V(x + 1.5, H - 1.3, z), 0.03); }
    for (const x of [-9, 0, 9]) if (z > 1) { ck.cyl('black', [x, H - 1.65, z], 0.28, 0.3); ck.cyl('glow', [x, H - 1.81, z], 0.23, 0.02, undefined, glowColor('#fff0d6', st.night ? 0.12 : 5)); }
  }
  for (const x of [-11, 11]) { ck.cyl('alu', [x, H - 1.9, zc], 0.42, D, [Math.PI / 2, 0, 0]); for (let z = z0; z < z1; z += 2.5) ck.cyl('steel', [x, H - 1.9, z], 0.45, 0.06, [Math.PI / 2, 0, 0]); }
  // crowd barricade
  for (let x = -7; x < 7; x += 1) {
    if (Math.abs(x + 0.5) < 1) continue;
    kit.box('alu', [x + 0.5, 0.6, 1.55], [0.96, 1.15, 0.03]);
    kit.box('alu', [x + 0.5, 0.02, 1.15], [0.96, 0.03, 0.9]);
    kit.tube('alu', V(x + 0.02, 1.2, 1.55), V(x + 0.98, 1.2, 1.55), 0.03);
    for (const k of [0.1, 0.9]) kit.tube('alu', V(x + k, 1.1, 1.52), V(x + k, 0.05, 0.8), 0.018);
  }
  return { floor: [14, 11, 7.6], floorTex: T.marble(true), trim: 'alu', fog: ['#0b0d12', 0.011], glow: '#fff0dd', height: H };
}

export const skyUniforms = { level: { value: 1 }, night: { value: 0 }, time: { value: 0 } };
export function skyDome(r = 180) {
  return new THREE.Mesh(new THREE.SphereGeometry(r, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyUniforms,
    vertexShader: 'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 d;uniform float night,time,level;
      float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n(p);p=p*2.03+7.1;a*=.5;}return s;}
      void main(){vec3 v=normalize(d);float y=max(v.y,0.);
        vec3 sun=normalize(vec3(-.72,.12,-.68));float s=max(dot(v,sun),0.);
        vec3 day=mix(vec3(1.,.55,.27),vec3(.93,.66,.56),smoothstep(0.,.14,y));
        day=mix(day,vec3(.16,.36,.72),smoothstep(.05,.5,y));
        day+=vec3(1.,.5,.18)*pow(s,14.)*.55+vec3(1.,.8,.5)*smoothstep(.9993,.9997,s)*9.;
        vec3 ni=mix(vec3(.05,.075,.14),vec3(.008,.014,.035),smoothstep(0.,.5,y));
        vec2 c=v.xz/(y+.13);float f=smoothstep(.48,.85,fbm(c*1.1+time*.004));
        day=mix(day,mix(vec3(1.,.62,.42),vec3(.98,.86,.8),smoothstep(.05,.5,y)),f*.65*smoothstep(0.,.08,y));
        vec3 q=floor(v*210.);float st=step(.9972,h(q.xy+q.z*17.3));
        ni+=st*vec3(.9,.95,1.)*(.35+.65*h(q.yz))*smoothstep(.05,.3,y);
        ni=mix(ni,vec3(.055,.065,.09),f*.6);
        vec3 moon=normalize(vec3(-.42,.36,-.83));float m=dot(v,moon);
        ni+=vec3(1.,.96,.86)*smoothstep(.99955,.9997,m)*3.+vec3(.25,.32,.45)*pow(max(m,0.),60.)*.35;
        vec3 sk=mix(day,ni,night);float lu=dot(sk,vec3(.3,.59,.11));gl_FragColor=vec4(max(vec3(0.),mix(vec3(lu),sk,1.+(1.-level)*.7))*level,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
}

function lawn(kit, group, ceiling, st, updates) {
  const R = rng(4711), dome = own(skyDome());
  dome.renderOrder = -2;
  group.add(dome);
  const grass = new THREE.MeshStandardMaterial({ map: T.grass(), normalMap: normalOf(T.grass(), 1.5), roughness: 1 });
  group.add(own(mesh(new THREE.CircleGeometry(150, 60).rotateX(-Math.PI / 2), grass, [0, -0.02, 118])));
  const sand = new THREE.MeshStandardMaterial({ color: '#c9ae82', roughness: 1 });
  group.add(own(mesh(new THREE.PlaneGeometry(320, 14).rotateX(-Math.PI / 2), sand, [0, -0.12, -28])));
  const waves = T.waves(), sea = new THREE.MeshStandardMaterial({ color: st.night ? '#07141d' : '#147a93', roughness: 0.16, metalness: 0.25, normalMap: waves, normalScale: new THREE.Vector2(0.55, 0.55) });
  group.add(own(mesh(new THREE.PlaneGeometry(420, 160).rotateX(-Math.PI / 2), sea, [0, -0.25, -112])));
  const foam = new THREE.MeshBasicMaterial({ color: st.night ? '#3d4a55' : '#ffe9d8', transparent: true, opacity: 0.6 });
  const line = own(mesh(new THREE.PlaneGeometry(320, 0.7).rotateX(-Math.PI / 2), foam, [0, -0.1, -34]));
  group.add(line);
  updates.push((t) => { waves.offset.set(t * 0.012, t * 0.02); line.position.z = -34 + Math.sin(t * 0.5) * 0.9; skyUniforms.time.value = t; });
  // grass blades near the audience
  const blade = new THREE.BufferGeometry();
  blade.setAttribute('position', new THREE.Float32BufferAttribute([-0.012, 0, 0, 0.012, 0, 0, 0.02, 1, 0.03], 3));
  blade.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0.2, 0, 1, 0.2, 0, 1, 0.2], 3));
  const bm = own(new THREE.InstancedMesh(blade, new THREE.MeshStandardMaterial({ color: '#fff', side: THREE.DoubleSide, roughness: 0.9 }), 22000)), greens = ['#3c5a20', '#567a2c', '#2b4417', '#6f8c3a'].map((c) => new THREE.Color(c));
  for (let i = 0; i < 22000; i++) {
    let x, z;
    do { x = (R() - 0.5) * 34; z = -4 + R() * 30; } while (Math.abs(x) < 6.8 && z > -4 && z < 13.2);
    bm.setMatrixAt(i, xf([x, 0, z], [1, 0.05 + R() * 0.09, 1], [0, R() * 6.3, 0]));
    bm.setColorAt(i, greens[(R() * 4) | 0]);
  }
  bm.layers.set(1);
  bm.receiveShadow = true;
  group.add(bm);
  // coconut palms
  for (const [x, z, h, lean] of [[-15, -14, 10, 1.6], [-19, -19, 12, 2.4], [-23, -8, 9, 1.2], [15.5, -16, 11, -1.8], [20, -10, 9.5, -1.4], [25, -20, 12.5, -2.6], [-17, 7, 9, 1.5], [18, 9, 10, -1.7], [-29, 2, 11, 2], [30, 3, 11, -2]]) {
    let a = V(x, -0.1, z);
    for (let i = 1; i <= 12; i++) {
      const k = i / 12, b = V(x + lean * k * k, h * k, z + 0.5 * k);
      kit.tube('trunk', a, b, 0.21 - k * 0.09);
      kit.tube('trunk', b, V(b.x, b.y + 0.05, b.z), 0.235 - k * 0.09, true);
      a = b;
    }
    for (let i = 0; i < 17; i++) kit.add(G.frond(), 'leaf', xf([a.x, a.y, a.z], 0.9 + R() * 0.25, [i % 3 === 0 ? -0.5 : i % 3 === 1 ? 0 : 0.4, i * 2.4, 0]), ['#8fae5a', '#b0c070', '#fff'][i % 3]);
    for (let i = 0; i < 5; i++) kit.add(G.ball(), 'trunk', xf([a.x + Math.cos(i * 1.3) * 0.25, a.y - 0.3, a.z + Math.sin(i * 1.3) * 0.25], [0.13, 0.17, 0.13]));
  }
  // festoon lights over the guests
  const posts = [];
  for (const s of [-1, 1]) for (const z of [3, 9.5, 16]) { posts.push([s, z]); kit.tube('black', V(s * 11.8, 0, z), V(s * 11.8, 5.4, z), 0.05); kit.cyl('steel', [s * 11.8, 0.05, z], 0.34, 0.1); }
  const string = (a, b) => {
    let last = a;
    for (let i = 1; i <= 22; i++) {
      const k = i / 22, p = a.clone().lerp(b, k);
      p.y -= Math.sin(Math.PI * k) * 1.05;
      kit.tube('black', last, p, 0.009, true);
      if (i < 22) { kit.cyl('black', [p.x, p.y - 0.05, p.z], 0.016, 0.08); kit.add(G.dot(), 'glow', xf([p.x, p.y - 0.13, p.z], 0.042), glowColor('#ffb45e', st.night ? 6 : 2.2)); }
      last = p;
    }
  };
  for (const z of [3, 9.5, 16]) { string(V(-11.8, 5.4, z), V(11.8, 5.4, z)); if (z < 16) for (const s of [-1, 1]) string(V(s * 11.8, 5.4, z), V(-s * 11.8, 5.4, z + 6.5)); }
  tables(kit, [[-9, 5], [9, 5], [-9.2, 9.4], [9.2, 9.4], [-9, 14], [9, 14], [-4.2, 16.4], [4.2, 16.4]]);
  return { floor: [13, 11, 7.2], floorTex: T.wood(), trim: 'white', fog: [st.night ? '#060a14' : '#e0a884', st.night ? 0.004 : 0.0009], glow: '#ffbf7d', height: 40, outdoor: true };
}

function studio(kit, group, ceiling) {
  group.add(own(mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: T.concrete(), color: '#8d827c', roughness: 0.5 }), [0, -0.01, 8])));
  group.add(own(mesh(new THREE.PlaneGeometry(60, 16), new THREE.MeshStandardMaterial({ color: '#2b2023', roughness: 1 }), [0, 8, -9.4])));
  group.add(mesh(drapeGeometry(30, 10), material('drape', true), [0, 0, -8.6]));
  kit.box('gold', [0, 10, -8.6], [30, 0.12, 0.2]);
  for (const s of [-1, 1]) for (const x of [10.4, 12.6]) {
    kit.cyl('white', [s * x, 3, -7], 0.4, 6);
    for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.283; kit.cyl('white', [s * x + Math.cos(a) * 0.4, 3, -7 + Math.sin(a) * 0.4], 0.035, 5.6); }
    for (const y of [0.1, 0.28, 5.9, 6.1]) kit.rbox('gold', [s * x, y, -7], [y > 0.2 && y < 6 ? 0.92 : 1.06, 0.18, y > 0.2 && y < 6 ? 0.92 : 1.06]);
    kit.add(G.dot(), 'glow', xf([s * x, 0.25, -6.2], 0.05), glowColor('#ffbd74', 5));
  }
  return { floor: [13, 11, 7.2], floorTex: T.marble(true), trim: 'gold', fog: ['#0f0c0d', 0.012], glow: '#ffd9ae', height: 16 };
}

export const VENUES = { studio, ballroom, hall, lawn };
