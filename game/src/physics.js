// Stone physics: ice drag, the curl of a turning stone, and collisions.
// A stone is {x, y, vx, vy, spin, team, moving, dead}; spin is -1, 0 or +1
// (the handle turn chosen at delivery) and bends the path more as it slows.
import { SHEET, PHYSICS, ICE_CONDITIONS } from './config.js';

// The end's ice report, applied to every stone on the sheet — the aim
// preview and the AI skip simulate through the same multipliers, so what
// the dotted line promises is what the ice delivers.
let ice = ICE_CONDITIONS[0];
export function setIce(condition) { ice = condition || ICE_CONDITIONS[0]; }
export function currentIce() { return ice; }

export function makeStone(team, x, y) {
  return { team, x, y, vx: 0, vy: 0, spin: 0, angle: 0, moving: false, dead: false, swept: 0 };
}

export function stoneSpeed(s) { return Math.hypot(s.vx, s.vy); }

export function anyMoving(stones) { return stones.some((s) => s.moving && !s.dead); }

// Advance every stone by dt seconds. `sweeping` is true while the delivered
// stone's team is brushing in front of it. Returns collision events for sound.
export function stepStones(stones, dt, sweeping, delivered) {
  const events = [];
  const sub = 4, h = dt / sub;
  for (let k = 0; k < sub; k++) {
    for (const s of stones) {
      if (!s.moving || s.dead) continue;
      const speed = stoneSpeed(s);
      if (speed <= PHYSICS.stopSpeed) { s.vx = s.vy = 0; s.moving = false; continue; }
      const swept = sweeping && s === delivered;
      const drag = (swept ? PHYSICS.sweptFriction : PHYSICS.friction) * ice.drag;
      const ux = s.vx / speed, uy = s.vy / speed;
      // Curl grows as the stone slows: a late, decisive bend, like real ice.
      const curlAmt = (swept ? PHYSICS.sweptCurl : PHYSICS.curl) * ice.curl * s.spin *
        Math.min(1.6, 260 / Math.max(90, speed));
      s.vx += (-ux * drag - uy * curlAmt) * h;
      s.vy += (-uy * drag + ux * curlAmt) * h;
      s.x += s.vx * h; s.y += s.vy * h;
      s.angle += s.spin * h * 1.4;
      if (swept) s.swept += h;
      // Side boards: a stone that leaves the sheet sideways is out of play.
      if (s.y < SHEET.top + 4 || s.y > SHEET.bottom - 4 || s.x > SHEET.backX + 26) {
        s.dead = true; s.moving = false; s.vx = s.vy = 0;
        events.push({ type: 'out', stone: s });
      }
    }
    collide(stones, events);
  }
  return events;
}

function collide(stones, events) {
  const min = SHEET.stoneR * 2;
  for (let i = 0; i < stones.length; i++) {
    const a = stones[i]; if (a.dead) continue;
    for (let j = i + 1; j < stones.length; j++) {
      const b = stones[j]; if (b.dead) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= min * min) continue;
      if (d2 === 0) { b.x += min / 2; a.x -= min / 2; continue; } // exact overlap
      const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
      const overlap = (min - d) / 2;
      a.x -= nx * overlap; a.y -= ny * overlap;
      b.x += nx * overlap; b.y += ny * overlap;
      const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (rel <= 0) continue;
      const impulse = rel * (1 + PHYSICS.restitution) / 2;
      a.vx -= impulse * nx; a.vy -= impulse * ny;
      b.vx += impulse * nx; b.vy += impulse * ny;
      // A glancing hit passes a little turn to the stone it strikes.
      b.spin = clampSpin(b.spin + a.spin * 0.35);
      a.spin = clampSpin(a.spin * 0.8);
      a.moving = stoneSpeed(a) > PHYSICS.stopSpeed;
      b.moving = stoneSpeed(b) > PHYSICS.stopSpeed;
      events.push({ type: 'hit', force: rel, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    }
  }
}

function clampSpin(v) { return Math.max(-1.2, Math.min(1.2, v)); }

// Where would a stone delivered with this angle/power/turn come to rest on
// empty ice? Used for the aim preview and by the AI skip.
export function predictPath(angle, power, spin, sweeping = false) {
  const ghost = makeStone(0, SHEET.hackX, SHEET.teeY);
  ghost.vx = Math.cos(angle) * power; ghost.vy = Math.sin(angle) * power;
  ghost.spin = spin; ghost.moving = true;
  const points = [{ x: ghost.x, y: ghost.y }];
  const stones = [ghost];
  for (let t = 0; t < 14 && ghost.moving && !ghost.dead; t += 1 / 30) {
    stepStones(stones, 1 / 30, sweeping, ghost);
    points.push({ x: ghost.x, y: ghost.y });
  }
  return { points, rest: { x: ghost.x, y: ghost.y }, dead: ghost.dead };
}

// Score of the house as it stands: {team, points} or a blank end.
export function scoreHouse(stones) {
  const inHouse = stones.filter((s) => !s.dead &&
    Math.hypot(s.x - SHEET.teeX, s.y - SHEET.teeY) <= SHEET.houseR + SHEET.stoneR)
    .map((s) => ({ team: s.team, d: Math.hypot(s.x - SHEET.teeX, s.y - SHEET.teeY) }))
    .sort((a, b) => a.d - b.d);
  if (!inHouse.length) return { team: -1, points: 0, shot: null };
  const winner = inHouse[0].team;
  let points = 0;
  for (const s of inHouse) { if (s.team === winner) points++; else break; }
  return { team: winner, points, shot: inHouse[0] };
}

export function shotStone(stones) {
  let best = null;
  for (const s of stones) {
    if (s.dead) continue;
    const d = Math.hypot(s.x - SHEET.teeX, s.y - SHEET.teeY);
    if (d <= SHEET.houseR + SHEET.stoneR && (!best || d < best.d)) best = { stone: s, d };
  }
  return best;
}
