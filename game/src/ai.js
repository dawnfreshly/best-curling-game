// The Ember skip: it reads the house, tries candidate deliveries on a copy
// of the sheet with the real physics, and calls the shot that leaves the
// best position — a draw behind a guard, a takeout, a freeze, a peel.
import { SHEET, DIFFICULTY, PHYSICS } from './config.js';
import { makeStone, stepStones, scoreHouse, anyMoving } from './physics.js';

function cloneStones(stones) {
  return stones.filter((s) => !s.dead).map((s) => ({ ...s, vx: 0, vy: 0, moving: false }));
}

// How good is this position for `team`? Points now, stones counting, a guard
// in the centre lane, and shot stone all count; the mirror image hurts.
export function evaluatePosition(stones, team) {
  const score = scoreHouse(stones);
  let value = 0;
  if (score.team === team) value += 120 * score.points;
  else if (score.team !== -1) value -= 120 * score.points;
  for (const s of stones) {
    if (s.dead) continue;
    const d = Math.hypot(s.x - SHEET.teeX, s.y - SHEET.teeY);
    const sign = s.team === team ? 1 : -1;
    if (d <= SHEET.houseR + SHEET.stoneR) value += sign * (34 - d / 7);
    else if (s.x > SHEET.hogX && s.x < SHEET.teeX - SHEET.houseR &&
             Math.abs(s.y - SHEET.teeY) < 90) value += sign * 9; // centre guard
  }
  return value;
}

function simulate(stones, team, angle, power, spin) {
  const field = cloneStones(stones);
  const stone = makeStone(team, SHEET.hackX, SHEET.teeY);
  stone.vx = Math.cos(angle) * power; stone.vy = Math.sin(angle) * power;
  stone.spin = spin; stone.moving = true;
  field.push(stone);
  for (let t = 0; t < 16 && anyMoving(field); t += 1 / 30) {
    stepStones(field, 1 / 30, false, stone);
  }
  return field;
}

// Pick a delivery {angle, power, spin, call} for the AI team.
export function chooseShot(stones, team, stonesLeft, difficulty, rng) {
  const level = DIFFICULTY[difficulty] || DIFFICULTY.club;
  const candidates = [];
  for (const spin of [-1, 1]) {
    for (let ai = -6; ai <= 6; ai++) {
      for (let power = 300; power <= 620; power += 26) {
        const angle = ai * 0.016;
        const field = simulate(stones, team, angle, power, spin);
        candidates.push({ angle, power, spin, value: evaluatePosition(field, team) });
      }
    }
  }
  candidates.sort((a, b) => b.value - a.value);
  // Weaker skips do not always see the best call on the sheet.
  const pool = Math.max(1, Math.round(candidates.length * (1 - level.plan) * 0.12));
  const pick = candidates[Math.floor(Math.pow(rng(), 2) * pool)] || candidates[0];
  // Refine around the pick so a champion's draw truly nestles on the button.
  let best = pick;
  for (let da = -0.012; da <= 0.012; da += 0.004) {
    for (let dp = -20; dp <= 20; dp += 7) {
      const angle = pick.angle + da, power = pick.power + dp;
      const value = evaluatePosition(simulate(stones, team, angle, power, pick.spin), team);
      if (value > best.value) best = { angle, power, spin: pick.spin, value };
    }
  }
  const angle = best.angle + (rng() * 2 - 1) * level.aimError;
  // Execution error may not push a delivery outside the legal weight range.
  const power = Math.max(PHYSICS.minPower, Math.min(PHYSICS.maxPower,
    best.power + (rng() * 2 - 1) * level.powerError));
  return { angle, power, spin: best.spin, call: nameCall(stones, team, power, stonesLeft) };
}

function nameCall(stones, team, power, stonesLeft) {
  const score = scoreHouse(stones);
  if (power > 520) return 'Peel it out!';
  if (power > 455) return 'Takeout weight!';
  if (power < 345) return 'Guard out front.';
  if (score.team !== -1 && score.team !== team) return 'Draw for shot.';
  if (stonesLeft <= 2) return 'Draw to the button.';
  return 'Draw behind cover.';
}
