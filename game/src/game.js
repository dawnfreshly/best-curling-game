// Aurora Sheet — match flow and input. You skip Aurora against the Ember
// rink over a set number of ends, eight stones a side, hammer to the team
// that did not score. Aim, weight, turn, delivery, sweeping, scoring.
import { VIEW, SHEET, TEAMS, PHYSICS, SHOT_PRESETS, ICE_CONDITIONS, TOURNAMENT, weightName } from './config.js';
import { makeStone, stepStones, scoreHouse, shotStone, anyMoving, stoneSpeed, setIce } from './physics.js';
import { chooseShot } from './ai.js';
import { drawScene } from './render.js';
import { initAudio, setSlide, clack, chime, click, toggleMute } from './audio.js';

const canvas = document.getElementById('ice');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
let rngState = (parseInt(params.get('seed') || '7', 10) * 2654435761) >>> 0;
function rng() { rngState = (rngState * 1664525 + 1013904223) >>> 0; return rngState / 4294967296; }

const state = {
  mode: 'menu', stones: [], end: 1, endsTotal: 4, scores: [0, 0], endScores: [],
  hammer: 0, turnTeam: 1, thrown: [0, 0], delivered: null, sweeping: false,
  aim: { angle: 0, power: 392, spin: 1 }, message: '', commentary: '', aiCall: '',
  trail: [], brushMarks: [], particles: [], shotStone: null, lastEnd: null,
  difficulty: 'club', stats: { drawsIn: 0, takeouts: 0, swept: 0, biggestEnd: 0 },
  aiTimer: 0, guardSnapshot: null, hitThisShot: false, mouseDown: false, spaceDown: false,
  preset: null, tutorial: true, excitement: 0, ice: ICE_CONDITIONS[0],
  replay: null, lastReplay: null, replayReturn: null,
  tournament: null, shake: 0, confetti: [], skipEye: true,
};

// Who Aurora faces: the cup ladder renames the orange rink each round.
export function opponentName() {
  return state.tournament ? TOURNAMENT[state.tournament.stage].name : TEAMS[1].name;
}
function teamName(i) { return i === 0 ? TEAMS[0].name : opponentName(); }
window.__aurora = state; // handy for play-testing in the console

function newMatch() {
  state.scores = [0, 0]; state.endScores = []; state.end = 1;
  state.hammer = rng() < 0.5 ? 0 : 1;
  state.stats = { drawsIn: 0, takeouts: 0, swept: 0, biggestEnd: 0, stones: 0, inHouse: 0 };
  startEnd();
}

// Frozen Lake Cup: three rinks, rising difficulty and match length.
// Press G in the menu; winning advances, losing ends the run.
function startTournament() {
  state.tournament = { stage: 0, wins: 0 };
  applyTournamentStage();
}
function applyTournamentStage() {
  const round = TOURNAMENT[state.tournament.stage];
  state.difficulty = round.difficulty;
  state.endsTotal = round.ends;
  newMatch();
  state.commentary = round.taunt;
}

function startEnd() {
  state.stones = []; state.thrown = [0, 0]; state.delivered = null;
  state.trail = []; state.brushMarks = []; state.particles = [];
  state.turnTeam = 1 - state.hammer; // hammer throws last
  // The ice-maker's report: end 1 is true ice, then the sheet changes
  // character every end (never the same report twice running).
  if (state.end === 1) state.ice = ICE_CONDITIONS[0];
  else {
    let next = state.ice;
    while (next === state.ice) {
      next = ICE_CONDITIONS[Math.floor(rng() * ICE_CONDITIONS.length)];
    }
    state.ice = next;
  }
  setIce(state.ice);
  state.message = `End ${state.end} — ${teamName(state.hammer)} has the hammer`;
  state.commentary = `Ice report: ${state.ice.name.toLowerCase()} — ${state.ice.note}.`;
  beginTurn();
}

function beginTurn() {
  state.sweeping = false; state.delivered = null;
  const left = 8 - state.thrown[state.turnTeam];
  if (state.turnTeam === 0) {
    state.mode = 'aim';
    state.aim = { angle: 0, power: 392, spin: 1 };
    state.message = `Your stone ${state.thrown[0] + 1} of 8 — call the shot`;
  } else {
    state.mode = 'aiThink'; state.aiTimer = 1.15;
    const shot = chooseShot(state.stones, 1, left, state.difficulty, rng);
    state.aim = shot; state.aiCall = shot.call;
    state.message = `${opponentName()} stone ${state.thrown[1] + 1} of 8 — “${shot.call}”`;
  }
  refreshShotStone();
}

function deliver(team, angle, power, spin) {
  const stone = makeStone(team, SHEET.hackX, SHEET.teeY);
  stone.vx = Math.cos(angle) * power; stone.vy = Math.sin(angle) * power;
  stone.spin = spin; stone.moving = true;
  // Free-guard-zone snapshot: opposing guards before the fifth stone.
  const totalThrown = state.thrown[0] + state.thrown[1];
  state.guardSnapshot = totalThrown < 4 ? state.stones
    .filter((s) => !s.dead && s.team !== team && isGuard(s))
    .map((s) => ({ stone: s, x: s.x, y: s.y })) : null;
  state.stones.push(stone);
  state.delivered = stone; state.hitThisShot = false;
  // Record every stone's path so the shot can be replayed with V.
  state.replay = { team, frames: [], t: 0 };
  snapshotReplay();
  state.thrown[team]++;
  state.mode = 'slide';
  state.trail = [{ x: stone.x, y: stone.y, age: 0 }];
  state.message = `${teamName(team)} delivers — ${weightName(power).toLowerCase()}`;
}

function snapshotReplay() {
  if (!state.replay) return;
  state.replay.frames.push(state.stones.map((s) => ({
    team: s.team, x: s.x, y: s.y, angle: s.angle, dead: s.dead,
  })));
}

function isGuard(s) {
  return s.x > SHEET.hogX && s.x < SHEET.teeX - SHEET.houseR &&
    Math.hypot(s.x - SHEET.teeX, s.y - SHEET.teeY) > SHEET.houseR + SHEET.stoneR;
}

function finishShot() {
  const stone = state.delivered;
  setSlide(0, false);
  if (state.replay && state.replay.frames.length > 4) {
    state.lastReplay = state.replay;
  }
  state.replay = null;
  let ruling = ''; // a rules call worth keeping on screen over the score line
  // Free-guard rule: a removed opposing guard is replaced, delivery burned.
  if (state.guardSnapshot) {
    for (const g of state.guardSnapshot) {
      if (g.stone.dead) {
        g.stone.dead = false; g.stone.x = g.x; g.stone.y = g.y;
        g.stone.vx = g.stone.vy = 0; g.stone.moving = false;
        stone.dead = true;
        ruling = 'Free-guard zone! Guard replaced, stone burned.';
        chime(false);
      }
    }
    state.guardSnapshot = null;
  }
  // Hog-line violation: a stone that stops short without touching anything.
  if (!stone.dead && !state.hitThisShot && stone.x < SHEET.hogX) {
    stone.dead = true;
    ruling = 'Hogged it — short of the hog line, stone removed.';
    chime(false);
  }
  if (stone.team === 0) {
    state.stats.stones++;
    if (!stone.dead) {
      const d = Math.hypot(stone.x - SHEET.teeX, stone.y - SHEET.teeY);
      if (d <= SHEET.houseR + SHEET.stoneR) { state.stats.drawsIn++; state.stats.inHouse++; }
      if (stone.swept > 0.4) state.stats.swept++;
    }
  }
  refreshShotStone();
  const live = scoreHouse(state.stones);
  if (state.thrown[0] + state.thrown[1] >= 16) return finishEnd(live);
  state.commentary = ruling || (live.team === -1 ? 'House still blank.' :
    `${teamName(live.team)} lying ${live.points}.`);
  state.turnTeam = 1 - state.turnTeam;
  beginTurn();
}

function finishEnd(live) {
  const row = [0, 0];
  if (live.team !== -1) {
    row[live.team] = live.points;
    state.scores[live.team] += live.points;
    state.hammer = 1 - live.team;
    if (live.team === 0) state.stats.biggestEnd = Math.max(state.stats.biggestEnd, live.points);
  }
  state.endScores[state.end - 1] = row;
  state.lastEnd = { end: state.end, team: live.team, points: live.points };
  state.mode = 'endSummary';
  state.message = live.team === -1 ? 'Blank end' : `${teamName(live.team)} scores ${live.points}`;
  chime(live.team === 0);
  if (live.team === 0 && live.points >= 2) launchConfetti(live.points);
}

function nextEnd() {
  if (state.end >= state.endsTotal) {
    if (state.scores[0] === state.scores[1]) {
      state.endsTotal++; state.end++;
      state.commentary = 'Tied — an extra end decides it!';
      return startEnd();
    }
    state.mode = 'matchEnd';
    state.message = 'Match complete — good curling';
    if (state.tournament && state.scores[0] > state.scores[1]) {
      state.tournament.wins++;
      launchConfetti(4);
    }
    return;
  }
  state.end++;
  startEnd();
}

function refreshShotStone() {
  const shot = shotStone(state.stones);
  state.shotStone = shot ? shot.stone : null;
}

function update(dt, time) {
  for (const p of state.particles) { p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; }
  state.particles = state.particles.filter((p) => p.age < p.life);
  for (const m of state.brushMarks) m.age += dt;
  state.brushMarks = state.brushMarks.filter((m) => m.age < 14);
  for (const t of state.trail) t.age += dt;
  state.excitement = Math.max(0, state.excitement - dt * 0.45);
  state.shake = Math.max(0, state.shake - dt * 26);
  for (const c of state.confetti) {
    c.age += dt; c.x += c.vx * dt; c.y += c.vy * dt; c.vy += 130 * dt; c.rot += c.vr * dt;
  }
  state.confetti = state.confetti.filter((c) => c.age < c.life && c.y < VIEW.height + 20);

  if (state.mode === 'replay' && state.lastReplay) {
    state.lastReplay.t = (state.lastReplay.t || 0) + dt * 42; // frames per second
    if (state.lastReplay.t >= state.lastReplay.frames.length + 24) endReplay();
    return;
  }
  if (state.mode === 'aiThink') {
    state.aiTimer -= dt;
    if (state.aiTimer <= 0) deliver(1, state.aim.angle, state.aim.power, state.aim.spin);
    return;
  }
  if (state.mode !== 'slide') return;

  const stone = state.delivered;
  const playerSweep = stone.team === 0 && (state.mouseDown || state.spaceDown);
  const aiSweep = stone.team === 1 && stoneSpeed(stone) < 300 && stone.x > SHEET.hogX - 160;
  state.sweeping = !!(playerSweep || aiSweep);
  const events = stepStones(state.stones, dt, state.sweeping, stone);
  snapshotReplay();
  for (const e of events) {
    if (e.type === 'hit') {
      state.hitThisShot = true;
      clack(e.force);
      if (stone.team === 0 && e.force > 120) state.stats.takeouts++;
      burst(e.x, e.y, '#ffffff', Math.min(16, 4 + e.force / 22));
      state.excitement = Math.min(1, state.excitement + e.force / 320);
      if (e.force > 200) state.shake = Math.min(7, e.force / 55);
      if (e.force > 240) state.commentary = 'What a crack of granite!';
    }
  }
  if (stone.moving) {
    state.trail.push({ x: stone.x, y: stone.y, age: 0 });
    if (state.trail.length > 220) state.trail.shift();
    if (state.sweeping && Math.random() < 0.85) {
      const sp = stoneSpeed(stone) || 1;
      state.brushMarks.push({
        x: stone.x + (stone.vx / sp) * 36, y: stone.y + (stone.vy / sp) * 36,
        angle: Math.atan2(stone.vy, stone.vx), age: 0,
      });
      if (state.brushMarks.length > 90) state.brushMarks.shift();
    }
    setSlide(stoneSpeed(stone), state.sweeping);
  }
  if (!anyMoving(state.stones)) finishShot();
}

// Paper snow over the sheet when Aurora steals a big end or lifts the cup.
function launchConfetti(power) {
  const colors = ['#19c8b9', '#ffd166', '#ff9de2', '#8fd0ff', '#ffffff'];
  for (let i = 0; i < 40 + power * 22; i++) {
    state.confetti.push({
      x: 200 + rng() * 880, y: -20 - rng() * 160,
      vx: -40 + rng() * 80, vy: 40 + rng() * 90,
      rot: rng() * 6.28, vr: -4 + rng() * 8,
      w: 5 + rng() * 6, h: 3 + rng() * 4,
      color: colors[i % colors.length], age: 0, life: 3.4 + rng(),
    });
  }
  state.excitement = 1;
}

function burst(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2, v = 30 + rng() * 110;
    state.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      r: 1.5 + rng() * 2.5, age: 0, life: 0.5 + rng() * 0.4, color });
  }
}

// ---- input ---------------------------------------------------------------
function canvasPoint(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * VIEW.width / r.width,
           y: (e.clientY - r.top) * VIEW.height / r.height };
}

canvas.addEventListener('mousemove', (e) => {
  if (state.mode !== 'aim') return;
  const p = canvasPoint(e);
  // The skip's broom sits where the mouse is; aim the delivery at it.
  const targetY = Math.max(SHEET.top + 30, Math.min(SHEET.bottom - 30, p.y));
  state.aim.angle = Math.atan2(targetY - SHEET.teeY, Math.max(240, p.x) - SHEET.hackX) * 0.55;
});

canvas.addEventListener('wheel', (e) => {
  if (state.mode !== 'aim') return;
  e.preventDefault();
  state.aim.power = clampPower(state.aim.power - Math.sign(e.deltaY) * 9);
}, { passive: false });

canvas.addEventListener('mousedown', (e) => {
  initAudio(); state.mouseDown = true;
  press(e);
});
window.addEventListener('mouseup', () => { state.mouseDown = false; });

function press() {
  click();
  if (state.mode === 'menu') return newMatch();
  if (state.mode === 'help') { state.mode = state.returnMode || 'aim'; return; }
  if (state.mode === 'endSummary') return nextEnd();
  if (state.mode === 'matchEnd') {
    // Cup run: a win climbs the ladder, a loss (or the trophy) ends it.
    if (state.tournament && state.scores[0] > state.scores[1] &&
        state.tournament.stage < TOURNAMENT.length - 1) {
      state.tournament.stage++;
      return applyTournamentStage();
    }
    state.tournament = null;
    state.mode = 'menu'; demoSheet(); return;
  }
  if (state.mode === 'replay') return endReplay();
  if (state.mode === 'aim') {
    state.tutorial = false;
    deliver(0, state.aim.angle, state.aim.power, state.aim.spin);
  }
}

window.addEventListener('keydown', (e) => {
  initAudio();
  const k = e.key.toLowerCase();
  if (k === ' ') { e.preventDefault(); state.spaceDown = true; if (!e.repeat) press(); }
  if (k === 'enter') press();
  if (k === 'h') {
    if (state.mode === 'help') state.mode = state.returnMode || 'aim';
    else { state.returnMode = state.mode; state.mode = 'help'; }
  }
  if (k === 'm') state.commentary = toggleMute() ? 'Sound off' : 'Sound on';
  if (k === 'p' && (state.mode === 'aim' || state.mode === 'slide')) {
    state.returnMode = state.mode; state.mode = 'paused';
  } else if (k === 'p' && state.mode === 'paused') state.mode = state.returnMode;
  if (k === 'r') { state.mode = 'menu'; demoSheet(); }
  if (k === 'v') { if (state.mode === 'replay') endReplay(); else startReplay(); }
  if (k === 't') state.tutorial = !state.tutorial;
  if (k === 'z') state.skipEye = !state.skipEye;
  if (state.mode === 'menu') {
    if (k === 'g') return startTournament();
    const levels = ['rookie', 'club', 'champion'];
    let i = levels.indexOf(state.difficulty);
    if (k === 'arrowright') state.difficulty = levels[Math.min(2, i + 1)];
    if (k === 'arrowleft') state.difficulty = levels[Math.max(0, i - 1)];
    if (k === 'arrowup') state.endsTotal = Math.min(10, state.endsTotal + 2);
    if (k === 'arrowdown') state.endsTotal = Math.max(2, state.endsTotal - 2);
  }
  if (state.mode === 'aim') {
    if (k === 'q') state.aim.spin = -1;
    if (k === 'e') state.aim.spin = 1;
    if (k === 'w') state.aim.power = clampPower(state.aim.power + 8);
    if (k === 's') state.aim.power = clampPower(state.aim.power - 8);
    if (k === 'a') state.aim.angle -= 0.0022;
    if (k === 'd') state.aim.angle += 0.0022;
    const preset = SHOT_PRESETS.find((p) => p.key === k);
    if (preset) applyPreset(preset);
  }
});
window.addEventListener('keyup', (e) => { if (e.key === ' ') state.spaceDown = false; });

// One key calls the shot like a skip: weight, starting line and turn.
// The call is re-weighted for the end's ice: stopping distance grows with
// speed squared over drag, and a swingy sheet wants a wider starting line.
function applyPreset(preset) {
  state.preset = preset.name;
  state.aim.power = clampPower(Math.round(preset.power * Math.sqrt(state.ice.drag)));
  state.aim.spin = preset.spin;
  const aimY = preset.aimY - (state.ice.curl - 1) * 42 * preset.spin;
  state.aim.angle = Math.atan2(aimY, SHEET.teeX - SHEET.hackX) * 0.55;
  state.commentary = `${preset.name} called on ${state.ice.name.toLowerCase()} — ${preset.blurb}.`;
  click();
}

function startReplay() {
  if (!state.lastReplay || state.mode === 'slide' || state.mode === 'replay') return;
  state.replayReturn = state.mode;
  state.lastReplay.t = 0;
  state.mode = 'replay';
}

function endReplay() {
  state.mode = state.replayReturn || 'aim';
  if (state.mode === 'aiThink') state.aiTimer = Math.max(state.aiTimer, 0.6);
}

function clampPower(p) {
  return Math.max(PHYSICS.minPower, Math.min(PHYSICS.maxPower, p));
}

// A lively sheet behind the title, and the staged scenes for screenshots:
// real stones on the real sheet, rendered by the game's own code.
function place(team, x, y, angle = 0) {
  const s = makeStone(team, x, y); s.angle = angle; state.stones.push(s); return s;
}
function demoSheet() {
  state.stones = []; state.thrown = [5, 5]; state.scores = [3, 2];
  state.end = 3; state.hammer = 0; state.turnTeam = 0;
  state.ice = ICE_CONDITIONS.find((c) => c.id === 'swingy');
  setIce(state.ice);
  place(0, SHEET.teeX - 18, SHEET.teeY + 22, 0.7);
  place(1, SHEET.teeX + 44, SHEET.teeY - 38, 2.1);
  place(0, SHEET.teeX - 96, SHEET.teeY - 74, 1.2);
  place(1, SHEET.teeX - 150, SHEET.teeY + 58, 2.8);
  place(0, SHEET.hogX + 150, SHEET.teeY - 44, 0.3);  // centre guard, draw curls past it
  place(1, SHEET.teeX + 96, SHEET.teeY + 84, 1.9);
  place(0, SHEET.teeX - 40, SHEET.teeY + 118, 2.4);
  place(1, SHEET.hogX + 230, SHEET.teeY + 96, 0.9);
  state.brushMarks = [];
  for (let i = 0; i < 26; i++) {
    state.brushMarks.push({ x: 560 + i * 13, y: SHEET.teeY - 8 + Math.sin(i / 4) * 7,
      angle: 0, age: i * 0.32 });
  }
  state.trail = [];
  for (let i = 0; i < 40; i++) state.trail.push({ x: 470 + i * 9, y: SHEET.teeY - 4 + Math.sin(i / 6) * 9, age: i * 0.18 });
  state.message = 'End 3 — Aurora has the hammer';
  state.commentary = 'Swingy ice — Aurora lying one behind the guard.';
  refreshShotStone();
}

function stageShot(name) {
  demoSheet();
  if (name === 'cover') {
    state.mode = 'aim'; state.tutorial = false; state.excitement = 0.55;
    applyPreset(SHOT_PRESETS[1]); // draw call, re-weighted for swingy ice
    state.commentary = 'Swingy ice — play the draw wide, skip!';
    // Fresh brush work down the centre line, still shining on the pebble.
    for (const m of state.brushMarks) m.age *= 0.25;
    for (const t of state.trail) t.age *= 0.3;
  }
  if (name === 'aim') {
    state.mode = 'aim'; state.aim = { angle: -0.02, power: 505, spin: -1 };
    state.stones[4].y += 84; // guard sits low; the takeout line is open
    state.message = 'Your stone 6 of 8 — takeout weight called';
    state.commentary = 'Hit and stay, skip!';
  }
  if (name === 'sweep') {
    state.mode = 'slide'; state.turnTeam = 0; state.mouseDown = true; state.tutorial = false;
    const s = place(0, 700, SHEET.teeY - 26, 1.1);
    s.vx = 265; s.vy = 14; s.spin = 1; s.moving = true;
    state.delivered = s; state.thrown = [6, 5];
    state.message = 'Your stone is away — sweep it home!';
    state.commentary = 'Hard! Hard! Hold the line!';
  }
  if (name === 'replay') {
    // Stage a genuine replay: frames of a draw curling in behind the guard.
    state.mode = 'replay'; state.replayReturn = 'aim'; state.tutorial = false;
    const base = state.stones.map((s) => ({ team: s.team, x: s.x, y: s.y, angle: s.angle, dead: false }));
    const frames = [];
    for (let i = 0; i <= 90; i++) {
      const f = i / 90, ease = 1 - Math.pow(1 - f, 2.2);
      const x = SHEET.hackX + (SHEET.teeX - 30 - SHEET.hackX) * ease;
      const y = SHEET.teeY - 58 + 84 * Math.pow(f, 2.4);
      frames.push([...base, { team: 0, x, y, angle: f * 5.2, dead: false }]);
    }
    state.lastReplay = { team: 0, frames, t: 74 };
    state.message = 'Replay — the draw that stole the end';
    state.commentary = 'Watch it curl behind the guard…';
    state.excitement = 0.8;
  }
  if (name === 'cup') {
    // Staged trophy moment: Aurora lifts the Frozen Lake Cup.
    state.tournament = { stage: 2, wins: 3 };
    state.mode = 'matchEnd'; state.scores = [7, 5]; state.endsTotal = 8;
    state.end = 8; state.thrown = [8, 8];
    state.stats = { drawsIn: 21, takeouts: 9, swept: 14, biggestEnd: 3, stones: 64, inHouse: 21 };
    state.message = 'Frozen Lake Cup — Aurora champions';
    launchConfetti(5);
    for (const c of state.confetti) { c.y += 180 + (c.x % 220); c.age = 0.6; }
  }
  if (name === 'score') {
    state.mode = 'endSummary';
    state.endScores = [[2, 0], [0, 1], [2, 0]];
    state.scores = [4, 1]; state.end = 3;
    state.lastEnd = { end: 3, team: 0, points: 2 };
    state.message = 'Aurora scores 2';
  }
}

const shot = params.get('shot');
if (shot) stageShot(shot); else demoSheet();

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (state.mode !== 'paused' && state.mode !== 'help') update(dt, now);
  drawScene(ctx, state, now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
