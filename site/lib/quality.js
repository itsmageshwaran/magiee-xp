// Shared adaptive rendering quality engine for Magiee XP (Room + Desktop).
// Supports: 'auto' | 'high' | 'balanced' | 'performance'
// Uses a zero-allocation ring buffer, sustained measurement windows, hysteresis,
// cooldown periods, and guards against shifting during active camera transitions or drags.
const KEY = 'kz.quality';
export const MODES = ['auto', 'high', 'balanced', 'performance'];
export const TIERS = [
  { id: 'high', label: 'High', dprScale: 1.0, grain: true, bloom: true, grassScale: 1.0, particles: 1.0, shadowHz: 15, idleHalfRate: false },
  { id: 'balanced', label: 'Balanced', dprScale: 0.9, grain: true, bloom: true, grassScale: 0.78, particles: 0.75, shadowHz: 10, idleHalfRate: true },
  { id: 'performance', label: 'Performance', dprScale: 0.75, grain: false, bloom: false, grassScale: 0.55, particles: 0.5, shadowHz: 6, idleHalfRate: true },
];
const TIER_IDX = { high: 0, balanced: 1, performance: 2 };

function readSaved() {
  try {
    const v = localStorage.getItem(KEY);
    if (MODES.includes(v)) return v;
  } catch (_) {}
  return 'auto';
}

function initialAutoTier() {
  const mem = typeof navigator !== 'undefined' && navigator.deviceMemory ? navigator.deviceMemory : 8;
  const cores = typeof navigator !== 'undefined' && navigator.hardwareConcurrency ? navigator.hardwareConcurrency : 8;
  const bigScreen = (typeof innerWidth !== 'undefined' ? innerWidth : 1280) * (typeof innerHeight !== 'undefined' ? innerHeight : 720) > 2560 * 1440;
  if (mem <= 4 || cores <= 4) return 2; // performance
  if (bigScreen || mem <= 6) return 1; // balanced
  return 0; // high
}

export function createQualityEngine({ onChange, isBusy = () => false, forceStartMode = null } = {}) {
  let mode = MODES.includes(forceStartMode) ? forceStartMode : readSaved();
  let tierIdx = mode === 'auto' ? initialAutoTier() : TIER_IDX[mode];
  // Fixed-size Float64Array ring buffer (zero per-frame allocations)
  const CAP = 120;
  const buf = new Float64Array(CAP);
  let head = 0, count = 0;
  let lastChange = 0, sampleSince = 0;
  const DOWN_COOLDOWN = 4500;
  const UP_COOLDOWN = 12000;
  const SAMPLE_MS = 2800;

  const current = () => TIERS[tierIdx];
  const emit = () => { if (onChange) onChange(current(), mode); };

  function resetWindow() { head = 0; count = 0; sampleSince = 0; }

  function setMode(next, { persist = true } = {}) {
    if (!MODES.includes(next)) return;
    mode = next;
    if (persist) { try { localStorage.setItem(KEY, mode); } catch (_) {} }
    const target = mode === 'auto' ? initialAutoTier() : TIER_IDX[mode];
    resetWindow();
    if (target !== tierIdx) { tierIdx = target; lastChange = performance.now(); emit(); }
    else emit();
  }

  function record(now, dt) {
    if (!(dt > 0 && dt < 200)) return; // ignore tab-switch spikes
    buf[head] = dt;
    head = (head + 1) % CAP;
    if (count < CAP) count++;
    sampleSince += dt;
    if (mode !== 'auto' || isBusy() || count < 90 || sampleSince < SAMPLE_MS) return;

    let sum = 0, slow = 0, fast = 0;
    for (let i = 0; i < count; i++) {
      const v = buf[i];
      sum += v;
      if (v > 22) slow++;
      else if (v < 18.2) fast++;
    }
    const avg = sum / count;
    const slowFrac = slow / count;
    const fastFrac = fast / count;
    sampleSince = 0;

    // Gradual step-down with hysteresis (sustained slow frames, never transient stutter)
    if (tierIdx < TIERS.length - 1 && avg > 23.5 && slowFrac > 0.45 && now - lastChange > DOWN_COOLDOWN) {
      tierIdx++;
      lastChange = now;
      resetWindow();
      emit();
      return;
    }
    // Conservative recovery step-up after sustained smooth headroom (prevents oscillation)
    if (tierIdx > 0 && avg < 16.9 && fastFrac > 0.88 && now - lastChange > UP_COOLDOWN) {
      tierIdx--;
      lastChange = now;
      resetWindow();
      emit();
    }
  }

  return {
    get mode() { return mode; },
    get tier() { return current(); },
    get tierIndex() { return tierIdx; },
    get stats() {
      let sum = 0;
      for (let i = 0; i < count; i++) sum += buf[i];
      return { samples: count, avgMs: count ? +(sum / count).toFixed(2) : 0 };
    },
    setMode,
    record,
    resetWindow,
  };
}
