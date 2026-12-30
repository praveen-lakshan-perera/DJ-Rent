// Live LED wall content: wedding monogram, corporate title or club visuals, plus uploads.
import * as THREE from 'three';

const PAL = { WARM_GOLD: ['#2a0a12', '#7c1a2c', '#f0c878'], ROYAL_CRIMSON: ['#1c0208', '#a31230', '#ffd0a8'], CYBER_NEON: ['#050822', '#1b4fc4', '#7df3ff'], PURE_WHITE: ['#10131a', '#4b5870', '#ffffff'], SUNSET_AMBER: ['#250a08', '#c4451a', '#ffd487'] };

export function createLed(st) {
  const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: false });
  c.width = 1536; c.height = 768;
  const tiny = document.createElement('canvas'), tg = tiny.getContext('2d', { willReadFrequently: true });
  tiny.width = tiny.height = 2;
  const texture = new THREE.CanvasTexture(c), color = new THREE.Color('#a04030');
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.generateMipmaps = true;
  const dust = Array.from({ length: 70 }, (_, i) => ({ x: (i * 0.618) % 1, y: (i * 0.377) % 1, r: 3 + ((i * 7) % 17) * 1.6, s: 0.01 + ((i * 13) % 10) / 500 }));
  let last = -1, level = 1, sampled = -9, pro = false;
  // Uploading this canvas is the costliest step on integrated graphics, so size and rate follow quality.
  const SIZE = [768, 1536, 2048], GAP = [0.12, 0.066, 0.04];
  function detail(q) { if (SIZE[q] !== c.width) { c.width = SIZE[q]; c.height = SIZE[q] / 2; texture.dispose(); } level = q; last = -1; }

  // Measure each name once at 100px and scale: measuring at a new size every frame cost 30 ms.
  const widths = new Map();
  const fit = (text, max, size, face, weight = 600) => {
    const key = `${weight}|${face}|${text}`;
    if (!widths.has(key)) { if (widths.size > 60) widths.clear(); g.font = `${weight} 100px ${face}`; widths.set(key, g.measureText(text).width / 100); }
    size = Math.round(Math.max(20, Math.min(size, max / Math.max(0.01, widths.get(key)))));
    g.font = `${weight} ${size}px ${face}`;
    return size;
  };
  const pulse = (text, x, y, k) => { g.save(); g.translate(x, y); g.scale(k, k); g.fillText(text, 0, 0); g.restore(); };
  const gold = (p, y, h) => { if (!pro) return p[2]; const k = g.createLinearGradient(0, y - h, 0, y + h); for (const [s, c] of [[0, '#fff3cf'], [0.32, '#e8bd66'], [0.5, '#fff1c4'], [0.56, '#a9762c'], [0.8, '#efcc83'], [1, '#c08d3d']]) k.addColorStop(s, c); return k; };
  const shade = (on) => { g.shadowColor = on ? 'rgba(0,0,0,.6)' : 'transparent'; g.shadowBlur = on ? 22 : 0; g.shadowOffsetY = on ? 5 : 0; };
  const initials = (t) => t.split(/\s*(?:&|and|\+)\s*/i).filter(Boolean).map((s) => s.trim()[0]?.toUpperCase()).slice(0, 2);

  function wedding(W, H, t, beat, p) {
    const names = initials(st.text), pair = names.length > 1, R = H * 0.2, cx = W / 2, cy = pair ? H * (pro ? 0.3 : 0.31) : H * 0.5;
    g.save();
    g.translate(cx, cy);
    if (pair) {
      shade(pro); g.strokeStyle = gold(p, 0, R);
      g.lineWidth = pro ? 5 : 3; g.beginPath(); g.arc(0, 0, R, 0, 7); g.stroke();
      g.lineWidth = 1.5; g.beginPath(); g.arc(0, 0, R * 0.92, 0, 7); g.stroke();
      g.fillStyle = gold(p, 0, R);
      for (let i = 0; i < 44; i++) { // laurel wreath
        const s = i % 2 ? 1 : -1, a = Math.PI / 2 + s * (0.25 + (i >> 1) * 0.105), d = R * 1.1;
        g.save(); g.translate(Math.cos(a) * d, Math.sin(a) * d); g.rotate(a + s * 0.9 + Math.sin(t + i) * 0.04);
        g.beginPath(); g.ellipse(0, 0, R * 0.045, R * 0.14, 0, 0, 7); g.fill(); g.restore();
      }
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = `700 ${R * 1.0}px "Cormorant Garamond",Georgia,serif`;
      g.fillText(names[0], -R * 0.43, R * 0.02); g.fillText(names[1], R * 0.43, R * 0.06);
      g.font = `600 ${R * 0.4}px "Cormorant Garamond",Georgia,serif`; g.fillText('&', 0, R * 0.05);
    }
    g.restore();
    g.fillStyle = pro && pair ? '#fffaf0' : '#fff6e6'; g.textAlign = 'center'; g.textBaseline = 'middle';
    fit(st.text || 'DJ VX', W * 0.8, pair ? H * 0.14 : H * 0.26, '"Cormorant Garamond",Georgia,serif', 700);
    g.fillText(st.text || 'DJ VX', cx, pair ? H * (pro ? 0.63 : 0.65) : H * 0.42);
  }
  function club(W, H, t, beat, p) {
    if (pro) { g.textAlign = 'center'; g.textBaseline = 'middle'; shade(true); g.fillStyle = '#fff'; fit(st.text || 'DJ VX', W * 0.78, H * 0.36, 'Figtree,system-ui,sans-serif', 700); return pulse(st.text || 'DJ VX', W / 2, H / 2, 1 + beat * 0.03); }
    g.save(); g.translate(W / 2, H / 2); g.lineWidth = 5;
    for (let i = 0; i < 16; i++) {
      const k = ((i / 16 + t * 0.09) % 1), r = Math.pow(k, 2.2) * W * 0.75;
      g.strokeStyle = i % 2 ? p[2] : p[1]; g.globalAlpha = Math.min(1, k * 1.6) * (0.35 + 0.5 * beat);
      g.beginPath(); for (let j = 0; j <= 6; j++) g.lineTo(Math.cos(j * 1.0472 + k * 1.4 + t * 0.1) * r, Math.sin(j * 1.0472 + k * 1.4 + t * 0.1) * r * 0.72); g.stroke();
    }
    g.restore(); g.globalAlpha = 1;
    for (let i = 0; i < 64; i++) { const h = H * (0.03 + 0.15 * Math.abs(Math.sin(i * 1.9 + t * 3.1) * Math.cos(i * 0.7 - t * 2)) * (0.6 + beat)), x = (i * W) / 64; g.fillStyle = i % 2 ? p[1] : p[2]; g.fillRect(x + 4, H - h, W / 64 - 8, h); g.fillRect(x + 4, 0, W / 64 - 8, h * 0.6); }
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
    fit(st.text || 'DJ VX', W * 0.76, H * 0.34, 'Figtree,system-ui,sans-serif', 700);
    pulse(st.text || 'DJ VX', W / 2, H / 2, 1 + beat * 0.03);
  }
  function draw(t, beat) {
    if (t - last < GAP[level] && last >= 0 && t >= last) return;
    const fresh = last === -1;
    last = t;
    const W = 1536, H = Math.round((W * st.ledH) / st.ledW), p = PAL[st.swatch];
    // Draw in wall proportions, then the texture stretches back to the true aspect on the wall.
    g.setTransform(c.width / W, 0, 0, c.height / H, 0, 0);
    if (st.image && st.plan > 1) {
      const k = Math.max(W / st.image.width, H / st.image.height), w = st.image.width * k, h = st.image.height * k;
      g.drawImage(st.image, (W - w) / 2, (H - h) / 2, w, h);
    } else {
      if (pro) g.clearRect(0, 0, W, H);
      const gr = g.createRadialGradient(W / 2 + Math.sin(t * 0.3) * W * 0.12, H * 0.42, 0, W / 2, H / 2, W * 0.62);
      gr.addColorStop(0, p[1]); gr.addColorStop(1, p[0]);
      if (!pro) { g.fillStyle = gr; g.fillRect(0, 0, W, H); }
      const isClub = pro && st.venue === 'hall';
      if (!pro) {
        g.fillStyle = p[2];
        for (const d of dust) { g.globalAlpha = 0.07 + 0.13 * Math.abs(Math.sin(t * 0.8 + d.r)); g.beginPath(); g.arc(d.x * W, ((d.y - t * d.s + 100) % 1) * H, d.r, 0, 7); g.fill(); }
        g.globalAlpha = 0.5; g.strokeStyle = p[2]; g.lineWidth = 3; g.strokeRect(26, 26, W - 52, H - 52); g.lineWidth = 1; g.strokeRect(38, 38, W - 76, H - 76); g.globalAlpha = 1;
      }
      (isClub ? club : wedding)(W, H, t, beat, p);
      shade(false);
    }
    texture.needsUpdate = true;
    if (Math.abs(t - sampled) < 1.5 && last !== -1 && !fresh) return;
    sampled = t;
    if (pro && !st.image) { tg.fillStyle = PAL[st.swatch][1]; tg.fillRect(0, 0, 2, 2); } else tg.drawImage(c, 0, 0, 2, 2);
    const d = tg.getImageData(0, 0, 2, 2).data;
    let r = 0, G = 0, b = 0;
    for (let i = 0; i < 16; i += 4) { r += d[i]; G += d[i + 1]; b += d[i + 2]; }
    color.setRGB(r / 1020, G / 1020, b / 1020, THREE.SRGBColorSpace);
    const m = Math.max(color.r, color.g, color.b, 0.02);
    color.multiplyScalar(Math.min(1, 0.25 + m) / m);
  }
  document.fonts?.ready.then(() => { widths.clear(); last = -1; });
  return { texture, color, draw, detail, mode(v) { pro = v; last = -1; }, palette: () => PAL[st.swatch], theme: () => (last = -1) };
}
