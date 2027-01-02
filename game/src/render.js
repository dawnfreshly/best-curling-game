// Rendering: an aurora-lit sheet seen from above, granite stones with team
// handles, brush trails, and a scoreboard in the sport's own spirit — ends,
// hammer, stones in hand, and the running score always on screen.
import { VIEW, SHEET, TEAMS, PHYSICS, SHOT_PRESETS, TOURNAMENT, weightName } from './config.js';
import { predictPath, scoreHouse } from './physics.js';
import { isMuted } from './audio.js';

const DISPLAY = '"Iowan Old Style", "Palatino Linotype", Georgia, serif';
const SANS = '"Avenir Next", "Segoe UI", system-ui, sans-serif';
let iceLayer = null;

function oppName(state) {
  return state.tournament ? TOURNAMENT[state.tournament.stage].name : TEAMS[1].name;
}

export function drawScene(ctx, state, time) {
  ctx.save();
  if (state.shake > 0.2) {
    ctx.translate(Math.sin(time / 17) * state.shake, Math.cos(time / 13) * state.shake * 0.7);
  }
  drawBackdrop(ctx, time);
  drawCrowd(ctx, state, time);
  drawSheet(ctx, time, state);
  drawBrushTrail(ctx, state);
  if (state.mode === 'aim') drawAimPreview(ctx, state);
  if (state.mode === 'replay' && state.lastReplay) drawReplay(ctx, state);
  else for (const s of state.stones) if (!s.dead) drawStone(ctx, s, state);
  if (state.delivered && state.delivered.moving) drawSweepers(ctx, state, time);
  drawCountingBadges(ctx, state);
  drawParticles(ctx, state);
  if (state.skipEye !== false && !state.tutorial &&
      ['aim', 'slide', 'aiThink'].includes(state.mode)) drawSkipsEye(ctx, state);
  drawScoreboard(ctx, state);
  drawControlDeck(ctx, state);
  if (state.mode === 'menu') drawMenu(ctx, state, time);
  if (state.mode === 'help') drawHelp(ctx);
  if (state.mode === 'endSummary') drawEndSummary(ctx, state);
  if (state.mode === 'matchEnd') drawMatchEnd(ctx, state);
  if (state.mode === 'paused') drawPaused(ctx);
  if (state.mode === 'aim' && state.tutorial) drawTutorial(ctx);
  if (state.mode === 'replay') drawReplayBanner(ctx, state);
  drawConfetti(ctx, state);
  ctx.restore();
}

// Stones in the house, nearest the button first. `counting` marks the
// run that would score if the end stopped now (the winner's prefix).
function countingStones(state) {
  const sorted = state.stones.filter((s) => !s.dead)
    .map((s) => ({ s, d: Math.hypot(s.x - SHEET.teeX, s.y - SHEET.teeY) }))
    .filter((e) => e.d <= SHEET.houseR + SHEET.stoneR)
    .sort((a, b) => a.d - b.d);
  let counting = true;
  sorted.forEach((e, i) => {
    if (i > 0 && e.s.team !== sorted[0].s.team) counting = false;
    e.counting = counting;
    e.rank = i + 1;
  });
  return sorted;
}

// Numbered badges on the counting stones, on the sheet itself, so a
// glance at the house says who is lying what — no measuring by eye.
function drawCountingBadges(ctx, state) {
  if (state.mode === 'replay') return;
  for (const e of countingStones(state)) {
    if (!e.counting) continue;
    const x = e.s.x + SHEET.stoneR - 2, y = e.s.y - SHEET.stoneR + 2;
    ctx.beginPath(); ctx.arc(x, y, 9, 0, 7);
    ctx.fillStyle = '#ffd166'; ctx.fill();
    ctx.strokeStyle = '#7a5200'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = '#3a2a00'; ctx.font = `800 11px ${SANS}`;
    ctx.textAlign = 'center'; ctx.fillText(String(e.rank), x, y + 4);
  }
}

// The skip's eye: a magnified house in the corner of the sheet while you
// aim or sweep — every stone in the rings, the counting order with real
// distances to the button (28px = 1ft), and, while aiming, an ✕ where
// the called shot would come to rest. Press Z to hide it.
function drawSkipsEye(ctx, state) {
  const x = 48, y = 376, w = 328, h = 216;
  panel(ctx, x, y, w, h, 'rgba(6,22,40,.92)');
  ctx.textAlign = 'left'; ctx.fillStyle = '#7fe7d8';
  ctx.font = `800 15px ${SANS}`;
  ctx.fillText('◎ SKIP’S EYE — the house, up close', x + 16, y + 28);
  const cx = x + 100, cy = y + 118, scale = 70 / (SHEET.houseR + SHEET.stoneR);
  ctx.save();
  roundRect(ctx, x + 8, y + 40, w - 16, h - 68, 10); ctx.clip();
  ctx.fillStyle = '#dceef7'; ctx.fillRect(x + 8, y + 40, w - 16, h - 68);
  const rings = [[SHEET.houseR, '#2b6cb0'], [SHEET.eightR, '#f4fafd'],
    [SHEET.fourR, '#d64550'], [SHEET.buttonR, '#f7fafc']];
  for (const [r, color] of rings) {
    ctx.beginPath(); ctx.arc(cx, cy, r * scale, 0, 7);
    ctx.fillStyle = color; ctx.fill();
    ctx.strokeStyle = 'rgba(20,50,80,.35)'; ctx.lineWidth = 1; ctx.stroke();
  }
  ctx.beginPath(); ctx.arc(cx, cy, 2.5, 0, 7); ctx.fillStyle = '#123a5e'; ctx.fill();
  const zoom = (px, py) => ({ x: cx + (px - SHEET.teeX) * scale, y: cy + (py - SHEET.teeY) * scale });
  for (const s of state.stones) {
    if (s.dead) continue;
    const p = zoom(s.x, s.y);
    if (p.x < x || p.x > x + w || p.y < y + 36 || p.y > y + h) continue;
    ctx.beginPath(); ctx.arc(p.x, p.y, SHEET.stoneR * scale + 1.5, 0, 7);
    ctx.fillStyle = '#5b6774'; ctx.fill();
    ctx.strokeStyle = 'rgba(15,25,40,.6)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.beginPath(); ctx.arc(p.x, p.y, 4.6, 0, 7);
    ctx.fillStyle = TEAMS[s.team].handle; ctx.fill();
  }
  if (state.mode === 'aim') {
    const rest = predictPath(state.aim.angle, state.aim.power, state.aim.spin, false).rest;
    const p = zoom(rest.x, rest.y);
    if (Math.hypot(rest.x - SHEET.teeX, rest.y - SHEET.teeY) <= SHEET.houseR + 60) {
      ctx.strokeStyle = '#0b7d72'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
      line(ctx, p.x - 7, p.y - 7, p.x + 7, p.y + 7, '#0b7d72', 2.5);
      line(ctx, p.x + 7, p.y - 7, p.x - 7, p.y + 7, '#0b7d72', 2.5);
      ctx.beginPath(); ctx.arc(p.x, p.y, 10, 0, 7);
      ctx.strokeStyle = 'rgba(11,125,114,.75)'; ctx.lineWidth = 1.8; ctx.stroke();
    }
  }
  ctx.restore();
  // Counting order, with distances a skip would call out.
  const order = countingStones(state);
  const lx = x + 196;
  ctx.font = `800 12px ${SANS}`; ctx.fillStyle = '#5b7a94';
  ctx.fillText('LYING', lx, y + 62);
  if (!order.length) {
    ctx.font = `600 13px ${SANS}`; ctx.fillStyle = '#33506e';
    ctx.fillText('house is', lx, y + 88);
    ctx.fillText('blank', lx, y + 106);
  }
  order.slice(0, 5).forEach((e, i) => {
    const ly = y + 84 + i * 24;
    ctx.beginPath(); ctx.arc(lx + 7, ly - 4, 7, 0, 7);
    ctx.fillStyle = e.counting ? '#ffd166' : '#33506e'; ctx.fill();
    ctx.fillStyle = e.counting ? '#3a2a00' : '#c9e4f6';
    ctx.font = `800 10px ${SANS}`; ctx.textAlign = 'center';
    ctx.fillText(String(e.rank), lx + 7, ly);
    ctx.textAlign = 'left';
    ctx.beginPath(); ctx.arc(lx + 26, ly - 4, 5.5, 0, 7);
    ctx.fillStyle = TEAMS[e.s.team].handle; ctx.fill();
    ctx.fillStyle = e.counting ? '#123a5e' : '#5b7a94';
    ctx.font = `${e.counting ? '800' : '600'} 13px ${SANS}`;
    const name = e.s.team === 0 ? 'AUR' : oppName(state).slice(0, 3).toUpperCase();
    ctx.fillText(`${name} ${(e.d / 28).toFixed(1)}ft`, lx + 38, ly);
  });
  ctx.fillStyle = '#7d9dbd'; ctx.font = `600 11.5px ${SANS}`;
  ctx.fillText(state.mode === 'aim' ? '✕ = where your shot rests · Z hides' : 'Z hides the skip’s eye',
    x + 16, y + h - 12);
}

function drawConfetti(ctx, state) {
  for (const c of state.confetti || []) {
    ctx.save();
    ctx.translate(c.x, c.y); ctx.rotate(c.rot);
    ctx.globalAlpha = Math.max(0, Math.min(1, (c.life - c.age) / 0.8));
    ctx.fillStyle = c.color;
    ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

// The home crowd in the stands above and below the sheet: bundled-up
// silhouettes with teal and orange scarves, bouncing when granite cracks.
function drawCrowd(ctx, state, time) {
  const bounce = state.excitement * 5;
  for (const rowY of [97, 611]) {
    for (let i = 0; i < 86; i++) {
      const x = 44 + i * 14.2 + ((i * 29) % 7);
      const bob = Math.abs(Math.sin(time / 300 + i * 1.37)) * (1.5 + bounce);
      const y = rowY - bob;
      ctx.fillStyle = ['#2a5a86', '#35709e', '#214e73', '#3d7ca8'][i % 4];
      ctx.beginPath(); ctx.arc(x, y, 6, 0, 7); ctx.fill();
      ctx.fillStyle = i % 3 === 0 ? '#ff8a3d' : '#19c8b9';
      ctx.fillRect(x - 5, y + 3.6, 10, 3.2); // scarf
    }
  }
}

// Replay: ghost stones re-run the last delivery, frame by frame, with a
// fading ribbon tracing the delivered stone's whole journey.
function drawReplay(ctx, state) {
  const replay = state.lastReplay;
  const idx = Math.min(replay.frames.length - 1, Math.floor(replay.t || 0));
  const frame = replay.frames[idx];
  ctx.save(); ctx.lineCap = 'round';
  for (let i = 1; i <= idx; i++) {
    const a = replay.frames[i - 1].at(-1), b = replay.frames[i].at(-1);
    ctx.strokeStyle = `rgba(25,200,185,${0.12 + 0.5 * (i / replay.frames.length)})`;
    ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  ctx.restore();
  for (const s of frame) if (!s.dead) drawStone(ctx, s, state);
}

function drawReplayBanner(ctx, state) {
  const replay = state.lastReplay;
  const frac = Math.min(1, (replay.t || 0) / replay.frames.length);
  panel(ctx, 470, 118, 340, 58, 'rgba(6,22,40,.9)');
  ctx.textAlign = 'center'; ctx.fillStyle = '#7fe7d8';
  ctx.font = `800 19px ${SANS}`;
  ctx.fillText('▶ REPLAY — last stone', VIEW.width / 2, 144);
  roundRect(ctx, 500, 156, 280, 7, 4); ctx.fillStyle = '#16324f'; ctx.fill();
  roundRect(ctx, 500, 156, 280 * frac, 7, 4); ctx.fillStyle = '#19c8b9'; ctx.fill();
}

// First-aim coach card: the four things a new skip must know, on the ice.
function drawTutorial(ctx) {
  panel(ctx, 52, 150, 330, 218, 'rgba(7,26,48,.93)');
  ctx.textAlign = 'left'; ctx.fillStyle = '#7fe7d8';
  ctx.font = `800 17px ${SANS}`;
  ctx.fillText('SKIP’S FIRST STONE', 74, 182);
  ctx.fillStyle = '#c9e4f6'; ctx.font = `500 15px ${SANS}`;
  const rows = [
    '1–4  call the shot: guard, draw,',
    '       takeout or peel',
    'Mouse  aim the dotted line',
    'Wheel  set the weight',
    'Q / E  choose the curl',
    'Click  deliver — then hold to sweep!',
    '❄ Ice changes every end — read',
    '       the report on the scoreboard',
    'V replays your last stone · T hides this',
  ];
  rows.forEach((r, i) => ctx.fillText(r, 74, 208 + i * 19));
}

function drawBackdrop(ctx, time) {
  const g = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  g.addColorStop(0, '#071426'); g.addColorStop(0.55, '#0a1e38'); g.addColorStop(1, '#06101f');
  ctx.fillStyle = g; ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  // Aurora ribbons drifting over the rink roof.
  for (let band = 0; band < 3; band++) {
    ctx.beginPath();
    for (let x = 0; x <= VIEW.width; x += 16) {
      const y = 26 + band * 22 + Math.sin(x / 210 + time / 2600 + band * 1.7) * 13;
      x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.strokeStyle = ['rgba(64,255,196,.20)', 'rgba(120,140,255,.16)', 'rgba(255,120,210,.10)'][band];
    ctx.lineWidth = 15 - band * 3; ctx.lineCap = 'round'; ctx.stroke();
  }
  // Stars.
  ctx.fillStyle = 'rgba(255,255,255,.75)';
  for (let i = 0; i < 90; i++) {
    const x = (i * 173) % VIEW.width, y = (i * 97) % 92;
    ctx.globalAlpha = 0.25 + ((i * 37) % 10) / 16;
    ctx.fillRect(x, y, 2, 2);
  }
  ctx.globalAlpha = 1;
}

function buildIce() {
  iceLayer = document.createElement('canvas');
  iceLayer.width = VIEW.width; iceLayer.height = VIEW.height;
  const c = iceLayer.getContext('2d');
  const { left, right, top, bottom } = SHEET;
  const g = c.createLinearGradient(left, top, right, bottom);
  g.addColorStop(0, '#dceef7'); g.addColorStop(0.5, '#eef7fb'); g.addColorStop(1, '#d7e9f4');
  roundRect(c, left, top, right - left, bottom - top, 18);
  c.fillStyle = g; c.fill();
  c.save(); roundRect(c, left, top, right - left, bottom - top, 18); c.clip();
  // Pebbled ice: thousands of frozen droplets catching the light.
  let seed = 42;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 5200; i++) {
    const x = left + rnd() * (right - left), y = top + rnd() * (bottom - top);
    c.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,.5)' : 'rgba(150,190,220,.35)';
    c.beginPath(); c.arc(x, y, 0.8 + rnd() * 1.5, 0, 7); c.fill();
  }
  // Faint skate arcs and old slide paths.
  c.strokeStyle = 'rgba(140,180,215,.20)'; c.lineWidth = 7;
  for (let i = 0; i < 7; i++) {
    c.beginPath();
    c.moveTo(left + 60, top + 60 + i * 62);
    c.bezierCurveTo(480, top + 40 + i * 66, 760, bottom - 40 - i * 58, right - 90, top + 70 + i * 60);
    c.stroke();
  }
  c.restore();
}

function drawSheet(ctx, time = 0, state = null) {
  if (!iceLayer) buildIce();
  const { left, right, top, bottom, teeX, teeY } = SHEET;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 26; ctx.shadowOffsetY = 8;
  roundRect(ctx, left, top, right - left, bottom - top, 18);
  ctx.fillStyle = '#cfe4f2'; ctx.fill();
  ctx.restore();
  ctx.drawImage(iceLayer, 0, 0);
  // The end's ice tints the sheet: swingy runs pink, heavy runs amber.
  if (state && state.ice && state.ice.id !== 'true') {
    ctx.save();
    roundRect(ctx, left, top, right - left, bottom - top, 18); ctx.clip();
    ctx.globalAlpha = 0.07; ctx.fillStyle = state.ice.color;
    ctx.fillRect(left, top, right - left, bottom - top);
    ctx.restore(); ctx.globalAlpha = 1;
  }
  // Aurora reflected in the polished ice, drifting slowly down-sheet.
  ctx.save();
  roundRect(ctx, left, top, right - left, bottom - top, 18); ctx.clip();
  for (let band = 0; band < 3; band++) {
    ctx.beginPath();
    for (let x = left; x <= right; x += 24) {
      const y = top + 90 + band * 150 +
        Math.sin(x / 260 + time / 3400 + band * 1.9) * 26;
      x === left ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.strokeStyle = ['rgba(64,255,196,.10)', 'rgba(120,140,255,.08)', 'rgba(255,120,210,.06)'][band];
    ctx.lineWidth = 34 - band * 7; ctx.lineCap = 'round'; ctx.stroke();
  }
  ctx.restore();
  // Boards.
  ctx.strokeStyle = '#123a5e'; ctx.lineWidth = 5;
  roundRect(ctx, left, top, right - left, bottom - top, 18); ctx.stroke();
  ctx.fillStyle = 'rgba(18,58,94,.85)';
  ctx.font = `700 15px ${SANS}`;
  ctx.textAlign = 'right';
  ctx.fillText('EST. ON A FROZEN LAKE', right - 18, bottom - 14);
  // Centre line, hog line, back line, tee line.
  line(ctx, left + 14, teeY, right - 14, teeY, 'rgba(70,130,180,.5)', 2);
  line(ctx, SHEET.hogX, top + 8, SHEET.hogX, bottom - 8, '#d64550', 7);
  line(ctx, SHEET.backX, top + 8, SHEET.backX, bottom - 8, 'rgba(70,130,180,.8)', 3);
  line(ctx, teeX, top + 8, teeX, bottom - 8, 'rgba(70,130,180,.35)', 2);
  ctx.fillStyle = '#b03a44'; ctx.font = `700 13px ${SANS}`; ctx.textAlign = 'center';
  ctx.fillText('HOG LINE', SHEET.hogX, top + 24);
  drawHouse(ctx);
  // The hack.
  ctx.fillStyle = '#274b6d';
  roundRect(ctx, SHEET.hackX - 26, teeY - 7, 34, 14, 4); ctx.fill();
  ctx.fillStyle = 'rgba(39,75,109,.8)'; ctx.font = `700 12px ${SANS}`;
  ctx.fillText('HACK', SHEET.hackX - 9, teeY + 30);
  // Supporters' banners hung on the far boards, swaying over the ice.
  ctx.font = `800 13px ${SANS}`; ctx.textAlign = 'center';
  const banners = [['GO AURORA', '#0b7d72'], ['HURRY HARD!', '#b34a12'], ['FROZEN LAKE CURLING CLUB', '#123a5e']];
  banners.forEach(([text, color], i) => {
    const x = 310 + i * 330, sway = Math.sin(time / 900 + i * 2) * 1.6;
    ctx.fillStyle = color;
    roundRect(ctx, x - 104, top + 8 + sway, 208, 23, 5); ctx.fill();
    ctx.fillStyle = '#eaf6ff'; ctx.fillText(text, x, top + 24 + sway);
  });
}

function drawHouse(ctx) {
  const { teeX, teeY } = SHEET;
  const rings = [
    [SHEET.houseR, '#2b6cb0'], [SHEET.eightR, '#f4fafd'],
    [SHEET.fourR, '#d64550'], [SHEET.buttonR, '#f7fafc'],
  ];
  for (const [r, color] of rings) {
    ctx.beginPath(); ctx.arc(teeX, teeY, r, 0, 7);
    ctx.fillStyle = color; ctx.globalAlpha = r === SHEET.houseR ? 0.88 : 0.95; ctx.fill();
    ctx.globalAlpha = 1; ctx.strokeStyle = 'rgba(20,50,80,.35)'; ctx.lineWidth = 2; ctx.stroke();
  }
  ctx.beginPath(); ctx.arc(teeX, teeY, 4, 0, 7); ctx.fillStyle = '#123a5e'; ctx.fill();
  ctx.fillStyle = 'rgba(18,58,94,.75)'; ctx.font = `700 12px ${SANS}`; ctx.textAlign = 'center';
  ctx.fillText('12 FT', teeX, teeY - SHEET.houseR - 8);
}

export function drawStone(ctx, s, state) {
  const team = TEAMS[s.team];
  ctx.save();
  ctx.beginPath(); ctx.ellipse(s.x + 3, s.y + 6, SHEET.stoneR, SHEET.stoneR * 0.82, 0, 0, 7);
  ctx.fillStyle = 'rgba(20,50,80,.30)'; ctx.fill();
  const g = ctx.createRadialGradient(s.x - 5, s.y - 6, 3, s.x, s.y, SHEET.stoneR + 2);
  g.addColorStop(0, '#8d99a6'); g.addColorStop(0.55, '#5b6774'); g.addColorStop(1, '#39434f');
  ctx.beginPath(); ctx.arc(s.x, s.y, SHEET.stoneR, 0, 7); ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = 'rgba(15,25,40,.6)'; ctx.lineWidth = 1.5; ctx.stroke();
  // Speckled granite.
  ctx.fillStyle = 'rgba(230,238,245,.5)';
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4 + s.team, r = 4 + (i % 4) * 2.6;
    ctx.fillRect(s.x + Math.cos(a) * r, s.y + Math.sin(a) * r, 1.6, 1.6);
  }
  // Handle: a coloured grip that visibly turns with the stone.
  ctx.translate(s.x, s.y); ctx.rotate(s.angle);
  ctx.beginPath(); ctx.arc(0, 0, 8.5, 0, 7);
  ctx.fillStyle = team.handle; ctx.fill();
  ctx.strokeStyle = team.dark; ctx.lineWidth = 2; ctx.stroke();
  roundRect(ctx, -7.5, -2.6, 15, 5.2, 2.6);
  ctx.fillStyle = team.dark; ctx.fill();
  ctx.beginPath(); ctx.arc(0, 0, 2.4, 0, 7); ctx.fillStyle = '#eef6fb'; ctx.fill();
  ctx.restore();
  // Shot stone wears a soft halo.
  if (state && state.shotStone === s) {
    ctx.beginPath(); ctx.arc(s.x, s.y, SHEET.stoneR + 6, 0, 7);
    ctx.strokeStyle = team.glow; ctx.lineWidth = 3; ctx.stroke();
  }
}

function drawAimPreview(ctx, state) {
  const { angle, power, spin } = state.aim;
  const predicted = predictPath(angle, power, spin, false);
  // The preview stops at first contact: that is where the shot is decided.
  let points = predicted.points, rest = predicted.rest;
  outer: for (let i = 0; i < points.length; i++) {
    for (const s of state.stones) {
      if (!s.dead && Math.hypot(points[i].x - s.x, points[i].y - s.y) < SHEET.stoneR * 2) {
        points = points.slice(0, i + 1); rest = points[i]; break outer;
      }
    }
  }
  ctx.save();
  ctx.setLineDash([3, 9]); ctx.lineWidth = 3.5; ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(11,125,114,.85)';
  ctx.beginPath();
  points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.stroke(); ctx.setLineDash([]);
  // Ghost stone where it would rest, and a broom where the skip stands.
  ctx.globalAlpha = 0.45;
  drawStone(ctx, { x: rest.x, y: rest.y, team: state.turnTeam, angle: spin * 2 }, null);
  ctx.globalAlpha = 1;
  ctx.beginPath(); ctx.arc(rest.x, rest.y, SHEET.stoneR + 7, 0, 7);
  ctx.strokeStyle = 'rgba(11,125,114,.9)'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.fillStyle = '#0b4f47'; ctx.font = `700 14px ${SANS}`; ctx.textAlign = 'center';
  ctx.fillText('skip’s broom', rest.x, rest.y - SHEET.stoneR - 14);
  ctx.restore();
}

function drawBrushTrail(ctx, state) {
  // The polished path the brushes leave: a bright ribbon that fades slowly.
  for (const mark of state.brushMarks) {
    ctx.save();
    ctx.translate(mark.x, mark.y); ctx.rotate(mark.angle);
    ctx.globalAlpha = Math.max(0, 0.34 * (1 - mark.age / 14));
    ctx.fillStyle = '#ffffff';
    roundRect(ctx, -16, -13, 32, 26, 8); ctx.fill();
    ctx.strokeStyle = 'rgba(120,180,220,.8)'; ctx.lineWidth = 1.4;
    for (let i = -2; i <= 2; i++) line(ctx, -14, i * 5, 14, i * 5, 'rgba(120,180,220,.55)', 1.2);
    ctx.restore();
  }
  // The delivered stone's own track in the pebble.
  ctx.save(); ctx.lineCap = 'round';
  for (let i = 1; i < state.trail.length; i++) {
    const a = state.trail[i - 1], b = state.trail[i];
    ctx.strokeStyle = `rgba(255,255,255,${Math.max(0, 0.5 - b.age / 16)})`;
    ctx.lineWidth = 9;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  ctx.restore();
}

function drawSweepers(ctx, state, time) {
  const s = state.delivered;
  const speed = Math.hypot(s.vx, s.vy) || 1;
  const ux = s.vx / speed, uy = s.vy / speed;
  const team = TEAMS[s.team];
  for (const side of [-1, 1]) {
    const bx = s.x + ux * 34 - uy * side * 20;
    const by = s.y + uy * 34 + ux * side * 20;
    const scrub = state.sweeping ? Math.sin(time / 42 + side) * 9 : 0;
    ctx.save(); ctx.translate(bx + scrub * ux, by + scrub * uy);
    ctx.rotate(Math.atan2(uy, ux));
    // Brush head and handle, worked by an unseen sweeper at full stretch.
    roundRect(ctx, -5, -17, 11, 34, 4);
    ctx.fillStyle = state.sweeping ? team.handle : '#7d8b99'; ctx.fill();
    ctx.strokeStyle = 'rgba(20,40,60,.55)'; ctx.lineWidth = 1.5; ctx.stroke();
    line(ctx, 0, 0, -34, side * 26, '#5a4632', 4);
    ctx.restore();
  }
  if (state.sweeping) {
    ctx.fillStyle = '#0b4f47'; ctx.font = `800 17px ${SANS}`; ctx.textAlign = 'center';
    ctx.fillText('SWEEP! HARD!', s.x, s.y - 46);
  }
}

function drawParticles(ctx, state) {
  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, 1 - p.age / p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawScoreboard(ctx, state) {
  const y = 14, h = 76;
  panel(ctx, 36, y, VIEW.width - 72, h, 'rgba(6,22,40,.88)');
  ctx.textAlign = 'left'; ctx.fillStyle = '#eaf6ff';
  ctx.font = `700 30px ${DISPLAY}`;
  ctx.fillText('Aurora Sheet', 58, y + 34);
  ctx.font = `600 14px ${SANS}`; ctx.fillStyle = '#9fc6e8';
  ctx.fillText(state.mode === 'menu' ? 'curling under the northern lights' : state.message, 58, y + 58);
  // Ice report chip: the sheet's character this end, always on the board.
  if (state.ice) {
    const label = `❄ ${state.ice.name.toUpperCase()} · CURL ×${state.ice.curl.toFixed(2)}`;
    roundRect(ctx, 248, y + 12, 204, 27, 13);
    ctx.fillStyle = 'rgba(22,50,79,.9)'; ctx.fill();
    ctx.strokeStyle = state.ice.color; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = state.ice.color; ctx.font = `800 12.5px ${SANS}`;
    ctx.textAlign = 'center'; ctx.fillText(label, 350, y + 30); ctx.textAlign = 'left';
  }
  // Team scores with hammer and stones in hand.
  TEAMS.forEach((team, i) => {
    const x = 470 + i * 300;
    ctx.beginPath(); ctx.arc(x, y + 30, 13, 0, 7); ctx.fillStyle = team.handle; ctx.fill();
    ctx.fillStyle = '#eaf6ff'; ctx.font = `800 21px ${SANS}`; ctx.textAlign = 'left';
    ctx.fillText((i === 0 ? team.name : oppName(state)).toUpperCase(), x + 22, y + 30);
    ctx.font = `800 38px ${SANS}`; ctx.textAlign = 'right';
    ctx.fillText(String(state.scores[i]), x + 218, y + 42);
    ctx.textAlign = 'left'; ctx.font = `700 13px ${SANS}`; ctx.fillStyle = '#ffd166';
    if (state.hammer === i) ctx.fillText('⚒ HAMMER', x + 22, y + 56);
    // Stones still to throw this end.
    for (let k = 0; k < 8 - state.thrown[i]; k++) {
      ctx.beginPath(); ctx.arc(x + 118 + k * 13, y + 52, 5, 0, 7);
      ctx.fillStyle = team.handle; ctx.fill();
    }
  });
  // End indicator and live house score.
  const live = scoreHouse(state.stones);
  ctx.textAlign = 'right'; ctx.fillStyle = '#eaf6ff';
  ctx.font = `800 24px ${SANS}`;
  ctx.fillText(`END ${Math.min(state.end, state.endsTotal)} / ${state.endsTotal}`, VIEW.width - 58, y + 32);
  ctx.font = `700 15px ${SANS}`; ctx.fillStyle = '#9fc6e8';
  ctx.fillText(live.team === -1 ? 'house is blank' :
    `${live.team === 0 ? TEAMS[0].name : oppName(state)} counting ${live.points}`, VIEW.width - 58, y + 58);
}

function drawControlDeck(ctx, state) {
  const y = 616, h = 88;
  panel(ctx, 36, y, VIEW.width - 72, h, 'rgba(6,22,40,.88)');
  ctx.textAlign = 'left';
  if (state.mode === 'aim') {
    const { power, spin } = state.aim;
    const frac = (power - PHYSICS.minPower) / (PHYSICS.maxPower - PHYSICS.minPower);
    ctx.fillStyle = '#eaf6ff'; ctx.font = `800 17px ${SANS}`;
    ctx.fillText(`WEIGHT — ${weightName(power)}`, 58, y + 30);
    // Power meter with draw / takeout zones.
    const mx = 58, mw = 430;
    roundRect(ctx, mx, y + 42, mw, 16, 8); ctx.fillStyle = '#16324f'; ctx.fill();
    const grad = ctx.createLinearGradient(mx, 0, mx + mw, 0);
    grad.addColorStop(0, '#19c8b9'); grad.addColorStop(0.55, '#ffd166'); grad.addColorStop(1, '#ff6b5e');
    roundRect(ctx, mx, y + 42, mw * frac, 16, 8); ctx.fillStyle = grad; ctx.fill();
    ctx.fillStyle = '#9fc6e8'; ctx.font = `600 12px ${SANS}`;
    ctx.fillText('guard', mx + 30, y + 76); ctx.fillText('draw', mx + 150, y + 76);
    ctx.fillText('takeout', mx + 300, y + 76); ctx.fillText('peel', mx + 392, y + 76);
    // Turn indicator.
    ctx.fillStyle = '#eaf6ff'; ctx.font = `800 17px ${SANS}`;
    ctx.fillText(`TURN ${spin > 0 ? '↻ in-turn (curls down)' : '↺ out-turn (curls up)'}`, 540, y + 30);
    ctx.fillStyle = '#9fc6e8'; ctx.font = `600 14.5px ${SANS}`;
    ctx.fillText('Mouse aims · wheel / W S weight · Q E turn · CLICK delivers · hold to sweep', 540, y + 54);
    // Shot-preset chips: the skip's call, one key each.
    SHOT_PRESETS.forEach((preset, i) => {
      const cx = 540 + i * 118, active = state.preset === preset.name;
      roundRect(ctx, cx, y + 62, 108, 20, 10);
      ctx.fillStyle = active ? '#19c8b9' : '#16324f'; ctx.fill();
      ctx.strokeStyle = 'rgba(127,231,216,.5)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = active ? '#04222b' : '#c9e4f6';
      ctx.font = `800 12.5px ${SANS}`; ctx.textAlign = 'center';
      ctx.fillText(`${preset.key} ${preset.name.toUpperCase()}`, cx + 54, y + 76);
      ctx.textAlign = 'left';
    });
  } else if (state.mode === 'slide') {
    ctx.fillStyle = '#eaf6ff'; ctx.font = `800 19px ${SANS}`;
    ctx.fillText(state.turnTeam === 0 ? 'Your stone is away — sweep it home!' : 'Ember delivers… watch the line.', 58, y + 36);
    ctx.fillStyle = '#9fc6e8'; ctx.font = `600 15px ${SANS}`;
    ctx.fillText(state.turnTeam === 0 ? 'Hold mouse / SPACE to sweep. Sweeping adds distance and holds the line straight.' :
      'The Ember skip called: “' + state.aiCall + '”', 58, y + 64);
  } else {
    ctx.fillStyle = '#9fc6e8'; ctx.font = `600 15px ${SANS}`;
    ctx.fillText('H help · M mute · P pause · R restart · V replay last stone — 8 stones a side, hammer to the team that did not score.', 58, y + 52);
  }
  // Sound state, always visible in the deck corner.
  ctx.textAlign = 'right'; ctx.font = `700 15px ${SANS}`;
  ctx.fillStyle = isMuted() ? '#5b7a94' : '#7fe7d8';
  ctx.fillText(isMuted() ? '♪̸ muted (M)' : '♪ sound on (M)', VIEW.width - 58, y + 78);
  ctx.textAlign = 'right'; ctx.fillStyle = '#ffd166';
  // Long rules calls shrink a touch so they never run off the deck.
  const note = state.commentary || '';
  ctx.font = `700 ${note.length > 52 ? 13 : 15}px ${SANS}`;
  ctx.fillText(note, VIEW.width - 58, y + 30);
}

function drawMenu(ctx, state, time) {
  ctx.fillStyle = 'rgba(4,14,28,.55)'; ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  panel(ctx, 340, 150, 600, 430, 'rgba(7,26,48,.94)');
  ctx.textAlign = 'center';
  ctx.fillStyle = '#eaf6ff'; ctx.font = `700 58px ${DISPLAY}`;
  ctx.fillText('Aurora Sheet', VIEW.width / 2, 232);
  ctx.fillStyle = '#7fe7d8'; ctx.font = `600 19px ${SANS}`;
  ctx.fillText('curling under the northern lights', VIEW.width / 2, 264);
  ctx.fillStyle = '#c9e4f6'; ctx.font = `500 16.5px ${SANS}`;
  const lines = [
    'You skip Aurora (teal) against the Ember rink (orange).',
    'Aim with the mouse, set the weight, choose your turn,',
    'then sweep your stone home. Closest to the button scores;',
    'only one team scores each end, and the hammer is gold.',
  ];
  lines.forEach((l, i) => ctx.fillText(l, VIEW.width / 2, 302 + i * 25));
  ctx.fillStyle = '#ffd166'; ctx.font = `800 19px ${SANS}`;
  ctx.fillText(`Difficulty: ${state.difficulty.toUpperCase()}   ·   Match: ${state.endsTotal} ends`, VIEW.width / 2, 436);
  ctx.fillStyle = '#9fc6e8'; ctx.font = `600 15px ${SANS}`;
  ctx.fillText('← → difficulty      ↑ ↓ match length', VIEW.width / 2, 464);
  ctx.fillStyle = '#ffd166'; ctx.font = `800 18px ${SANS}`;
  ctx.fillText('🏆 Press G — Frozen Lake Cup: Ember → Frostbite → Northstar', VIEW.width / 2, 494);
  const pulse = 0.75 + Math.sin(time / 320) * 0.25;
  ctx.globalAlpha = pulse;
  ctx.fillStyle = '#19c8b9'; ctx.font = `800 26px ${SANS}`;
  ctx.fillText('CLICK or press ENTER to play', VIEW.width / 2, 522);
  ctx.globalAlpha = 1;
}

function drawHelp(ctx) {
  ctx.fillStyle = 'rgba(4,14,28,.62)'; ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  panel(ctx, 290, 78, 700, 528, 'rgba(7,26,48,.96)');
  ctx.textAlign = 'left'; ctx.fillStyle = '#eaf6ff';
  ctx.font = `700 34px ${DISPLAY}`; ctx.fillText('How to play', 340, 132);
  ctx.font = `500 17px ${SANS}`; ctx.fillStyle = '#c9e4f6';
  const rows = [
    ['Aim', 'Move the mouse — the dotted line is the stone’s true path, curl included.'],
    ['Weight', 'Mouse wheel or W / S. Guard, draw, takeout and peel are marked on the meter.'],
    ['Turn', 'Q / E flips the handle. The stone curls toward its turn, late and hard.'],
    ['Deliver', 'Click or SPACE. A / D nudges the aim a hair for the perfect line.'],
    ['Sweep', 'Hold mouse or SPACE while your stone slides: farther and straighter.'],
    ['Scoring', 'Nearest the button scores one per stone closer than Ember’s best.'],
    ['Hammer', 'Last stone of the end. It passes to the team that did not score.'],
    ['Guards', 'Free-guard zone: an opposing guard may not be removed by the first'],
    ['', 'four stones of the end — try it and the guard is replaced, yours burned.'],
    ['Presets', '1 guard · 2 draw · 3 takeout · 4 peel — the skip calls, you fine-tune.'],
    ['Ice', 'The report changes every end: keen runs fast, heavy eats weight,'],
    ['', 'swingy bends late, frosty straightens. Presets re-weight for it.'],
    ['Cup', 'G in the menu starts the Frozen Lake Cup — three rinks, rising stakes.'],
    ['Skip’s eye', 'The magnified house (bottom-left) numbers the counting stones'],
    ['', 'and calls their distance to the button. ✕ marks your resting spot.'],
    ['Keys', 'H help · M mute · P pause · R new match · V replay · T coach · Z eye.'],
  ];
  rows.forEach(([k, v], i) => {
    ctx.fillStyle = '#ffd166'; ctx.font = `800 15px ${SANS}`; ctx.fillText(k, 340, 170 + i * 27);
    ctx.fillStyle = '#c9e4f6'; ctx.font = `500 15px ${SANS}`; ctx.fillText(v, 438, 170 + i * 27);
  });
  ctx.textAlign = 'center'; ctx.fillStyle = '#7fe7d8'; ctx.font = `700 17px ${SANS}`;
  ctx.fillText('press H or click to return to the ice', VIEW.width / 2, 592);
}

function drawEndSummary(ctx, state) {
  const r = state.lastEnd;
  ctx.fillStyle = 'rgba(4,14,28,.45)'; ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  panel(ctx, 390, 196, 500, 300, 'rgba(7,26,48,.95)');
  ctx.textAlign = 'center'; ctx.fillStyle = '#eaf6ff';
  ctx.font = `700 36px ${DISPLAY}`;
  ctx.fillText(`End ${r.end} complete`, VIEW.width / 2, 258);
  ctx.font = `800 26px ${SANS}`;
  ctx.fillStyle = r.team === -1 ? '#9fc6e8' : TEAMS[r.team].handle;
  ctx.fillText(r.team === -1 ? 'Blank end — hammer stays put' :
    `${TEAMS[r.team].name} scores ${r.points}`, VIEW.width / 2, 302);
  // End-by-end scorecard, the way a rink wall keeps it.
  ctx.font = `700 16px ${SANS}`; ctx.fillStyle = '#9fc6e8';
  const x0 = VIEW.width / 2 - state.endsTotal * 26;
  for (let e = 0; e < state.endsTotal; e++) {
    ctx.fillText(String(e + 1), x0 + e * 52 + 20, 348);
    TEAMS.forEach((team, t) => {
      ctx.fillStyle = team.handle;
      const v = state.endScores[e] ? state.endScores[e][t] : '·';
      ctx.fillText(String(v), x0 + e * 52 + 20, 378 + t * 30);
    });
    ctx.fillStyle = '#9fc6e8';
  }
  ctx.fillStyle = '#eaf6ff'; ctx.font = `800 21px ${SANS}`;
  ctx.fillText(`Aurora ${state.scores[0]} — ${state.scores[1]} ${oppName(state)}`, VIEW.width / 2, 452);
  ctx.fillStyle = '#7fe7d8'; ctx.font = `700 16px ${SANS}`;
  ctx.fillText('click or ENTER for the next end', VIEW.width / 2, 480);
}

function drawMatchEnd(ctx, state) {
  ctx.fillStyle = 'rgba(4,14,28,.5)'; ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  panel(ctx, 350, 160, 580, 400, 'rgba(7,26,48,.95)');
  const won = state.scores[0] > state.scores[1];
  const tied = state.scores[0] === state.scores[1];
  const cupWon = state.tournament && won && state.tournament.stage === TOURNAMENT.length - 1;
  ctx.textAlign = 'center';
  ctx.fillStyle = won ? '#7fe7d8' : '#ffb27f'; ctx.font = `700 46px ${DISPLAY}`;
  ctx.fillText(cupWon ? '🏆 Aurora lifts the Cup!' :
    tied ? 'Honours even' : won ? 'Aurora takes the match!' : `${oppName(state)} takes the match`, VIEW.width / 2, 248);
  if (state.tournament) {
    ctx.fillStyle = '#ffd166'; ctx.font = `800 17px ${SANS}`;
    ctx.fillText(cupWon ? 'Frozen Lake Cup champions — Northstar dethroned at last' :
      `Frozen Lake Cup · ${TOURNAMENT[state.tournament.stage].club} · round ${state.tournament.stage + 1} of 3`,
      VIEW.width / 2, 278);
  }
  ctx.fillStyle = '#eaf6ff'; ctx.font = `800 34px ${SANS}`;
  ctx.fillText(`${state.scores[0]} — ${state.scores[1]}`, VIEW.width / 2, 322);
  ctx.fillStyle = '#c9e4f6'; ctx.font = `500 17px ${SANS}`;
  const s = state.stats;
  ctx.fillText(`Your draws in the house: ${s.drawsIn} · takeouts made: ${s.takeouts}`, VIEW.width / 2, 368);
  ctx.fillText(`Stones swept home: ${s.swept} · biggest end: ${s.biggestEnd} points`, VIEW.width / 2, 396);
  // Skip's report card: house percentage graded like a real rink would.
  const pct = s.stones ? Math.round(100 * (s.inHouse || 0) / s.stones) : 0;
  const grade = pct >= 55 ? 'S' : pct >= 42 ? 'A' : pct >= 30 ? 'B' : pct >= 18 ? 'C' : 'D';
  ctx.fillStyle = '#ffd166'; ctx.font = `800 19px ${SANS}`;
  ctx.fillText(`Skip grade ${grade} — ${pct}% of your stones finished in the house`, VIEW.width / 2, 428);
  ctx.fillStyle = '#c9e4f6'; ctx.font = `500 17px ${SANS}`;
  ctx.fillText(won ? 'The aurora dances for the home rink.' : 'Shake hands, good curling — the rematch is yours to call.', VIEW.width / 2, 458);
  ctx.fillStyle = '#19c8b9'; ctx.font = `800 22px ${SANS}`;
  const next = state.tournament && won && state.tournament.stage < TOURNAMENT.length - 1;
  ctx.fillText(next ? `CLICK — next round vs ${TOURNAMENT[state.tournament.stage + 1].name}` :
    'CLICK or ENTER for a rematch', VIEW.width / 2, 496);
}

function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(4,14,28,.55)'; ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.textAlign = 'center'; ctx.fillStyle = '#eaf6ff';
  ctx.font = `700 44px ${DISPLAY}`; ctx.fillText('Paused', VIEW.width / 2, 340);
  ctx.font = `600 17px ${SANS}`; ctx.fillStyle = '#9fc6e8';
  ctx.fillText('P to resume · R for a new match', VIEW.width / 2, 382);
}

function panel(ctx, x, y, w, h, fill) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 5;
  roundRect(ctx, x, y, w, h, 16); ctx.fillStyle = fill; ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(127,231,216,.35)'; ctx.lineWidth = 1.5;
  roundRect(ctx, x, y, w, h, 16); ctx.stroke();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function line(ctx, x1, y1, x2, y2, color, width) {
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
}
