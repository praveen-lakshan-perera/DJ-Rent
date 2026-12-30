// Plan 3 guests: sculpted figures baked by scripts/bake-people.mjs, drawn as instances.
import * as THREE from 'three';
import { rng } from './kit.js';

let bank = null;
export const hasPeople = () => !!bank;
export async function loadPeople() {
  if (bank) return bank;
  const info = await fetch('./people.json').then((r) => { if (!r.ok) throw new Error('people.json ' + r.status); return r.json(); });
  const text = atob(info.data), bytes = new Uint8Array(text.length), buf = bytes.buffer;
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  const out = {};
  for (const [name, m] of Object.entries(info.meshes)) out[name] = {
    ...m, lods: m.lods.map((l) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Int16Array(buf, l.pos, l.n * 4), 4));
      g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(buf, l.nrm, l.n * 4), 4, true));
      g.setAttribute('part', new THREE.BufferAttribute(new Uint8Array(buf, l.meta, l.n * 4), 4));
      g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf, l.idx, l.tris * 3), 1));
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0).multiplyScalar(1 / info.scale), 1.4 / info.scale);
      g.userData.shared = true;
      return g;
    }),
  };
  return (bank = { meshes: out, scale: info.scale });
}

/* One material dresses everyone. Part ids: 0 skin, 1 main cloth, 2 second cloth, 3 hair, 4 shoes,
   5 accent (gold, tie), 6 jasmine, 7 lit phone screen. */
const uniforms = { time: { value: 0 }, bounce: { value: 0 } };
let mat;
function material(scale) {
  if (mat) return mat;
  mat = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0 });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uT = uniforms.time; s.uniforms.uB = uniforms.bounce;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 part;attribute vec3 iSkin,iMain,iSecond;attribute vec4 iInfo;uniform float uT,uB;
      varying vec3 vCol,vObj;varying vec4 vP;varying float vKind;`)
      .replace('#include <begin_vertex>', `vec3 transformed=position*${scale.toFixed(8)};float hy=transformed.y;vObj=transformed;
      vP=vec4(part.x,part.y/255.,iInfo.w,0.);vKind=iInfo.z;
      vCol=part.x<.5?iSkin:part.x<1.5?iMain:part.x<2.5?iSecond:part.x<3.5?vec3(.013,.009,.007):part.x<4.5?vec3(.012):part.x<5.5?(iInfo.z>1.5?vec3(.62,.36,.1):iSecond*.35+iMain*.25):part.x<6.5?vec3(.85,.82,.72):vec3(.5,.7,1.);
      float ph=iInfo.x,am=iInfo.y;float w=smoothstep(.1,1.5,hy),w2=w*w;
      transformed.x+=(sin(uT*3.24+ph)*.022*am+sin(uT*.7+ph*2.)*.01)*w;
      transformed.z+=sin(uT*1.62+ph*1.7)*.012*am*w2;
      transformed.y+=abs(sin(uT*6.49+ph*.15))*(.016+uB*.1)*am*w;
      float tw=(sin(uT*3.24+ph)*.05*am+sin(uT*.43+ph)*.08)*smoothstep(.7,1.5,hy),ct=cos(tw),st=sin(tw);
      transformed.xz=mat2(ct,st,-st,ct)*transformed.xz;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vCol,vObj;varying vec4 vP;varying float vKind;
      float ph3(vec3 p){return fract(sin(dot(p,vec3(17.1,113.5,57.7)))*43758.5);}
      float pn3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(ph3(i),ph3(i+vec3(1,0,0)),f.x),mix(ph3(i+vec3(0,1,0)),ph3(i+vec3(1,1,0)),f.x),f.y),mix(mix(ph3(i+vec3(0,0,1)),ph3(i+vec3(1,0,1)),f.x),mix(ph3(i+vec3(0,1,1)),ph3(i+vec3(1,1,1)),f.x),f.y),f.z);}`)
      .replace('#include <color_fragment>', `vec3 dc=vCol;float pid=floor(vP.x+.5),ro=.85,me=0.,sheen=.0;
      if(pid<.5){ro=.52;dc*=1.2+.16*pn3(vObj*60.);dc=mix(dc,dc*vec3(1.12,.72,.68),smoothstep(.02,.0,abs(vObj.y-1.579))*step(.07,vObj.z)*.7);
        vec2 e=vec2(abs(vObj.x)-.031,vObj.y-1.6455);if(vObj.z>.075){float q=length(e*vec2(1.,2.7));dc=mix(vec3(.2,.17,.15),dc,smoothstep(.0085,.0115,q));dc=mix(vec3(.012,.008,.006),dc,max(smoothstep(.0038,.0055,length(e)),smoothstep(.0085,.0115,q)));dc*=.35+.65*smoothstep(.0008,.003,abs(e.y-.0035+e.x*e.x*18.)+step(.0125,abs(e.x)));
        dc=mix(vec3(.015,.01,.008),dc,smoothstep(.0025,.005,abs(e.y-.024+abs(e.x)*.25)+max(0.,abs(e.x)-.016)));}}
      else if(pid<2.5){float a=atan(vObj.x,vObj.z);
        if(vKind>1.5&&pid<1.5){vec2 g=vec2(a*7.,vObj.y*24.);g.x+=mod(floor(g.y),2.)*.5;float m=1.-smoothstep(.13,.2,length(fract(g)-.5));dc=mix(dc,vec3(.62,.38,.12),m*.75);ro=mix(.42,.3,m);me=m*.8;sheen=.9;}
        else if(vKind>.5&&pid<1.5){ro=.36;sheen=1.;dc*=.9+.2*pn3(vObj*vec3(40.,6.,40.));}
        else {ro=.82;sheen=.45;dc*=.9+.1*step(.5,fract((vObj.x+vObj.z*.6)*520.));dc*=.92+.16*pn3(vObj*240.);}}
      else if(pid<3.5){ro=.58;dc*=.7+1.3*pn3(vec3(vObj.x*210.,vObj.y*20.,vObj.z*210.));}
      else if(pid<4.5){ro=.22;}
      else if(pid<5.5){ro=.28;me=vKind>.5?1.:0.;}
      else ro=.7;
      diffuseColor.rgb=dc;float occ=vP.y;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=ro;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=me;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      float fz=pow(1.-saturate(dot(normal,normalize(vViewPosition))),3.);
      reflectedLight.directDiffuse*=(.35+.65*occ)*(1.+sheen*fz*2.2);reflectedLight.directSpecular*=occ;
      reflectedLight.indirectDiffuse*=occ*occ*(1.+sheen*fz);reflectedLight.indirectSpecular*=occ*occ;
      if(pid<.5)reflectedLight.directDiffuse*=mix(vec3(1.18,.94,.86),vec3(1.),saturate(dot(reflectedLight.directDiffuse,vec3(2.))));
      if(pid>6.5)totalEmissiveRadiance+=vec3(.55,.72,1.)*(1.1+.5*step(.55,pn3(vObj*vec3(70.,70.,1.)+vP.z*9.)));`);
  };
  return mat;
}

const SKINS = ['#8f5a3c', '#6f442c', '#a56e4b', '#5a3523', '#b98360', '#7d4e34'];
const SUITS = ['#0c0d12', '#121a2b', '#1a1a1e', '#26161a', '#101f1e', '#2b2723', '#0a0f1c', '#5b5449'];
const SHIRTS = ['#e4e0d8', '#8c1f33', '#a9bfd4', '#1c2f4d', '#d3b98f', '#1b1b1d', '#3d5a50'];
const TROUSERS = ['#0e0f14', '#1d2028', '#3a3129'];
const GOWNS = ['#7c0f27', '#0c3d45', '#a8782c', '#35184a', '#10285c', '#a64d5e', '#0f3b27', '#c2a98d'];
const SAREES = [['#8a0f2a', '#c08a35'], ['#0a4a4f', '#7a1033'], ['#5a1a5e', '#b98a3a'], ['#b1541a', '#5d0f22'], ['#0f3f22', '#a97b2e'], ['#c9a15a', '#7a0f22'], ['#143a7a', '#b8903f']];
const WED = ['suitRelax', 'gownRelax', 'suitClap', 'sareeClap', 'shirtCheer', 'gownFist', 'sareePhone', 'suitGlass', 'gownRelax', 'sareeClap', 'shirtPhone', 'suitClap'];
const PARTY = ['shirtCheer', 'gownFist', 'shirtPhone', 'shirtCheer', 'gownRelax', 'suitGlass', 'shirtCheer', 'gownFist', 'shirtPhone', 'suitClap'];

function instances(geo, list, scale) {
  const n = list.length, g = new THREE.InstancedBufferGeometry();
  for (const k of ['position', 'normal', 'part']) g.setAttribute(k, geo.attributes[k]);
  g.setIndex(geo.index); g.boundingSphere = geo.boundingSphere;
  const A = { iSkin: new Float32Array(n * 3), iMain: new Float32Array(n * 3), iSecond: new Float32Array(n * 3), iInfo: new Float32Array(n * 4) }, c = new THREE.Color();
  list.forEach((p, i) => { c.set(p.skin).toArray(A.iSkin, i * 3); c.set(p.main).toArray(A.iMain, i * 3); c.set(p.second).toArray(A.iSecond, i * 3); A.iInfo.set([p.ph, p.am, p.kind, p.r], i * 4); });
  for (const k in A) g.setAttribute(k, new THREE.InstancedBufferAttribute(A[k], k === 'iInfo' ? 4 : 3));
  const m = new THREE.InstancedMesh(g, material(scale), n);
  m.frustumCulled = false; m.castShadow = m.receiveShadow = true;
  return m;
}

/** Guests on the dance floor. The nearest ones to the camera side get the detailed sculpt. */
export function buildGuests(root, { wedding, fw, fz, fd, q, near }) {
  const R = rng(5077), N = 180, cols = 15, rows = 12, spots = [], cast = wedding ? WED : PARTY;
  for (let i = 0; i < N; i++) {
    const c = i % cols, r = (i / cols) | 0, x = (c - (cols - 1) / 2) * ((fw - 1) / cols) + (r % 2 ? 0.22 : -0.22) + (R() - 0.5) * 0.46, z = fz - fd / 2 + 1.1 + r * ((fd - 1.6) / rows) + (R() - 0.5) * 0.46;
    const name = cast[(R() * cast.length) | 0], b = bank.meshes[name], pick = (a) => a[(R() * a.length) | 0], pair = pick(SAREES);
    spots.push({ x, z, o: R(), name, ry: Math.PI + Math.atan2(-x, z + 4) * 0.85 + (R() - 0.5) * 0.7, s: (b.female ? 0.925 : 0.99) + (R() - 0.5) * 0.09, ph: R() * 6.28, am: 0.35 + R() * 0.9, r: R(), skin: pick(SKINS), kind: b.wear === 'saree' ? 2 : b.wear === 'gown' ? 1 : 0,
      main: b.wear === 'suit' ? pick(SUITS) : b.wear === 'shirt' ? pick(SHIRTS) : b.wear === 'saree' ? pair[0] : pick(GOWNS), second: b.wear === 'suit' ? (R() < 0.8 ? '#e8e4dc' : '#1c1c20') : b.wear === 'saree' ? pair[1] : pick(TROUSERS) });
  }
  spots.sort((a, b) => a.o - b.o);
  const groups = {}, order = [...spots].sort((a, b) => b.z - a.z);
  order.forEach((s, i) => (s.near = i < near));
  spots.forEach((s, i) => { s.i = i; (groups[s.name + (s.near ? 0 : 1)] ??= []).push(s); });
  const sets = Object.entries(groups).map(([k, list]) => { const mesh = instances(bank.meshes[k.slice(0, -1)].lods[+k.slice(-1)], list, bank.scale); if (!q) mesh.layers.set(1); /* phones: guests are left out of the floor reflection */ root.add(mesh); return { list, mesh }; });
  // soft contact shadow under each guest
  const blob = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 u;void main(){u=uv*2.-1.;gl_Position=projectionMatrix*viewMatrix*modelMatrix*instanceMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 u;void main(){float r=length(u);gl_FragColor=vec4(0.,0.,0.,.72*pow(max(0.,1.-r),1.6));}' }), N);
  blob.userData.ownMaterial = true; blob.frustumCulled = false; blob.renderOrder = 1; root.add(blob);
  let shown = -1;
  const m = new THREE.Matrix4(), e = new THREE.Euler(), quat = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3();
  return (t, count, roar) => {
    uniforms.time.value = t; uniforms.bounce.value = roar;
    if (count === shown) return;
    shown = count;
    for (const { list, mesh } of sets) { list.forEach((s, i) => mesh.setMatrixAt(i, m.compose(P.set(s.x, s.i < count ? 0.03 : -30, s.z), quat.setFromEuler(e.set(0, s.ry, 0)), S.setScalar(s.s)))); mesh.instanceMatrix.needsUpdate = true; }
    spots.forEach((s, i) => blob.setMatrixAt(i, m.compose(P.set(s.x, s.i < count ? 0.036 : -30, s.z), quat.identity(), S.set(s.kind ? 1.25 : 1.05, 1, s.kind ? 1.25 : 1.05))));
    blob.instanceMatrix.needsUpdate = true;
  };
}

export function buildDJ(root, matrix) {
  const m = instances(bank.meshes.dj.lods[0], [{ skin: '#7a4a30', main: '#0b0b0d', second: '#0f1116', ph: 1, am: 0.7, kind: 0, r: 0.5 }], bank.scale);
  m.setMatrixAt(0, matrix); root.add(m);
}
