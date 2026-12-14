function noiseBuffer(context, seconds) {
  const length = Math.floor(context.sampleRate * seconds);
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
  return buffer;
}

export function createPrinterAudio() {
  let context = null;
  let enabled = true;
  let volume = 0.45;
  let printNode = null;

  function ac() {
    if (!context) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      context = new Ctx();
    }
    if (context.state === "suspended") context.resume().catch(() => {});
    return context;
  }

  function master(audio) {
    const gain = audio.createGain();
    gain.gain.value = enabled ? volume : 0;
    gain.connect(audio.destination);
    return gain;
  }

  return {
    setEnabled(value) {
      enabled = Boolean(value);
    },
    setVolume(value) {
      volume = Math.min(1, Math.max(0, Number(value) || 0));
    },
    unlock() {
      ac();
    },
    feed() {
      const audio = ac();
      if (!audio || !enabled || volume <= 0) return;
      const source = audio.createBufferSource();
      source.buffer = noiseBuffer(audio, 0.42);
      const filter = audio.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 900;
      filter.Q.value = 0.7;
      const gain = audio.createGain();
      const out = master(audio);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      const now = audio.currentTime;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.35, now + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.4);
      source.start(now);
      source.stop(now + 0.42);
    },
    print(durationMs) {
      const audio = ac();
      if (!audio || !enabled || volume <= 0) return () => {};
      const seconds = Math.max(0.2, durationMs / 1000);
      const source = audio.createBufferSource();
      source.buffer = noiseBuffer(audio, seconds);
      source.loop = true;
      const filter = audio.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 1400;
      filter.Q.value = 1.4;
      const tone = audio.createOscillator();
      tone.type = "triangle";
      tone.frequency.value = 90;
      const toneGain = audio.createGain();
      toneGain.gain.value = 0.03;
      const gain = audio.createGain();
      const out = master(audio);
      source.connect(filter);
      filter.connect(gain);
      tone.connect(toneGain);
      toneGain.connect(gain);
      gain.connect(out);
      const now = audio.currentTime;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.18, now + 0.08);
      source.start(now);
      tone.start(now);
      printNode = { source, tone, gain, out, audio };
      return () => {
        const end = audio.currentTime;
        gain.gain.cancelScheduledValues(end);
        gain.gain.setValueAtTime(Math.max(gain.gain.value, 0.0001), end);
        gain.gain.exponentialRampToValueAtTime(0.0001, end + 0.08);
        source.stop(end + 0.09);
        tone.stop(end + 0.09);
        printNode = null;
      };
    },
    eject() {
      const audio = ac();
      if (!audio || !enabled || volume <= 0) return;
      const source = audio.createBufferSource();
      source.buffer = noiseBuffer(audio, 0.28);
      const filter = audio.createBiquadFilter();
      filter.type = "highpass";
      filter.frequency.value = 500;
      const thump = audio.createOscillator();
      thump.type = "sine";
      thump.frequency.setValueAtTime(160, audio.currentTime);
      thump.frequency.exponentialRampToValueAtTime(55, audio.currentTime + 0.18);
      const gain = audio.createGain();
      const thumpGain = audio.createGain();
      const out = master(audio);
      source.connect(filter);
      filter.connect(gain);
      thump.connect(thumpGain);
      thumpGain.connect(out);
      gain.connect(out);
      const now = audio.currentTime;
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
      thumpGain.gain.setValueAtTime(0.22, now);
      thumpGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
      source.start(now);
      thump.start(now);
      source.stop(now + 0.28);
      thump.stop(now + 0.22);
    },
    chime() {
      const audio = ac();
      if (!audio || !enabled || volume <= 0) return;
      const out = master(audio);
      const now = audio.currentTime;
      [880, 1320].forEach((freq, index) => {
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        osc.type = "sine";
        osc.frequency.value = freq;
        osc.connect(gain);
        gain.connect(out);
        const start = now + index * 0.08;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.2, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);
        osc.start(start);
        osc.stop(start + 0.24);
      });
    },
  };
}
