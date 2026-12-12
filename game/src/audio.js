// audio.js — every sound is synthesized live with WebAudio oscillators:
// soft stone footsteps, a brass key chime, the gate's low groan, a wisp's
// sting, and a small win arpeggio. No audio files, nothing borrowed.

export class SoundBank {
  constructor() {
    this.context = null;
    this.muted = false;
    this.master = null;
  }

  ensureStarted() {
    if (this.context) {
      if (this.context.state === 'suspended') this.context.resume();
      return;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    this.context = new AudioCtor();
    this.master = this.context.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.context.destination);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  tone({ frequency, endFrequency = null, type = 'sine', seconds = 0.15, gain = 0.2, delay = 0 }) {
    if (!this.context || this.muted) return;
    const start = this.context.currentTime + delay;
    const oscillator = this.context.createOscillator();
    const envelope = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    if (endFrequency) oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), start + seconds);
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(gain, start + 0.012);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    oscillator.connect(envelope).connect(this.master);
    oscillator.start(start);
    oscillator.stop(start + seconds + 0.05);
  }

  noiseBurst({ seconds = 0.08, gain = 0.12, delay = 0, filterFrequency = 900 }) {
    if (!this.context || this.muted) return;
    const start = this.context.currentTime + delay;
    const frames = Math.max(1, Math.floor(this.context.sampleRate * seconds));
    const buffer = this.context.createBuffer(1, frames, this.context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    const filter = this.context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFrequency;
    const envelope = this.context.createGain();
    envelope.gain.value = gain;
    source.connect(filter).connect(envelope).connect(this.master);
    source.start(start);
  }

  footstep() { this.noiseBurst({ seconds: 0.05, gain: 0.05, filterFrequency: 500 }); }
  bump() { this.tone({ frequency: 82, endFrequency: 55, type: 'triangle', seconds: 0.12, gain: 0.16 }); }
  lockedRattle() {
    this.noiseBurst({ seconds: 0.06, gain: 0.1, filterFrequency: 2400 });
    this.noiseBurst({ seconds: 0.06, gain: 0.08, delay: 0.09, filterFrequency: 2000 });
  }
  keyChime() {
    this.tone({ frequency: 1318, seconds: 0.22, gain: 0.14 });
    this.tone({ frequency: 1975, seconds: 0.3, gain: 0.1, delay: 0.07 });
  }
  pickup() { this.tone({ frequency: 880, endFrequency: 1320, seconds: 0.14, gain: 0.1 }); }
  chalkMark() { this.noiseBurst({ seconds: 0.09, gain: 0.07, filterFrequency: 3200 }); }
  compassPing() {
    this.tone({ frequency: 1568, seconds: 0.5, gain: 0.08 });
    this.tone({ frequency: 1568, seconds: 0.5, gain: 0.05, delay: 0.55 });
  }
  doorGroan() {
    this.tone({ frequency: 98, endFrequency: 65, type: 'sawtooth', seconds: 0.55, gain: 0.07 });
    this.noiseBurst({ seconds: 0.4, gain: 0.05, filterFrequency: 350 });
  }
  trapSnap() {
    this.noiseBurst({ seconds: 0.12, gain: 0.16, filterFrequency: 1600 });
    this.tone({ frequency: 220, endFrequency: 110, type: 'square', seconds: 0.18, gain: 0.06 });
  }
  wispSting() {
    this.tone({ frequency: 1244, endFrequency: 466, type: 'sawtooth', seconds: 0.35, gain: 0.08 });
    this.tone({ frequency: 622, endFrequency: 233, seconds: 0.4, gain: 0.1, delay: 0.03 });
  }
  gateOpen() {
    this.doorGroan();
    [523, 659, 784].forEach((f, i) => this.tone({ frequency: f, seconds: 0.4, gain: 0.1, delay: 0.25 + i * 0.12 }));
  }
  winArpeggio() {
    [523, 659, 784, 1046, 1318].forEach((f, i) =>
      this.tone({ frequency: f, seconds: 0.55, gain: 0.12, delay: i * 0.13 }));
    this.noiseBurst({ seconds: 0.6, gain: 0.03, delay: 0.2, filterFrequency: 5000 });
  }
  lanternOut() { this.tone({ frequency: 392, endFrequency: 98, type: 'triangle', seconds: 0.9, gain: 0.14 }); }
  uiClick() { this.tone({ frequency: 740, seconds: 0.07, gain: 0.07 }); }
}
