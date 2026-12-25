// 轻量级纯 Web Audio API 拟音系统（竹木/五声音阶温和手感，首次触控自动解锁）

const MUTE_KEY = 'farm_chronicles_muted';

let ctx = null;
let muted = readMuted();
let unlockBound = false;

function readMuted() {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

function saveMuted(val) {
  try {
    localStorage.setItem(MUTE_KEY, val ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

function ensureCtx() {
  if (muted || typeof window === 'undefined') return null;
  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) return null;
  if (!ctx) {
    try {
      ctx = new AudioCtor();
    } catch {
      return null;
    }
  }
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  return ctx;
}

function bindLazyUnlock() {
  if (unlockBound || typeof window === 'undefined') return;
  unlockBound = true;
  const unlock = () => {
    if (!muted) ensureCtx();
  };
  window.addEventListener('pointerdown', unlock, { passive: true, capture: true });
  window.addEventListener('keydown', unlock, { passive: true, capture: true });
}
bindLazyUnlock();

// 单音包络：柔和竹木/拨弦感，杜绝刺耳爆音
function tone(freq, { type = 'triangle', dur = 0.11, gain = 0.06, delay = 0, endFreq = null } = {}) {
  const c = ensureCtx();
  if (!c) return;
  try {
    const t0 = c.currentTime + delay;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq && endFreq > 0) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, t0 + dur);
    }
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  } catch {
    // ignore audio errors
  }
}

// 温和五声音阶频率（C5 D5 E5 G5 A5 C6）
const PENTA = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];

export const sfx = {
  isMuted() {
    return muted;
  },

  toggleMute() {
    muted = !muted;
    saveMuted(muted);
    if (!muted) {
      ensureCtx();
      this.tap();
    }
    return muted;
  },

  tap() {
    tone(420, { type: 'sine', dur: 0.055, gain: 0.04, endFreq: 310 });
  },

  assign(count = 1) {
    const n = Math.max(1, Math.min(4, count));
    for (let i = 0; i < n; i++) {
      tone(PENTA[i % PENTA.length], { type: 'triangle', dur: 0.11, gain: 0.055, delay: i * 0.055 });
    }
  },

  unassign() {
    tone(440, { type: 'triangle', dur: 0.08, gain: 0.045, endFreq: 330 });
  },

  plant() {
    tone(392, { type: 'triangle', dur: 0.09, gain: 0.05, delay: 0, endFreq: 493.88 });
    tone(587.33, { type: 'sine', dur: 0.11, gain: 0.045, delay: 0.065 });
  },

  manure() {
    tone(196, { type: 'sine', dur: 0.12, gain: 0.065, endFreq: 146.83 });
    tone(329.63, { type: 'triangle', dur: 0.1, gain: 0.04, delay: 0.06 });
  },

  water() {
    tone(480, { type: 'sine', dur: 0.12, gain: 0.048, delay: 0, endFreq: 720 });
    tone(660, { type: 'sine', dur: 0.13, gain: 0.04, delay: 0.06, endFreq: 880 });
  },

  harvest() {
    [PENTA[0], PENTA[2], PENTA[3], PENTA[5]].forEach((f, i) => {
      tone(f, { type: 'triangle', dur: 0.18, gain: 0.058, delay: i * 0.065 });
    });
  },

  upgrade() {
    [392.0, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      tone(f, { type: 'triangle', dur: 0.24, gain: 0.06, delay: i * 0.07 });
    });
  },

  error() {
    tone(220, { type: 'sine', dur: 0.09, gain: 0.055, delay: 0, endFreq: 185 });
    tone(185, { type: 'sine', dur: 0.11, gain: 0.05, delay: 0.09, endFreq: 155 });
  }
};
