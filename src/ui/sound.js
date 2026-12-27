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
function tone(freq, { type = 'triangle', dur = 0.11, gain = 0.06, delay = 0, endFreq = null, attack = 0.012 } = {}) {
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
    g.gain.linearRampToValueAtTime(gain, t0 + Math.min(attack, dur * 0.45));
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

  // 集市成交：清脆木质算盘珠拨动双连音 + 暖木回响
  playMarketDeal() {
    // 第一颗算盘珠拨击
    tone(1180, { type: 'triangle', dur: 0.038, gain: 0.055, delay: 0, endFreq: 760, attack: 0.004 });
    tone(PENTA[0], { type: 'sine', dur: 0.055, gain: 0.032, delay: 0.004, attack: 0.005 });
    // 第二颗算盘珠紧跟落定
    tone(1480, { type: 'triangle', dur: 0.042, gain: 0.058, delay: 0.052, endFreq: 980, attack: 0.004 });
    tone(PENTA[2], { type: 'sine', dur: 0.06, gain: 0.034, delay: 0.056, attack: 0.005 });
    // 暖木算盘框余韵回响
    tone(392.0, { type: 'triangle', dur: 0.17, gain: 0.048, delay: 0.105, endFreq: 329.63, attack: 0.008 });
    tone(PENTA[3], { type: 'sine', dur: 0.15, gain: 0.03, delay: 0.112, attack: 0.01 });
  },

  // 节气盛事领奖 / 勋章解锁：五声音阶清亮铜磬与竹韵三连和弦
  playFestivalChime() {
    // 第一声：宫商竹磬起韵（C5 + G5）
    tone(PENTA[0], { type: 'sine', dur: 0.28, gain: 0.048, delay: 0, attack: 0.006 });
    tone(PENTA[3], { type: 'triangle', dur: 0.22, gain: 0.032, delay: 0.01, attack: 0.008 });
    // 第二声：角羽上扬（E5 + A5）
    tone(PENTA[2], { type: 'sine', dur: 0.3, gain: 0.05, delay: 0.095, attack: 0.006 });
    tone(PENTA[4], { type: 'triangle', dur: 0.24, gain: 0.034, delay: 0.105, attack: 0.008 });
    // 第三声：清亮铜磬落定三和弦（G5 + C6 + G6泛音）
    tone(PENTA[3], { type: 'sine', dur: 0.42, gain: 0.044, delay: 0.195, attack: 0.006 });
    tone(PENTA[5], { type: 'sine', dur: 0.46, gain: 0.052, delay: 0.2, attack: 0.006 });
    tone(1567.98, { type: 'triangle', dur: 0.32, gain: 0.022, delay: 0.21, attack: 0.008 });
  },

  error() {
    tone(220, { type: 'sine', dur: 0.09, gain: 0.055, delay: 0, endFreq: 185 });
    tone(185, { type: 'sine', dur: 0.11, gain: 0.05, delay: 0.09, endFreq: 155 });
  }
};

export function playMarketDeal() {
  sfx.playMarketDeal();
}

export function playFestivalChime() {
  sfx.playFestivalChime();
}
