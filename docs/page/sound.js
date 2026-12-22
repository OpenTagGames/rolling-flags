/* All sounds are made here from a few tones, there are no sound files. */
/* from and to: the pitch at the start and the end. long: in seconds. */
const TONES = {
  pop: [{ wave: 'triangle', from: 420, to: 70, long: 0.16, loud: 0.5 }],
  boost: [{ wave: 'sine', from: 260, to: 900, long: 0.18, loud: 0.25 }],
  bomb: [{ wave: 'sawtooth', from: 130, to: 28, long: 0.4, loud: 0.4 }],
  portal: [{ wave: 'sine', from: 900, to: 300, long: 0.22, loud: 0.25 }],
  power: [{ wave: 'sine', from: 520, to: 520, long: 0.08, loud: 0.25 }, { wave: 'sine', from: 780, to: 780, long: 0.12, loud: 0.25, after: 0.08 }],
  grab: [{ wave: 'triangle', from: 440, to: 660, long: 0.14, loud: 0.35 }],
  capture: [392, 523, 659, 784].map((pitch, i) => ({ wave: 'triangle', from: pitch, to: pitch, long: 0.18, loud: 0.4, after: i * 0.1 })),
  overtime: [{ wave: 'square', from: 330, to: 330, long: 0.25, loud: 0.15 }, { wave: 'square', from: 330, to: 330, long: 0.25, loud: 0.15, after: 0.35 }],
  over: [523, 392, 523].map((pitch, i) => ({ wave: 'triangle', from: pitch, to: pitch, long: 0.3, loud: 0.4, after: i * 0.2 })),
};

let audio, muted = false;
export const toggleMute = () => (muted = !muted);
/* browsers allow sound only after a press */
export const wakeSound = () => void (audio ??= new AudioContext()).resume();

/* far: how many tiles away, farther is quieter */
export function play(kind, far = 0) {
  if (!audio || muted) return;
  for (const t of TONES[kind]) {
    const tone = audio.createOscillator(), volume = audio.createGain(), start = audio.currentTime + (t.after ?? 0);
    tone.type = t.wave;
    tone.frequency.setValueAtTime(t.from, start);
    tone.frequency.exponentialRampToValueAtTime(t.to, start + t.long);
    volume.gain.setValueAtTime((t.loud * 0.4) / (1 + far / 6), start);
    volume.gain.exponentialRampToValueAtTime(0.0001, start + t.long);
    tone.connect(volume).connect(audio.destination);
    tone.start(start);
    tone.stop(start + t.long);
  }
}
