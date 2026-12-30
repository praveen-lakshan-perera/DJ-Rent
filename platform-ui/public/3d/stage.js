// The stage itself: deck, rigging, LED wall, sound, DJ booth, fixtures, effects, guests.
// World units are metres. Deck top is y=1, front edge z=0, back z=-7, audience toward +z.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { V, xf, rng, T, G, Kit, material, person, geo, setLevel, normalOf } from './kit.js';
import { BEAM_LAYER, volumeBeamMaterial } from './cine.js';
import { buildDJ, buildGuests, hasPeople } from './people.js';
import { VENUES, flowers } from './venues.js';

export const SWATCHES = {
  WARM_GOLD: ['Warm gold', '#ffab3d', '#ffe0a3'],
  ROYAL_CRIMSON: ['Royal crimson', '#ff1f45', '#ffb27a'],
  CYBER_NEON: ['Cyber neon', '#16c8ff', '#ff2ad4'],
  PURE_WHITE: ['Pure white', '#fff3e2', '#dbe8ff'],
  SUNSET_AMBER: ['Sunset amber', '#ff7417', '#ff3b62'],
};
const TOP = 7.6; // truss height
const WHITE = new THREE.Color('#fff1de');
const lerp = THREE.MathUtils.lerp;

/* ---------- shaders ---------- */
const NOISE = `float h3(vec3 p){return fract(sin(dot(p,vec3(17.1,113.5,57.7)))*43758.5);}
float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}`;

/** Hazy light shaft. Soft at the silhouette, fades with distance, drifting smoke inside. */
function beamMaterial(hi) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: { time: { value: 0 }, gain: { value: 1 } },
    vertexShader: `varying vec3 vC,vN,vW;varying float vT;
      void main(){vC=instanceColor;vT=-position.y;mat4 m=modelMatrix*instanceMatrix;vec4 w=m*vec4(position,1.);vW=w.xyz;
      vN=normalize(mat3(m)*vec3(normalize(position.xz+1e-5),0.).xzy);gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: `varying vec3 vC,vN,vW;varying float vT;uniform float time,gain;${NOISE}
      void main(){vec3 e=cameraPosition-vW;float d=length(e),f=abs(dot(normalize(vN),e/d));
      float a=pow(f,${hi ? '2.6' : '2.0'})*(exp(-vT*3.2)+.16)*(1.-smoothstep(.55,1.,vT));
      ${hi ? 'float s=n3(vW*.9+vec3(time*.16,-time*.05,time*.1))*.65+n3(vW*2.7-vec3(time*.2,0.,time*.12))*.35;a*=.3+1.35*s*s*1.6;' : 'a*=.55;'}
      a*=smoothstep(.2,3.,d);gl_FragColor=vec4(vC*a*gain,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  });
}
const beamGeo = () => geo('beam', () => new THREE.CylinderGeometry(0.1, 1, 1, 28, 12, true).translate(0, -0.5, 0));

/** LED surface: real 0.5 m cabinets with seams, and visible diodes when the camera is close. */
function ledMaterial(map, w, h, rect = [0, 0, 1, 1], hi = true) {
  return new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, size: { value: new THREE.Vector2(w, h) }, rect: { value: new THREE.Vector4(...rect) }, gain: { value: hi ? 1.25 : 1 } },
    vertexShader: 'varying vec2 u;varying vec3 vE,vNn;void main(){u=uv;vec4 p=modelViewMatrix*vec4(position,1.);vE=-p.xyz;vNn=normalMatrix*normal;gl_Position=projectionMatrix*p;}',
    fragmentShader: `uniform sampler2D map;uniform vec2 size;uniform vec4 rect;uniform float gain;varying vec2 u;varying vec3 vE,vNn;
      void main(){vec3 c=texture2D(map,rect.xy+u*rect.zw).rgb;vec2 m=u*size;
      ${hi ? `vec2 px=m/.0117,f=abs(fract(px)-.5);float k=clamp(1.-max(fwidth(px.x),fwidth(px.y))*1.6,0.,1.);
      c*=mix(1.,(1.-smoothstep(.2,.42,length(f)))*2.6,k);
      vec2 s=abs(fract(m/.5+.5)-.5)*.5,w=max(fwidth(m)*.7,vec2(.0025));vec2 e=1.-smoothstep(w*.4,w*1.3,s);c*=1.-max(e.x,e.y)*.3*min(1.,.012/max(w.x,w.y));
      c*=.55+.45*pow(abs(dot(normalize(vE),normalize(vNn))),.6);` : ''}
      gl_FragColor=vec4(c*gain,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  });
}

/** Plan 3 LED wall: moving artwork runs in the shader, lettering comes from the canvas on top. Up
    close each cabinet has its own calibration and every pixel is a separate diode. */
function proLedMaterial(map, w, h, rect, art, letters) {
  return new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, size: { value: new THREE.Vector2(w, h) }, rect: { value: new THREE.Vector4(...rect) }, letters: { value: letters ? 1 : 0 }, ...art },
    vertexShader: 'varying vec2 u;varying vec3 vE,vNn;void main(){u=uv;vec4 p=modelViewMatrix*vec4(position,1.);vE=-p.xyz;vNn=normalMatrix*normal;gl_Position=projectionMatrix*p;}',
    fragmentShader: `uniform sampler2D map;uniform vec2 size;uniform vec4 rect;uniform float gain,time,beat,club,aspect,solid,letters;uniform vec3 c0,c1,c2;varying vec2 u;varying vec3 vE,vNn;
      float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
      float silk(vec2 p){float t=time*.09;vec2 q=vec2(n2(p*1.1+t),n2(p*1.1+4.7-t));q+=.5*vec2(n2(p*2.1+q*2.+t),n2(p*2.1+q*2.+9.1));return sin((p.x*.9+p.y*1.7+q.x*2.6+q.y*1.9)*3.1);}
      vec3 weddingArt(vec2 p){float e=.012,a=silk(p);vec3 n=normalize(vec3(silk(p+vec2(e,0.))-a,silk(p+vec2(0.,e))-a,e*3.4));
        float d=max(0.,dot(n,normalize(vec3(-.5,.65,.6)))),s=pow(max(0.,dot(n,normalize(vec3(-.25,.4,.9)))),18.);
        vec3 c=mix(c0*.12,c1*vec3(1.02,.62,.7),d*d*.95+.02)+mix(c1,c2,.5)*s*.3;
        for(int i=0;i<3;i++){float k=2.+float(i)*2.1;vec2 g=p*k+vec2(time*.03*float(i+1),-time*(.05+.03*float(i))),id=floor(g),f=fract(g)-.5;float r=h2(id+float(i)*7.);f+=(vec2(h2(id+3.),h2(id+9.))-.5)*.55;
          float b=smoothstep(.17*r+.012,.17*r-.035,length(f))*step(.62,r);c+=c2*b*(.015+.055*sin(time*.9+r*40.)*sin(time*.9+r*40.));}
        return c;}
      vec3 clubArt(vec2 p){vec2 q=p-vec2(aspect*.5,.5);float r=length(q),a=atan(q.y,q.x);float z=.35/(r+.06)+time*.8;
        float g=smoothstep(.42,.5,abs(fract(z)-.5))+smoothstep(.45,.5,abs(fract(a*2.546+sin(z*.5)*.4)-.5));vec3 c=mix(c1,c2,.5+.5*sin(z*2.+a*3.))*g*(.35+1.1*beat)*smoothstep(.02,.45,r)+c0;
        float x=floor(p.x*34.)/34.,hh=.05+.24*abs(sin(x*31.+time*3.)*cos(x*11.-time*2.3))*(.5+beat);c+=mix(c1,c2,p.y*3.)*step(p.y,hh)*step(.18,fract(p.x*34.))*1.4;return c;}
      void main(){vec2 w=rect.xy+u*rect.zw;vec4 tx=texture2D(map,w);vec2 p=vec2(w.x*aspect,w.y);
        vec3 c=solid>.5?tx.rgb:mix(club>.5?clubArt(p):weddingArt(p),tx.rgb*1.25,tx.a*letters);
        vec2 m=u*size,cab=floor(m/.5);c*=.955+.09*h2(cab+3.);c*=mix(vec3(1.),vec3(1.02,1.,.97),h2(cab+17.));
        vec2 px=m/.0117,f=abs(fract(px)-.5);float k=clamp(1.-max(fwidth(px.x),fwidth(px.y))*1.5,0.,1.);
        c*=mix(1.,(1.-smoothstep(.16,.36,length(f)))*3.3+.02,k);
        vec2 s=abs(fract(m/.5+.5)-.5)*.5,fw=max(fwidth(m)*.7,vec2(.0022));vec2 e=1.-smoothstep(fw*.4,fw*1.3,s);c*=1.-max(e.x,e.y)*.32*min(1.,.012/max(fw.x,fw.y));
        c*=.4+.6*pow(abs(dot(normalize(vE),normalize(vNn))),.7);
        gl_FragColor=vec4(c*gain,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

const reflectShader = (strength, blur) => ({
  name: 'GlossFloor',
  uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, strength: { value: strength }, blur: { value: blur } },
  vertexShader: 'uniform mat4 textureMatrix;varying vec4 q;varying vec3 w;void main(){q=textureMatrix*vec4(position,1.);w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `uniform vec3 color;uniform sampler2D tDiffuse;uniform float strength,blur;varying vec4 q;varying vec3 w;
    float r(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
    void main(){vec2 u=q.xy/q.w;vec3 e=normalize(cameraPosition-w);float F=.07+.93*pow(1.-abs(e.y),3.5);
    float a=r(gl_FragCoord.xy)*6.283;vec3 s=vec3(0.);
    for(int i=0;i<12;i++){float t=(float(i)+.5)/12.;float k=a+float(i)*2.4;s+=min(texture2D(tDiffuse,u+vec2(cos(k),sin(k)*2.2)*sqrt(t)*blur).rgb,vec3(4.));}
    gl_FragColor=vec4(s/12.*F*strength*color,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }`,
});
function gloss(w, d, p, strength, blur, res) {
  const r = new Reflector(new THREE.PlaneGeometry(w, d), { textureWidth: res, textureHeight: Math.round(res * 0.6), shader: reflectShader(strength, blur), color: 0xffffff, multisample: 0 });
  Object.assign(r.material, { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  r.rotation.x = -Math.PI / 2;
  r.position.set(...p);
  r.layers.set(1);
  r.isGloss = true;
  return r;
}

/* ---------- moving-head fixtures ---------- */
class Fixtures {
  constructor(group, list, hi, pro, q) {
    this.list = list;
    const n = list.length, inst = (g, m) => { const i = new THREE.InstancedMesh(g, m, n); i.frustumCulled = false; group.add(i); return i; };
    this.yoke = inst(geo('yoke', () => {
      const p = [new THREE.BoxGeometry(0.34, 0.05, 0.14).translate(0, -0.03, 0)];
      for (const s of [-1, 1]) p.push(new THREE.BoxGeometry(0.045, 0.3, 0.13).translate(s * 0.155, -0.17, 0));
      return mergeAll(p);
    }), material('black', hi));
    this.head = inst(geo('mhead', () => mergeAll([
      new THREE.CylinderGeometry(0.1, 0.125, 0.17, 20).translate(0, -0.1, 0), new THREE.CylinderGeometry(0.115, 0.1, 0.17, 20).translate(0, 0.07, 0),
      new THREE.TorusGeometry(0.118, 0.014, 8, 24).rotateX(Math.PI / 2).translate(0, -0.185, 0), new THREE.BoxGeometry(0.19, 0.12, 0.2).translate(0, 0.08, 0),
    ])), material('black', hi));
    this.lens = inst(geo('lens', () => new THREE.CircleGeometry(0.105, 24).rotateX(Math.PI / 2).translate(0, -0.188, 0)), material('glow', hi));
    this.pro = pro;
    this.beam = pro ? inst(geo('vbeam', () => new THREE.CylinderGeometry(0.34, 1, 1, 14, 1).translate(0, -0.5, 0)), volumeBeamMaterial([7, 11, 18][q])) : inst(beamGeo(), beamMaterial(hi));
    if (pro) this.beam.layers.set(BEAM_LAYER);
    this.beam.userData.ownMaterial = true;
    this.beam.renderOrder = 5;
    this.pool = null;
    if (hi) {
      const pm = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        vertexShader: 'varying vec2 u;varying vec3 c;void main(){u=uv*2.-1.;c=instanceColor;gl_Position=projectionMatrix*viewMatrix*modelMatrix*instanceMatrix*vec4(position,1.);}',
        fragmentShader: 'varying vec2 u;varying vec3 c;void main(){float r=length(u);gl_FragColor=vec4(c*(1.-smoothstep(.15,1.,r)),1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
      });
      this.pool = inst(geo('pool', () => new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)), pm);
      this.pool.userData.ownMaterial = true;
    }
    for (const i of [this.lens, this.beam, this.pool]) i?.setColorAt(0, new THREE.Color());
    this.q = new THREE.Quaternion(); this.m = new THREE.Matrix4(); this.d = V(0, 0, 0); this.c = new THREE.Color();
    this.dirs = list.map(() => V(0, -1, 0));
    this.level = list.map(() => 0);
  }
  update(t, dt, beat, st, floorY = 0.05) {
    const [, A, B] = SWATCHES[st.swatch], mode = st.dmx, n = this.list.length, drop = st.dropT;
    const bar = t * (124 / 60);
    this.beam.material.uniforms.time.value = t;
    this.beam.material.uniforms.gain.value = (st.outdoor && !st.night ? 0.3 : st.night ? 1 : 0.5) * (this.pro ? 7.5 : st.hi ? 1 : 0.75);
    for (let i = 0; i < n; i++) {
      const f = this.list[i], s = f.x < 0 ? -1 : 1, u = f.u;
      let tx = f.aim[0], ty = f.aim[1], tz = f.aim[2], L = 0.75;
      if (mode === 'PULSE') { L = 0.42 + 0.6 * beat; tx += Math.sin(t * 0.35 + u * 3) * 1.2; }
      else if (mode === 'CHASE') { const k = (((bar * 2 - i) % 6) + 6) % 6; L = 0.1 + 1.15 * Math.exp(-k * 0.9); tx += Math.sin(t * 0.5) * 1.5; }
      else if (mode === 'SWEEP') { tx += Math.sin(t * 0.8 + u * 2.2) * 6; tz += Math.cos(t * 0.55 + u) * 3.5; L = 0.8; }
      else { L = Math.sin(t * Math.PI * 2 * (st.calm ? 0.3 : 1.25)) > 0 ? 1.1 : 0.12; tx *= 0.5; } // Stab: 1.25 Hz, below the 3 Hz photosensitivity limit
      L += drop * 0.9;
      this.d.set(tx - f.x, ty - f.y, tz - f.z).normalize();
      this.dirs[i].lerp(this.d, Math.min(1, dt * 4)).normalize();
      this.level[i] = lerp(this.level[i], L, Math.min(1, dt * 14));
      this.write(i, f, this.dirs[i], this.level[i], i % 2 ? B : A, floorY);
    }
    for (const m of [this.yoke, this.head, this.lens, this.beam, this.pool]) if (m) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }
  write(i, f, d, L, hex, floorY) {
    const yaw = Math.atan2(d.x, d.z), tilt = Math.acos(THREE.MathUtils.clamp(-d.y, -1, 1)), p = V(f.x, f.y, f.z), one = V(1, 1, 1);
    const qy = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), yaw);
    const flip = f.up ? new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), Math.PI) : new THREE.Quaternion();
    this.m.compose(p, qy.clone().multiply(flip), one);
    this.yoke.setMatrixAt(i, this.m);
    const q = qy.multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -tilt)), c = p.clone();
    c.y += f.up ? 0.25 : -0.25;
    this.m.compose(c, q, one);
    this.head.setMatrixAt(i, this.m);
    this.lens.setMatrixAt(i, this.m);
    this.c.set(hex);
    this.lens.setColorAt(i, this.c.clone().multiplyScalar(this.pro ? 0.4 + L * 16 : 0.3 + L * 7));
    this.beam.setColorAt(i, this.c.clone().multiplyScalar(L * 0.95));
    const len = f.up ? 13 : 15;
    c.addScaledVector(d, 0.19);
    this.m.compose(c, q, V(f.wide, len, f.wide));
    this.beam.setMatrixAt(i, this.m);
    if (this.pool) {
      const k = d.y < -0.12 ? (c.y - floorY) / -d.y : 0, hit = c.clone().addScaledVector(d, k), ok = k > 0 && k < 24 && hit.z > 0.5;
      const r = ok ? 0.12 + (f.wide * k) / len : 0.0001;
      this.m.compose(ok ? V(hit.x, floorY, hit.z) : V(0, -50, 0), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), yaw), V(r, 1, r / Math.max(0.3, -d.y)));
      this.pool.setMatrixAt(i, this.m);
      this.pool.setColorAt(i, this.c.clone().multiplyScalar(ok ? (L * 0.32) / (1 + r) : 0));
    }
  }
}
function mergeAll(p) {
  const P = [], N = [], U = [];
  for (let g of p) { g = g.index ? g.toNonIndexed() : g; P.push(...g.attributes.position.array); N.push(...g.attributes.normal.array); U.push(...g.attributes.uv.array); }
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); o.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  return o;
}

/* ---------- effects ---------- */
function particles(points, n, frag, vert, extra = {}) {
  const g = new THREE.BufferGeometry(), a = new Float32Array(n * 3), s = new Float32Array(n * 4), R = rng(99);
  for (let i = 0; i < n; i++) { a.set(points[i % points.length], i * 3); s.set([R(), R(), R(), R()], i * 4); }
  g.setAttribute('position', new THREE.BufferAttribute(a, 3));
  g.setAttribute('s', new THREE.BufferAttribute(s, 4));
  const o = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { time: { value: 0 }, amt: { value: 0 }, px: { value: 900 } }, vertexShader: vert, fragmentShader: frag, ...extra }));
  o.userData.ownMaterial = true;
  o.frustumCulled = false;
  o.visible = false;
  o.renderOrder = 6;
  return o;
}
const sparks = (p) => particles(p, 5200, `varying float a;void main(){float r=length(gl_PointCoord-.5);gl_FragColor=vec4(vec3(1.,.74,.36)*a*(1.-smoothstep(.1,.5,r))*5.,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  }`, `attribute vec4 s;uniform float time,amt,px;varying float a;void main(){float T=.75+s.y*.55,k=fract(time/T+s.x);float t=k*T;float an=s.z*6.283,sp=s.w*s.w*1.1;
  vec3 v=vec3(cos(an)*sp,6.6+s.y*2.2,sin(an)*sp);vec3 p=position+v*t+vec3(0.,-4.9*t*t*1.25,0.);a=(1.-k)*step(s.w*.98,amt);vec4 m=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;gl_PointSize=a>0.?px*.035/-m.z*(1.-k*.6):0.;}`, { blending: THREE.AdditiveBlending });
const jets = (p) => particles(p, 520, `varying float a;void main(){float r=length(gl_PointCoord-.5);gl_FragColor=vec4(vec3(.86,.9,1.)*.55,a*(1.-smoothstep(0.,.5,r)));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  }`, `attribute vec4 s;uniform float time,amt,px;varying float a;void main(){float k=fract(time*.9+s.x);float an=s.z*6.283;vec3 p=position+vec3(cos(an)*k*k*.75,5.4*(1.-exp(-k*2.6)),sin(an)*k*k*.75);
  a=amt*.2*(1.-k)*smoothstep(0.,.06,k);vec4 m=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;gl_PointSize=px*(.1+k*1.5)/-m.z;}`);

/* ---------- build ---------- */
export function buildStage({ tier, st, ledMap, palette, q = 1, reflectRes, shadowRes }) {
  // Plan 2 and 3 share the DJ-VX build. "pro" adds everything only Plan 3 has.
  const hi = true, pro = tier === 3, sculpted = pro && hasPeople(), venue = pro ? st.venue : 'studio', root = new THREE.Group(), ceiling = new THREE.Group(), updates = [], kit = new Kit(root, hi);
  setLevel(pro ? 2 : 1);
  kit.ceil = new Kit(ceiling, hi);
  kit.density = [0.65, 1, 1.5][q];
  root.add(ceiling);
  const S = { ...st, venue, hi, pro, outdoor: venue === 'lawn', night: pro ? st.night : true, dropT: 0, q };
  const env = VENUES[venue](kit, root, ceiling, S, updates);
  const R = rng(31), wedding = venue !== 'hall', plane = (w, h, m, p, r) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); o.position.set(...p); if (r) o.rotation.set(...r); o.receiveShadow = true; o.userData.ownMaterial = true; root.add(o); return o; };

  /* dance floor */
  const [fw, fd, fz] = env.floor;
  if (hi) {
    const map = env.floorTex.clone();
    map.repeat.set(S.outdoor ? 7 : 5, S.outdoor ? 5 : 4);
    map.needsUpdate = true;
    plane(fw, fd, new THREE.MeshStandardMaterial({ map, roughness: S.outdoor ? 0.45 : pro ? 0.13 : 0.2, metalness: 0 }), [0, 0.02, fz], [-Math.PI / 2, 0, 0]);
    for (const s of [-1, 1]) { kit.box(env.trim, [(s * fw) / 2, 0.02, fz], [0.09, 0.05, fd + 0.09]); kit.box(env.trim, [0, 0.02, fz + (s * fd) / 2], [fw + 0.09, 0.05, 0.09]); }
    if (!S.outdoor) for (let x = -fw / 2 + 1; x < fw / 2; x += 1) kit.box('black', [x, 0.021, fz], [0.006, 0.004, fd], undefined, undefined, true);
    root.add(gloss(fw, fd, [0, 0.03, fz], S.outdoor ? 0.35 : 0.75, S.outdoor ? 0.02 : 0.009, reflectRes));
  }

  /* deck: 2 x 1 m modules on legs, lacquer or marble top */
  const top = hi ? T.marble(venue === 'hall').clone() : null;
  if (top) { top.repeat.set(3.5, 1.75); top.needsUpdate = true; }
  plane(14, 7, new THREE.MeshStandardMaterial({ map: top, color: hi ? '#fff' : '#2a2526', roughness: hi ? 0.22 : 0.5 }), [0, 1.001, -3.5], [-Math.PI / 2, 0, 0]);
  kit.box('black', [0, 0.92, -3.5], [14, 0.15, 7]);
  if (hi) {
    if (q > 0) root.add(gloss(14, 7, [0, 1.006, -3.5], 0.6, 0.012, reflectRes));
    for (let x = -6; x <= 6; x += 2) kit.box('black', [x, 1.002, -3.5], [0.008, 0.004, 7], undefined, undefined, true);
    for (let z = -6; z < 0; z++) kit.box('black', [0, 1.002, z], [14, 0.004, 0.008], undefined, undefined, true);
    for (let x = -7; x <= 7; x += 2) for (const z of [-6.9, -3.5, -0.3]) kit.tube('alu', V(x * 0.98, 0, z), V(x * 0.98, 0.85, z), 0.024);
  }
  const trim = venue === 'hall' ? 'alu' : 'gold';
  for (const [p, s] of [[[0, 0.42, -0.02], [14, 0.84, 0.04]], [[-7, 0.42, -3.5], [0.04, 0.84, 7]], [[7, 0.42, -3.5], [0.04, 0.84, 7]]]) kit.box(wedding ? 'white' : 'lacquer', p, s);
  kit.box(trim, [0, 0.985, 0.02], [14.1, 0.05, 0.06]);
  kit.box(trim, [0, 0.04, 0.02], [14.1, 0.07, 0.05]);
  const strip = [];
  strip.push([[0, 0.93, 0.03], [14, 0.018, 0.012]]);
  if (hi) {
    for (let i = 0; i < 14; i++) for (const y of [0.16, 0.8]) kit.box(trim, [-6.5 + i, y, 0.008], [0.76, 0.018, 0.02]);
    for (let i = 0; i < 14; i++) for (const s of [-1, 1]) kit.box(trim, [-6.5 + i + s * 0.38, 0.48, 0.008], [0.018, 0.65, 0.02]);
  }
  /* stairs with handrails and lit nosings */
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
    const y = 0.8 - i * 0.2, z = 0.17 + i * 0.3;
    kit.box(wedding ? 'white' : 'black', [s * 5.3, y / 2, z], [1.5, y, 0.31]);
    kit.box(trim, [s * 5.3, y - 0.012, z + 0.15], [1.52, 0.03, 0.02]);
    if (hi) strip.push([[s * 5.3, y - 0.045, z + 0.16], [1.4, 0.012, 0.008]]);
    if (hi && i % 3 === 0) for (const e of [-0.72, 0.72]) kit.tube(trim, V(s * 5.3 + e, y, z), V(s * 5.3 + e, y + 0.95, z), 0.019);
    if (hi && i === 0) for (const e of [-0.72, 0.72]) for (const h of [0.95, 0.5]) kit.tube(trim, V(s * 5.3 + e, y + h, z), V(s * 5.3 + e, y - 0.6 + h, z + 0.9), 0.019);
  }
  const stripMat = new THREE.MeshBasicMaterial();
  strip.forEach(([p, s]) => kit.add(G.box(), stripMat, xf(p, s)));

  /* rigging */
  const tx = 7.35, zf = 0.55, zb = -6.65;
  for (const s of [-1, 1]) {
    for (const z of [zf, zb]) {
      kit.truss(V(s * tx, 0.06, z), V(s * tx, TOP + 0.3, z));
      kit.box('steel', [s * tx, 0.02, z], [0.85, 0.03, 0.85]);
      if (hi) {
        for (const a of [-1, 1]) for (const b of [-1, 1]) { kit.tube('steel', V(s * tx + a * 0.13, 0.75, z + b * 0.13), V(s * tx + a * 0.4, 0.05, z + b * 0.4), 0.018); kit.cyl('steel', [s * tx + a * 0.39, 0.06, z + b * 0.39], 0.035, 0.06); }
        kit.rbox('black', [s * tx, TOP, z], [0.5, 0.42, 0.5]);
        for (const y of [-0.17, 0.17]) kit.box('alu', [s * tx, TOP + y, z], [0.54, 0.05, 0.54]);
      }
    }
    kit.truss(V(s * tx, TOP, zb), V(s * tx, TOP, zf));
  }
  const spans = [[zf, 9.6], [-3, tx], [zb, tx]];
  spans.forEach(([z, w]) => kit.truss(V(-w, TOP, z), V(w, TOP, z)));
  if (hi) {
    // power and data looms along the truss, dropping down the back towers
    for (const [z, w] of spans) for (const o of [-0.05, 0.02, 0.08]) {
      let a = V(-w, TOP + 0.13, z + o);
      for (let x = -w + 0.6; x <= w; x += 0.6) { const b = V(x, TOP + 0.12 + R() * 0.03, z + o + (R() - 0.5) * 0.04); kit.tube('black', a, b, 0.012, true); a = b; }
    }
    for (const s of [-1, 1]) for (const o of [-0.08, 0, 0.08]) kit.tube('black', V(s * (tx + 0.17), TOP, zb + o), V(s * (tx + 0.17), 0.05, zb + o), 0.016, true);
    // chain hoists
    for (const x of [-5, 0, 5]) for (const z of [zf, zb]) if (!S.outdoor) {
      kit.rbox('black', [x, TOP + 0.6, z], [0.2, 0.36, 0.22]);
      kit.tube('steel', V(x, TOP + 0.8, z), V(x, env.height - 0.3, z), 0.01);
      kit.tube('steel', V(x, TOP + 0.45, z), V(x - 0.13, TOP + 0.14, z), 0.012);
      kit.tube('steel', V(x, TOP + 0.45, z), V(x + 0.13, TOP + 0.14, z), 0.012);
    }
  }
  if (S.outdoor) {
    // arched weather roof
    const arc = (z) => Array.from({ length: 13 }, (_, i) => { const a = Math.PI * (i / 12); return V(-Math.cos(a) * 7.5, TOP + 0.4 + Math.sin(a) * 1.9, z); });
    for (const z of [0.55, -3, -6.65]) { const p = arc(z); for (let i = 0; i < 12; i++) kit.tube('alu', p[i], p[i + 1], 0.04); }
    const g = new THREE.CylinderGeometry(1, 1, 7.9, 40, 1, true, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2);
    const roof = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#efe9df', roughness: 0.8, side: THREE.DoubleSide }));
    roof.scale.set(7.55, 1.95, 1);
    roof.position.set(0, TOP + 0.45, -3);
    roof.castShadow = roof.receiveShadow = true;
    roof.userData.ownMaterial = true;
    root.add(roof);
  }

  /* LED wall */
  const pal = palette.map((c) => new THREE.Color(c)), art = { gain: { value: 1.35 }, time: { value: 0 }, beat: { value: 0 }, club: { value: venue === 'hall' ? 1 : 0 }, aspect: { value: st.ledW / st.ledH }, solid: { value: 0 }, c0: { value: pal[0] }, c1: { value: pal[1] }, c2: { value: pal[2] } };
  const { ledW: lw, ledH: lh } = st, lb = pro ? 1.95 : 1.45, ly = lb + lh / 2, lz = -5.7, led = [];
  const pair = /\S\s*(&|\+|\band\b)\s*\S/i.test(st.text) && venue !== 'hall';
  const screen = (w, h, rect, m4, letters = false) => {
    const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), pro ? proLedMaterial(ledMap, w, h, rect, art, letters) : ledMaterial(ledMap, w, h, rect, hi));
    o.applyMatrix4(m4);
    o.userData.ownMaterial = true;
    root.add(o);
    led.push(o);
  };
  screen(lw, lh, [0, 0, 1, 1], xf([0, ly, lz]), true);
  kit.box('black', [0, ly, lz - 0.06], [lw + 0.03, lh + 0.03, 0.1]);
  kit.box('black', [0, (1 + lb) / 2, lz - 0.05], [lw + 0.2, lb - 1.01, 0.5]);
  if (hi) {
    for (let x = 0; x < lw * 2; x++) for (let y = 0; y < lh * 2; y++) { kit.rbox('steel', [-lw / 2 + 0.25 + x * 0.5, lb + 0.25 + y * 0.5, lz - 0.14], [0.46, 0.46, 0.05]); kit.box('black', [-lw / 2 + 0.25 + x * 0.5, lb + 0.25 + y * 0.5, lz - 0.2], [0.18, 0.26, 0.08], undefined, undefined, true); }
    for (let x = -lw / 2 + 0.5; x < lw / 2; x += 2) { kit.truss(V(x, 1, lz - 0.55), V(x, lb + lh, lz - 0.55)); kit.tube('alu', V(x, lb + lh * 0.7, lz - 0.6), V(x, 1.02, lz - 1.15), 0.024); }
    // vertical LED blades either side
    if (lw <= 11) for (const s of [-1, 1]) for (const k of [0, 1]) {
      const x = s * (lw / 2 + 0.5 + k * 0.78), h = Math.min(lh, 4) - k * 0.5;
      if (Math.abs(x) > 6.7) continue;
      const m = xf([x, 1.05 + h / 2, lz + 0.45 + k * 0.4], 1, [0, -s * 0.35, 0]);
      screen(0.5, h, [s < 0 ? 0.02 : 0.9, 0, 0.08, 1], m);
      kit.at(m, () => { kit.box('black', [0, 0, -0.05], [0.53, h + 0.03, 0.09]); kit.box('steel', [0, -h / 2 + 0.01, -0.2], [0.5, 0.03, 0.6]); });
    }
  }

  /* sound */
  const n = st.sound;
  for (const s of [-1, 1]) {
    const x = s * 8.85;
    if (hi) {
      kit.box('steel', [x, TOP - 0.62, zf], [0.72, 0.07, 0.9]);
      kit.rbox('black', [x, TOP - 0.32, zf], [0.2, 0.3, 0.2]);
      kit.tube('steel', V(x, TOP - 0.15, zf), V(x, TOP - 0.6, zf), 0.012);
    }
    let y = TOP - 0.68, z = zf, a = 0.02;
    for (let i = 0; i < n; i++) {
      a += [0, 0.017, 0.026, 0.044, 0.07, 0.1, 0.14, 0.17][i];
      y -= 0.153 * Math.cos(a);
      z -= 0.153 * Math.sin(a) * 0.9;
      kit.at(xf([x, y, z], 1, [a, -s * 0.12, 0]), () => {
        kit.add(G.array(), 'black', xf([0, 0, 0]));
        kit.add(G.plane(), 'grille', xf([0, 0, 0.262], [0.69, 0.275, 1]));
        if (hi) for (const e of [-1, 1]) { kit.box('steel', [e * 0.363, 0, 0.14], [0.012, 0.27, 0.07]); kit.box('steel', [e * 0.33, 0, -0.2], [0.012, 0.2, 0.05]); kit.cyl('alu', [e * 0.372, 0.09, 0.14], 0.012, 0.02, [0, 0, Math.PI / 2]); }
      });
      y -= 0.153 * Math.cos(a);
      z -= 0.153 * Math.sin(a) * 0.9;
    }
    // subs
    const rows = Math.max(1, Math.round(n / 4));
    for (let r = 0; r < rows; r++) for (let c = 0; c < 2; c++) kit.at(xf([s * (8.25 + c * 1.12), 0.31 + r * 0.58, 0.75]), () => {
      kit.rbox('black', [0, 0, 0], [1.08, 0.56, 0.78]);
      kit.add(G.plane(), 'grille', xf([0, 0, 0.393], [1.0, 0.48, 1]));
      if (hi) { kit.box('steel', [0, -0.2, 0.396], [0.14, 0.04, 0.006]); for (const e of [-1, 1]) kit.rbox('steel', [e * 0.541, 0.06, 0], [0.012, 0.1, 0.22]); }
    });
    // deck monitors and front fills
    if (hi) {
      kit.at(xf([s * 2.4, 1.17, -3.0], 1, [0, -s * 0.6 + Math.PI, 0]), () => { kit.rbox('black', [0, 0, 0], [0.62, 0.34, 0.42], [-0.5, 0, 0]); kit.add(G.plane(), 'grille', xf([0, 0.1, 0.185], [0.56, 0.32, 1], [-0.5, 0, 0])); });
      kit.at(xf([s * 2.3, 1.12, -0.35]), () => { kit.rbox('black', [0, 0, 0], [0.5, 0.22, 0.26]); kit.add(G.plane(), 'grille', xf([0, 0, 0.132], [0.46, 0.18, 1])); });
    }
  }

  /* DJ booth: three LED faces, players, mixer, DJ */
  const rise = pro ? 0.42 : 0;
  if (pro) {
    kit.box(wedding ? 'white' : 'lacquer', [0, 1.21, -3.15], [4.5, 0.42, 2.3]);
    plane(4.5, 2.3, new THREE.MeshStandardMaterial({ map: top, roughness: 0.15 }), [0, 1.425, -3.15], [-Math.PI / 2, 0, 0]);
    kit.box(wedding ? 'white' : 'lacquer', [0, 1.105, -1.85], [5.1, 0.21, 0.42]);
    for (const [y, z, w] of [[1.405, -1.985, 4.5], [1.195, -1.625, 5.1]]) { kit.box(trim, [0, y + 0.012, z], [w + 0.03, 0.022, 0.035]); kit.add(G.box(), stripMat, xf([0, y - 0.022, z + 0.012], [w, 0.016, 0.01])); }
    for (const s of [-1, 1]) kit.add(G.box(), stripMat, xf([s * 2.262, 1.38, -3.15], [0.01, 0.016, 2.3]));
  }
  kit.at(xf([0, 1 + rise, -2.5]), () => {
    const bw = 2.1, a = 0.5, sx = bw / 2 + 0.42, sz = -0.23;
    const face = (w, rect, m) => { screen(w, 0.94, rect, new THREE.Matrix4().multiplyMatrices(kit.base, m), w > 1 && pair); kit.at(m, () => { kit.box('lacquer', [0, 0, -0.045], [w + 0.05, 1.03, 0.08]); for (const y of [-0.505, 0.505]) kit.box(trim, [0, y, 0.0], [w + 0.06, 0.025, 0.05]); }); };
    face(bw, pro ? [0.29, 0.485, 0.42, 0.43] : [0.25, 0.3, 0.5, 0.35], xf([0, 0.53, 0]));
    face(0.92, [0.03, 0.3, 0.22, 0.35], xf([-sx, 0.53, sz], 1, [0, -a, 0]));
    face(0.92, [0.75, 0.3, 0.22, 0.35], xf([sx, 0.53, sz], 1, [0, a, 0]));
    kit.rbox('lacquer', [0, 1.06, -0.42], [2.9, 0.05, 0.85]);
    for (const s of [-1, 1]) kit.at(xf([s * 0.56, 1.085, -0.4]), () => {
      kit.rbox('black', [0, 0.055, 0], [0.33, 0.11, 0.42]);
      if (!hi) return;
      kit.cyl('steel', [0, 0.117, -0.05], 0.112, 0.02);
      kit.cyl('black', [0, 0.13, -0.05], 0.096, 0.012);
      kit.add(G.ring(), 'glow', xf([0, 0.129, -0.05], [0.104, 0.07, 0.104]), new THREE.Color('#ff3b3b').multiplyScalar(2));
      kit.cyl('glow', [0, 0.138, -0.05], 0.03, 0.003, undefined, new THREE.Color('#4fb7ff').multiplyScalar(1.5));
      kit.box('glow', [0, 0.17, 0.17], [0.24, 0.1, 0.008], [0.6, 0, 0], new THREE.Color('#2c6fd0').multiplyScalar(1.2));
      kit.box('black', [0, 0.166, 0.178], [0.27, 0.13, 0.014], [0.6, 0, 0]);
      kit.box('black', [0.14, 0.118, -0.05], [0.014, 0.012, 0.2]);
      for (const [x, c] of [[-0.13, '#24e06a'], [-0.13, '#ff9d2e']]) kit.cyl('glow', [x, 0.114, c === '#24e06a' ? -0.18 : -0.12], 0.016, 0.01, undefined, new THREE.Color(c).multiplyScalar(2.2));
      for (let i = 0; i < 8; i++) kit.box('glow', [-0.1 + i * 0.028, 0.113, 0.1], [0.02, 0.006, 0.02], undefined, new THREE.Color(['#ff4d6d', '#ffb02e', '#38d9ff', '#7dff6b'][i % 4]).multiplyScalar(1.6), true);
    });
    if (hi) {
      kit.rbox('black', [0, 1.14, -0.4], [0.33, 0.11, 0.42]);
      for (let c = 0; c < 4; c++) { for (let r = 0; r < 5; r++) kit.cyl('alu', [-0.11 + c * 0.073, 1.205, -0.24 - r * 0.045], 0.011, 0.024); kit.box('alu', [-0.11 + c * 0.073, 1.2, -0.52], [0.026, 0.02, 0.014]); kit.box('glow', [-0.085 + c * 0.073, 1.197, -0.38], [0.006, 0.004, 0.1], undefined, new THREE.Color('#5dff8a').multiplyScalar(1.8), true); }
      kit.at(xf([1.08, 1.09, -0.42], 1, [0, -0.35, 0]), () => { for (const e of [-0.14, 0.14]) kit.tube('steel', V(e, 0, 0), V(e, 0.2, 0.04), 0.008); kit.box('steel', [0, 0.21, 0], [0.34, 0.014, 0.24]); kit.box('steel', [0, 0.32, 0.13], [0.34, 0.22, 0.01], [0.2, 0, 0]); kit.box('glow', [0, 0.32, 0.122], [0.32, 0.2, 0.004], [0.2, 0, 0], '#46586e'); });
      kit.tube('steel', V(-1.1, 1.08, -0.3), V(-1.02, 1.42, -0.5), 0.008);
      kit.tube('black', V(-1.02, 1.42, -0.5), V(-0.9, 1.45, -0.62), 0.018);
      flowers(kit, [-1.45, 1.08, -0.35], [0.2, 0.2, 0.2], wedding ? 22 : 0, 5);
    }
    if (sculpted) buildDJ(root, new THREE.Matrix4().multiplyMatrices(kit.base, xf([0, 0, -1.02], 1.02)));
    else {
      const P = person('dj'), m = xf([0, 0, -1.08], 1.04);
      kit.add(P.cloth, 'cloth', m, '#17171b'); kit.add(P.skin, 'skin', m, '#8a5a3c'); kit.add(P.hair, 'hair', m);
    }
    if (!sculpted) { for (const s of [-1, 1]) kit.cyl('black', [s * 0.1, 1.7, -1.07], 0.045, 0.04, [0, 0, Math.PI / 2]); kit.at(xf([0, 1.7, -1.07], 1, [Math.PI / 2, 0, 0]), () => kit.add(geo('band', () => new THREE.TorusGeometry(0.115, 0.012, 8, 24, Math.PI).rotateX(-Math.PI / 2)), 'black', xf([0, 0, 0]))); }
  });

  /* flowers and fairy-lit columns for weddings */
  if (wedding) {
    for (let i = 0; i < 9; i++) { const x = -3.9 + i * 0.975; if (Math.abs(x) < 4.1) flowers(kit, [x, 1.0, -0.12], [0.55, 0.2 + 0.1 * Math.abs(Math.sin(i * 1.7)), 0.22], 46, 300 + i * 11); }
    for (const s of [-1, 1]) for (const [x, h] of [[6.1, 2.6], [5.1, 1.8]]) {
      const z = -1.4 - (6.1 - x) * 1.4;
      kit.cyl('gold', [s * x, 1.04, z], 0.27, 0.08);
      kit.cyl('glass', [s * x, 1 + h / 2, z], 0.17, h);
      kit.cyl('gold', [s * x, 1 + h, z], 0.22, 0.06);
      for (let i = 0; i < 80; i++) { const a = i * 2.4; kit.add(G.dot(), 'glow', xf([s * x + Math.cos(a) * 0.12, 1.1 + (i / 80) * (h - 0.15), z + Math.sin(a) * 0.12], 0.011), new THREE.Color('#ffc26b').multiplyScalar(4), true); }
      flowers(kit, [s * x, 1.15 + h, z], [0.5, 0.46, 0.5], 130, 60 + (x * 10) | 0);
    }
  }

  /* backstage and front-of-house detail */
  if (hi) {
    for (const [x, z, w] of [[-9.6, -3.4, 1.2], [-9.5, -5, 0.9], [9.6, -4.2, 1.2]]) {
      kit.rbox('black', [x, 0.52, z], [w, 0.8, 0.7]);
      for (const e of [-1, 1]) for (const f of [-1, 1]) { kit.box('alu', [x + (e * w) / 2, 0.52, z + f * 0.35], [0.03, 0.82, 0.03]); kit.add(G.ball(), 'black', xf([x + e * (w / 2 - 0.12), 0.06, z + f * 0.25], 0.06)); }
      for (const y of [0.12, 0.72, 0.92]) for (const f of [-1, 1]) kit.box('alu', [x, y, z + f * 0.352], [w, 0.028, 0.012]);
    }
    kit.at(xf([0, 0, 14.6], 1, [0, Math.PI, 0]), () => { // FOH console
      kit.box('black', [0, 0.45, 0], [2.6, 0.9, 0.8]);
      kit.rbox('black', [-0.45, 0.98, 0], [1.3, 0.12, 0.65], [0.12, 0, 0]);
      for (let i = 0; i < 24; i++) kit.box('glow', [-1.02 + i * 0.05, 1.075, -0.12], [0.02, 0.006, 0.02], undefined, new THREE.Color(['#4de07f', '#e0b24d', '#4da9e0'][i % 3]), true);
      kit.box('glow', [-0.45, 1.24, 0.3], [0.7, 0.24, 0.01], [-0.25, 0, 0], '#31475e');
      kit.box('black', [0.75, 1.15, 0.1], [0.62, 0.4, 0.03]);
      kit.box('glow', [0.75, 1.15, 0.082], [0.58, 0.35, 0.004], undefined, '#54421f');
    });
  }

  /* Plan 3 show rig: halo rings, pixel tubes, lit towers, light curtain, stage dressing */
  let tubes = null, confetti = null;
  if (pro) {
    for (const [r, y, z, tilt] of [[2.5, 6.35, -2.3, 0.2], [1.7, 5.75, -2.3, -0.16]]) {
      kit.at(xf([0, y, z], 1, [tilt, 0, 0]), () => {
        for (const [a, b] of [[0.1, 0.1], [-0.1, 0.1], [0, -0.07]]) kit.add(geo('halo' + r + a + b, () => new THREE.TorusGeometry(r + a, 0.021, 8, 96).rotateX(Math.PI / 2).translate(0, b, 0)), 'alu', xf([0, 0, 0]));
        kit.add(geo('haloLed' + r, () => new THREE.TorusGeometry(r, 0.03, 8, 120).rotateX(Math.PI / 2).translate(0, -0.1, 0)), stripMat, xf([0, 0, 0]));
        const n = Math.round(r * 18), P = (i, o, h) => { const a = (i / n) * 6.2832; return V(Math.cos(a) * (r + o), h, Math.sin(a) * (r + o)); };
        for (let i = 0; i < n; i++) { kit.tube('alu', P(i, i % 2 ? 0.1 : -0.1, 0.1), P(i + 1, i % 2 ? -0.1 : 0.1, 0.1), 0.009, true); kit.tube('alu', P(i, i % 2 ? 0.1 : -0.1, 0.1), P(i + 0.5, 0, -0.07), 0.009, true); }
      });
      for (let i = 0; i < 4; i++) { const a = 0.785 + i * 1.5708, x = Math.cos(a) * r, zz = Math.sin(a) * r; kit.tube('steel', V(x, y - zz * Math.sin(tilt) + 0.1, z + zz), V(x, TOP + 0.05, z + zz), 0.007); }
    }
    // truss towers glow from inside
    for (const s of [-1, 1]) for (const z of [zf, zb]) kit.add(G.wire(), stripMat, xf([s * tx, 3.8, z], [0.022, 7.2, 0.022]));
    // hanging pixel tubes, 12 cells each
    const spec = [];
    for (const s of [-1, 1]) [[5.15, 1.7], [5.65, 2.5], [6.15, 1.9], [6.65, 2.9]].forEach(([x, l], i) => { for (const z of [-4.1]) { spec.push([s * x, z, l, i]); kit.tube('steel', V(s * x, TOP - 0.1, z), V(s * x, TOP - 0.6, z), 0.005, true); kit.cyl('black', [s * x, TOP - 0.62, z], 0.034, 0.09); kit.cyl('black', [s * x, TOP - 0.7 - l, z], 0.034, 0.07); } });
    kit.truss(V(-tx, TOP, -4.1), V(tx, TOP, -4.1));
    tubes = new THREE.InstancedMesh(G.tube(), new THREE.MeshBasicMaterial(), spec.length * 12);
    tubes.userData.ownMaterial = true; tubes.userData.spec = spec; root.add(tubes);
    spec.forEach(([x, z, l], i) => { for (let k = 0; k < 12; k++) tubes.setMatrixAt(i * 12 + k, xf([x, TOP - 0.68 - (k + 0.5) * (l / 12), z], [0.027, l / 12, 0.027])); });
    if (wedding) for (let i = 0; i < 64; i++) { // curtain of fairy lights behind the wall
      const x = -7 + (i / 63) * 14; if (Math.abs(x) < lw / 2 - 0.2) continue;
      for (let y = 1.2; y < 7.2; y += 0.17) kit.add(G.dot(), 'glow', xf([x + Math.sin(y * 3 + i) * 0.02, y + R() * 0.05, -6.95 + R() * 0.04], 0.0085 + R() * 0.004), new THREE.Color('#ffbe68').multiplyScalar(2.5 + R() * 5), true);
    }
    // stage dressing: vocal mic, stage boxes, cable runs, set list, water
    kit.cyl('black', [2.7, 1.02, -1.15], 0.14, 0.025); kit.tube('steel', V(2.7, 1.02, -1.15), V(2.7, 2.42, -1.15), 0.011); kit.tube('steel', V(2.7, 2.4, -1.15), V(2.72, 2.52, -0.98), 0.009); kit.cyl('black', [2.72, 2.54, -0.93], 0.02, 0.15, [1.2, 0, 0]); kit.add(G.ball(), 'steel', xf([2.725, 2.565, -0.85], 0.028));
    for (const s of [-1, 1]) { kit.rbox('black', [s * 3.3, 1.07, -4.6], [0.44, 0.14, 0.3]); for (let i = 0; i < 8; i++) kit.cyl('steel', [s * 3.3 - 0.16 + i * 0.045, 1.09, -4.445], 0.014, 0.02, [Math.PI / 2, 0, 0]); }
    const cable = (a, b, sag) => { let p = a; for (let i = 1; i <= 14; i++) { const k = i / 14, n = a.clone().lerp(b, k); n.x += Math.sin(k * 9 + sag) * 0.12; n.z += Math.sin(k * 6.2 + sag * 2) * 0.16; kit.tube('black', p, n, 0.009, true); p = n; } };
    cable(V(2.7, 1.015, -1.25), V(3.3, 1.015, -4.4), 1); cable(V(-2.4, 1.015, -3.1), V(-3.3, 1.015, -4.4), 2); cable(V(2.4, 1.015, -3.1), V(3.3, 1.015, -4.4), 3); cable(V(-3.3, 1.015, -4.8), V(-6.6, 1.015, -6.5), 4); cable(V(3.3, 1.015, -4.8), V(6.6, 1.015, -6.5), 5);
    confetti = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.035, 0.055), new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { time: { value: 0 }, amt: { value: 0 } },
      vertexShader: 'uniform float time,amt;varying vec3 c;float h(float n){return fract(sin(n*91.7)*4375.5);}void main(){float i=float(gl_InstanceID),k=fract(time*.11*(.8+.4*h(i))+h(i+.3));vec3 o=vec3((h(i+1.)-.5)*13.,8.6-k*8.6,-3.+h(i+2.)*14.);o.x+=sin(time*1.7+i)*.4;o.z+=cos(time*1.3+i*2.)*.3;float a=time*(3.+4.*h(i+5.))+i,b=time*(2.+3.*h(i+7.));vec3 p=position;p.yz=mat2(cos(a),sin(a),-sin(a),cos(a))*p.yz;p.xz=mat2(cos(b),sin(b),-sin(b),cos(b))*p.xz;c=mix(vec3(1.,.72,.3),h(i+4.)>.5?vec3(.75,.05,.12):vec3(1.,.93,.82),step(.45,h(i+3.)))*(.25+1.6*pow(abs(cos(a)*cos(b)),3.));p*=step(h(i+9.),amt);gl_Position=projectionMatrix*viewMatrix*vec4(p+o,1.);}',
      fragmentShader: 'varying vec3 c;void main(){gl_FragColor=vec4(c,1.);}' }), 1800);
    confetti.userData.ownMaterial = true; confetti.frustumCulled = false; confetti.visible = false; root.add(confetti);
  }

  /* fixtures */
  const fx = [], add = (x, y, z, aim, wide, up) => fx.push({ x, y, z, aim, wide, up, u: x / 7 });
  const m1 = hi ? 9 : 5, m2 = hi ? 8 : 5;
  for (let i = 0; i < m1; i++) { const x = -6 + (12 * i) / (m1 - 1); add(x, TOP - 0.34, zf, [x * 1.35, 0, 7 + Math.abs(x) * 0.35], 0.62); }
  for (let i = 0; i < m2; i++) { const x = -6.2 + (12.4 * i) / (m2 - 1); add(x, TOP - 0.34, -3, [x * 1.9, 0.5, 10], 0.5); }
  if (hi) {
    for (let i = 0; i < 6; i++) { const x = -6 + (12 * i) / 5; add(x, TOP - 0.34, zb, [x * 2.3, 2.5, 13], 0.42); }
    for (const s of [-1, 1]) for (const [x, z] of [[4.4, -4.7], [5.6, -4.3], [6.5, -3.4]]) add(s * x, 1.2, z, [s * (x + 3.4), 9, 2.5], 0.36, true);
  }
  for (const f of fx) {
    kit.rbox('black', [f.x, f.y + (f.up ? -0.06 : 0.07), f.z], [0.32, 0.15, 0.24]);
    if (hi && !f.up) for (const e of [-0.09, 0.09]) kit.tube('steel', V(f.x + e, f.y + 0.13, f.z), V(f.x + e, f.y + 0.24, f.z), 0.014);
  }
  const heads = new Fixtures(root, fx, hi, pro, q);
  // PAR wash and audience blinders
  const parMat = new THREE.MeshBasicMaterial(), blindMat = new THREE.MeshBasicMaterial();
  if (hi) {
    for (let i = 0; i < 8; i++) kit.at(xf([-5.25 + i * 1.5, TOP - 0.3, zf - 0.05], 1, [-0.65, 0, 0]), () => {
      kit.cyl('black', [0, 0, 0], 0.115, 0.2);
      for (let k = 0; k < 7; k++) kit.add(G.cyl(), parMat, xf([k ? Math.cos(k * 1.047) * 0.066 : 0, -0.103, k ? Math.sin(k * 1.047) * 0.066 : 0], [0.026, 0.006, 0.026]), null, true);
      kit.tube('steel', V(-0.13, 0.02, 0), V(-0.05, 0.24, 0), 0.01, true); kit.tube('steel', V(0.13, 0.02, 0), V(0.05, 0.24, 0), 0.01, true);
    });
    for (const x of [-6.75, 6.75]) kit.at(xf([x, TOP - 0.45, zf + 0.2], 1, [0.35, 0, 0]), () => { kit.rbox('black', [0, 0, 0], [0.42, 0.62, 0.14]); for (const a of [-0.1, 0.1]) for (const b of [-0.18, 0, 0.18]) kit.add(G.cyl(), blindMat, xf([a, b, 0.072], [0.075, 0.01, 0.075], [Math.PI / 2, 0, 0])); });
  }

  /* lasers, cold sparks, cryo jets */
  let laser, spark, jet;
  if (hi) {
    laser = new THREE.InstancedMesh(geo('laser', () => new THREE.CylinderGeometry(0.009, 0.016, 1, 5, 1, true).translate(0, -0.5, 0)), new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), 44);
    laser.userData.ownMaterial = true; laser.frustumCulled = false; laser.visible = false; laser.renderOrder = 6;
    spark = sparks([[-3.4, 1.15, -0.5], [-1.7, 1.15, -0.9], [1.7, 1.15, -0.9], [3.4, 1.15, -0.5]]);
    jet = jets([[-4.4, 1.1, -0.6], [4.4, 1.1, -0.6]]);
    root.add(laser, spark, jet);
    for (const x of [-3.4, -1.7, 1.7, 3.4]) kit.rbox('black', [x, 1.07, Math.abs(x) > 3 ? -0.5 : -0.9], [0.2, 0.15, 0.24]);
  }

  /* guests */
  const crowd = sculpted ? buildGuests(root, { wedding, fw, fz, fd, near: [0, 26, 70][q] }) : buildCrowd(root, st.crowd, hi, wedding, fw, fz, fd);

  /* light */
  const L = {};
  const spot = (c, i, p, t, ang, pen = 0.9) => { const l = new THREE.SpotLight(c, i, 0, ang, pen, 1.6); l.position.set(...p); l.target.position.set(...t); root.add(l, l.target); return l; };
  L.hemi = new THREE.HemisphereLight(S.outdoor && !S.night ? '#ffd9c0' : env.glow, S.outdoor ? '#33401f' : '#241612', 0);
  root.add(L.hemi);
  if (S.outdoor && !S.night) {
    L.key = new THREE.DirectionalLight('#ffb277', 2.6);
    L.key.position.set(-15, 10, -5);
    const c = L.key.shadow.camera; c.left = -16; c.right = 16; c.top = 16; c.bottom = -10; c.far = 50;
    root.add(L.key, L.key.target); L.key.target.position.set(0, 0, 5);
  } else L.key = spot('#ffe3c4', pro ? 100 : 140, [3.5, Math.min(env.height - 0.6, 9.2), 11.5], [0, 1.6, -2.4], 0.5);
  if (hi) { L.key.castShadow = true; L.key.shadow.mapSize.set(shadowRes, shadowRes); L.key.shadow.bias = -0.0004; L.key.shadow.normalBias = 0.03; }
  L.wash = [spot('#fff', 0, [-4.5, TOP - 0.3, 0.4], [-2.5, 0, 6], 0.62), spot('#fff', 0, [4.5, TOP - 0.3, 0.4], [2.5, 0, 6], 0.62), spot('#fff', 0, [0, TOP - 0.3, -2.8], [0, 1, -4], 0.95)];
  if (pro && q > 0) for (const w of L.wash.slice(0, 2)) { w.castShadow = true; w.shadow.mapSize.set(shadowRes / 2, shadowRes / 2); w.shadow.bias = -0.0006; w.shadow.normalBias = 0.03; }
  if (hi && q > 0) { L.back = spot('#fff', 0, [0, TOP - 0.2, zb], [0, 1.2, 0.5], 0.8); L.wash.push(L.back); }
  L.led = new THREE.RectAreaLight('#fff', 0, lw, lh);
  L.led.position.set(0, ly, lz + 0.05);
  L.led.lookAt(0, ly - 0.6, 10);
  root.add(L.led);
  if (hi && !S.outdoor) for (const z of q ? [4, 14] : [8]) { const p = new THREE.PointLight(pro ? new THREE.Color(env.glow).lerp(WHITE, 0.55) : env.glow, S.night ? (pro ? 20 : 26) : 130, 0, 1.7); p.position.set(0, 6.7, z); root.add(p); }
  if (S.outdoor) { const p = new THREE.PointLight('#ffb468', S.night ? 45 : 8, 0, 1.7); p.position.set(0, 4.6, 9); root.add(p); }
  L.hemi.intensity = !pro ? 0.12 : S.outdoor ? (S.night ? 0.1 : 0.95) : S.night ? 0.1 : 0.75;

  if (hi) {
    // Only lit during a photo render, where it is sampled over the whole ceiling.
    L.dome = spot(S.outdoor ? (S.night ? '#8fa6d8' : '#cfdcf5') : env.glow, 0, [0, 9, 6], [0, 0, 2], 1.25, 1);
    L.dome.visible = false;
    L.dome.castShadow = true;
    L.dome.shadow.mapSize.set(1024, 1024);
    L.dome.shadow.bias = -0.0005; L.dome.shadow.normalBias = 0.05;
  }
  const keyAt = L.key.position.clone(), hemi0 = L.hemi.intensity;
  function photo(on) {
    L.dome.visible = on;
    L.dome.intensity = S.outdoor ? (S.night ? 30 : 110) : S.night ? 42 : 170;
    L.hemi.intensity = hemi0 * (on ? 0.5 : 1);
    if (pro && heads.pool) heads.pool.visible = !on; // real, shadowed pools replace the painted ones
    if (pro && on && !shots.length) for (let i = 0; i < 2; i++) { const l = spot('#fff', 0, [0, TOP, 0], [0, 0, 5], 0.05, 0.7); l.castShadow = true; l.shadow.mapSize.set(1024, 1024); l.shadow.bias = -0.0006; l.shadow.normalBias = 0.02; shots.push(l); }
  }
  const shots = [];
  let turn = 0;
  function jitter(a, b, c, d) {
    // Each pass lights the scene with two different fixtures, so over the whole exposure every
    // moving head throws real light and real shadows.
    for (const l of shots) { const i = turn++ % fx.length, f = fx[i], v = heads.dirs[i]; l.position.set(f.x + (a - 0.5) * 0.12, f.y + (f.up ? 0.3 : -0.3), f.z + (b - 0.5) * 0.12); l.target.position.copy(l.position).addScaledVector(v, 10); l.angle = Math.atan(f.wide / 14) * 1.25; l.color.set(SWATCHES[S.swatch][i % 2 ? 2 : 1]); l.intensity = heads.level[i] * 60 * fx.length; }
    const r = S.outdoor && !S.night ? 0.5 : 0.65;
    L.key.position.set(keyAt.x + (a - 0.5) * r, keyAt.y + (b - 0.5) * r, keyAt.z + (c - 0.5) * r);
    L.dome.position.set((b - 0.5) * 20, Math.min(env.height - 1.2, 11), -4 + d * 20);
    L.dome.target.position.set((b - 0.5) * 8, 0, 1 + d * 6);
  }

  kit.flush();
  kit.ceil.flush();

  const col = new THREE.Color(), col2 = new THREE.Color();
  function update(t, dt, { beat, ledColor, fx: F, live, camY }) {
    Object.assign(S, { swatch: live.swatch, dmx: pro ? live.dmx : 'PULSE', calm: live.calm, dropT: pro ? F.drop : 0 });
    ceiling.visible = camY < env.height - 0.2;
    updates.forEach((f) => f(t, dt));
    heads.update(t, dt, beat, S);
    const [, A, B] = SWATCHES[S.swatch], day = !S.night, k = day ? 0.35 : 1;
    col.set(A); col2.set(B);
    stripMat.color.copy(col).multiplyScalar(1.6 + beat);
    parMat.color.copy(col).multiplyScalar(1.5 + 2 * beat);
    blindMat.color.set('#ffcf8f').multiplyScalar(0.25 + F.drop * 14);
    L.wash.forEach((l, i) => { l.color.copy(i % 2 ? col2 : col); if (pro) l.color.lerp(WHITE, i === 3 ? 0.2 : 0.5); l.intensity = (hi ? [105, 105, 90, 120][i] : 90) * k * (0.6 + 0.55 * beat + F.drop); });
    L.led.color.copy(ledColor);
    L.led.intensity = (hi ? 7.5 : 5) * (day ? 0.5 : 1);
    if (pro) {
      art.time.value = t; art.beat.value = beat; art.solid.value = live.image ? 1 : 0; art.gain.value = day ? 1.5 : 1.35;
      const c3 = new THREE.Color();
      tubes.userData.spec.forEach(([x, , , i], n) => { for (let k = 0; k < 12; k++) { const w = Math.pow(0.5 + 0.5 * Math.sin(t * 3.2 - k * 0.55 + i * 0.9 + (x < 0 ? 0 : 0.0)), 3); tubes.setColorAt(n * 12 + k, c3.copy(col).lerp(col2, k / 11).multiplyScalar(0.25 + (2.2 + 2.4 * beat) * w)); } });
      tubes.instanceColor.needsUpdate = true;
      confetti.visible = F.confetti > 0.01; confetti.material.uniforms.time.value = t; confetti.material.uniforms.amt.value = F.confetti;
    }
    if (hi) {
      laser.visible = F.laser > 0.01;
      if (laser.visible) {
        laser.material.color.set('#36ff6a').multiplyScalar(2.4 * F.laser);
        for (let i = 0; i < 44; i++) {
          const s = i % 2 ? 1 : -1, j = (i >> 1) - 10.5, a = j * 0.085 * (0.7 + 0.3 * Math.sin(t * 1.3)) - s * 0.28, e = Math.sin(t * 1.1 + s) * 0.13 - 0.07 + Math.sin(j * 0.6 + t * 2) * 0.03;
          const d = V(Math.sin(a), e, Math.cos(a)).normalize();
          laser.setMatrixAt(i, new THREE.Matrix4().compose(V(s * 5, TOP - 0.55, -2.8), new THREE.Quaternion().setFromUnitVectors(V(0, -1, 0), d), V(1, 26, 1)));
        }
        laser.instanceMatrix.needsUpdate = true;
      }
      for (const [o, v] of [[spark, F.spark], [jet, F.drop]]) { o.visible = v > 0.01; o.material.uniforms.time.value = t; o.material.uniforms.amt.value = v; }
    }
    sculpted ? crowd(t, live.crowd, F.roar + beat * 0.12) : crowd(t, beat, live.crowd, 0);
  }
  return { root, env, S, pro, update, photo, jitter, setPx: (h) => { if (hi) for (const o of [spark, jet]) o.material.uniforms.px.value = h; } };
}

function buildCrowd(root, count, hi, wedding, fw, fz, fd) {
  const R = rng(2027), N = 180, spots = [], cols = 15, rows = 12;
  for (let i = 0; i < cols * rows; i++) {
    const c = i % cols, r = (i / cols) | 0;
    spots.push({ x: (c - (cols - 1) / 2) * ((fw - 0.9) / cols) + (R() - 0.5) * 0.5, z: fz - fd / 2 + 1 + r * ((fd - 1.4) / rows) + (R() - 0.5) * 0.5, ry: Math.PI + (R() - 0.5) * 0.9, s: 0.93 + R() * 0.13, ph: R() * 6.28, k: R(), o: R(), tone: R() });
  }
  spots.sort((a, b) => a.o - b.o);
  const suits = ['#15161c', '#1e2433', '#2b2b30', '#3a2323', '#d8d2c6', '#23322d'], gowns = wedding ? ['#8f1d35', '#c79a45', '#19505a', '#c56a7c', '#e4d5bf', '#4b2a5c', '#b5472c', '#1f3e7a'] : ['#222', '#7a2036', '#2b3e66', '#a89a86', '#4a3b5c'];
  const skins = ['#8d5b3d', '#6f452d', '#a9744f', '#5d3a26', '#c08b63'];
  const groups = {};
  spots.forEach((s, i) => { s.i = i; s.pose = s.k < 0.34 ? 'stand' : s.k < 0.52 ? 'cheer' : s.k < 0.84 ? 'gown' : hi ? 'phone' : 'stand'; (groups[s.pose] ??= []).push(s); });
  const sets = Object.entries(groups).map(([pose, list]) => {
    const parts = Object.entries(person(pose)).map(([n, g]) => [g, n, n === 'cloth' ? 0 : n === 'skin' ? 1 : 2]);
    const phones = pose === 'phone' ? [[geo('phone', () => new THREE.BoxGeometry(0.075, 0.15, 0.008).translate(0.15, 1.79, 0.36)), 'black', 2], [geo('screen', () => new THREE.BoxGeometry(0.066, 0.135, 0.003).translate(0.15, 1.79, 0.353)), 'glow', 3]] : [];
    const meshes = [...parts, ...phones].map(([g, m, kind]) => {
      const im = new THREE.InstancedMesh(g, material(m, hi), list.length);
      list.forEach((s, i) => im.setColorAt(i, new THREE.Color(kind === 1 ? skins[(s.tone * 5) | 0] : kind === 2 ? '#fff' : kind === 3 ? '#8fb0d0' : (pose === 'gown' || pose === 'phone' ? gowns : suits)[(s.tone * 37 | 0) % (pose === 'gown' || pose === 'phone' ? gowns : suits).length])));
      im.castShadow = im.receiveShadow = hi;
      im.frustumCulled = false;
      root.add(im);
      return im;
    });
    return { list, meshes };
  });
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  return (t, beat, count, roar) => {
    for (const { list, meshes } of sets) {
      list.forEach((s, i) => {
        const on = s.i < count, b = Math.abs(Math.sin(t * 6.49 + s.ph * 0.15)) * (0.022 + roar * 0.12) * (0.4 + s.k);
        e.set(Math.sin(t * 1.6 + s.ph) * 0.025, s.ry + Math.sin(t * 0.7 + s.ph) * 0.14, Math.sin(t * 3.24 + s.ph) * 0.03);
        m.compose(V(s.x, on ? 0.03 + b : -20, s.z), q.setFromEuler(e), V(s.s, s.s, s.s));
        for (const im of meshes) im.setMatrixAt(i, m);
      });
      for (const im of meshes) im.instanceMatrix.needsUpdate = true;
    }
  };
}
