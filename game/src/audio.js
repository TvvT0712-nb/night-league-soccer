// Sound, synthesized with WebAudio: no audio files, nothing over the network.
// A whistle is two tones, a kick is a filtered thump, a goal is a rising crowd.
export function createAudio() {
  let ctx = null;
  function ensure() {
    if (!ctx) {
      try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { ctx = null; }
    }
    if (ctx && ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function tone(freq, dur, type, gain) {
    const c = ensure();
    if (!c) return;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type || 'sine';
    o.frequency.value = freq;
    g.gain.setValueAtTime(gain || 0.12, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
    o.connect(g).connect(c.destination);
    o.start();
    o.stop(c.currentTime + dur);
  }

  function noise(dur, gain, lowpass) {
    const c = ensure();
    if (!c) return;
    const len = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = c.createBufferSource();
    src.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = lowpass || 1200;
    const g = c.createGain();
    g.gain.value = gain || 0.2;
    src.connect(f).connect(g).connect(c.destination);
    src.start();
  }

  return {
    whistle() { tone(2200, 0.18, 'square', 0.08); setTimeout(() => tone(2200, 0.3, 'square', 0.08), 200); },
    kick() { noise(0.12, 0.25, 500); },
    goal() { noise(1.2, 0.3, 2400); tone(523, 0.4, 'triangle', 0.1); setTimeout(() => tone(659, 0.4, 'triangle', 0.1), 150); setTimeout(() => tone(784, 0.6, 'triangle', 0.12), 300); },
    save() { noise(0.4, 0.2, 900); },
    click() { tone(880, 0.06, 'sine', 0.08); },
  };
}
