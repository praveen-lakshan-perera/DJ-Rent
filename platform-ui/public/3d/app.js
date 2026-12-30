import { drawCad } from './cad.js';
import { createAudio } from './audio.js';
import { createLed } from './led.js';

const $ = (id) => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const st = { plan: 3, venue: 'ballroom', night: true, text: $('ledText').value, image: null, ledW: 9, ledH: 4, sound: 8, crowd: 110, swatch: 'WARM_GOLD', dmx: 'PULSE', cam: 'hero', tour: false, calm, quality: 'auto' };

/* ---------- plan data (proposal v2.0) ---------- */
const PLANS = {
  1: { name: 'Launch', title: 'Launch', price: '69,000', weeks: '3 weeks', desc: 'A scaled drawing of the stage and floor. Runs on any phone.', list: ['Front elevation and CAD floor plan', 'Name on the LED wall as text only', 'Itemised quote and WhatsApp hand-off', 'Basic admin panel'] },
  2: { name: 'Experience', title: 'Experience', price: '129,000', weeks: '6 weeks', desc: 'A live 3D stage you can walk around, in one studio setting.', list: ['Live 3D with shadows, glow and six cameras', 'Logo and photo upload to the LED wall', '3D guests, lighting colours, PNG snapshot', 'Advanced admin panel and lead pipeline'] },
  3: { name: 'Signature', title: 'Signature', price: '199,000', weeks: '9–10 weeks', desc: 'The event as a photographer would see it, in a real room, moving live.', list: ['Photographic 3D: sculpted guests, light through haze, lens focus', 'Photo render for proposals and social posts', 'Ballroom, event hall and coastal lawn, day or night', 'Four lighting modes, live sound and effects deck', 'Branded PDF quote, booking calendar, online deposits', 'Fully advanced admin panel, full-funnel insights'] },
};
const ROWS = [
  ['Stage preview', '2D elevation and floor plan', 'Live 3D', 'Photographic live 3D'],
  ['Light', 'Drawn symbols', 'Glowing beams, one shadow light', 'Beams through haze, contact shadows, light bounced from the room'],
  ['Photo render', 'No', 'PNG of the live view', '160-pass photo render'],
  ['Venues', '1 default', '1 studio with decor', '5 or more, custom'],
  ['Day and night', 'No', 'No', 'Yes'],
  ['Lighting', 'Pulse only', 'Pulse and colour swatches', 'All 4 modes'],
  ['Sound and effects deck', 'No', 'No', 'Spark, Laser, Confetti, Roar, Bass Drop'],
  ['LED wall content', 'Title only', 'Upload with size checks', 'Upload with size checks'],
  ['Guests', '2D silhouettes', 'Simple 3D figures, 0 to 180', 'Sculpted, in suits, gowns and sarees, 0 to 180'],
  ['Event presets', '4', '6', '12'],
  ['Quote', 'Standard', 'Crew, power and ranges', 'Plus seasonal and promo rules'],
  ['PDF quote with 3D snapshot', 'No', 'No', 'Yes'],
  ['Bookings', 'Lead inbox', 'Manual date hold', 'Live calendar and deposits'],
  ['Admin panel', 'Basic', 'Advanced', 'Fully advanced'],
  ['Insights', 'None', 'Basic lead stats', 'Full funnel and audit log'],
  ['Launch price', 'LKR 69,000', 'LKR 129,000', 'LKR 199,000'],
  ['Cloud & Care per month', 'LKR 4,900', 'LKR 4,900', 'LKR 4,900'],
];
$('rows').innerHTML = ROWS.map((r) => `<tr>${r.map((c, i) => (i ? `<td>${c}</td>` : `<th scope="row">${c}</th>`)).join('')}</tr>`).join('');
$('cards').innerHTML = [1, 2, 3].map((i) => { const p = PLANS[i]; return `<article><img src="./shots/stage-${i}.jpg" loading="lazy" alt="The same stage in the ${p.name} plan"><h3>${p.name}</h3><div class="price">LKR ${p.price}</div><p>${p.weeks} to deliver</p><ul>${p.list.map((x) => `<li>${x}</li>`).join('')}</ul><button data-plan="${i}">Open ${p.name}</button></article>`; }).join('');

const CLOSE = [
  ['guests', 'Guests', 'The part people notice first. Suits, gowns and sarees with folds, jasmine in the hair, phones held up.', 'Simple figures that show scale', 'Sculpted figures that look like guests'],
  ['light', 'Light', 'Beams in a real hall are uneven, because haze drifts through them and patterns break them up.', 'Clean glowing cones', 'Light travelling through moving haze'],
  ['wall', 'LED wall', 'Moving silk artwork with foil lettering, on cabinets that each sit slightly apart in brightness.', 'Graphic on a screen', 'Moving artwork on real LED cabinets'],
  ['deck', 'DJ position', 'Metal, glass and skin pick up colour from the wall and the room around them.', 'Even studio light', 'Light and focus like a camera'],
];
$('close').innerHTML = CLOSE.map(([k, h, d, a, b]) => `<article><h3>${h}</h3><p>${d}</p>${[[2, 'Experience', a], [3, 'Signature', b]].map(([p, n, c]) => `<figure><img src="./shots/${k}-${p}.jpg" loading="lazy" alt="${h} in ${n}: ${c}"><figcaption><b>${n}.</b> ${c}</figcaption></figure>`).join('')}</article>`).join('');
const ROOMS = [['ballroom', true, 'Hotel ballroom', 'room-ballroom', 'WARM_GOLD'], ['hall', true, 'Event hall, club night', 'room-hall', 'CYBER_NEON'], ['lawn', false, 'Coastal lawn, sunset', 'room-day', 'WARM_GOLD'], ['lawn', true, 'Coastal lawn, night', 'room-night', 'SUNSET_AMBER']];
$('rooms').innerHTML = ROOMS.map(([, , n, f], i) => `<figure><button type="button" data-room="${i}"><img src="./shots/${f}.jpg" loading="lazy" alt="${n}"><figcaption><b>${n}.</b> Open it live</figcaption></button></figure>`).join('');
const LADDER = [
  ['Launch', '18%', 'A scaled drawing. Clear and fast on any phone.'],
  ['Experience', '58%', 'Live 3D with shadows and glow. Guests recognise their stage and can walk around it.'],
  ['Signature, live', '84%', 'Haze, lens focus, bounced room light and sculpted guests, redrawn while you move. This is close to the most a phone browser can carry today.'],
  ['Signature, photo render', '93%', 'The show freezes and the browser spends about half a minute on one picture, longer on a phone. Good enough for a proposal or a post.'],
  ['Beyond the web', '100%', 'Film studios spend minutes on every single frame. That gives a finished video, but nobody can turn the stage, change the wall or see a price in it.'],
];
$('ladder').innerHTML = LADDER.map(([n, w, d]) => `<li><b>${n}</b><div><i style="--w:${w}"></i><span>${d}</span></div></li>`).join('');

/* before and after slider */
const pickAB = { A: 2, B: 3 };
for (const s of ['A', 'B']) {
  const paint = () => { $('pick' + s).innerHTML = [1, 2, 3].map((p) => `<button type="button" data-p="${p}" aria-pressed="${pickAB[s] === p}">${PLANS[p].name}</button>`).join(''); $('img' + s).src = `./shots/stage-${pickAB[s]}.jpg`; $('img' + s).alt = `The stage in ${PLANS[pickAB[s]].name}`; $('tag' + s).textContent = PLANS[pickAB[s]].name; };
  $('pick' + s).addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { pickAB[s] = +b.dataset.p; paint(); $('pick' + s).querySelector(`[data-p="${b.dataset.p}"]`).focus(); } });
  paint();
}
$('wipeX').addEventListener('input', () => $('wipe').style.setProperty('--x', $('wipeX').value + '%'));

/* tabs */
const TABS = ['stage', 'light', 'show', 'photo'];
function openTab(k) { for (const t of TABS) { const on = t === k; $('t-' + t).setAttribute('aria-selected', on); $('t-' + t).tabIndex = on ? 0 : -1; $('p-' + t).hidden = !on; } }
$('tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) openTab(b.dataset.tab); });
$('tabs').addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; const i = (TABS.indexOf(document.activeElement.dataset.tab) + d + 4) % 4; openTab(TABS[i]); $('t-' + TABS[i]).focus(); });
openTab('stage');

/* ---------- controls ---------- */
const led = createLed(st);
const audio = createAudio();
let engine = null;

function seg(id, items, get, set) {
  $(id).innerHTML = items.map(([v, l]) => `<button type="button" data-v="${v}">${l}</button>`).join('');
  const paint = () => $(id).querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(get()) === b.dataset.v));
  $(id).addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { set(b.dataset.v); paint(); } });
  paint();
  return paint;
}
const repaint = {};
repaint.venue = seg('venue', [['ballroom', 'Ballroom'], ['hall', 'Event hall'], ['lawn', 'Coastal lawn']], () => st.venue, (v) => { st.venue = v; led.theme(); changed(); });
seg('quality', [['auto', 'Auto'], ['0', 'Smooth'], ['1', 'High'], ['2', 'Ultra']], () => st.quality, (v) => { st.quality = v; note('Changing quality…', 1500); setTimeout(() => engine?.setQuality(v), 40); });
$('photo').addEventListener('click', () => {
  if (!engine) return;
  if (engine.photo) return endPhoto();
  st.tour = false; paintCam();
  if (engine.startPhoto((k) => { $('photo').textContent = k < 1 ? `Rendering ${Math.round(k * 100)}%` : 'Back to live view'; })) $('photo').textContent = 'Rendering 0%';
});
function endPhoto() { engine.endPhoto(); $('photo').textContent = 'Render photo'; }
repaint.time = seg('time', [['false', 'Day'], ['true', 'Night']], () => st.night, (v) => { st.night = v === 'true'; changed(); });
seg('sound', [2, 4, 6, 8].map((n) => [n, n]), () => st.sound, (v) => { st.sound = +v; changed(); });
seg('dmx', [['PULSE', 'Pulse'], ['CHASE', 'Chase'], ['SWEEP', 'Sweep'], ['STAB', 'Stab']], () => st.dmx, (v) => (st.dmx = v));
const COLORS = [['WARM_GOLD', 'Warm gold', '#ffab3d'], ['ROYAL_CRIMSON', 'Royal crimson', '#d3183a'], ['CYBER_NEON', 'Cyber neon', 'linear-gradient(135deg,#16c8ff 50%,#ff2ad4 50%)'], ['PURE_WHITE', 'Pure white', '#fff'], ['SUNSET_AMBER', 'Sunset amber', 'linear-gradient(135deg,#ff7417 50%,#ff3b62 50%)']];
$('swatch').innerHTML = COLORS.map(([v, l, c]) => `<button type="button" data-v="${v}" aria-label="${l}" title="${l}" style="background:${c}"></button>`).join('');
const paintSw = () => $('swatch').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === st.swatch));
$('swatch').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { st.swatch = b.dataset.v; paintSw(); } });
paintSw();

const FX = { spark: 0, laser: 0, confetti: 0, roar: 0, drop: 0 }, hold = { spark: 3.2, laser: 5, confetti: 7, roar: 3, drop: 1.6 }, until = { spark: 0, laser: 0, confetti: 0, roar: 0, drop: 0 };
$('fx').innerHTML = [['spark', 'Cold spark'], ['laser', 'Laser'], ['confetti', 'Confetti'], ['roar', 'Crowd roar'], ['drop', 'Bass drop']].map(([v, l]) => `<button type="button" data-v="${v}">${l}</button>`).join('');
$('fx').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; until[b.dataset.v] = clock + hold[b.dataset.v]; if (b.dataset.v !== 'confetti') audio.fx(b.dataset.v); });
if (self !== top) $('save').hidden = true; // embedded previews cannot start downloads
$('save').addEventListener('click', () => {
  if (!engine) return;
  engine.redraw(clock);
  $('gl').toBlob((b) => { if (!b) return note('The picture could not be saved here.'); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'dj-vx-stage.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); });
});
$('rooms').addEventListener('click', (e) => {
  const b = e.target.closest('[data-room]'); if (!b) return;
  const [v, night, , , sw] = ROOMS[b.dataset.room];
  Object.assign(st, { venue: v, night, swatch: sw }); repaint.venue(); repaint.time(); paintSw(); led.theme();
  $('studio').scrollIntoView(); setPlan(3);
});
$('play').addEventListener('click', () => { const on = audio.toggle(); $('play').setAttribute('aria-pressed', on); $('play').textContent = on ? 'Stop music' : 'Play music'; });

for (const [id, key, f] of [['ledW', 'ledW', (v) => v.toFixed(1) + ' m'], ['ledH', 'ledH', (v) => v.toFixed(1) + ' m'], ['crowd', 'crowd', (v) => v]]) {
  const show = () => ($(id + 'o').textContent = f(st[key]));
  $(id).addEventListener('input', () => { st[key] = +$(id).value; show(); id === 'crowd' ? light() : changed(); });
  show();
}
$('ledText').addEventListener('input', () => { st.text = $('ledText').value; light(); });
$('ledFile').addEventListener('change', async (e) => { const f = e.target.files[0]; if (!f) return; try { st.image = await createImageBitmap(f); $('ledClear').hidden = false; } catch { note('That file could not be read as an image.'); } });
$('ledClear').addEventListener('click', () => { st.image = null; $('ledFile').value = ''; $('ledClear').hidden = true; });

const CAMS = [['hero', 'Studio'], ['crowd', 'Crowd'], ['front', 'Front'], ['dj', 'DJ view'], ['top', 'Top'], ['side', 'Side'], ['tour', 'Play tour']];
$('cams').innerHTML = CAMS.map(([v, l]) => `<button type="button" data-v="${v}">${l}</button>`).join('');
const paintCam = () => $('cams').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', st.tour ? b.dataset.v === 'tour' : b.dataset.v === st.cam));
$('cams').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.v === 'tour') st.tour = !st.tour; else { st.tour = false; st.cam = b.dataset.v; engine?.go(st.cam); } paintCam(); });

document.addEventListener('click', (e) => { const b = e.target.closest('[data-plan]'); if (b) { setPlan(+b.dataset.plan); if (b.closest('.cards')) $('studio').scrollIntoView(); } });
let noteT;
function note(text, ms = 4000) { $('msg').textContent = text; clearTimeout(noteT); if (ms) noteT = setTimeout(() => ($('msg').textContent = ''), ms); }

/* ---------- quote: sample rates from apps/api/prisma/seed.ts ---------- */
function quote() {
  const out = st.plan === 3 && st.venue === 'lawn', area = st.ledW * st.ledH, rate = out ? 6500 : 9500;
  const crew = 2 + Math.floor(area / 8) + (st.sound >= 6 ? 1 : 0) + 1;
  const total = area * rate + (st.sound / 2) * 22000 + 95000 + 38000 + 35000 + 12000 + 28000 + crew * 15000;
  const kw = area * (out ? 0.85 : 0.75) + st.sound + 5 + 1.5 + 1.2 + 1.8, r = (v) => (Math.round(v / 1000) * 1000).toLocaleString('en-US');
  $('qsum').textContent = `LKR ${r(total * 0.95)} – ${r(total * 1.15)}`;
  $('qinfo').textContent = `${area.toFixed(1)} m² LED, ${kw.toFixed(1)} kW${kw > 10 ? ' (3-phase power needed)' : ''}, ${crew} crew`;
}

/* ---------- state changes ---------- */
let pending;
function light() { if (st.plan === 1) cad(); }
function changed() { quote(); if (st.plan === 1) return cad(); clearTimeout(pending); pending = setTimeout(() => engine?.rebuild(st.plan), 60); }
function cad() { drawCad($('cad'), st); }
function setPlan(p) {
  if (p > 1 && !engine && failed) { note('This device cannot run the 3D view, so it shows the 2D plan instead.', 0); p = 1; }
  st.plan = p;
  document.querySelectorAll('.plans button').forEach((b) => b.setAttribute('aria-checked', +b.dataset.plan === p));
  $('ptitle').textContent = PLANS[p].title;
  $('pdesc').textContent = PLANS[p].desc;
  document.querySelectorAll('[data-min]').forEach((f) => {
    const need = +f.dataset.min, lock = p < need;
    f.classList.toggle('locked', lock);
    f.querySelector('.unlock')?.remove();
    if (lock) f.insertAdjacentHTML('beforeend', `<button type="button" class="unlock" data-plan="${need}">Included from ${PLANS[need].name}. See it</button>`);
  });
  if (p < 3 && audio.on) $('play').click();
  $('view').classList.toggle('flat', p === 1); $('poster').hidden = p === 1;
  $('cad').hidden = p !== 1; $('gl').hidden = p === 1; $('cams').hidden = p === 1;
  quote();
  p === 1 ? cad() : engine?.rebuild(p);
  if (location.hash !== '#tier-' + p) try { history.replaceState(null, '', '#tier-' + p); } catch { /* sandboxed frame */ }
}

/* ---------- main loop ---------- */
let clock = 0, last = performance.now(), failed = false, inView = true;
new IntersectionObserver(([e]) => (inView = e.isIntersecting)).observe($('view'));
new ResizeObserver(() => { engine?.resize(); if (st.plan === 1) cad(); }).observe($('view'));
function step(dt) {
  clock += dt;
  for (const k in FX) FX[k] += ((clock < until[k] ? 1 : 0) - FX[k]) * Math.min(1, dt * (k === 'drop' ? 5 : 7));
  const phase = audio.beat() ?? (clock * (calm ? 0.5 : 124 / 60)) % 1, beat = Math.pow(1 - phase, 2.2);
  led.draw(clock, beat);
  return { beat, ledColor: led.color, fx: FX, live: st };
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!engine || !inView || st.plan < 2) return;
  if (engine.photo) return engine.frame(clock, 0, null);
  if ($('photo').textContent !== 'Render photo') endPhoto2();
  engine.frame(clock, dt, step(dt));
}

const start = +(location.hash.match(/^#tier-([123])$/)?.[1] || 3);
setPlan(start);
paintCam();
try {
  const { createEngine } = await import('./engine.js');
  engine = await createEngine($('gl'), $('view'), st, led);
  await new Promise((r) => setTimeout(r, 30));
  engine.rebuild(st.plan > 1 ? st.plan : 3);
  engine.go('hero', true);
  note('', 1);
  step(0.016);
  requestAnimationFrame(frame);
  setTimeout(() => $('gl').classList.add('on'), 250);
} catch (e) {
  failed = true;
  console.error(e);
  setPlan(1);
  note('3D could not start here, so this is the 2D plan. Check the connection or try another browser.', 0);
}

function endPhoto2() { $('photo').textContent = 'Render photo'; engine.setQuality(st.quality); }
setInterval(() => { if (engine && st.plan > 1) $('qnote').textContent = 'Now running at ' + ['Smooth', 'High', 'Ultra'][engine.level] + (st.quality === 'auto' ? ', chosen for this device.' : '.'); }, 1000);

// Test hook: lets a script advance the show without waiting for animation frames.
window.preview = { st, get engine() { return engine; }, set(p) { Object.assign(st, p); led.theme(); changed(); }, setPlan, go: (c) => engine.go(c, true), run(n = 30, dt = 0.033) { for (let i = 0; i < n; i++) engine.frame(clock, dt, step(dt), i < n - 1); }, fx: (k) => (until[k] = clock + hold[k]), info: () => engine.info(),
  /** Capture for the plan images: preview.shot(plan, w, h, camera, options) */
  shot(p, w, h, cam, o) { const c = document.createElement('canvas'); c.width = w; c.height = h; if (Array.isArray(cam)) { engine.cam.position.set(...cam[0]); engine.ctl.target.set(...cam[1]); engine.cam.lookAt(...cam[1]); } else if (cam) engine.go(cam, true); engine.still(p, c, () => step(0.016), clock, o); return c; } };
