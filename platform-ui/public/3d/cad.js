// Tier 1: scaled front elevation and top-down floor plan on a plain 2D canvas.
export function drawCad(cv, st, fw, fh) {
  const W = fw || cv.clientWidth, H = fh || cv.clientHeight, D = fw ? 1 : Math.min(2, devicePixelRatio);
  if (!W || !H) return;
  cv.width = W * D; cv.height = H * D;
  const g = cv.getContext('2d');
  g.scale(D, D);
  g.fillStyle = '#fbf8f1'; g.fillRect(0, 0, W, H);
  const wide = W > H * 1.15, INK = '#2b2422', RED = '#9b1b30', GOLD = '#c5a059', SOFT = '#8b7d72', fs = Math.max(12, Math.min(15, W / 60));
  const font = (s = fs, w = 500) => (g.font = `${w} ${s}px Figtree,system-ui,sans-serif`);
  const panes = wide ? [[0, 0, W * 0.56, H], [W * 0.56, 0, W * 0.44, H]] : [[0, 0, W, H * 0.46], [0, H * 0.46, W, H * 0.54]];
  g.strokeStyle = '#ddd2c0'; g.lineWidth = 1; g.beginPath();
  wide ? (g.moveTo(W * 0.56, 20), g.lineTo(W * 0.56, H - 20)) : (g.moveTo(20, H * 0.46), g.lineTo(W - 20, H * 0.46)); g.stroke();
  const view = ([x, y, w, h], mw, mh, title, fn) => {
    const s = Math.min((w - 48) / mw, (h - 96) / mh);
    g.save(); g.translate(x + (w - mw * s) / 2, y + 48 + (h - 96 - mh * s) / 2);
    fn(s); g.restore();
    font(fs + 2, 700); g.fillStyle = INK; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillText(title, x + 24, y + 32);
  };
  const dim = (x1, x2, y, t) => { g.strokeStyle = RED; g.fillStyle = RED; g.lineWidth = 1; g.beginPath(); g.moveTo(x1, y); g.lineTo(x2, y); g.moveTo(x1, y - 5); g.lineTo(x1, y + 5); g.moveTo(x2, y - 5); g.lineTo(x2, y + 5); g.stroke(); font(fs, 600); g.textAlign = 'center'; g.textBaseline = 'bottom'; g.fillText(t, (x1 + x2) / 2, y - 4); };
  const lw = st.ledW, lh = st.ledH, m = (v) => v.toFixed(1) + ' m';

  view(panes[0], 20.5, 9.2, 'Front elevation', (s) => {
    const X = (x) => (x + 10.25) * s, Y = (y) => (8.6 - y) * s, R = (x, y, w, h, f) => { g.beginPath(); g.rect(X(x), Y(y + h), w * s, h * s); if (f) { g.fillStyle = f; g.fill(); } g.stroke(); };
    g.strokeStyle = INK; g.lineWidth = 1.2;
    R(-7, 0, 14, 1, '#efe6d6');
    for (let x = -6; x < 7; x += 2) { g.beginPath(); g.moveTo(X(x), Y(0)); g.lineTo(X(x), Y(1)); g.stroke(); }
    const truss = (x, y, w, h) => { R(x, y, w, h, '#fff'); const n = Math.round(Math.max(w, h) / 0.45); g.lineWidth = 0.7; g.beginPath(); for (let i = 0; i <= n; i++) { const k = i / n; w > h ? g.lineTo(X(x + w * k), Y(y + (i % 2 ? h : 0))) : g.lineTo(X(x + (i % 2 ? w : 0)), Y(y + h * k)); } g.stroke(); g.lineWidth = 1.2; };
    truss(-7.5, 0, 0.3, 7.5); truss(7.2, 0, 0.3, 7.5); truss(-9.6, 7.45, 19.2, 0.3);
    R(-lw / 2, 1.45, lw, lh, '#54101f');
    g.strokeStyle = 'rgba(255,240,215,.28)'; g.lineWidth = 0.7;
    for (let x = 0.5; x < lw; x += 0.5) { g.beginPath(); g.moveTo(X(-lw / 2 + x), Y(1.45)); g.lineTo(X(-lw / 2 + x), Y(1.45 + lh)); g.stroke(); }
    for (let y = 0.5; y < lh; y += 0.5) { g.beginPath(); g.moveTo(X(-lw / 2), Y(1.45 + y)); g.lineTo(X(lw / 2), Y(1.45 + y)); g.stroke(); }
    g.fillStyle = '#fbe3b4'; g.textAlign = 'center'; g.textBaseline = 'middle';
    let z = lh * s * 0.3; do g.font = `700 ${z}px "Cormorant Garamond",Georgia,serif`; while (g.measureText(st.text).width > lw * s * 0.86 && (z -= 1) > 8);
    g.fillText(st.text, X(0), Y(1.45 + lh * 0.55));
    g.strokeStyle = INK; g.lineWidth = 1.2;
    for (const e of [-1, 1]) { for (let i = 0; i < st.sound; i++) R(e * 8.85 - 0.36, 6.6 - i * 0.31, 0.72, 0.29, '#4a4341'); for (let r = 0; r < Math.max(1, Math.round(st.sound / 4)); r++) for (const c of [0, 1]) R(e * (8.25 + c * 1.12) - 0.53, r * 0.58, 1.06, 0.56, '#4a4341'); }
    R(-1.45, 1, 2.9, 1.05, GOLD);
    for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(X(-6 + i * 1.5), Y(7.2), 0.14 * s, 0, 7); g.fillStyle = '#fff'; g.fill(); g.stroke(); }
    g.fillStyle = '#b9ada0'; const n = Math.round(st.crowd / 6);
    for (let i = 0; i < n; i++) { const x = -6 + (12 * (i + 0.5)) / n; g.beginPath(); g.arc(X(x), Y(1.55), 0.11 * s, 0, 7); g.fill(); g.beginPath(); g.ellipse(X(x), Y(0.72), 0.19 * s, 0.7 * s, 0, 0, 7); g.fill(); }
    dim(X(-lw / 2), X(lw / 2), Y(1.45 + lh) - 8, `LED ${m(lw)} × ${m(lh)}`);
    g.strokeStyle = INK; g.beginPath(); g.moveTo(X(-10.2), Y(0)); g.lineTo(X(10.2), Y(0)); g.stroke();
  });

  view(panes[1], 21, 23, 'Floor plan', (s) => {
    const X = (x) => (x + 10.5) * s, Z = (z) => (z + 7.5) * s, R = (x, z, w, d, f) => { g.beginPath(); g.rect(X(x), Z(z), w * s, d * s); if (f) { g.fillStyle = f; g.fill(); } g.stroke(); };
    g.strokeStyle = '#ece3d3'; g.lineWidth = 1;
    for (let x = -10; x <= 10; x += 1) { g.beginPath(); g.moveTo(X(x), 0); g.lineTo(X(x), 23 * s); g.stroke(); }
    for (let z = -7; z <= 15; z++) { g.beginPath(); g.moveTo(0, Z(z)); g.lineTo(21 * s, Z(z)); g.stroke(); }
    for (const e of [-1, 1]) { g.fillStyle = 'rgba(197,160,89,.2)'; g.beginPath(); g.moveTo(X(e * 8.85), Z(0.8)); const a = Math.PI / 2 + e * 0.35; g.arc(X(e * 8.85), Z(0.8), 11 * s, a - Math.PI / 4, a + Math.PI / 4); g.save(); g.clip(); g.fillRect(0, 0, 21 * s, 23 * s); g.restore(); }
    g.strokeStyle = INK; g.lineWidth = 1.2;
    R(-7, -7, 14, 7, '#efe6d6'); R(-lw / 2, -5.9, lw, 0.25, RED); R(-1.45, -3.2, 2.9, 0.85, GOLD);
    for (const e of [-1, 1]) { R(e * 8.85 - 0.36, 0.3, 0.72, 0.5, '#4a4341'); R(e * 8.8 - 1.1, 0.85, 2.2, 0.78, '#4a4341'); R(e * 5.3 - 0.75, 0, 1.5, 1.2, '#fff'); }
    g.setLineDash([5, 4]); R(-6.5, 1.7, 13, 11); g.setLineDash([]);
    g.fillStyle = '#a99c8f';
    for (let i = 0; i < st.crowd; i++) { const c = i % 15, r = (i / 15) | 0; g.beginPath(); g.arc(X((c - 7) * 0.82 + Math.sin(i * 7.3) * 0.16), Z(2.4 + r * 0.82 + Math.cos(i * 5.1) * 0.16), 0.17 * s, 0, 7); g.fill(); }
    R(-1.3, 13.6, 2.6, 0.8, '#fff');
    font(fs, 600); g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('Sound desk', X(0), Z(14.95)); g.fillText('Stage 14 × 7 m', X(0), Z(-1.1)); g.fillStyle = '#fff';
  });
}
