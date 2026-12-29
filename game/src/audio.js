// All sound is synthesised with WebAudio — no audio files, nothing fetched.
// A low rumble follows the sliding stone, granite clacks on contact, brushes
// swish while sweeping, and a soft chime marks the score.
let ctx = null, master = null, rumbleGain = null, sweepGain = null, muted = false;

export function initAudio() {
  if (ctx) {
    // Browsers may refuse before a user gesture; the next press retries.
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8;
  master.connect(ctx.destination);
  rumbleGain = noiseLoop(140, 0.0);   // stone on pebbled ice
  sweepGain = noiseLoop(2400, 0.0);   // brush on ice
}

function noiseLoop(freq, gain) {
  const len = ctx.sampleRate * 2;
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) { // pinkish noise
    const white = Math.random() * 2 - 1;
    last = last * 0.72 + white * 0.28;
    data[i] = last * 2.4;
  }
  const src = ctx.createBufferSource(); src.buffer = buffer; src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = freq < 500 ? 'lowpass' : 'bandpass'; filter.frequency.value = freq;
  const g = ctx.createGain(); g.gain.value = gain;
  src.connect(filter); filter.connect(g); g.connect(master); src.start();
  return g;
}

export function setSlide(speed, sweeping) {
  if (!ctx) return;
  const t = ctx.currentTime;
  rumbleGain.gain.setTargetAtTime(Math.min(0.34, speed / 1500), t, 0.08);
  sweepGain.gain.setTargetAtTime(sweeping ? 0.16 : 0, t, 0.06);
}

export function clack(force) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator(); osc.type = 'sine';
  osc.frequency.setValueAtTime(1900 + Math.random() * 500, t);
  osc.frequency.exponentialRampToValueAtTime(700, t + 0.07);
  const g = ctx.createGain();
  g.gain.setValueAtTime(Math.min(0.5, 0.08 + force / 420), t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
  osc.connect(g); g.connect(master); osc.start(t); osc.stop(t + 0.12);
}

export function chime(good) {
  if (!ctx) return;
  const notes = good ? [659, 880, 1318] : [392, 330];
  notes.forEach((freq, i) => {
    const t = ctx.currentTime + i * 0.13;
    const osc = ctx.createOscillator(); osc.type = 'triangle'; osc.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.16, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    osc.connect(g); g.connect(master); osc.start(t); osc.stop(t + 0.55);
  });
}

export function click() {
  if (!ctx) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator(); osc.type = 'square'; osc.frequency.value = 880;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.05, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
  osc.connect(g); g.connect(master); osc.start(t); osc.stop(t + 0.06);
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.8;
  return muted;
}
export function isMuted() { return muted; }
