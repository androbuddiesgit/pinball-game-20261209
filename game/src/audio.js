// All sound is synthesized with WebAudio: no audio files, nothing to load.
// One AudioContext, created on the first user gesture; every effect is a short
// oscillator or noise burst, and the bassline is a tiny look-ahead sequencer.
export function createAudio() {
  let context = null;
  let master = null;
  let musicGain = null;
  let muted = false;
  let musicTimer = null;
  let nextNoteTime = 0;
  let stepIndex = 0;

  // A minor-key bassline that sits under the game: A1 C2 E2 G1, one note per beat.
  const BASSLINE = [55, 65.41, 82.41, 49];
  const BEAT = 60 / 112;

  function ensure() {
    if (context) {
      if (context.state === 'suspended') void context.resume();
      return true;
    }
    try {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return false;
      context = new Ctor();
      master = context.createGain();
      master.gain.value = 0.5;
      master.connect(context.destination);
      musicGain = context.createGain();
      musicGain.gain.value = 0.11;
      musicGain.connect(master);
      nextNoteTime = context.currentTime + 0.1;
      musicTimer = window.setInterval(scheduleMusic, 90);
      return true;
    } catch {
      return false;
    }
  }

  function scheduleMusic() {
    if (!context || muted) return;
    while (nextNoteTime < context.currentTime + 0.25) {
      const freq = BASSLINE[stepIndex % BASSLINE.length];
      const osc = context.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const gain = context.createGain();
      gain.gain.setValueAtTime(0.9, nextNoteTime);
      gain.gain.exponentialRampToValueAtTime(0.001, nextNoteTime + BEAT * 0.9);
      osc.connect(gain);
      gain.connect(musicGain);
      osc.start(nextNoteTime);
      osc.stop(nextNoteTime + BEAT);
      nextNoteTime += BEAT;
      stepIndex += 1;
    }
  }

  function tone(freq, endFreq, seconds, type, volume, when) {
    if (!context || muted) return;
    const t0 = context.currentTime + (when || 0);
    const osc = context.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(1, endFreq), t0 + seconds);
    const gain = context.createGain();
    gain.gain.setValueAtTime(volume, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + seconds);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t0);
    osc.stop(t0 + seconds + 0.02);
  }

  function noise(seconds, volume, lowpass) {
    if (!context || muted) return;
    const t0 = context.currentTime;
    const length = Math.max(1, Math.floor(context.sampleRate * seconds));
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = context.createBufferSource();
    source.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowpass;
    const gain = context.createGain();
    gain.gain.value = volume;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start(t0);
  }

  return {
    unlock() {
      ensure();
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    get muted() {
      return muted;
    },
    flip() {
      tone(170, 90, 0.07, 'square', 0.16);
      noise(0.04, 0.1, 1800);
    },
    bumper() {
      tone(520, 940, 0.12, 'sine', 0.5);
      tone(1040, 1560, 0.08, 'sine', 0.2);
    },
    sling() {
      tone(300, 210, 0.08, 'square', 0.22);
    },
    rollover() {
      tone(880, 880, 0.1, 'sine', 0.3);
      tone(1318, 1318, 0.12, 'sine', 0.22, 0.07);
    },
    lane() {
      tone(660, 990, 0.09, 'sine', 0.28);
    },
    ramp() {
      tone(392, 392, 0.09, 'triangle', 0.3);
      tone(523, 523, 0.09, 'triangle', 0.3, 0.08);
      tone(659, 659, 0.14, 'triangle', 0.3, 0.16);
    },
    spinner() {
      tone(1200, 900, 0.05, 'sine', 0.18);
    },
    launch() {
      tone(180, 720, 0.22, 'sawtooth', 0.2);
      noise(0.12, 0.12, 2400);
    },
    drain() {
      tone(392, 98, 0.5, 'triangle', 0.3);
      tone(311, 82, 0.5, 'triangle', 0.24, 0.1);
    },
    nova() {
      [523, 659, 784, 1046].forEach((freq, i) => tone(freq, freq, 0.16, 'sine', 0.32, i * 0.09));
    },
    extraBall() {
      [784, 988, 1175].forEach((freq, i) => tone(freq, freq, 0.14, 'triangle', 0.3, i * 0.08));
    },
  };
}
