// Renderer, cameras and post-processing. Plan 2 uses the DJ-VX pipeline (HDR bloom, soft shadows).
// Plan 3 uses cine.js on top: contact shadows, volumetric beams, lens focus and room-captured light.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { buildStage } from './stage.js';
import { skyDome, skyUniforms } from './venues.js';
import { disposeGroup } from './kit.js';
import { CinePass, depthUniforms } from './cine.js';
import { loadPeople } from './people.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// 0 Smooth, 1 High, 2 Ultra. Auto picks one and steps down if frames run slow.
const QUALITY = [
  { dpr: 0.85, msaa: 2, res: 384, shadow: 1024, every: 6, half: 0.5, lens: 0 },
  { dpr: 1.25, msaa: 4, res: 768, shadow: 2048, every: 3, half: 0.5, lens: 26 },
  { dpr: 2, msaa: 8, res: 1600, shadow: 4096, every: 1, half: 0.6, lens: 30 },
];

const VIEWS = {
  hero: [[5.6, 2.55, 14.6], [-0.1, 3.55, -3]],
  crowd: [[1.1, 1.78, 9.6], [-0.1, 3.3, -4]],
  front: [[0, 3.6, 16.6], [0, 3.7, -3]],
  dj: [[0.75, 3.05, -4.9], [0, 1.5, 6]],
  top: [[0, 25, 6.5], [0, 0, 3]],
  side: [[11.6, 4.2, 3.2], [-1, 2.8, -2.4]],
};
const grade = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, pro: { value: 0 } },
  vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader: `uniform sampler2D tDiffuse;uniform float time,pro;varying vec2 u;
    void main(){vec2 c=u-.5;float r=dot(c,c);vec3 k=vec3(texture2D(tDiffuse,u+c*r*.006).r,texture2D(tDiffuse,u).g,texture2D(tDiffuse,u-c*r*.006).b);
    k=mix(vec3(dot(k,vec3(.3,.59,.11))),k,1.06);if(pro>.5){float l=dot(k,vec3(.3,.59,.11));k=max(vec3(0.),mix(vec3(l),k,1.14))*vec3(.955,1.,1.075);k=max(vec3(0.),k-.022)*1.03;k=mix(k,k*k*(3.-2.*k),.62)*mix(vec3(.97,1.,1.04),vec3(1.02,1.,.975),smoothstep(.05,.6,k));}k*=1.-r*mix(.62,.8,pro);
    k+=(fract(sin(dot(gl_FragCoord.xy+time,vec2(12.9898,78.233)))*43758.5453)-.5)*.022;gl_FragColor=vec4(k,1.);}`,
};

export async function createEngine(canvas, host, st, led) {
  await loadPeople().catch((e) => console.warn('Sculpted guests did not load, using the simple ones.', e));
  const gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  gl.toneMapping = THREE.ACESFilmicToneMapping;
  gl.shadowMap.type = THREE.PCFSoftShadowMap;
  gl.shadowMap.autoUpdate = false;
  gl.info.autoReset = false;
  RectAreaLightUniformsLib.init();
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  cam.layers.enable(1);
  const ctl = new OrbitControls(cam, canvas);
  Object.assign(ctl, { enableDamping: true, dampingFactor: 0.06, minDistance: 2, maxDistance: 27, maxPolarAngle: 1.62, enablePan: false, enableZoom: true });
  ctl.addEventListener('start', () => { fly = null; st.tour = false; photo = null; });

  const pm = new THREE.PMREMGenerator(gl), envs = {};
  const envFor = (key) => (envs[key] ??= (() => {
    if (key === 'room') return pm.fromScene(new RoomEnvironment(), 0.04).texture;
    const s = new THREE.Scene(), d = skyDome(50), keep = skyUniforms.night.value;
    skyUniforms.night.value = key === 'night' ? 1 : 0;
    s.add(d);
    const t = pm.fromScene(s, 0.02).texture;
    skyUniforms.night.value = keep;
    return t;
  })());

  let W = 0, H = 0, dpr = 1, show = null, tier = 0, fly = null, n = 0, slow = 0, q = 1, auto = true, photo = null, lastT = 0;
  const dbg = gl.getContext().getExtension('WEBGL_debug_renderer_info'), gpu = dbg ? gl.getContext().getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '';
  if (/Intel|Mali|Adreno|PowerVR|SwiftShader|Basic Render/i.test(gpu)) q = 0;
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  const comp = new EffectComposer(gl, target), bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.34, 0.55, 1.05), film = new ShaderPass(grade);
  comp.addPass(new RenderPass(scene, cam));
  comp.addPass(bloom);
  comp.addPass(new OutputPass());
  comp.addPass(film);
  // Plan 3 chain
  const cine = new CinePass(scene, cam), pro = new EffectComposer(gl, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }));
  const glow = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.3, 0.72, 1.1), film3 = new ShaderPass(grade);
  film3.uniforms.pro.value = 1;
  for (const p of [cine, glow, new OutputPass(), film3]) pro.addPass(p);
  const chain = () => (tier === 3 ? pro : comp);
  // Light the room with itself: photograph the finished set from the dance floor and use that
  // picture for reflections and bounce light.
  const cube = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), eye = new THREE.CubeCamera(0.3, 200, cube);
  let roomEnv = null;
  function captureRoom() {
    const tm = gl.toneMapping, hidden = [];
    gl.toneMapping = THREE.NoToneMapping;
    show.root.traverse((o) => { if (o.isReflector && o.visible) { o.visible = false; hidden.push(o); } });
    eye.position.set(0, 3.4, 4.5);
    eye.update(gl, scene);
    hidden.forEach((o) => (o.visible = true));
    gl.toneMapping = tm;
    roomEnv?.dispose();
    roomEnv = pm.fromCubemap(cube.texture);
    scene.environment = roomEnv.texture;
  }

  function size(w, h, ratio) {
    gl.setPixelRatio(ratio);
    gl.setSize(w, h, false);
    // only the active chain holds full-size buffers
    const on = chain(), off = on === pro ? comp : pro;
    on.setPixelRatio(ratio); on.setSize(w, h);
    if (off._pixelRatio !== 1 || off._width !== 4) { off.setPixelRatio(1); off.setSize(4, 4); }
    cam.aspect = w / h;
    cam.fov = cam.aspect > 1.3 ? 42 : cam.aspect > 0.9 ? 52 : 66;
    cam.updateProjectionMatrix();
    show?.setPx(h * ratio);
  }
  function resize() {
    W = host.clientWidth; H = host.clientHeight;
    if (W && H) size(W, H, dpr);
  }
  function applyQuality() {
    const Q = QUALITY[q];
    dpr = q === 2 ? Math.min(2, Math.max(1.5, devicePixelRatio)) : Math.min(Q.dpr, Math.max(1, devicePixelRatio));
    for (const r of [comp.renderTarget1, comp.renderTarget2, cine.main]) if (r.samples !== Q.msaa) { r.samples = Q.msaa; r.dispose(); }
    cine.half = Q.half; cine.aperture = Q.lens;
    n = 0; slow = 0;
    led.detail(q);
    resize();
  }
  function setQuality(v) {
    auto = v === 'auto';
    if (!auto) q = +v;
    applyQuality();
    if (tier) rebuild(tier);
  }
  function rebuild(t, level = q) {
    photo = null;
    if (show) disposeGroup(show.root);
    n = 0; slow = 0; // building takes a moment and says nothing about frame rate
    if (tier && tier !== t && auto) dpr = Math.min(QUALITY[q].dpr, Math.max(1, devicePixelRatio));
    tier = t;
    led.mode(t === 3);
    led.draw(lastClock, 0.5);
    show = buildStage({ tier: t, st, ledMap: led.texture, palette: led.palette(), q: level, reflectRes: QUALITY[level].res, shadowRes: QUALITY[level].shadow });
    scene.add(show.root);
    const { env, S } = show, out = S.outdoor;
    scene.fog = new THREE.FogExp2(...env.fog);
    scene.background = new THREE.Color(env.fog[0]);
    if (out) { skyUniforms.night.value = S.night ? 1 : 0; skyUniforms.level.value = t === 3 && !S.night ? 0.5 : 1; }
    scene.environment = envFor(out ? (S.night ? 'night' : 'day') : 'room');
    scene.environmentIntensity = t === 2 ? 0.22 : out ? (S.night ? 1.4 : 0.7) : S.night ? 0.2 : 0.5;
    gl.toneMapping = t === 3 ? THREE.AgXToneMapping : THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = t === 2 ? 1 : out && !S.night ? 2.1 : S.night ? 1.45 : 1.25;
    gl.shadowMap.enabled = true;
    bloom.strength = out && !S.night ? 0.16 : S.night ? 0.36 : 0.22;
    glow.strength = out && !S.night ? 0.1 : 0.22;
    cine.mix.material.uniforms.haze.value.set(S.night ? (out ? '#0a0f1c' : venue3Haze(S)) : '#000');
    if (!stillMode) resize();
    gl.shadowMap.needsUpdate = true;
    if (t === 3) {
      if (lastCtx) for (let i = 0; i < 6; i++) show.update(lastClock, 0.1, { ...lastCtx, camY: 3 });
      if (!out) captureRoom(); // outdoors the sky already lights the scene
      scene.environmentIntensity = out ? (S.night ? 1.5 : 1.15) : S.night ? 0.8 : 0.85;
      gl.shadowMap.needsUpdate = true;
    }
  }
  const venue3Haze = (S) => (S.venue === 'hall' ? '#0b0f1a' : '#1c0f0a');
  function go(name, now) {
    photo = null;
    const [p, t] = VIEWS[name];
    const to = { p: new THREE.Vector3(...p), t: new THREE.Vector3(...t) };
    if (now) { cam.position.copy(to.p); ctl.target.copy(to.t); ctl.update(); fly = null; }
    else fly = { ...to, p0: cam.position.clone(), t0: ctl.target.clone(), k: 0 };
  }
  const order = ['hero', 'crowd', 'side', 'dj', 'front', 'top'];
  let leg = 0, legT = 0;
  function render(clock) {
    gl.info.reset();
    film.uniforms.time.value = film3.uniforms.time.value = clock % 10;
    cine.focus = cam.position.distanceTo(ctl.target) * 0.8;
    chain().render();
  }
  function frame(clock, dt, ctx, skipDraw) {
    if (!show) return;
    if (photo) return photoStep();
    if (st.tour) { legT -= dt; if (legT <= 0) { go(order[leg++ % order.length]); legT = 6; } }
    if (fly) {
      fly.k = Math.min(1, fly.k + dt / (st.tour ? 4.2 : 1.6));
      const e = fly.k * fly.k * (3 - 2 * fly.k);
      cam.position.lerpVectors(fly.p0, fly.p, e);
      ctl.target.lerpVectors(fly.t0, fly.t, e);
      if (fly.k === 1) fly = null;
    }
    ctl.update();
    lastClock = clock; lastCtx = ctx;
    show.update(clock, dt, { ...ctx, camY: cam.position.y });
    if (n++ % QUALITY[q].every === 0) gl.shadowMap.needsUpdate = true;
    if (skipDraw) return;
    render(clock);
    // Step resolution down on slower machines rather than dropping frames.
    const now = performance.now(), real = now - lastT;
    lastT = now;
    if (n > 8 && real < 250) slow = slow ? slow * 0.92 + real * 0.08 : real;
    if (auto && n > 40 && slow > 42) {
      if (q > 0) { q--; applyQuality(); rebuild(tier); }
      else if (dpr > 0.6) { dpr = Math.max(0.6, dpr * 0.85); n = 1; slow = 0; resize(); }
    }
  }

  /* Photo render: average many jittered samples of a frozen moment. The key light is sampled as
     an area light, an overhead light is sampled across the ceiling for real ambient occlusion,
     and the camera is sampled across a lens for depth of field. */
  const acc = new THREE.WebGLRenderTarget(4, 4, { type: THREE.FloatType, depthBuffer: false });
  const copy = (blend) => new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { map: { value: null }, k: { value: 1 } }, depthTest: false, depthWrite: false, ...(blend ? { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor } : {}),
    vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'uniform sampler2D map;uniform float k;varying vec2 u;void main(){gl_FragColor=vec4(texture2D(map,u).rgb*k,1.);}',
  }));
  const add = copy(true), put = copy(false);
  const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
  function sample(i, w, h, lens) {
    const a = halton(i, 2), b = halton(i, 3), c = halton(i, 5), d = halton(i, 7), p = cam.position.clone();
    const r = Math.sqrt(c) * lens, th = d * 6.283;
    cam.translateX(Math.cos(th) * r); cam.translateY(Math.sin(th) * r);
    cam.lookAt(ctl.target);
    cam.setViewOffset(w, h, a - 0.5, b - 0.5, w, h);
    show.jitter(a, b, c, d);
    gl.shadowMap.needsUpdate = true;
    const C = chain(), ap = cine.aperture;
    cine.aperture = 0; // the lens is sampled for real here
    depthUniforms.seed.value = a;
    C.renderToScreen = false;
    C.render();
    C.renderToScreen = true;
    cine.aperture = ap; depthUniforms.seed.value = 0;
    cam.position.copy(p); cam.lookAt(ctl.target); cam.clearViewOffset();
    add.material.uniforms.map.value = C.readBuffer.texture;
    const keep = gl.autoClear; gl.autoClear = false;
    gl.setRenderTarget(acc); add.render(gl); gl.setRenderTarget(null);
    gl.autoClear = keep;
  }
  const clearAcc = () => { gl.setRenderTarget(acc); gl.setClearColor(0, 1); gl.clear(); gl.setRenderTarget(null); };
  const present = (n) => { put.material.uniforms.map.value = acc.texture; put.material.uniforms.k.value = 1 / n; put.render(gl); };
  function startPhoto(done, total = 160) {
    if (tier !== 3) return;
    rebuild(3, 2);
    led.detail(2);
    const ratio = Math.min(2, Math.max(1.5, devicePixelRatio));
    size(W, H, ratio);
    acc.setSize(Math.round(W * ratio), Math.round(H * ratio));
    clearAcc();
    photo = { i: 0, total, done, w: W * ratio, h: H * ratio, warm: true };
    return true;
  }
  function photoStep() {
    if (photo.i >= photo.total) return present(photo.total);
    if (photo.warm) { photo.warm = false; led.draw(lastClock, 0.6); for (let i = 0; i < 24; i++) show.update(lastClock, 0.05, { ...lastCtx, beat: 0.6, camY: cam.position.y }); show.photo(true); }
    sample(++photo.i, photo.w, photo.h, 0.0022 * Math.min(5, cam.position.distanceTo(ctl.target)));
    present(photo.i);
    photo.done(photo.i / photo.total);
  }
  function endPhoto() { if (!photo) return; photo = null; applyQuality(); rebuild(tier); }
  let stillMode = false, lastClock = 0, lastCtx = null;

  /** Render one frame into a 2D canvas. passes > 1 gives the photo-grade version. */
  function still(t, out, step, clock, { passes = 24, level = 1, lens = 0.012 } = {}) {
    const keep = tier;
    stillMode = true;
    led.detail(level);
    lastClock = clock; lastCtx = step();
    rebuild(t, level);
    size(out.width, out.height, 1);
    const ctx = step();
    for (let i = 0; i < 24; i++) show.update(clock + i * 0.03, 0.05, { ...ctx, beat: 0.6, camY: cam.position.y });
    gl.shadowMap.needsUpdate = true;
    if (t === 3 && passes > 1) {
      acc.setSize(out.width, out.height); clearAcc(); show.photo(true);
      for (let i = 1; i <= passes; i++) sample(i, out.width, out.height, lens);
      present(passes);
    } else render(clock);
    out.getContext('2d').drawImage(canvas, 0, 0, out.width, out.height);
    stillMode = false;
    led.detail(q);
    tier = keep;
    resize();
  }
  applyQuality();
  /** Draw again right before reading pixels: the canvas is cleared once it has been shown. */
  function redraw(clock) { if (photo) present(Math.max(1, photo.i)); else render(clock); }
  return { redraw, cine, glow, ctl, startPhoto, endPhoto, setQuality, get photo() { return !!photo; }, get level() { return q; }, gl, scene, cam, comp, bloom, resize, rebuild, go, frame, still, info: () => ({ calls: gl.info.render.calls, tris: gl.info.render.triangles, q, ms: Math.round(slow), dpr, programs: gl.info.programs.length, W, H }) };
}
