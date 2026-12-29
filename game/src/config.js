// Aurora Sheet — sheet geometry, teams and tuning constants.
// The sheet is drawn left-to-right: hack on the left, house on the right.
export const VIEW = { width: 1280, height: 720 };

export const SHEET = {
  left: 36, right: 1244, top: 104, bottom: 604, // ice rectangle in pixels
  teeX: 1052, teeY: 354,                        // centre of the house
  houseR: 168, eightR: 112, fourR: 56, buttonR: 15,
  hogX: 486,                                    // hog line
  backX: 1220,                                  // back line
  hackX: 148,                                   // delivery point
  stoneR: 15,
};

export const TEAMS = [
  { id: 0, name: 'Aurora', short: 'AUR', handle: '#19c8b9', dark: '#0b7d72', glow: 'rgba(25,200,185,.55)' },
  { id: 1, name: 'Ember', short: 'EMB', handle: '#ff8a3d', dark: '#b34a12', glow: 'rgba(255,138,61,.55)' },
];

export const PHYSICS = {
  friction: 88,          // px/s^2 of ice drag on a sliding stone
  sweptFriction: 70,     // drag while the sweepers are working
  curl: 8.5,             // peak sideways acceleration from the turn, px/s^2
  sweptCurl: 3,          // sweeping straightens the line
  restitution: 0.94,     // stone-on-stone bounciness
  stopSpeed: 4,          // below this a stone is at rest
  minPower: 250, maxPower: 640, // delivery speed range, px/s
};

export const DIFFICULTY = {
  rookie:   { label: 'Rookie',   aimError: 0.020, powerError: 26, plan: 0.55 },
  club:     { label: 'Club',     aimError: 0.010, powerError: 14, plan: 0.8 },
  champion: { label: 'Champion', aimError: 0.0045, powerError: 7, plan: 1 },
};

// Shot presets a skip calls from the far end: one key (1-4) sets the
// weight and a sensible starting line, then the player fine-tunes.
// `aimY` is where the broom sits relative to the tee line, in pixels.
export const SHOT_PRESETS = [
  { key: '1', name: 'Guard', power: 318, aimY: -6, spin: 1,
    blurb: 'park it in front of the house' },
  { key: '2', name: 'Draw', power: 396, aimY: 14, spin: 1,
    blurb: 'curl it onto the button' },
  { key: '3', name: 'Takeout', power: 512, aimY: 0, spin: -1,
    blurb: 'hit and stay' },
  { key: '4', name: 'Peel', power: 598, aimY: -4, spin: 1,
    blurb: 'blast the guard away' },
];

// Weight names a skip would call, by delivery speed in px/s. The bands
// match the zones marked on the control deck's power meter.
export function weightName(speed) {
  if (speed < 330) return 'Guard weight';
  if (speed < 415) return 'Draw weight';
  if (speed < 475) return 'Firm draw';
  if (speed < 545) return 'Takeout weight';
  return 'Peel weight';
}
