// Synthesized tabletop sound effects using Web Audio API (no external files)
const ForestAudio = (() => {
  let ctx = null;
  let enabled = true;

  function ensureContext() {
    if (!enabled) return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        ctx = new AudioCtx();
      }
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function playPickup() {
    const audio = ensureContext();
    if (!audio) return;
    const now = audio.currentTime;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.045);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  function playDrop(isCapture = false) {
    const audio = ensureContext();
    if (!audio) return;
    const now = audio.currentTime;

    // Wooden thud
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isCapture ? 190 : 150, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.09);
    gain.gain.setValueAtTime(isCapture ? 0.24 : 0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(now);
    osc.stop(now + 0.11);

    if (isCapture) {
      // Crisp clack on capture
      const clack = audio.createOscillator();
      const clackGain = audio.createGain();
      clack.type = 'triangle';
      clack.frequency.setValueAtTime(620, now);
      clack.frequency.exponentialRampToValueAtTime(210, now + 0.06);
      clackGain.gain.setValueAtTime(0.14, now);
      clackGain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      clack.connect(clackGain);
      clackGain.connect(audio.destination);
      clack.start(now);
      clack.stop(now + 0.08);
    }
  }

  function playLawChime() {
    const audio = ensureContext();
    if (!audio) return;
    const now = audio.currentTime;
    [392, 523.25, 659.25].forEach((freq, idx) => {
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.07);
      gain.gain.setValueAtTime(0.09, now + idx * 0.07);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.07 + 0.25);
      osc.connect(gain);
      gain.connect(audio.destination);
      osc.start(now + idx * 0.07);
      osc.stop(now + idx * 0.07 + 0.26);
    });
  }

  function playVictory() {
    const audio = ensureContext();
    if (!audio) return;
    const now = audio.currentTime;
    [261.63, 329.63, 392.0, 523.25].forEach((freq, idx) => {
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.09);
      gain.gain.setValueAtTime(0.12, now + idx * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.45);
      osc.connect(gain);
      gain.connect(audio.destination);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 0.46);
    });
  }

  function setEnabled(val) {
    enabled = Boolean(val);
  }

  function isEnabled() {
    return enabled;
  }

  return {
    playPickup,
    playDrop,
    playLawChime,
    playVictory,
    setEnabled,
    isEnabled,
  };
})();
