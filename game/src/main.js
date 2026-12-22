// The Keeper's Last Watch — an original one-room escape game.
// A lighthouse keeper's cottage room, one stormy night, three locks on the
// door. Every clue is hidden in plain sight: the stopped clock, the tide
// chart, and writing that only lamplight reveals. Canvas 2D, no assets,
// no network. Mouse + keyboard. Screenshot states: ?shot=title|play|keypad|win
const cv = document.getElementById("game");
const ctx = cv.getContext("2d");
const W = 1280, H = 720;
const statusEl = document.getElementById("status");

// deterministic rng for decoration / screenshot states
let seed = 1874;
const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;

const SYMBOLS = ["wave", "moon", "star", "anchor", "sun"];
const DIAL_CODE = [1, 2, 0];        // moon, star, wave
const CHAIN_CODE = [4, 1, 9];       // circled heights on the tide chart
const KEYPAD_CODE = "1147";         // the hour the clock stopped

const S = {
  mode: "title",            // title | play | win
  overlay: null,            // keypad | safe | chain | log
  inv: [], sel: null,
  coatSearched: false, coin: false,
  drawerOpen: false, lampLit: false, paintingMoved: false, safeOpen: false,
  locks: { brass: false, iron: false, chain: false },
  code: "", dials: [0, 0, 0], wheels: [0, 0, 0],
  msg: "", msgT: 0, hints: 0, hintStep: 0,
  startT: 0, finalT: 0, muted: false, doorT: 0, shake: 0,
  hover: null, focusIdx: -1, t: 0,
};
const has = (id) => S.inv.includes(id);
const locksOpen = () => Object.values(S.locks).filter(Boolean).length;

function say(text) { S.msg = text; S.msgT = S.t; statusEl.textContent = text; }

// ---------- audio (synthesised, starts on first interaction) ----------
let AC = null, rainGain = null;
function audio() {
  if (AC) { if (AC.state === "suspended") AC.resume(); return; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    const len = AC.sampleRate * 2, buf = AC.createBuffer(1, len, AC.sampleRate);
    const d = buf.getChannelData(0); let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2; }
    const src = AC.createBufferSource(); src.buffer = buf; src.loop = true;
    const f = AC.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 900;
    rainGain = AC.createGain(); rainGain.gain.value = S.muted ? 0 : 0.05;
    src.connect(f).connect(rainGain).connect(AC.destination); src.start();
  } catch { AC = null; }
}
function tone(freq, dur = 0.12, type = "sine", vol = 0.12, when = 0, slide = 0) {
  if (!AC || S.muted) return;
  const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime + when;
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(AC.destination); o.start(t); o.stop(t + dur + 0.02);
}
const sfx = {
  click: () => tone(620, 0.05, "triangle", 0.06),
  pick: () => { tone(880, 0.09, "sine", 0.1); tone(1320, 0.12, "sine", 0.08, 0.07); },
  bad: () => tone(160, 0.18, "square", 0.05, 0, -60),
  unlock: () => { tone(300, 0.08, "square", 0.07); tone(1180, 0.16, "sine", 0.1, 0.09); tone(1560, 0.22, "sine", 0.08, 0.18); },
  clunk: () => tone(95, 0.22, "sine", 0.2, 0, -40),
  chime: () => [660, 880, 990, 1320].forEach((f, i) => tone(f, 0.5, "sine", 0.07, i * 0.16)),
  meow: () => tone(720, 0.28, "sawtooth", 0.035, 0, -320),
  match: () => tone(2400, 0.15, "sawtooth", 0.03, 0, -1800),
  win: () => [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.7, "triangle", 0.1, i * 0.18)),
};

// ---------- drawing helpers ----------
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function grad(x, y, w, h, stops, vertical = true) {
  const g = vertical ? ctx.createLinearGradient(x, y, x, y + h) : ctx.createLinearGradient(x, y, x + w, y);
  for (const [o, c] of stops) g.addColorStop(o, c);
  ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
}
function text(str, x, y, size, color, align = "center", font = "Georgia, 'Times New Roman', serif", weight = "") {
  ctx.fillStyle = color; ctx.font = `${weight} ${size}px ${font}`; ctx.textAlign = align; ctx.textBaseline = "middle";
  ctx.fillText(str, x, y);
}
function ellipse(x, y, rx, ry, color) {
  ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
}
function line(x1, y1, x2, y2, color, w = 2) {
  ctx.strokeStyle = color; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
}

// ---------- the room ----------
function drawRoom() {
  const t = S.t, dawn = S.mode === "win" ? Math.min(1, S.doorT) : 0;
  // stone wall
  grad(0, 0, W, 566, [[0, "#2c3348"], [0.6, "#232a3e"], [1, "#1b2133"]]);
  ctx.strokeStyle = "rgba(0,0,0,0.28)"; ctx.lineWidth = 2;
  for (let row = 0; row < 9; row++) {
    const y = 30 + row * 62; line(0, y, W, y, "rgba(0,0,0,0.25)", 2);
    for (let x = (row % 2) * 70; x < W; x += 140) line(x, y, x, y + 62, "rgba(0,0,0,0.2)", 2);
  }
  // warm wash from fireplace + lamp
  const glow = (x, y, r, a) => {
    const g = ctx.createRadialGradient(x, y, 10, x, y, r);
    g.addColorStop(0, `rgba(255,176,84,${a})`); g.addColorStop(1, "rgba(255,176,84,0)");
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  };
  glow(630, 470, 430, 0.20 + Math.sin(t * 7) * 0.02);
  if (S.lampLit) glow(880, 330, 380, 0.30 + Math.sin(t * 9 + 2) * 0.025);
  if (dawn) { const g = ctx.createLinearGradient(1010, 0, 1280, 0); g.addColorStop(0, `rgba(255,190,110,${0.35 * dawn})`); g.addColorStop(1, "rgba(255,190,110,0)"); ctx.fillStyle = g; ctx.fillRect(700, 0, 580, 720); }
  // floor boards
  grad(0, 566, W, 154, [[0, "#4a3421"], [1, "#2e1f13"]]);
  ctx.strokeStyle = "rgba(0,0,0,0.4)";
  for (let i = 0; i <= 10; i++) { const x = i * 128; line(x, 566, x - 90 + i * 18, 720, "rgba(0,0,0,0.35)", 2); }
  line(0, 566, W, 566, "#14100b", 4);
  // rug
  ellipse(640, 648, 330, 52, "#5e2430"); ellipse(640, 648, 300, 44, "#74303e"); ellipse(640, 648, 252, 34, "#5e2430");
  ctx.strokeStyle = "#c8a15a"; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(640, 648, 276, 39, 0, 0, Math.PI * 2); ctx.stroke();
  drawWindow(t, dawn); drawCoat(); drawClock(t); drawFireplace(t);
  drawPaintingAndSafe(); drawDesk(t); drawTideChart(); drawDoor(t, dawn); drawCat(t);
  // vignette
  const v = ctx.createRadialGradient(640, 340, 380, 640, 360, 860);
  v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,0.5)");
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
}

function drawWindow(t, dawn) {
  const x = 74, y = 84, w = 216, h = 300;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x, y + h); ctx.lineTo(x, y + 90); ctx.quadraticCurveTo(x + w / 2, y - 46, x + w, y + 90);
  ctx.lineTo(x + w, y + h); ctx.closePath(); ctx.clip();
  grad(x, y - 40, w, h + 40, dawn > 0.4
    ? [[0, "#f7c873"], [0.55, "#e88a5a"], [1, "#7a4a63"]]
    : [[0, "#0d1830"], [0.55, "#16294d"], [1, "#1d3a5f"]]);
  // moon + clouds
  if (dawn < 0.4) { ellipse(x + 158, y + 58, 24, 24, "#e8e4cf"); ellipse(x + 148, y + 50, 21, 21, "#101f3c"); }
  ctx.fillStyle = "rgba(10,16,30,0.75)";
  for (let i = 0; i < 4; i++) {
    const cx = x + ((i * 83 + t * (6 + i * 2)) % (w + 130)) - 65, cy = y + 34 + i * 30;
    ellipse(cx, cy, 52, 15, "rgba(10,16,30,0.7)"); ellipse(cx + 34, cy + 6, 40, 12, "rgba(10,16,30,0.7)");
  }
  // distant lighthouse + sweeping beam
  const lx = x + 40, ly = y + 196;
  ctx.fillStyle = "#0a1220"; ctx.beginPath(); ctx.moveTo(lx - 26, y + h); ctx.lineTo(lx - 8, ly + 40); ctx.lineTo(lx + 16, ly + 40); ctx.lineTo(lx + 34, y + h); ctx.fill();
  ctx.fillStyle = "#d8d2c0"; ctx.fillRect(lx - 5, ly, 12, 44);
  ctx.fillStyle = "#8c2f39"; ctx.fillRect(lx - 5, ly + 12, 12, 9); ctx.fillRect(lx - 5, ly + 30, 12, 9);
  const ang = Math.sin(t * 0.45) * 0.5 - 0.12;
  ctx.save(); ctx.translate(lx + 1, ly - 4); ctx.rotate(ang);
  const bg = ctx.createLinearGradient(0, 0, 260, 0);
  bg.addColorStop(0, `rgba(255,238,170,${0.5 * (1 - dawn)})`); bg.addColorStop(1, "rgba(255,238,170,0)");
  ctx.fillStyle = bg; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(260, -34); ctx.lineTo(260, 34); ctx.fill(); ctx.restore();
  ellipse(lx + 1, ly - 4, 6, 6, "#ffeeb0");
  // storm sea
  for (let i = 0; i < 5; i++) {
    ctx.strokeStyle = `rgba(150,190,230,${0.25 + i * 0.1})`; ctx.lineWidth = 2.4; ctx.beginPath();
    for (let px = 0; px <= w; px += 8) {
      const py = y + 238 + i * 15 + Math.sin(px * 0.05 + t * (2 + i * 0.4) + i * 2) * 4;
      px === 0 ? ctx.moveTo(x + px, py) : ctx.lineTo(x + px, py);
    } ctx.stroke();
  }
  // rain streaks
  if (dawn < 0.4) {
    ctx.strokeStyle = "rgba(180,205,240,0.4)"; ctx.lineWidth = 1.4; ctx.beginPath();
    for (let i = 0; i < 46; i++) {
      const rx = x + ((i * 53 + t * 260) % (w + 40)) - 20, ry = y + ((i * 97 + t * 520) % h);
      ctx.moveTo(rx, ry); ctx.lineTo(rx - 5, ry + 15);
    } ctx.stroke();
  }
  ctx.restore();
  // frame + mullions + sill
  ctx.strokeStyle = "#3d2a18"; ctx.lineWidth = 12;
  ctx.beginPath(); ctx.moveTo(x, y + h); ctx.lineTo(x, y + 90);
  ctx.quadraticCurveTo(x + w / 2, y - 46, x + w, y + 90); ctx.lineTo(x + w, y + h); ctx.stroke();
  line(x + w / 2, y + 6, x + w / 2, y + h, "#3d2a18", 7);
  line(x + 4, y + 150, x + w - 4, y + 150, "#3d2a18", 7);
  ctx.fillStyle = "#4a3421"; ctx.fillRect(x - 14, y + h, w + 28, 16);
  // plant + candle on sill
  ellipse(x + 176, y + h - 4, 17, 9, "#7a3b2a");
  ctx.strokeStyle = "#3f7a4a"; ctx.lineWidth = 3;
  for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(x + 176, y + h - 8); ctx.quadraticCurveTo(x + 176 + i * 9, y + h - 30, x + 176 + i * 14, y + h - 38 - Math.abs(i) * -4); ctx.stroke(); }
}

function drawCoat() {
  const x = 330;
  line(x, 118, x, 196, "#2c1e11", 7);
  for (const dx of [-26, 0, 26]) { line(x, 140, x + dx, 122, "#2c1e11", 5); ellipse(x + dx, 120, 5, 5, "#c8a15a"); }
  // keeper's oilskin coat
  ctx.fillStyle = "#8a6a20";
  ctx.beginPath(); ctx.moveTo(x - 30, 196); ctx.quadraticCurveTo(x - 40, 300, x - 34, 402);
  ctx.lineTo(x + 36, 402); ctx.quadraticCurveTo(x + 42, 296, x + 30, 196);
  ctx.quadraticCurveTo(x, 178, x - 30, 196); ctx.fill();
  ctx.fillStyle = "rgba(0,0,0,0.18)"; ctx.fillRect(x - 4, 196, 8, 206);
  for (let i = 0; i < 4; i++) ellipse(x, 232 + i * 42, 4, 4, "#3a2c10");
  ctx.fillStyle = "#75581a"; rr(x - 30, 330, 24, 30, 4); ctx.fill(); rr(x + 8, 330, 24, 30, 4); ctx.fill();
  // sou'wester hat
  ellipse(x - 30, 168, 30, 9, "#a37c22"); ctx.fillStyle = "#a37c22";
  ctx.beginPath(); ctx.arc(x - 30, 168, 19, Math.PI, 0); ctx.fill();
  text("keeper's coat", x, 428, 13, "rgba(230,220,195,0.55)", "center", "Georgia, serif", "italic");
}

function drawClock(t) {
  const x = 408, y = 104, w = 104, h = 462;
  grad(x, y, w, h, [[0, "#5a3d22"], [1, "#3c2814"]], false);
  ctx.strokeStyle = "#241708"; ctx.lineWidth = 3; ctx.strokeRect(x, y, w, h);
  ctx.fillStyle = "#6b4a29"; rr(x - 8, y - 16, w + 16, 26, 6); ctx.fill();
  ellipse(x + w / 2, y - 26, 10, 10, "#c8a15a");
  // face — stopped at 11:47
  const cx = x + w / 2, cy = y + 82;
  ellipse(cx, cy, 44, 44, "#e9dfc6"); ctx.strokeStyle = "#c8a15a"; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(cx, cy, 44, 0, Math.PI * 2); ctx.stroke();
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    line(cx + Math.sin(a) * 34, cy - Math.cos(a) * 34, cx + Math.sin(a) * 40, cy - Math.cos(a) * 40, "#4a3a20", i % 3 ? 2 : 4);
  }
  const hand = (frac, len, wdt) => {
    const a = frac * Math.PI * 2;
    line(cx, cy, cx + Math.sin(a) * len, cy - Math.cos(a) * len, "#2c2110", wdt);
  };
  hand((11 + 47 / 60) / 12, 24, 6); hand(47 / 60, 36, 4);
  ellipse(cx, cy, 5, 5, "#8c6a2a");
  text("11:47", cx, cy + 62, 15, "#e8d9ae", "center", "Georgia, serif", "bold");
  // glass door + pendulum (still) + weights
  ctx.fillStyle = "rgba(160,190,220,0.10)"; ctx.fillRect(x + 14, y + 168, w - 28, 250);
  ctx.strokeStyle = "#241708"; ctx.lineWidth = 3; ctx.strokeRect(x + 14, y + 168, w - 28, 250);
  const sway = S.mode === "win" ? Math.sin(t * 2.4) * 0.16 : 0.05;
  ctx.save(); ctx.translate(cx, y + 176); ctx.rotate(sway);
  line(0, 0, 0, 196, "#c8a15a", 4); ellipse(0, 212, 20, 20, "#d9b264"); ellipse(0, 212, 13, 13, "#b98f3e");
  ctx.restore();
  for (const dx of [-30, 30]) { line(cx + dx, y + 176, cx + dx, y + 300, "rgba(200,161,90,0.6)", 2); ctx.fillStyle = "#8c6a2a"; rr(cx + dx - 6, y + 300, 12, 40, 5); ctx.fill(); }
  ctx.fillStyle = "#2e1f10"; ctx.fillRect(x - 6, y + h - 8, w + 12, 14);
}

function drawFireplace(t) {
  const x = 548, y = 330, w = 196, h = 236;
  // chimney breast
  grad(x - 18, 92, w + 36, y - 92 + 10, [[0, "#333b55"], [1, "#272f47"]]);
  // soot writing, revealed by lamplight
  if (S.lampLit) {
    const a = 0.55 + Math.sin(t * 3) * 0.12;
    text("the sea keeps her order:", x + w / 2, 128, 15, `rgba(255,214,140,${a})`, "center", "Georgia, serif", "italic");
    DIAL_CODE.forEach((s, i) => drawSymbol(SYMBOLS[s], x + w / 2 - 52 + i * 52, 168, 17, `rgba(255,214,140,${a + 0.25})`));
    text("moon · star · wave", x + w / 2, 202, 13, `rgba(255,214,140,${a})`, "center", "Georgia, serif", "italic");
  }
  // mantel
  ctx.fillStyle = "#5a3d22"; ctx.fillRect(x - 26, y - 14, w + 52, 16);
  // clock + jars on mantel
  ellipse(x + 16, y - 34, 15, 15, "#e9dfc6"); ctx.strokeStyle = "#c8a15a"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(x + 16, y - 34, 15, 0, Math.PI * 2); ctx.stroke();
  line(x + 16, y - 34, x + 16, y - 45, "#2c2110", 3); line(x + 16, y - 34, x + 23, y - 30, "#2c2110", 3);
  for (const [dx, c] of [[168, "#4a6a7a"], [190, "#7a4a4a"]]) {
    ctx.fillStyle = c; rr(x + dx - 9, y - 44, 18, 30, 5); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.25)"; ctx.fillRect(x + dx - 6, y - 40, 4, 20);
  }
  // stone surround + firebox
  grad(x, y, w, h, [[0, "#4c4a55"], [1, "#35333e"]]);
  ctx.strokeStyle = "rgba(0,0,0,0.35)"; ctx.lineWidth = 2;
  for (let i = 1; i < 4; i++) line(x, y + i * 58, x + w, y + i * 58, "rgba(0,0,0,0.3)", 2);
  ctx.fillStyle = "#120c08";
  ctx.beginPath(); ctx.moveTo(x + 34, y + h); ctx.lineTo(x + 34, y + 84);
  ctx.quadraticCurveTo(x + w / 2, y + 30, x + w - 34, y + 84); ctx.lineTo(x + w - 34, y + h); ctx.fill();
  // logs + flames
  ctx.fillStyle = "#3a2412";
  for (const [dx, dy, r] of [[70, 206, 0.2], [104, 212, -0.15], [88, 196, 0.05]]) {
    ctx.save(); ctx.translate(x + dx, y + dy); ctx.rotate(r); rr(-34, -8, 68, 16, 8); ctx.fill(); ctx.restore();
  }
  for (let i = 0; i < 7; i++) {
    const fx = x + 62 + i * 12, fh = 52 + Math.sin(t * 9 + i * 1.7) * 13 + (i % 3) * 8;
    const g = ctx.createLinearGradient(0, y + 210, 0, y + 210 - fh);
    g.addColorStop(0, "rgba(255,110,30,0.9)"); g.addColorStop(0.6, "rgba(255,170,50,0.85)"); g.addColorStop(1, "rgba(255,230,150,0)");
    ctx.fillStyle = g; ctx.beginPath();
    ctx.moveTo(fx - 11, y + 212); ctx.quadraticCurveTo(fx - 4, y + 212 - fh * 0.6, fx + Math.sin(t * 7 + i) * 5, y + 212 - fh);
    ctx.quadraticCurveTo(fx + 6, y + 212 - fh * 0.55, fx + 11, y + 212); ctx.fill();
  }
  for (let i = 0; i < 12; i++) {
    const px = x + 58 + ((i * 37 + t * 22) % 84), py = y + 206 - ((i * 53 + t * 46) % 110);
    ellipse(px, py, 2, 2, `rgba(255,190,90,${0.8 - ((i * 53 + t * 46) % 110) / 140})`);
  }
  ellipse(x + w / 2, y + h + 4, 96, 10, "rgba(0,0,0,0.35)");
}

function drawSymbol(name, x, y, s, color) {
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = Math.max(2, s / 6); ctx.lineCap = "round";
  if (name === "moon") {
    ctx.beginPath(); ctx.arc(x, y, s * 0.82, Math.PI * 0.32, Math.PI * 1.68); ctx.stroke();
    ctx.beginPath(); ctx.arc(x + s * 0.42, y, s * 0.66, Math.PI * 1.55, Math.PI * 0.45, true); ctx.stroke();
  } else if (name === "star") {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? s * 0.42 : s * 0.9;
      const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
      i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    } ctx.closePath(); ctx.fill();
  } else if (name === "wave") {
    for (const dy of [-0.38, 0.05, 0.48]) {
      ctx.beginPath();
      for (let px = -s; px <= s; px += 3) {
        const py = y + dy * s + Math.sin(px / s * Math.PI * 1.6) * s * 0.18;
        px === -s ? ctx.moveTo(x + px, py) : ctx.lineTo(x + px, py);
      } ctx.stroke();
    }
  } else if (name === "anchor") {
    line(x, y - s * 0.8, x, y + s * 0.75, color, Math.max(2, s / 6));
    line(x - s * 0.5, y - s * 0.35, x + s * 0.5, y - s * 0.35, color, Math.max(2, s / 6));
    ctx.beginPath(); ctx.arc(x, y + s * 0.1, s * 0.68, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y - s * 0.92, s * 0.2, 0, Math.PI * 2); ctx.stroke();
  } else { // sun
    ellipse(x, y, s * 0.45, s * 0.45, color);
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      line(x + Math.cos(a) * s * 0.62, y + Math.sin(a) * s * 0.62, x + Math.cos(a) * s * 0.95, y + Math.sin(a) * s * 0.95, color, Math.max(2, s / 7));
    }
  }
}

function drawPaintingAndSafe() {
  // safe set into the wall, behind the painting
  const sx = 576, sy = 222, sw = 140, sh = 96;
  grad(sx, sy, sw, sh, [[0, "#3d4450"], [1, "#262c36"]]);
  ctx.strokeStyle = "#14181f"; ctx.lineWidth = 4; ctx.strokeRect(sx, sy, sw, sh);
  if (S.safeOpen) {
    ctx.fillStyle = "#0c0f14"; ctx.fillRect(sx + 10, sy + 10, sw - 20, sh - 20);
    if (!has("ironkey") && !S.locks.iron) drawKey(sx + sw / 2, sy + sh / 2, 1.1, "#9aa4b2");
    text("OPEN", sx + sw / 2, sy + sh - 16, 12, "#7fd08a", "center", "Georgia, serif", "bold");
  } else {
    ellipse(sx + sw / 2, sy + 40, 26, 26, "#59636f"); ellipse(sx + sw / 2, sy + 40, 18, 18, "#39414c");
    for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; line(sx + sw / 2, sy + 40, sx + sw / 2 + Math.cos(a) * 24, sy + 40 + Math.sin(a) * 24, "#78838f", 5); }
    DIAL_CODE.forEach((_, i) => drawSymbol(SYMBOLS[S.dials[i]], sx + 38 + i * 32, sy + 80, 9, "#d9c98f"));
  }
  // painting of the light, slid aside once clicked
  const px = 566, py = 214, pw = 160, ph = 112;
  if (S.paintingMoved) {
    ctx.save(); ctx.translate(566, py); ctx.transform(-0.20, -0.045, 0, 1, 0, 0); ctx.translate(-566, -py);
  }
  ctx.fillStyle = "rgba(0,0,0,0.4)"; ctx.fillRect(px + 6, py + 8, pw, ph);
  grad(px, py, pw, ph, [[0, "#7a5a26"], [1, "#54401c"]], false);
  const ix = px + 12, iy = py + 12, iw = pw - 24, ih = ph - 24;
  grad(ix, iy, iw, ih, [[0, "#1c3358"], [0.6, "#2c4a74"], [1, "#16304e"]]);
  ellipse(ix + iw - 26, iy + 20, 11, 11, "#e8e4cf");
  ctx.fillStyle = "#e3ddca"; ctx.fillRect(ix + 52, iy + 26, 13, 48);
  ctx.fillStyle = "#8c2f39"; ctx.fillRect(ix + 52, iy + 40, 13, 10); ctx.fillRect(ix + 52, iy + 60, 13, 10);
  ctx.fillStyle = "#101c30"; ctx.beginPath(); ctx.moveTo(ix + 30, iy + ih); ctx.lineTo(ix + 52, iy + 74); ctx.lineTo(ix + 78, iy + ih); ctx.fill();
  const bg = ctx.createLinearGradient(ix + 58, 0, ix + iw, 0);
  bg.addColorStop(0, "rgba(255,238,170,0.65)"); bg.addColorStop(1, "rgba(255,238,170,0)");
  ctx.fillStyle = bg; ctx.beginPath(); ctx.moveTo(ix + 58, iy + 22); ctx.lineTo(ix + iw, iy + 4); ctx.lineTo(ix + iw, iy + 44); ctx.fill();
  ellipse(ix + 58, iy + 22, 5, 5, "#ffeeb0");
  ctx.strokeStyle = "rgba(170,205,240,0.7)"; ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) { ctx.beginPath(); for (let q = 0; q <= iw; q += 6) { const wy = iy + ih - 8 - i * 8 + Math.sin(q * 0.14 + i * 2) * 2.4; q ? ctx.lineTo(ix + q, wy) : ctx.moveTo(ix + q, wy); } ctx.stroke(); }
  if (S.paintingMoved) ctx.restore();
}

function drawDesk(t) {
  const x = 762, y = 428, w = 214;
  // bookshelf above-left of desk
  ctx.fillStyle = "#4a3421"; ctx.fillRect(762, 300, 120, 10);
  const bookCols = ["#7a3b3b", "#3b5a7a", "#4a6a3b", "#7a5a2a", "#5a3b6a", "#2a5a5a"];
  bookCols.forEach((c, i) => { ctx.fillStyle = c; const bh = 40 + (i % 3) * 7; ctx.fillRect(768 + i * 18, 300 - bh, 15, bh); ctx.fillStyle = "rgba(255,235,190,0.5)"; ctx.fillRect(768 + i * 18 + 2, 300 - bh + 6, 11, 3); });
  // desk body
  grad(x, y, w, 138, [[0, "#5f4126"], [1, "#3e2a15"]]);
  ctx.fillStyle = "#6f4d2c"; ctx.fillRect(x - 10, y - 12, w + 20, 16);
  ctx.fillStyle = "#2e1f10"; ctx.fillRect(x + 8, y + 118, 16, 22); ctx.fillRect(x + w - 24, y + 118, 16, 22);
  // drawer with keypad lock
  const dx = x + 118, dy = y + 16, dw = 84, dh = 62;
  if (S.drawerOpen) {
    ctx.fillStyle = "#1d130a"; ctx.fillRect(dx, dy, dw, dh);
    ctx.fillStyle = "#7a5a34"; ctx.fillRect(dx - 4, dy + dh - 6, dw + 8, 26);
    if (!has("brasskey") && !S.locks.brass) drawKey(dx + 30, dy + 30, 0.85, "#d9b264");
    if (!has("matches") && !S.lampLit) drawMatches(dx + 62, dy + 32, 0.8);
    text("drawer open", dx + dw / 2, dy + dh + 34, 12, "#7fd08a", "center", "Georgia, serif", "italic");
  } else {
    grad(dx, dy, dw, dh, [[0, "#6b4a29"], [1, "#4c3319"]]);
    ctx.strokeStyle = "#2c1c0d"; ctx.lineWidth = 3; ctx.strokeRect(dx, dy, dw, dh);
    // keypad plate
    ctx.fillStyle = "#22262e"; rr(dx + 22, dy + 8, 40, 46, 5); ctx.fill();
    ctx.fillStyle = "#9fe8b0"; ctx.fillRect(dx + 27, dy + 13, 30, 9);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) { ctx.fillStyle = "#4a5160"; rr(dx + 27 + c * 11, dy + 26 + r * 9, 8, 6, 2); ctx.fill(); }
    ellipse(dx + dw / 2, dy + dh - 2, 5, 5, "#c8a15a");
  }
  // kneehole + chair
  ctx.fillStyle = "#241708"; ctx.fillRect(x + 18, y + 20, 82, 100);
  ctx.strokeStyle = "#3c2814"; ctx.lineWidth = 7;
  line(x + 30, y + 96, x + 30, y + 142, "#3c2814", 7); line(x + 88, y + 96, x + 88, y + 142, "#3c2814", 7);
  ctx.fillStyle = "#54381e"; ctx.fillRect(x + 22, y + 88, 74, 12);
  ctx.fillRect(x + 24, y + 34, 10, 58); ctx.fillRect(x + 84, y + 34, 10, 58); ctx.fillRect(x + 24, y + 34, 70, 10);
  // logbook + mug + spectacles on top
  ctx.save(); ctx.translate(x + 52, y - 20); ctx.rotate(-0.06);
  ctx.fillStyle = "#e6dcc0"; rr(-34, -12, 68, 24, 3); ctx.fill();
  ctx.strokeStyle = "#8a7a55"; ctx.lineWidth = 1.6; ctx.strokeRect(-34, -12, 68, 24);
  line(0, -12, 0, 12, "#8a7a55", 2);
  ctx.strokeStyle = "rgba(70,58,38,0.65)"; ctx.lineWidth = 1.4;
  for (let i = 0; i < 3; i++) { line(-28, -5 + i * 6, -6, -5 + i * 6, "rgba(70,58,38,0.65)", 1.4); line(6, -5 + i * 6, 28, -5 + i * 6, "rgba(70,58,38,0.65)", 1.4); }
  ctx.restore();
  text("keeper's log", x + 52, y - 44, 12, "rgba(230,220,195,0.6)", "center", "Georgia, serif", "italic");
  ctx.fillStyle = "#7a4a4a"; rr(x + 100, y - 34, 20, 22, 4); ctx.fill();
  ctx.strokeStyle = "#7a4a4a"; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(x + 124, y - 23, 7, -1.2, 1.2); ctx.stroke();
  if (S.lampLit) { ctx.strokeStyle = "rgba(255,255,255,0.35)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x + 106, y - 40); ctx.quadraticCurveTo(x + 102, y - 56, x + 108, y - 68); ctx.stroke(); }
  drawLamp(x + 168, y - 12, t);
}

function drawLamp(x, y, t) {
  // oil lamp on the desk
  ctx.fillStyle = "#8c6a2a"; ellipse(x, y, 26, 8, "#8c6a2a");
  ctx.beginPath(); ctx.moveTo(x - 16, y); ctx.quadraticCurveTo(x - 20, y - 30, x - 8, y - 38);
  ctx.lineTo(x + 8, y - 38); ctx.quadraticCurveTo(x + 20, y - 30, x + 16, y); ctx.fill();
  ctx.fillStyle = "rgba(190,215,240,0.20)";
  ctx.beginPath(); ctx.moveTo(x - 11, y - 38); ctx.quadraticCurveTo(x - 15, y - 78, x - 6, y - 96);
  ctx.lineTo(x + 6, y - 96); ctx.quadraticCurveTo(x + 15, y - 78, x + 11, y - 38); ctx.fill();
  ctx.strokeStyle = "rgba(210,228,248,0.55)"; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = "#5a451e"; ctx.fillRect(x - 8, y - 104, 16, 9);
  if (S.lampLit) {
    const fl = 1 + Math.sin(t * 11) * 0.08;
    const g = ctx.createRadialGradient(x, y - 62, 2, x, y - 62, 34);
    g.addColorStop(0, "rgba(255,246,200,0.95)"); g.addColorStop(0.35, "rgba(255,190,80,0.75)"); g.addColorStop(1, "rgba(255,150,50,0)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y - 62, 20 * fl, 32 * fl, 0, 0, Math.PI * 2); ctx.fill();
    ellipse(x, y - 58, 5, 11 * fl, "#fff3c8");
  } else {
    line(x, y - 38, x, y - 50, "#2c2110", 3);
    text("unlit lamp", x, y - 118, 12, "rgba(230,220,195,0.55)", "center", "Georgia, serif", "italic");
  }
}

function drawTideChart() {
  const x = 800, y = 104, w = 158, h = 176;
  ctx.fillStyle = "rgba(0,0,0,0.35)"; ctx.fillRect(x + 5, y + 6, w, h);
  grad(x, y, w, h, [[0, "#e9dfc6"], [1, "#d8c9a4"]]);
  ctx.strokeStyle = "#8a7a55"; ctx.lineWidth = 3; ctx.strokeRect(x, y, w, h);
  text("TIDE TABLE", x + w / 2, y + 20, 16, "#4a3a20", "center", "Georgia, serif", "bold");
  text("December · the light", x + w / 2, y + 40, 11, "#7a6845", "center", "Georgia, serif", "italic");
  const rows = [["06:10", "2.8"], ["12:25", "4.1"], ["18:40", "1.9"], ["23:55", "4.9"]];
  rows.forEach(([time, ht], i) => {
    const ry = y + 68 + i * 26;
    text(time, x + 42, ry, 15, "#4a3a20", "center", "Georgia, serif");
    text(ht + " m", x + 112, ry, 15, "#4a3a20", "center", "Georgia, serif");
    line(x + 14, ry + 12, x + w - 14, ry + 12, "rgba(138,122,85,0.4)", 1);
  });
  // three heights circled in red pencil — the chain code, in plain sight
  ctx.strokeStyle = "#b03a3a"; ctx.lineWidth = 2.6;
  for (const [cx, cy] of [[x + 104, y + 68 + 26], [x + 104, y + 68 + 52], [x + 120, y + 68 + 78]]) {
    ctx.beginPath(); ctx.ellipse(cx, cy, 11, 12, -0.15, 0, Math.PI * 2); ctx.stroke();
  }
  text("circled in red pencil", x + w / 2, y + h - 12, 11, "#9a4a3a", "center", "Georgia, serif", "italic");
}

function drawKey(x, y, s, color) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.rotate(-0.5);
  ctx.strokeStyle = color; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(-16, 0, 10, 0, Math.PI * 2); ctx.stroke();
  line(-6, 0, 26, 0, color, 6);
  line(16, 0, 16, 10, color, 5); line(25, 0, 25, 13, color, 5);
  ctx.restore();
}
function drawMatches(x, y, s) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.fillStyle = "#a83a32"; rr(-20, -13, 40, 26, 3); ctx.fill();
  ctx.fillStyle = "#e9dfc6"; rr(-15, -8, 30, 16, 2); ctx.fill();
  text("MATCHES", 0, 0, 8, "#7a2a24", "center", "Georgia, serif", "bold");
  ctx.restore();
}

function drawDoor(t, dawn) {
  const x = 1018, y = 92, w = 188, h = 474;
  // stone arch + frame
  ctx.strokeStyle = "#3a4258"; ctx.lineWidth = 16;
  ctx.beginPath(); ctx.moveTo(x - 8, y + h); ctx.lineTo(x - 8, y + 40);
  ctx.quadraticCurveTo(x + w / 2, y - 44, x + w + 8, y + 40); ctx.lineTo(x + w + 8, y + h); ctx.stroke();
  if (S.mode === "win") {
    // open doorway: dawn over the sea
    ctx.save();
    ctx.beginPath(); ctx.moveTo(x, y + h); ctx.lineTo(x, y + 40);
    ctx.quadraticCurveTo(x + w / 2, y - 30, x + w, y + 40); ctx.lineTo(x + w, y + h); ctx.closePath(); ctx.clip();
    grad(x, y - 30, w, h, [[0, "#ffe3a3"], [0.5, "#f7a868"], [0.78, "#c96a72"], [1, "#5a6a96"]]);
    ellipse(x + w / 2, y + 300, 44, 44, "#fff0bc");
    ctx.fillStyle = "#42557e"; ctx.fillRect(x, y + 330, w, h - 330);
    ctx.strokeStyle = "rgba(255,220,160,0.8)"; ctx.lineWidth = 3;
    for (let i = 0; i < 6; i++) { const wy = y + 348 + i * 20; line(x + 20 + (i % 3) * 22, wy, x + w - 20 - ((i + 1) % 3) * 22, wy, "rgba(255,220,160,0.65)", 3); }
    ctx.fillStyle = "#2c3850";
    for (const [bx, by] of [[40, 130], [86, 104], [128, 142]]) {
      ctx.beginPath(); ctx.arc(x + bx - 9, y + by, 9, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
      ctx.beginPath(); ctx.arc(x + bx + 9, y + by, 9, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
    }
    ctx.restore();
    // swung-open door leaf
    ctx.save(); ctx.translate(x, y); ctx.transform(0.34, 0.06, 0, 1, 0, 0);
    grad(0, 30, w, h - 30, [[0, "#4c3319"], [1, "#33220f"]], false);
    ctx.restore();
    return;
  }
  // closed door: planks + iron bands
  ctx.save();
  ctx.beginPath(); ctx.moveTo(x, y + h); ctx.lineTo(x, y + 40);
  ctx.quadraticCurveTo(x + w / 2, y - 30, x + w, y + 40); ctx.lineTo(x + w, y + h); ctx.closePath(); ctx.clip();
  grad(x, y, w, h, [[0, "#5f4126"], [1, "#3e2a15"]], false);
  for (let i = 1; i < 5; i++) line(x + i * w / 5, y - 20, x + i * w / 5, y + h, "rgba(0,0,0,0.45)", 3);
  for (const by of [y + 96, y + 250, y + 404]) {
    ctx.fillStyle = "#26262e"; ctx.fillRect(x, by, w, 20);
    for (let i = 0; i < 6; i++) ellipse(x + 18 + i * 32, by + 10, 4, 4, "#4c4c58");
  }
  // small barred window
  ctx.fillStyle = "#101c30"; rr(x + 62, y + 128, 64, 74, 8); ctx.fill();
  ctx.strokeStyle = "#1c1c24"; ctx.lineWidth = 6; ctx.strokeRect(x + 62, y + 128, 64, 74);
  for (let i = 1; i < 4; i++) line(x + 62 + i * 16, y + 128, x + 62 + i * 16, y + 202, "#1c1c24", 5);
  ellipse(x + 108, y + 148, 9, 9, "#e8e4cf");
  ctx.restore();
  // handle
  ellipse(x + 34, y + 282, 13, 13, "#26262e"); ctx.strokeStyle = "#4c4c58"; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(x + 34, y + 296, 15, 0, Math.PI); ctx.stroke();
  // --- the three locks ---
  drawPadlock(x + 140, y + 196, S.locks.brass, "#d9b264", "brass");
  drawPadlock(x + 58, y + 330, S.locks.iron, "#9aa4b2", "iron");
  // chain across the lower door
  ctx.strokeStyle = "#3c3c46"; ctx.lineWidth = 7; ctx.setLineDash([10, 6]);
  ctx.beginPath(); ctx.moveTo(x + 6, y + 392); ctx.quadraticCurveTo(x + w / 2, y + 436, x + w - 6, y + 392); ctx.stroke();
  ctx.setLineDash([]);
  drawPadlock(x + w / 2, y + 438, S.locks.chain, "#b08a4a", "chain");
  text(`${locksOpen()} of 3 locks open`, x + w / 2, y + h + 22, 14, locksOpen() === 3 ? "#7fd08a" : "rgba(230,220,195,0.75)", "center", "Georgia, serif", "bold");
}

function drawPadlock(x, y, open, color, label) {
  ctx.save(); ctx.translate(x, y);
  if (open) ctx.rotate(0.35);
  ctx.strokeStyle = "#c9ccd4"; ctx.lineWidth = 6;
  ctx.beginPath();
  if (open) { ctx.arc(6, -14, 13, Math.PI * 0.9, Math.PI * 2.15); }
  else { ctx.arc(0, -12, 13, Math.PI, 0); line(-13, -12, -13, -2, "#c9ccd4", 6); line(13, -12, 13, -2, "#c9ccd4", 6); }
  ctx.stroke();
  grad(-19, -4, 38, 34, [[0, color], [1, "#6a5a34"]]);
  ctx.strokeStyle = "rgba(0,0,0,0.5)"; ctx.lineWidth = 2; rr(-19, -4, 38, 34, 6); ctx.stroke();
  ellipse(0, 10, 5, 6, "#241c10"); ctx.fillStyle = "#241c10"; ctx.fillRect(-2.4, 12, 4.8, 9);
  ctx.restore();
  text(open ? `${label} ✓` : label, x, y + 46, 12.5, open ? "#7fd08a" : "rgba(230,220,195,0.8)", "center", "Georgia, serif", "bold");
}

function drawCat(t) {
  const x = 348, y = 618, breathe = Math.sin(t * 1.6) * 1.6;
  ellipse(x, y + 16, 62, 12, "rgba(0,0,0,0.35)");
  ellipse(x, y, 52, 24 + breathe, "#3a3f4c");
  ellipse(x + 44, y - 8, 20, 17, "#454b5a");
  ctx.fillStyle = "#454b5a";
  ctx.beginPath(); ctx.moveTo(x + 30, y - 20); ctx.lineTo(x + 34, y - 36); ctx.lineTo(x + 44, y - 22); ctx.fill();
  ctx.beginPath(); ctx.moveTo(x + 48, y - 22); ctx.lineTo(x + 56, y - 36); ctx.lineTo(x + 60, y - 18); ctx.fill();
  ctx.strokeStyle = "#2c303c"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(x + 38, y - 8, 5, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
  ctx.beginPath(); ctx.arc(x + 54, y - 8, 5, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
  ellipse(x + 46, y - 1, 3, 2.2, "#c98a94");
  ctx.strokeStyle = "#3a3f4c"; ctx.lineWidth = 9; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(x - 48, y + 6); ctx.quadraticCurveTo(x - 78, y + 14, x - 62, y - 8 + Math.sin(t * 1.3) * 3); ctx.stroke();
}

// ---------- HUD / inventory ----------
const ITEMS = {
  matches: { name: "Matches", draw: (x, y) => drawMatches(x, y, 0.95) },
  brasskey: { name: "Brass key", draw: (x, y) => drawKey(x, y, 1.0, "#d9b264") },
  ironkey: { name: "Iron key", draw: (x, y) => drawKey(x, y, 1.0, "#b6bfcc") },
  coin: { name: "Lucky coin", draw: (x, y) => { ellipse(x, y, 17, 17, "#d9b264"); ellipse(x, y, 12, 12, "#c39a44"); drawSymbol("star", x, y, 8, "#8a6a24"); } },
};
function fmtTime(sec) {
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}
function drawHUD() {
  // top bar
  ctx.fillStyle = "rgba(8,10,16,0.72)"; ctx.fillRect(0, 0, W, 46);
  text("⚓ The Keeper's Last Watch", 18, 24, 19, "#e8d9ae", "left", "Georgia, serif", "bold");
  if (S.mode !== "title") {
    const el = S.mode === "win" ? S.finalT : (S.startT ? S.t - S.startT : 0);
    text(`⏱ ${fmtTime(el)}`, 640, 24, 18, "#cfe0f4");
    for (let i = 0; i < 3; i++) drawPadlockMini(716 + i * 34, 24, [S.locks.brass, S.locks.iron, S.locks.chain][i]);
  }
  const btn = (x, label) => {
    ctx.fillStyle = "rgba(255,255,255,0.08)"; rr(x, 8, 92, 30, 8); ctx.fill();
    text(label, x + 46, 24, 14.5, "#e6dcbf");
  };
  btn(972, "💡 Hint (H)"); btn(1072, S.muted ? "🔇 Sound" : "🔊 Sound"); btn(1172, "↺ Restart");
  // message pill
  if (S.msg && S.mode === "play") {
    ctx.font = "17px Georgia, serif";
    const w = Math.min(980, ctx.measureText(S.msg).width + 44);
    ctx.fillStyle = "rgba(10,12,20,0.86)"; rr(640 - w / 2, 596, w, 38, 19); ctx.fill();
    ctx.strokeStyle = "rgba(200,161,90,0.55)"; ctx.lineWidth = 1.6; rr(640 - w / 2, 596, w, 38, 19); ctx.stroke();
    text(S.msg, 640, 616, 17, "#f0e6cc");
  }
  // inventory bar
  ctx.fillStyle = "rgba(8,10,16,0.82)"; ctx.fillRect(0, 648, W, 72);
  line(0, 648, W, 648, "rgba(200,161,90,0.5)", 2);
  text("INVENTORY", 18, 684, 13, "#c8a15a", "left", "Georgia, serif", "bold");
  for (let i = 0; i < 5; i++) {
    const x = 150 + i * 104, y = 656;
    const id = S.inv[i];
    ctx.fillStyle = S.sel === id && id ? "rgba(200,161,90,0.30)" : "rgba(255,255,255,0.06)";
    rr(x, y, 94, 56, 10); ctx.fill();
    ctx.strokeStyle = S.sel === id && id ? "#e8c87a" : "rgba(255,255,255,0.16)"; ctx.lineWidth = 2;
    rr(x, y, 94, 56, 10); ctx.stroke();
    if (id) { ITEMS[id].draw(x + 47, y + 22); text(ITEMS[id].name, x + 47, y + 46, 12.5, "#f0e6cc"); }
    text(String(i + 1), x + 10, y + 11, 11, "rgba(230,220,195,0.45)");
  }
  text("click objects · Tab + Enter works too · 1–5 select item · H hint · R restart · M mute",
    1258, 684, 13.5, "rgba(220,212,190,0.65)", "right", "Georgia, serif", "italic");
}
function drawPadlockMini(x, y, open) {
  ctx.strokeStyle = open ? "#7fd08a" : "#8a8f9c"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(x, y - 4, 7, Math.PI, open ? Math.PI * 1.7 : 0); ctx.stroke();
  ctx.fillStyle = open ? "#4a7a52" : "#5a5e6a"; rr(x - 9, y - 4, 18, 15, 3); ctx.fill();
}

// ---------- overlays ----------
function panel(x, y, w, h, title) {
  ctx.fillStyle = "rgba(4,6,10,0.62)"; ctx.fillRect(0, 46, W, H - 46);
  const sh = S.shake > 0 ? Math.sin(S.t * 60) * 6 * S.shake : 0;
  ctx.save(); ctx.translate(sh, 0);
  grad(x, y, w, h, [[0, "#2c3247"], [1, "#1d2233"]]);
  ctx.strokeStyle = "#c8a15a"; ctx.lineWidth = 2.4; rr(x, y, w, h, 16); ctx.stroke();
  text(title, x + w / 2, y + 34, 24, "#e8d9ae", "center", "Georgia, serif", "bold");
  return () => ctx.restore();
}
function drawOverlays() {
  if (S.overlay === "keypad") {
    const done = panel(470, 150, 340, 420, "🔢 Drawer keypad");
    text("four digits — when did she stop?", 640, 204, 15.5, "#b9c4d8", "center", "Georgia, serif", "italic");
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = "#10141f"; rr(540 + i * 54, 226, 44, 54, 8); ctx.fill();
      ctx.strokeStyle = "#c8a15a"; ctx.lineWidth = 2; rr(540 + i * 54, 226, 44, 54, 8); ctx.stroke();
      text(S.code[i] || "·", 562 + i * 54, 254, 32, "#9fe8b0", "center", "Georgia, serif", "bold");
    }
    for (let n = 1; n <= 9; n++) {
      const bx = 546 + ((n - 1) % 3) * 66, by = 300 + Math.floor((n - 1) / 3) * 58;
      ctx.fillStyle = "#39415a"; rr(bx, by, 56, 48, 10); ctx.fill();
      text(String(n), bx + 28, by + 25, 24, "#f0e6cc", "center", "Georgia, serif", "bold");
    }
    ctx.fillStyle = "#5a3941"; rr(546, 474, 56, 48, 10); ctx.fill(); text("⌫", 574, 499, 22, "#f0e6cc");
    ctx.fillStyle = "#39415a"; rr(612, 474, 56, 48, 10); ctx.fill(); text("0", 640, 499, 24, "#f0e6cc", "center", "Georgia, serif", "bold");
    ctx.fillStyle = "#3f6a45"; rr(678, 474, 56, 48, 10); ctx.fill(); text("⏎", 706, 499, 22, "#eaffea");
    text("type digits · Enter to try · Esc to step back", 640, 548, 13.5, "rgba(220,212,190,0.6)", "center", "Georgia, serif", "italic");
    done();
  } else if (S.overlay === "safe") {
    const done = panel(420, 170, 440, 360, "🧭 The wall safe");
    text("three dials — click each to turn it", 640, 224, 15.5, "#b9c4d8", "center", "Georgia, serif", "italic");
    S.dials.forEach((d, i) => {
      const cx = 520 + i * 120, cy = 330;
      ellipse(cx, cy, 52, 52, "#39414c"); ctx.strokeStyle = "#c8a15a"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(cx, cy, 52, 0, Math.PI * 2); ctx.stroke();
      drawSymbol(SYMBOLS[d], cx, cy, 30, "#e8d9ae");
      text(SYMBOLS[d], cx, cy + 76, 16, "#cfe0f4", "center", "Georgia, serif", "bold");
      text("▲", cx, cy - 68, 16, "#c8a15a");
    });
    ctx.fillStyle = "#3f6a45"; rr(560, 446, 160, 48, 12); ctx.fill();
    text("Try the dials", 640, 471, 19, "#eaffea", "center", "Georgia, serif", "bold");
    text(S.lampLit ? "lamplight showed: moon · star · wave" : "the order is written somewhere lamplight reaches…",
      640, 516, 14, "rgba(220,212,190,0.65)", "center", "Georgia, serif", "italic");
    done();
  } else if (S.overlay === "chain") {
    const done = panel(440, 180, 400, 340, "⛓ Chain padlock");
    text("three wheels — the tide chart remembers", 640, 234, 15.5, "#b9c4d8", "center", "Georgia, serif", "italic");
    S.wheels.forEach((d, i) => {
      const cx = 540 + i * 100, cy = 350;
      text("▲", cx, cy - 66, 20, "#c8a15a");
      ctx.fillStyle = "#10141f"; rr(cx - 36, cy - 44, 72, 88, 12); ctx.fill();
      ctx.strokeStyle = "#c8a15a"; ctx.lineWidth = 2.4; rr(cx - 36, cy - 44, 72, 88, 12); ctx.stroke();
      text(String((d + 9) % 10), cx, cy - 30, 22, "rgba(159,232,176,0.4)", "center", "Georgia, serif", "bold");
      text(String(d), cx, cy, 46, "#9fe8b0", "center", "Georgia, serif", "bold");
      text(String((d + 1) % 10), cx, cy + 32, 22, "rgba(159,232,176,0.4)", "center", "Georgia, serif", "bold");
      text("▼", cx, cy + 66, 20, "#c8a15a");
    });
    ctx.fillStyle = "#3f6a45"; rr(560, 452, 160, 48, 12); ctx.fill();
    text("Pull the chain", 640, 477, 19, "#eaffea", "center", "Georgia, serif", "bold");
    done();
  } else if (S.overlay === "log") {
    const done = panel(390, 130, 500, 450, "📖 Keeper's log — last page");
    const lines = [
      "“Storm took the supply boat's timetable,",
      "and the cottage door keeps its three locks",
      "whether I will it or no.”",
      "",
      "“She stopped at eleven forty-seven.",
      "I keep the drawer to that hour.”",
      "",
      "“Red pencil on the tide table marks",
      "what the chain remembers.”",
      "",
      "“And when the lamp is lit, the chimney",
      "breast tells the sea's own order.",
      "Mind the painting, mind Biscuit.”",
      "",
      "— E. Marlow, keeper, 41 years",
    ];
    lines.forEach((l, i) => text(l, 640, 196 + i * 25, 17.5, "#e6dcbf", "center", "Georgia, serif", "italic"));
    ctx.fillStyle = "#39415a"; rr(580, 508, 120, 44, 12); ctx.fill();
    text("Close", 640, 531, 18, "#f0e6cc", "center", "Georgia, serif", "bold");
    done();
  }
}

function drawTitle() {
  ctx.fillStyle = "rgba(5,8,14,0.55)"; ctx.fillRect(0, 46, W, H - 46);
  text("⚓", 640, 150, 44, "#e8c87a");
  text("The Keeper's Last Watch", 640, 212, 58, "#f4ead0", "center", "Georgia, serif", "bold");
  text("one room · three locks · every clue in plain sight", 640, 258, 20, "#c8d6ec", "center", "Georgia, serif", "italic");
  const story = [
    "The storm has locked you in the keeper's cottage for the night.",
    "The door wears a brass lock, an iron lock and a chained padlock.",
    "Read the room — the stopped clock, the tide chart, the lamplight —",
    "and be out on the rocks before dawn.",
  ];
  story.forEach((l, i) => text(l, 640, 312 + i * 30, 19, "#e6dcbf"));
  ctx.fillStyle = "#3f6a45"; rr(520, 462, 240, 58, 14); ctx.fill();
  ctx.strokeStyle = "#9fe8b0"; ctx.lineWidth = 2; rr(520, 462, 240, 58, 14); ctx.stroke();
  text("▶  Begin the watch", 640, 492, 23, "#eaffea", "center", "Georgia, serif", "bold");
  text("mouse or Tab + Enter · H for a hint · sound on for rain & fire", 640, 556, 15, "rgba(220,212,190,0.75)", "center", "Georgia, serif", "italic");
}
function drawWin() {
  const grade = S.finalT < 240 && S.hints === 0 ? "S — Keeper of the Light"
    : S.finalT < 420 ? "A — Steady hand" : S.finalT < 720 ? "B — Out before dawn" : "C — The dawn waited for you";
  ctx.fillStyle = "rgba(20,14,8,0.45)"; ctx.fillRect(0, 46, 760, H - 46);
  text("🌅 You are out.", 380, 190, 52, "#fff3d0", "center", "Georgia, serif", "bold");
  text("All three locks open, the storm spent,", 380, 248, 20, "#f0e6cc");
  text("and the light still turning over a calm sea.", 380, 278, 20, "#f0e6cc");
  text(`time ${fmtTime(S.finalT)}   ·   hints ${S.hints}   ·   ${S.coin ? "lucky coin found" : "Biscuit kept his secret"}`, 380, 336, 19, "#cfe0f4");
  text(grade, 380, 382, 26, "#e8c87a", "center", "Georgia, serif", "bold");
  ctx.fillStyle = "#3f6a45"; rr(260, 440, 240, 56, 14); ctx.fill();
  ctx.strokeStyle = "#9fe8b0"; ctx.lineWidth = 2; rr(260, 440, 240, 56, 14); ctx.stroke();
  text("↺  Play again (R)", 380, 469, 21, "#eaffea", "center", "Georgia, serif", "bold");
}

// ---------- game logic ----------
function give(id, msg) { if (!has(id)) S.inv.push(id); S.sel = id; sfx.pick(); say(msg); }
function unlock(which, msg) {
  S.locks[which] = true; sfx.unlock();
  say(locksOpen() === 3 ? "All three locks are open — the door is yours. Click it!" : msg);
}
function hint() {
  if (S.mode !== "play") return;
  S.hints++;
  const h = !S.drawerOpen ? "The clock stopped at 11:47 — and the log says the drawer keeps that hour. Try the keypad."
    : !S.lampLit ? "Matches from the drawer, an unlit lamp on the desk. Lamplight shows what daylight hides."
    : !S.paintingMoved ? "Something's behind the painting of the light. Slide it aside."
    : !S.safeOpen ? "The chimney breast, in lamplight: moon · star · wave. Set the safe dials so."
    : !S.locks.brass ? "The brass key from the drawer fits the door's brass lock (upper right)."
    : !S.locks.iron ? "The iron key from the safe fits the door's iron lock."
    : !S.locks.chain ? "Red pencil circled three tide heights: 4 · 1 · 9. Set the chain wheels so."
    : "Every lock is open. Click the door and greet the dawn.";
  say("💡 " + h); sfx.click();
}
function reset(toTitle = false) {
  Object.assign(S, {
    mode: toTitle ? "title" : "play", overlay: null, inv: [], sel: null,
    coatSearched: false, coin: false, drawerOpen: false, lampLit: false,
    paintingMoved: false, safeOpen: false, locks: { brass: false, iron: false, chain: false },
    code: "", dials: [0, 0, 0], wheels: [0, 0, 0], hints: 0, doorT: 0, shake: 0,
    startT: toTitle ? 0 : S.t, finalT: 0,
  });
  if (!toTitle) say("Locked in for the night. Three locks on the door — read the room.");
}
function act(id) {
  audio();
  if (id === "hint") return hint();
  if (id === "mute") {
    S.muted = !S.muted;
    if (rainGain) rainGain.gain.value = S.muted ? 0 : 0.05;
    return say(S.muted ? "Sound off." : "Sound on — rain, fire, and locks.");
  }
  if (id === "restart") { reset(false); return sfx.click(); }
  if (S.mode === "title") { if (id === "start") { reset(false); sfx.chime(); } return; }
  if (S.mode === "win") { if (id === "again") reset(false); return; }
  // overlays first
  if (S.overlay === "keypad") {
    if (id.startsWith("digit")) { if (S.code.length < 4) { S.code += id.slice(5); sfx.click(); } }
    else if (id === "back") { S.code = S.code.slice(0, -1); sfx.click(); }
    else if (id === "enter") tryKeypad();
    else if (id === "close") { S.overlay = null; sfx.click(); }
    return;
  }
  if (S.overlay === "safe") {
    if (id.startsWith("dial")) { const i = +id.slice(4); S.dials[i] = (S.dials[i] + 1) % SYMBOLS.length; sfx.click(); }
    else if (id === "try") {
      if (S.dials.every((d, i) => d === DIAL_CODE[i])) {
        S.safeOpen = true; S.overlay = null; sfx.clunk(); sfx.unlock();
        say("The safe sighs open. Inside: a heavy iron key — click it to take it.");
      } else { S.shake = 1; sfx.bad(); say("The dials turn, but the safe stays shut. The order matters."); }
    } else if (id === "close") { S.overlay = null; sfx.click(); }
    return;
  }
  if (S.overlay === "chain") {
    if (id.startsWith("wheelup")) { const i = +id.slice(7); S.wheels[i] = (S.wheels[i] + 1) % 10; sfx.click(); }
    else if (id.startsWith("wheeldn")) { const i = +id.slice(7); S.wheels[i] = (S.wheels[i] + 9) % 10; sfx.click(); }
    else if (id === "try") {
      if (S.wheels.every((d, i) => d === CHAIN_CODE[i])) {
        S.overlay = null; unlock("chain", "The chain padlock springs open and the chain slithers to the floor.");
      } else { S.shake = 1; sfx.bad(); say("The chain holds fast. Three numbers, circled somewhere…"); }
    } else if (id === "close") { S.overlay = null; sfx.click(); }
    return;
  }
  if (S.overlay === "log") { if (id === "close") { S.overlay = null; sfx.click(); } return; }
  // room objects
  switch (id) {
    case "window": say("Storm sea, and the light sweeping past. Dawn is your deadline, not your rescue."); sfx.click(); break;
    case "coat":
      if (!S.coatSearched) { S.coatSearched = true; sfx.pick(); say("In the coat pocket: a note — “drawer keeps the hour she stopped.”"); }
      else say("Oilskin, still damp. The pocket is empty now.");
      break;
    case "clock": say("The grandfather clock stopped at 11:47. Even Biscuit looks at it sometimes."); sfx.click(); break;
    case "fire": say(S.lampLit
      ? "Firelight and lamplight together — and writing on the chimney breast: moon · star · wave."
      : "A good fire. Above it, the chimney breast is dark with soot… or is that writing?"); sfx.click(); break;
    case "painting":
      if (!S.paintingMoved) { S.paintingMoved = true; sfx.clunk(); say("The painting slides aside — a wall safe, with three symbol dials."); }
      else say("The light, painted by someone who loved it. It hangs crooked now.");
      break;
    case "safe":
      if (!S.safeOpen) { S.overlay = "safe"; sfx.click(); }
      else if (!has("ironkey") && !S.locks.iron) give("ironkey", "Taken: the heavy iron key. That fits the door's iron lock.");
      else say("The safe is empty, and smug about it.");
      break;
    case "drawer":
      if (!S.drawerOpen) { S.overlay = "keypad"; S.code = ""; sfx.click(); }
      else if (!has("brasskey") && !S.locks.brass) give("brasskey", "Taken: a brass key. The door's upper lock is brass, too.");
      else if (!has("matches") && !S.lampLit) give("matches", "Taken: a box of matches. The desk lamp is unlit…");
      else say("The drawer holds only dust and a smell of paraffin.");
      break;
    case "lamp":
      if (S.lampLit) say("The lamp burns steady. In its light the chimney breast shows: moon · star · wave.");
      else if (has("matches")) {
        S.lampLit = true; sfx.match(); setTimeout(() => sfx.chime(), 250);
        say("The lamp catches — and writing blooms on the chimney breast: moon · star · wave.");
      } else say("An oil lamp, full but unlit. You need matches.");
      break;
    case "log": S.overlay = "log"; sfx.click(); break;
    case "tide": say("Tide table. Three heights circled in red pencil: 4, then 1, then 9."); sfx.click(); break;
    case "cat":
      sfx.meow();
      if (!S.coin) { S.coin = true; give("coin", "Biscuit grumbles, rolls over — a lucky coin was under him. Taken."); }
      else say("Biscuit purrs. He has done his part for the escape.");
      break;
    case "lock-brass":
      if (S.locks.brass) say("The brass lock hangs open.");
      else if (has("brasskey")) unlock("brass", "The brass key turns sweetly. One lock down.");
      else { sfx.bad(); say("A brass padlock. Its key must be somewhere in this room."); }
      break;
    case "lock-iron":
      if (S.locks.iron) say("The iron lock hangs open.");
      else if (has("ironkey")) unlock("iron", "The iron key grinds, then gives. Two locks down.");
      else { sfx.bad(); say("A heavy iron padlock. No key in your pocket fits it — yet."); }
      break;
    case "lock-chain":
      if (S.locks.chain) say("The chain lies in a heap on the floorboards.");
      else { S.overlay = "chain"; sfx.click(); }
      break;
    case "door":
      if (locksOpen() === 3) {
        S.mode = "win"; S.finalT = S.startT ? S.t - S.startT : 0; sfx.win();
        say("Out, into the dawn.");
      } else { sfx.clunk(); say(`The door barely rattles. ${3 - locksOpen()} lock${locksOpen() === 2 ? "" : "s"} still hold${locksOpen() === 2 ? "s" : ""} it.`); }
      break;
    default:
      if (id.startsWith("inv")) {
        const item = S.inv[+id.slice(3)];
        if (item) { S.sel = S.sel === item ? null : item; sfx.click(); say(`${ITEMS[item].name} selected. Now click where to use it.`); }
      }
  }
}
function tryKeypad() {
  if (S.code === KEYPAD_CODE) {
    S.drawerOpen = true; S.overlay = null; sfx.unlock();
    say("11:47 — the drawer clicks open: a brass key and matches. Click to take them.");
  } else {
    S.shake = 1; sfx.bad();
    say(S.code.length < 4 ? "Four digits. The clock face is not shy about them." : "Wrong hour. The keypad buzzes, unimpressed.");
    S.code = "";
  }
}

// ---------- hotspots ----------
function hotspots() {
  const hs = [
    { id: "hint", x: 972, y: 8, w: 92, h: 30, label: "Hint (H)" },
    { id: "mute", x: 1072, y: 8, w: 92, h: 30, label: "Sound (M)" },
    { id: "restart", x: 1172, y: 8, w: 92, h: 30, label: "Restart (R)" },
  ];
  if (S.mode === "title") { hs.push({ id: "start", x: 520, y: 462, w: 240, h: 58, label: "Begin the watch" }); return hs; }
  if (S.mode === "win") { hs.push({ id: "again", x: 260, y: 440, w: 240, h: 56, label: "Play again" }); return hs; }
  if (S.overlay === "keypad") {
    for (let n = 1; n <= 9; n++) hs.push({ id: "digit" + n, x: 546 + ((n - 1) % 3) * 66, y: 300 + Math.floor((n - 1) / 3) * 58, w: 56, h: 48, label: String(n) });
    hs.push({ id: "back", x: 546, y: 474, w: 56, h: 48, label: "Delete" });
    hs.push({ id: "digit0", x: 612, y: 474, w: 56, h: 48, label: "0" });
    hs.push({ id: "enter", x: 678, y: 474, w: 56, h: 48, label: "Enter code" });
    hs.push({ id: "close", x: 470, y: 150, w: 340, h: 40, label: "Step back (Esc)" });
    return hs;
  }
  if (S.overlay === "safe") {
    S.dials.forEach((d, i) => hs.push({ id: "dial" + i, x: 468 + i * 120, y: 262, w: 104, h: 140, label: `Dial ${i + 1}: ${SYMBOLS[d]} — click to turn` }));
    hs.push({ id: "try", x: 560, y: 446, w: 160, h: 48, label: "Try the dials" });
    hs.push({ id: "close", x: 420, y: 170, w: 440, h: 40, label: "Step back (Esc)" });
    return hs;
  }
  if (S.overlay === "chain") {
    S.wheels.forEach((d, i) => {
      hs.push({ id: "wheelup" + i, x: 504 + i * 100, y: 262, w: 72, h: 44, label: `Wheel ${i + 1} up` });
      hs.push({ id: "wheeldn" + i, x: 504 + i * 100, y: 394, w: 72, h: 44, label: `Wheel ${i + 1} down` });
    });
    hs.push({ id: "try", x: 560, y: 452, w: 160, h: 48, label: "Pull the chain" });
    hs.push({ id: "close", x: 440, y: 180, w: 400, h: 40, label: "Step back (Esc)" });
    return hs;
  }
  if (S.overlay === "log") { hs.push({ id: "close", x: 580, y: 508, w: 120, h: 44, label: "Close the log" }); return hs; }
  hs.push(
    { id: "window", x: 74, y: 60, w: 216, h: 324, label: "Arched window — storm sea" },
    { id: "coat", x: 288, y: 110, w: 86, h: 300, label: "Keeper's coat" },
    { id: "clock", x: 400, y: 78, w: 120, h: 488, label: "Grandfather clock — stopped at 11:47" },
    { id: "fire", x: 548, y: 300, w: 196, h: 266, label: "Fireplace" },
    { id: "painting", x: S.paintingMoved ? 530 : 566, y: 214, w: S.paintingMoved ? 40 : 160, h: 112, label: "Painting of the light" },
  );
  if (S.paintingMoved) hs.push({ id: "safe", x: 576, y: 222, w: 140, h: 96, label: S.safeOpen ? "Wall safe (open)" : "Wall safe — three dials" });
  hs.push(
    { id: "tide", x: 800, y: 104, w: 158, h: 176, label: "Tide table" },
    { id: "log", x: 776, y: 392, w: 76, h: 44, label: "Keeper's log" },
    { id: "lamp", x: 896, y: 300, w: 68, h: 126, label: S.lampLit ? "Oil lamp (lit)" : "Oil lamp (unlit)" },
    { id: "drawer", x: 876, y: 440, w: 92, h: 84, label: S.drawerOpen ? "Open drawer" : "Desk drawer — keypad lock" },
    { id: "cat", x: 274, y: 570, w: 150, h: 70, label: "Biscuit the cat" },
    { id: "door", x: 1018, y: 92, w: 188, h: 474, label: locksOpen() === 3 ? "The door — open it!" : "The door — three locks" },
    { id: "lock-brass", x: 1124, y: 252, w: 68, h: 84, label: "Brass lock" },
    { id: "lock-iron", x: 1042, y: 386, w: 68, h: 84, label: "Iron lock" },
    { id: "lock-chain", x: 1078, y: 494, w: 68, h: 84, label: "Chain padlock — three wheels" },
  );
  S.inv.forEach((item, i) => hs.push({ id: "inv" + i, x: 150 + i * 104, y: 656, w: 94, h: 56, label: ITEMS[item].name }));
  return hs;
}
function hotspotAt(mx, my) {
  const hs = hotspots();
  for (let i = hs.length - 1; i >= 0; i--) {
    const h = hs[i];
    if (mx >= h.x && mx <= h.x + h.w && my >= h.y && my <= h.y + h.h) return h;
  }
  return null;
}

// ---------- input ----------
let mouse = { x: -99, y: -99 };
function toGame(e) {
  const r = cv.getBoundingClientRect();
  return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
}
cv.addEventListener("mousemove", (e) => { mouse = toGame(e); S.hover = hotspotAt(mouse.x, mouse.y); S.focusIdx = -1; });
cv.addEventListener("click", (e) => {
  const p = toGame(e), h = hotspotAt(p.x, p.y);
  if (h) act(h.id);
});
window.addEventListener("keydown", (e) => {
  const k = e.key;
  if (k === "Tab" || k === "ArrowRight" || k === "ArrowLeft") {
    e.preventDefault();
    const hs = hotspots(), dir = k === "ArrowLeft" || e.shiftKey ? -1 : 1;
    S.focusIdx = ((S.focusIdx + dir) % hs.length + hs.length) % hs.length;
    S.hover = hs[S.focusIdx];
    say(S.hover.label);
    return;
  }
  if (k === "Enter" || k === " ") {
    if (S.overlay === "keypad" && k === "Enter") return act("enter");
    const h = S.focusIdx >= 0 ? hotspots()[S.focusIdx] : S.hover;
    if (h) { e.preventDefault(); act(h.id); }
    else if (S.mode === "title") act("start");
    return;
  }
  if (k === "Escape" && S.overlay) return act("close");
  if (/^[0-9]$/.test(k)) {
    if (S.overlay === "keypad") return act("digit" + k);
    const item = S.inv[+k - 1];
    if (item && S.mode === "play") act("inv" + (+k - 1));
    return;
  }
  if (k === "Backspace" && S.overlay === "keypad") return act("back");
  const lk = k.toLowerCase();
  if (lk === "h") act("hint");
  else if (lk === "m") act("mute");
  else if (lk === "r" && S.mode !== "title") act("restart");
});

// ---------- screenshot states ----------
const shot = new URLSearchParams(location.search).get("shot");
if (shot === "play" || shot === "keypad" || shot === "win") {
  reset(false); S.t = 42; S.startT = 42 - 187;
  S.coatSearched = true; S.drawerOpen = true; S.lampLit = true; S.paintingMoved = true;
  S.inv = ["matches", "brasskey"]; S.sel = "brasskey"; S.locks.brass = true; S.dials = [1, 0, 2];
  say("Lamplight blooms — writing on the chimney breast: moon · star · wave.");
  if (shot === "keypad") {
    S.drawerOpen = false; S.lampLit = false; S.paintingMoved = false;
    S.inv = []; S.sel = null; S.locks.brass = false;
    S.overlay = "keypad"; S.code = "11";
    say("The drawer keypad. Four digits — when did she stop?");
  }
  if (shot === "win") {
    S.safeOpen = true; S.inv = ["matches", "brasskey", "ironkey", "coin"]; S.coin = true;
    S.locks = { brass: true, iron: true, chain: true };
    S.mode = "win"; S.finalT = 187; S.doorT = 1; S.msg = "";
  }
}

// ---------- main loop ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (!shot) S.t += dt; else S.t += dt * 0.12; // near-still for screenshots
  if (S.shake > 0) S.shake = Math.max(0, S.shake - dt * 2.2);
  if (S.mode === "win" && S.doorT < 1) S.doorT = Math.min(1, S.doorT + dt * 0.7);
  drawRoom();
  // hover / keyboard-focus highlight + label
  const h = S.hover && S.mode === "play" && !S.overlay ? S.hover : null;
  if (h && h.y > 46) {
    ctx.strokeStyle = "rgba(255,220,140,0.85)"; ctx.lineWidth = 2.4; ctx.setLineDash([7, 5]);
    rr(h.x, h.y, h.w, h.h, 10); ctx.stroke(); ctx.setLineDash([]);
    ctx.font = "15px Georgia, serif";
    const w = ctx.measureText(h.label).width + 26;
    const lx = Math.max(8, Math.min(W - w - 8, mouse.x - w / 2)), ly = Math.max(54, mouse.y - 44);
    ctx.fillStyle = "rgba(10,12,20,0.9)"; rr(lx, ly, w, 30, 15); ctx.fill();
    text(h.label, lx + w / 2, ly + 16, 15, "#f0e6cc");
  }
  drawHUD();
  if (S.mode === "title") drawTitle();
  if (S.mode === "win") drawWin();
  drawOverlays();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
