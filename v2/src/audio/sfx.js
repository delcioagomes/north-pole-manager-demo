/**
 * North Pole Manager — 16-Bit SNES Procedural Foley & 4-Era Adaptive Music Engine (WebAudio API)
 * Zero external dependencies. Unlocks cleanly on first user interaction.
 */

let audioCtx = null;
let masterGain = null;
let musicGain = null;
let musicFilter = null;
let muted = false;
let volume = 0.45;
let musicEnabled = true;
let musicPlaying = false;
let musicTimer = null;
let musicStep = 0;
let nextNoteTime = 0;
let currentEraId = 0;
let currentThemeId = 2; // Era 0 (Title) shares Era 2 (Age of Letters) nostalgic waltz
let eraCrossfadeTimer = null;
let autoUnlockBound = false;

const MUSIC_GAIN_LEVEL = 0.22;
const SCHEDULER_INTERVAL_MS = 50;
const SCHEDULE_AHEAD_SEC = 0.18;

/* ============================================================================
 * NOTE FREQUENCY TABLE (Equal Temperament, A4 = 440Hz)
 * ========================================================================== */

const N = {
  G2: 98.00, Ab2: 103.83, A2: 110.00, Bb2: 116.54, B2: 123.47,
  C3: 130.81, Cs3: 138.59, D3: 146.83, Eb3: 155.56, E3: 164.81, F3: 174.61, Fs3: 185.00,
  G3: 196.00, Ab3: 207.65, A3: 220.00, Bb3: 233.08, B3: 246.94,
  C4: 261.63, Cs4: 277.18, D4: 293.66, Eb4: 311.13, E4: 329.63, F4: 349.23, Fs4: 369.99,
  G4: 392.00, Ab4: 415.30, A4: 440.00, Bb4: 466.16, B4: 493.88,
  C5: 523.25, Cs5: 554.37, D5: 587.33, Eb5: 622.25, E5: 659.25, F5: 698.46, Fs5: 739.99,
  G5: 783.99, Ab5: 830.61, A5: 880.00, Bb5: 932.33, B5: 987.77,
  C6: 1046.50, D6: 1174.66,
};

function ensureContext() {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;

  if (!audioCtx) {
    audioCtx = new AudioCtx();
    masterGain = audioCtx.createGain();
    masterGain.gain.value = muted ? 0 : volume;
    masterGain.connect(audioCtx.destination);

    // Warm SNES master lowpass for music so chimes & harpsichord are never piercing
    musicFilter = audioCtx.createBiquadFilter();
    musicFilter.type = 'lowpass';
    musicFilter.frequency.value = getActiveTheme().filterCutoff;
    musicFilter.Q.value = 0.5;
    musicFilter.connect(masterGain);

    musicGain = audioCtx.createGain();
    musicGain.gain.value = musicEnabled && !muted ? MUSIC_GAIN_LEVEL : 0.0001;
    musicGain.connect(musicFilter);
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function unlockAudio() {
  const ctx = ensureContext();
  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  if (musicPlaying && musicEnabled && !muted && !musicTimer) {
    startMusicLoop();
  }
}

if (typeof window !== 'undefined' && !autoUnlockBound) {
  autoUnlockBound = true;
  const onFirstGesture = () => {
    unlockAudio();
    window.removeEventListener('pointerdown', onFirstGesture);
    window.removeEventListener('keydown', onFirstGesture);
    window.removeEventListener('click', onFirstGesture);
  };
  window.addEventListener('pointerdown', onFirstGesture, { passive: true });
  window.addEventListener('keydown', onFirstGesture, { passive: true });
  window.addEventListener('click', onFirstGesture, { passive: true });
}

export function setMuted(isMuted) {
  muted = Boolean(isMuted);
  if (masterGain && audioCtx) {
    masterGain.gain.setValueAtTime(muted ? 0 : volume, audioCtx.currentTime);
  }
  if (musicGain && audioCtx) {
    const target = !muted && musicEnabled && musicPlaying ? MUSIC_GAIN_LEVEL : 0.0001;
    musicGain.gain.setTargetAtTime(target, audioCtx.currentTime, 0.04);
  }
  if (muted) {
    clearMusicLoop();
  } else if (musicPlaying && musicEnabled) {
    ensureContext();
    startMusicLoop();
  }
}

export function isMuted() {
  return muted;
}

export function setVolume(v) {
  volume = Math.max(0, Math.min(1, Number(v) || 0));
  if (masterGain && audioCtx && !muted) {
    masterGain.gain.setValueAtTime(volume, audioCtx.currentTime);
  }
}

export function getVolume() {
  return volume;
}

/* ============================================================================
 * 4-ERA ADAPTIVE 16-BAR (A / B / A' / C) 16-BIT SNES SEQUENCER
 * Each theme runs ~24–31 seconds before repeating, with distinct instrumentation.
 * ========================================================================== */

/**
 * Helper to connect, schedule, and cleanly disconnect a music voice on completion
 * so long play sessions incur zero WebAudio node retention.
 */
function playMusicVoice(ctx, time, freq, duration, opts = {}) {
  if (!freq || !musicGain) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = opts.type || 'sine';
  osc.frequency.setValueAtTime(freq, time);
  if (opts.detune) {
    osc.detune.setValueAtTime(opts.detune, time);
  }

  const attack = opts.attack ?? 0.014;
  const peak = opts.gain ?? 0.1;
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.linearRampToValueAtTime(peak, time + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

  let tailNode = osc;
  let filter = null;
  if (opts.filterFreq) {
    filter = ctx.createBiquadFilter();
    filter.type = opts.filterType || 'lowpass';
    filter.frequency.setValueAtTime(opts.filterFreq, time);
    filter.Q.setValueAtTime(opts.filterQ ?? 0.7, time);
    osc.connect(filter);
    tailNode = filter;
  }

  tailNode.connect(gain);
  gain.connect(musicGain);

  osc.onended = () => {
    try {
      osc.disconnect();
      if (filter) filter.disconnect();
      gain.disconnect();
    } catch (_) {
      // Ignore already-disconnected nodes
    }
  };

  osc.start(time);
  osc.stop(time + duration + 0.03);
}

/* ----------------------------------------------------------------------------
 * THEME 1: ERA 1 — DAWN HEARTH (Warm Pentatonic Hearth-Harp & Wooden Bass)
 * 16 bars × 4 steps = 64 steps @ 0.48s = 30.72s full A/B/A'/C cycle
 * Key: D Major Pentatonic / Ancient Cozy Folk
 * -------------------------------------------------------------------------- */
const THEME_1 = {
  id: 1,
  name: 'Dawn Hearth',
  stepsPerBar: 4,
  stepSec: 0.48,
  filterCutoff: 2600,
  // 16 bar chords (warm open 5ths / triad pads)
  chords: [
    // A (bars 0-3): D - Bm7 - G - A7sus4
    [N.D3, N.A3, N.Fs4], [N.B2, N.Fs3, N.D4], [N.G2, N.D3, N.B3], [N.A2, N.E3, N.D4],
    // B (bars 4-7): G - D/F# - Em7 - A
    [N.G2, N.D3, N.B3], [N.Fs3, N.A3, N.D4], [N.E3, N.B3, N.G4], [N.A2, N.E3, N.Cs4],
    // A' (bars 8-11): D - Bm7 - G - A
    [N.D3, N.A3, N.Fs4], [N.B2, N.Fs3, N.D4], [N.G2, N.D3, N.B3], [N.A2, N.E3, N.Cs4],
    // C (bars 12-15): Bm - Gmaj7 - Em7/A - D (warm hearth cadence)
    [N.B2, N.Fs3, N.D4], [N.G2, N.D3, N.Fs3], [N.A2, N.E3, N.G3], [N.D3, N.A3, N.Fs4],
  ],
  // 64-step harp melody (null = gentle breath)
  melody: [
    // A
    N.Fs4, N.A4,  N.D5,  N.B4,
    N.A4,  N.Fs4, N.E4,  null,
    N.D4,  N.E4,  N.G4,  N.B4,
    N.A4,  N.Fs4, N.E4,  null,
    // B
    N.B4,  N.D5,  N.E5,  N.D5,
    N.A4,  N.Fs4, N.D4,  N.Fs4,
    N.G4,  N.B4,  N.A4,  N.G4,
    N.E4,  N.Fs4, N.A4,  null,
    // A'
    N.Fs4, N.A4,  N.D5,  N.E5,
    N.D5,  N.B4,  N.A4,  null,
    N.G4,  N.B4,  N.D5,  N.B4,
    N.A4,  N.Fs4, N.E4,  null,
    // C (ancient hearth resolution)
    N.D5,  N.B4,  N.A4,  N.Fs4,
    N.G4,  N.A4,  N.B4,  N.D5,
    N.E5,  N.D5,  N.B4,  N.A4,
    N.Fs4, N.D4,  null,  null,
  ],
  // Soft wooden bass pulse on beats 0 & 2 of each bar
  bass: [
    // A
    N.D3, null, N.A2, null,  N.B2, null, N.Fs3, null,
    N.G2, null, N.D3, null,  N.A2, null, N.E3,  null,
    // B
    N.G2, null, N.D3, null,  N.D3, null, N.A2,  null,
    N.E3, null, N.B2, null,  N.A2, null, N.E3,  null,
    // A'
    N.D3, null, N.A2, null,  N.B2, null, N.Fs3, null,
    N.G2, null, N.D3, null,  N.A2, null, N.E3,  null,
    // C
    N.B2, null, N.Fs3, null, N.G2, null, N.D3,  null,
    N.A2, null, N.E3,  null, N.D3, null, N.A2,  null,
  ],
  playStep(ctx, time, step) {
    const bar = Math.floor(step / 4);
    const beat = step % 4;

    // Gentle hearth drone pad on bar downbeat
    if (beat === 0) {
      const chord = this.chords[bar];
      for (const freq of chord) {
        playMusicVoice(ctx, time, freq, 1.85, {
          type: 'triangle',
          attack: 0.12,
          gain: 0.052,
          filterFreq: 1100,
        });
      }
    }

    // Soft wooden bass pulse
    const bassNote = this.bass[step];
    if (bassNote) {
      playMusicVoice(ctx, time, bassNote, 0.58, {
        type: 'triangle',
        attack: 0.02,
        gain: 0.13,
        filterFreq: 480,
      });
    }

    // Plucked hearth-harp melody (warm sine fundamental + soft triangle overtone)
    const note = this.melody[step];
    if (note) {
      playMusicVoice(ctx, time, note, 0.92, {
        type: 'sine',
        attack: 0.01,
        gain: 0.13,
      });
      playMusicVoice(ctx, time, note * 2, 0.34, {
        type: 'triangle',
        attack: 0.008,
        gain: 0.026,
      });
    }
  },
};

/* ----------------------------------------------------------------------------
 * THEME 2: ERA 2 — AGE OF LETTERS & TITLE (Nostalgic Celesta Music-Box Waltz)
 * 16 bars × 6 eighth-note steps (3/4 waltz) = 96 steps @ 0.29s = 27.84s cycle
 * Key: F Major (warm nostalgic A/B/A'/C waltz resolution)
 * -------------------------------------------------------------------------- */
const THEME_2 = {
  id: 2,
  name: 'Age of Letters',
  stepsPerBar: 6,
  stepSec: 0.29,
  filterCutoff: 3200,
  // 16 bar chords: [bassRoot, mid1, mid2] for classic waltz "oom - pah - pah"
  chords: [
    // A (bars 0-3): Fmaj7 - Dm7 - Bbmaj7 - C7
    [N.F3, N.A3, N.C4], [N.D3, N.A3, N.C4], [N.Bb2, N.F3, N.A3], [N.C3, N.G3, N.Bb3],
    // B (bars 4-7): Am7 - Dm7 - Gm7 - C7
    [N.A2, N.E3, N.C4], [N.D3, N.A3, N.F3], [N.G2, N.D3, N.Bb3], [N.C3, N.G3, N.E3],
    // A' (bars 8-11): Fmaj7 - Dm7 - Bbmaj7 - C7
    [N.F3, N.A3, N.C4], [N.D3, N.A3, N.C4], [N.Bb2, N.F3, N.A3], [N.C3, N.G3, N.Bb3],
    // C (bars 12-15): Bbmaj7 - Am7 - Gm7/C7 - Fmaj7 (tender resolution)
    [N.Bb2, N.F3, N.D4], [N.A2, N.E3, N.C4], [N.C3, N.G3, N.Bb3], [N.F3, N.A3, N.C4],
  ],
  // 96-step waltz celesta melody (6 eighth-note slots per bar)
  melody: [
    // A (bars 0-3)
    N.C5, null, N.E5, N.F5, N.A5, null,
    N.F5, null, N.E5, N.D5, N.C5, null,
    N.Bb4, null, N.D5, N.F5, N.E5, null,
    N.D5, null, N.C5, null, N.G4, null,
    // B (bars 4-7)
    N.E5, null, N.G5, N.A5, N.G5, N.E5,
    N.F5, null, N.D5, N.A4, N.D5, null,
    N.D5, null, N.F5, N.G5, N.F5, N.D5,
    N.E5, null, N.C5, null, N.Bb4, null,
    // A' (bars 8-11)
    N.C5, null, N.E5, N.F5, N.A5, N.G5,
    N.F5, null, N.E5, N.D5, N.C5, null,
    N.Bb4, null, N.D5, N.F5, N.A5, null,
    N.G5, null, N.E5, null, N.C5, null,
    // C (bars 12-15)
    N.F5, null, N.D5, N.Bb4, N.D5, N.F5,
    N.E5, null, N.C5, N.A4, N.C5, null,
    N.D5, N.C5, N.Bb4, N.A4, N.G4, null,
    N.F4, null, N.A4, N.C5, N.F5, null,
  ],
  playStep(ctx, time, step) {
    const bar = Math.floor(step / 6);
    const slot = step % 6;
    const [bassRoot, mid1, mid2] = this.chords[bar];

    // Waltz "oom" on beat 1 (slot 0)
    if (slot === 0) {
      playMusicVoice(ctx, time, bassRoot, 0.56, {
        type: 'triangle',
        attack: 0.018,
        gain: 0.11,
        filterFreq: 700,
      });
    }
    // Waltz "pah - pah" on beats 2 & 3 (slots 2 & 4)
    if (slot === 2 || slot === 4) {
      const pGain = slot === 2 ? 0.055 : 0.044;
      playMusicVoice(ctx, time, mid1, 0.38, { type: 'triangle', attack: 0.016, gain: pGain });
      playMusicVoice(ctx, time, mid2, 0.38, { type: 'triangle', attack: 0.016, gain: pGain });
    }

    // Celesta music-box lead with gentle octave bell shimmer
    const note = this.melody[step];
    if (note) {
      playMusicVoice(ctx, time, note, 0.64, {
        type: 'sine',
        attack: 0.01,
        gain: 0.135,
      });
      playMusicVoice(ctx, time, note * 2, 0.28, {
        type: 'triangle',
        attack: 0.008,
        gain: 0.028,
      });
    }
  },
};

/* ----------------------------------------------------------------------------
 * THEME 3: ERA 3 — WORLD & GUILDS (Upbeat Victorian Harpsichord & Bells)
 * 16 bars × 4 steps = 64 steps @ 0.38s = 24.32s full A/B/A'/C cycle
 * Key: G Major (festive Baroque guild cadence & sparkling bell accents)
 * -------------------------------------------------------------------------- */
const THEME_3 = {
  id: 3,
  name: 'World & Guilds',
  stepsPerBar: 4,
  stepSec: 0.38,
  filterCutoff: 3600,
  chords: [
    // A (bars 0-3): G - D/F# - Em - D
    [N.G3, N.B3, N.D4], [N.Fs3, N.A3, N.D4], [N.E3, N.G3, N.B3], [N.D3, N.A3, N.Fs3],
    // B (bars 4-7): C - G/B - Am7 - D7
    [N.C3, N.G3, N.E4], [N.B2, N.G3, N.D4], [N.A2, N.E3, N.C4], [N.D3, N.A3, N.C4],
    // A' (bars 8-11): G - D/F# - Em - Bm
    [N.G3, N.B3, N.D4], [N.Fs3, N.A3, N.D4], [N.E3, N.G3, N.B3], [N.B2, N.Fs3, N.D4],
    // C (bars 12-15): C - Am7 - D7 - G (festive carol cadence)
    [N.C3, N.G3, N.E4], [N.A2, N.E3, N.C4], [N.D3, N.Fs3, N.C4], [N.G3, N.B3, N.D4],
  ],
  // 64-step brisk Victorian harpsichord lead
  melody: [
    // A
    N.D5, N.B4, N.G4, N.B4,
    N.A4, N.Fs4, N.D4, N.A4,
    N.B4, N.G4, N.E4, N.B4,
    N.A4, N.B4, N.A4, null,
    // B
    N.E5, N.C5, N.G4, N.E5,
    N.D5, N.B4, N.G4, N.D5,
    N.C5, N.A4, N.E4, N.C5,
    N.A4, N.Fs4, N.D4, null,
    // A'
    N.G5, N.Fs5, N.D5, N.B4,
    N.A4, N.D5, N.Fs5, N.D5,
    N.E5, N.B4, N.G4, N.E5,
    N.D5, N.B4, N.Fs4, null,
    // C
    N.E5, N.G5, N.E5, N.C5,
    N.C5, N.E5, N.C5, N.A4,
    N.D5, N.C5, N.B4, N.A4,
    N.G4, N.B4, N.G5, null,
  ],
  // Twinkling bell accents on phrase peaks & cadences
  bells: [
    null, null, null, null,  null, null, null, null,
    null, null, null, null,  N.A5, null, null, null,
    N.G5, null, null, null,  N.D5, null, null, null,
    N.C5, null, null, null,  N.A5, null, N.Fs5, null,
    N.G5, null, null, null,  null, null, N.Fs5, null,
    N.E5, null, null, null,  N.D5, null, null, null,
    N.G5, null, null, null,  N.E5, null, null, null,
    N.Fs5, null, N.A5, null, N.G5, null, N.B5, null,
  ],
  // Walking baroque bassline
  bass: [
    N.G2, null, N.B2, null,  N.Fs3, null, N.D3, null,
    N.E3, null, N.G3, null,  N.D3,  null, N.A2, null,
    N.C3, null, N.E3, null,  N.B2,  null, N.G2, null,
    N.A2, null, N.C3, null,  N.D3,  null, N.Fs3, null,
    N.G2, null, N.B2, null,  N.Fs3, null, N.D3, null,
    N.E3, null, N.G3, null,  N.B2,  null, N.Fs3, null,
    N.C3, null, N.G2, null,  N.A2,  null, N.E3, null,
    N.D3, null, N.Fs3, null, N.G2,  null, N.D3, null,
  ],
  playStep(ctx, time, step) {
    const bar = Math.floor(step / 4);
    const beat = step % 4;
    const chord = this.chords[bar];

    // Rolled harpsichord chord pluck on beat 0, light staccato on beat 2
    if (beat === 0) {
      chord.forEach((freq, idx) => {
        playMusicVoice(ctx, time + idx * 0.018, freq, 0.42, {
          type: 'sawtooth',
          attack: 0.005,
          gain: 0.028,
          filterFreq: 1700,
        });
      });
    } else if (beat === 2) {
      playMusicVoice(ctx, time, chord[1], 0.24, {
        type: 'triangle',
        attack: 0.006,
        gain: 0.045,
      });
    }

    // Baroque walking bass
    const bassNote = this.bass[step];
    if (bassNote) {
      playMusicVoice(ctx, time, bassNote, 0.36, {
        type: 'triangle',
        attack: 0.012,
        gain: 0.115,
        filterFreq: 680,
      });
    }

    // Harpsichord lead (filtered sawtooth + crisp triangle body)
    const note = this.melody[step];
    if (note) {
      playMusicVoice(ctx, time, note, 0.35, {
        type: 'sawtooth',
        attack: 0.005,
        gain: 0.045,
        filterFreq: 2100,
      });
      playMusicVoice(ctx, time, note, 0.32, {
        type: 'triangle',
        attack: 0.006,
        gain: 0.075,
      });
    }

    // Twinkling Victorian bell cadence accent
    const bell = this.bells[step];
    if (bell) {
      playMusicVoice(ctx, time, bell, 0.55, {
        type: 'sine',
        attack: 0.006,
        gain: 0.068,
      });
      playMusicVoice(ctx, time, bell * 2, 0.22, {
        type: 'sine',
        attack: 0.005,
        gain: 0.018,
      });
    }
  },
};

/* ----------------------------------------------------------------------------
 * THEME 4: ERA 4 — MALLS & FUTURE (Shimmering SNES Starlight Synth-Chime)
 * 16 bars × 4 steps = 64 steps @ 0.42s = 26.88s full A/B/A'/C cycle
 * Key: Eb Major / C Minor (lush 16-bit JRPG starlight motif + bass counter-melody)
 * -------------------------------------------------------------------------- */
const THEME_4 = {
  id: 4,
  name: 'Malls & Future',
  stepsPerBar: 4,
  stepSec: 0.42,
  filterCutoff: 4000,
  chords: [
    // A (bars 0-3): Ebmaj7 - Cm9 - Abmaj7 - Bb6
    [N.Eb3, N.G3, N.D4], [N.C3, N.G3, N.D4], [N.Ab2, N.Eb3, N.C4], [N.Bb2, N.F3, N.D4],
    // B (bars 4-7): Gm7 - Cm7 - Fm9 - Bb7sus4
    [N.G2, N.D3, N.Bb3], [N.C3, N.G3, N.Eb4], [N.F3, N.C4, N.G4], [N.Bb2, N.F3, N.Eb4],
    // A' (bars 8-11): Ebmaj7 - Cm9 - Abmaj7 - Bb6
    [N.Eb3, N.G3, N.D4], [N.C3, N.G3, N.D4], [N.Ab2, N.Eb3, N.C4], [N.Bb2, N.F3, N.D4],
    // C (bars 12-15): Abmaj7 - Gm7 - Fm7/Bb - Ebmaj7 (starlight resolution)
    [N.Ab2, N.Eb3, N.G3], [N.G2, N.D3, N.Bb3], [N.Bb2, N.F3, N.Ab3], [N.Eb3, N.G3, N.Bb3],
  ],
  // 64-step shimmering starlight synth-chime lead
  melody: [
    // A
    N.Bb4, N.Eb5, N.G5,  N.F5,
    N.Eb5, N.D5,  N.C5,  null,
    N.Ab4, N.C5,  N.Eb5, N.G5,
    N.F5,  N.D5,  N.Bb4, null,
    // B
    N.D5,  N.F5,  N.Bb5, N.G5,
    N.Eb5, N.G5,  N.C6,  N.Bb5,
    N.Ab5, N.G5,  N.F5,  N.Eb5,
    N.F5,  N.Eb5, N.D5,  null,
    // A'
    N.Bb4, N.Eb5, N.G5,  N.Bb5,
    N.G5,  N.F5,  N.Eb5, null,
    N.C5,  N.Eb5, N.Ab5, N.G5,
    N.F5,  N.D5,  N.Bb4, null,
    // C
    N.G5,  N.Eb5, N.C5,  N.Eb5,
    N.F5,  N.D5,  N.Bb4, N.D5,
    N.Eb5, N.D5,  N.C5,  N.Bb4,
    N.G4,  N.Bb4, N.Eb5, null,
  ],
  // Warm active bass counter-melody (moves on off-beats to weave around the chime)
  bassCounter: [
    // A
    N.Eb3, null, N.Bb2, N.D3,
    N.C3,  null, N.G2,  N.Bb2,
    N.Ab2, null, N.Eb3, N.G3,
    N.Bb2, null, N.F3,  N.D3,
    // B
    N.G2,  null, N.D3,  N.F3,
    N.C3,  null, N.G3,  N.Eb3,
    N.F3,  null, N.C3,  N.Eb3,
    N.Bb2, N.C3, N.D3,  null,
    // A'
    N.Eb3, null, N.Bb2, N.D3,
    N.C3,  null, N.G2,  N.Bb2,
    N.Ab2, null, N.Eb3, N.C3,
    N.Bb2, null, N.F3,  N.D3,
    // C
    N.Ab2, null, N.Eb3, N.G3,
    N.G2,  null, N.D3,  N.F3,
    N.Bb2, null, N.F3,  N.Ab2,
    N.Eb3, null, N.Bb2, null,
  ],
  playStep(ctx, time, step) {
    const bar = Math.floor(step / 4);
    const beat = step % 4;

    // Airy lush SNES synth-pad on bar downbeat
    if (beat === 0) {
      const chord = this.chords[bar];
      for (const freq of chord) {
        playMusicVoice(ctx, time, freq, 1.65, {
          type: 'triangle',
          attack: 0.14,
          gain: 0.048,
          filterFreq: 1400,
        });
      }
    }

    // Warm melodic bass counter-melody
    const bassNote = this.bassCounter[step];
    if (bassNote) {
      playMusicVoice(ctx, time, bassNote, 0.44, {
        type: 'triangle',
        attack: 0.015,
        gain: 0.125,
        filterFreq: 620,
      });
    }

    // Shimmering detuned dual-oscillator starlight synth-chime
    const note = this.melody[step];
    if (note) {
      playMusicVoice(ctx, time, note, 0.72, {
        type: 'sine',
        attack: 0.012,
        gain: 0.105,
        detune: -5,
      });
      playMusicVoice(ctx, time, note, 0.72, {
        type: 'triangle',
        attack: 0.015,
        gain: 0.055,
        detune: 6,
      });
      // Soft crystalline starlight harmonic
      playMusicVoice(ctx, time, note * 2, 0.30, {
        type: 'sine',
        attack: 0.008,
        gain: 0.022,
      });
    }
  },
};

const THEMES = {
  1: THEME_1,
  2: THEME_2,
  3: THEME_3,
  4: THEME_4,
};

function resolveThemeId(eraId) {
  const n = Number(eraId);
  if (n === 1) return 1;
  if (n === 3) return 3;
  if (n === 4) return 4;
  // Era 0 (Title/Menu) and Era 2 (Age of Letters) use Theme 2
  return 2;
}

function getActiveTheme() {
  return THEMES[currentThemeId] || THEME_2;
}

function runSchedulerTick() {
  if (!musicPlaying || !musicEnabled || muted) return;
  if (!audioCtx || !musicGain || audioCtx.state !== 'running') return;

  const theme = getActiveTheme();
  const totalSteps = theme.melody.length;

  // Guard against background-tab suspension burst
  if (nextNoteTime < audioCtx.currentTime - 0.35) {
    nextNoteTime = audioCtx.currentTime + 0.04;
  }

  while (nextNoteTime < audioCtx.currentTime + SCHEDULE_AHEAD_SEC) {
    const step = musicStep % totalSteps;
    theme.playStep(audioCtx, nextNoteTime, step);
    musicStep = (step + 1) % totalSteps;
    nextNoteTime += theme.stepSec;
  }
}

function startMusicLoop() {
  if (musicTimer || typeof window === 'undefined') return;
  const ctx = ensureContext();
  if (ctx) {
    nextNoteTime = ctx.currentTime + 0.04;
    if (musicFilter) {
      musicFilter.frequency.setTargetAtTime(getActiveTheme().filterCutoff, ctx.currentTime, 0.12);
    }
  }
  runSchedulerTick();
  musicTimer = window.setInterval(runSchedulerTick, SCHEDULER_INTERVAL_MS);
}

function clearMusicLoop() {
  if (musicTimer && typeof window !== 'undefined') {
    window.clearInterval(musicTimer);
    musicTimer = null;
  }
  if (eraCrossfadeTimer && typeof window !== 'undefined') {
    window.clearTimeout(eraCrossfadeTimer);
    eraCrossfadeTimer = null;
  }
}

/**
 * Switch the active music theme based on game era:
 *   0 = Title / Menu (shares Era 2 nostalgic music-box waltz)
 *   1 = Dawn Hearth
 *   2 = Age of Letters
 *   3 = World & Guilds
 *   4 = Malls & Future
 */
export function setMusicEra(eraId) {
  currentEraId = Number(eraId) || 0;
  const nextThemeId = resolveThemeId(currentEraId);
  if (nextThemeId === currentThemeId) return;

  if (eraCrossfadeTimer && typeof window !== 'undefined') {
    window.clearTimeout(eraCrossfadeTimer);
    eraCrossfadeTimer = null;
  }

  const shouldFade = musicPlaying && musicEnabled && !muted && audioCtx && musicGain && audioCtx.state === 'running';
  if (!shouldFade) {
    currentThemeId = nextThemeId;
    musicStep = 0;
    if (musicFilter && audioCtx) {
      musicFilter.frequency.setTargetAtTime(getActiveTheme().filterCutoff, audioCtx.currentTime, 0.12);
    }
    return;
  }

  // Smooth cozy crossfade between eras
  musicGain.gain.setTargetAtTime(0.0001, audioCtx.currentTime, 0.06);
  eraCrossfadeTimer = window.setTimeout(() => {
    eraCrossfadeTimer = null;
    currentThemeId = nextThemeId;
    musicStep = 0;
    if (audioCtx) {
      nextNoteTime = audioCtx.currentTime + 0.04;
      if (musicFilter) {
        musicFilter.frequency.setTargetAtTime(getActiveTheme().filterCutoff, audioCtx.currentTime, 0.12);
      }
      if (musicGain && musicPlaying && musicEnabled && !muted) {
        musicGain.gain.setTargetAtTime(MUSIC_GAIN_LEVEL, audioCtx.currentTime, 0.14);
      }
    }
  }, 180);
}

export function startMusic() {
  musicPlaying = true;
  const ctx = ensureContext();
  if (musicGain && ctx) {
    const target = !muted && musicEnabled ? MUSIC_GAIN_LEVEL : 0.0001;
    musicGain.gain.setTargetAtTime(target, ctx.currentTime, 0.06);
  }
  if (musicEnabled && !muted) {
    startMusicLoop();
  }
}

export function stopMusic() {
  musicPlaying = false;
  clearMusicLoop();
  if (musicGain && audioCtx) {
    musicGain.gain.setTargetAtTime(0.0001, audioCtx.currentTime, 0.05);
  }
}

export function setMusicEnabled(enabled) {
  musicEnabled = Boolean(enabled);
  if (musicGain && audioCtx) {
    const target = musicEnabled && !muted && musicPlaying ? MUSIC_GAIN_LEVEL : 0.0001;
    musicGain.gain.setTargetAtTime(target, audioCtx.currentTime, 0.05);
  }
  if (!musicEnabled) {
    clearMusicLoop();
  } else if (musicPlaying && !muted) {
    ensureContext();
    startMusicLoop();
  }
}

export function isMusicEnabled() {
  return musicEnabled;
}

/* ============================================================================
 * INTERNAL SYNTH HELPERS (FOLEY)
 * ========================================================================== */

function playTone(freq, duration, opts = {}) {
  if (muted) return;
  const ctx = ensureContext();
  if (!ctx || !masterGain) return;

  const now = ctx.currentTime + (opts.delay || 0);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = opts.type || 'square';
  osc.frequency.setValueAtTime(freq, now);
  if (opts.detune) {
    osc.detune.setValueAtTime(opts.detune, now);
  }
  if (opts.endFreq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.endFreq), now + duration);
  }

  const peak = opts.gain ?? 0.25;
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(peak, now + (opts.attack || 0.008));
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  let tailNode = osc;
  let filter = null;
  if (opts.filterFreq) {
    filter = ctx.createBiquadFilter();
    filter.type = opts.filterType || 'lowpass';
    filter.frequency.setValueAtTime(opts.filterFreq, now);
    filter.Q.setValueAtTime(opts.filterQ ?? 0.7, now);
    osc.connect(filter);
    tailNode = filter;
  }

  tailNode.connect(gain);
  gain.connect(masterGain);

  osc.onended = () => {
    try {
      osc.disconnect();
      if (filter) filter.disconnect();
      gain.disconnect();
    } catch (_) {}
  };

  osc.start(now);
  osc.stop(now + duration + 0.02);
}

function playNoise(duration, opts = {}) {
  if (muted) return;
  const ctx = ensureContext();
  if (!ctx || !masterGain) return;

  const now = ctx.currentTime + (opts.delay || 0);
  const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * duration));
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let k = 0; k < bufferSize; k++) {
    data[k] = Math.random() * 2 - 1;
  }

  const src = ctx.createBufferSource();
  src.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = opts.filterType || 'bandpass';
  filter.frequency.setValueAtTime(opts.freq || 1200, now);
  if (opts.endFreq) {
    filter.frequency.exponentialRampToValueAtTime(Math.max(20, opts.endFreq), now + duration);
  }
  filter.Q.setValueAtTime(opts.q || 1.2, now);

  const gain = ctx.createGain();
  const peak = opts.gain ?? 0.22;
  if (opts.attack) {
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + Math.min(opts.attack, duration * 0.85));
  } else {
    gain.gain.setValueAtTime(peak, now);
  }
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(masterGain);

  src.onended = () => {
    try {
      src.disconnect();
      filter.disconnect();
      gain.disconnect();
    } catch (_) {}
  };

  src.start(now);
  src.stop(now + duration + 0.02);
}

/* ============================================================================
 * EXPORTED 16-BIT SNES FOLEY EFFECTS
 * ========================================================================== */

/** Crisp wooden SNES menu click. */
export function playClick() {
  playTone(620, 0.045, { type: 'triangle', endFreq: 420, gain: 0.24 });
  playTone(980, 0.025, { type: 'square', gain: 0.08 });
}

/** Heavy Papers, Please physical wax-seal desk stamp (`NICE` chime vs `COAL` thud). */
export function playStamp(isNice = true) {
  // Desk slam thump
  playTone(135, 0.11, { type: 'triangle', endFreq: 48, gain: 0.42 });
  playNoise(0.075, { filterType: 'lowpass', freq: 520, gain: 0.28 });

  if (isNice) {
    // Warm golden major double-chime
    playTone(587.33, 0.11, { type: 'square', delay: 0.055, gain: 0.14 });
    playTone(880.0, 0.18, { type: 'triangle', delay: 0.11, gain: 0.22 });
  } else {
    // Stony coal clunk
    playTone(196.0, 0.13, { type: 'sawtooth', endFreq: 130, delay: 0.055, gain: 0.15 });
  }
}

/** Cozy crackling hearth fire pop. */
export function playHearthPop() {
  playNoise(0.045, { filterType: 'bandpass', freq: 1850, q: 2.2, gain: 0.22 });
  playTone(220, 0.07, { type: 'triangle', endFreq: 95, gain: 0.18 });
  playNoise(0.035, { filterType: 'highpass', freq: 2600, delay: 0.04, gain: 0.12 });
}

/** Sparkling 16-bit jingle bell shimmer. */
export function playSleighBell() {
  const freqs = [2093, 2637, 3136, 3520];
  freqs.forEach((f, idx) => {
    playTone(f, 0.16, {
      type: idx % 2 === 0 ? 'triangle' : 'square',
      delay: idx * 0.018,
      gain: idx % 2 === 0 ? 0.13 : 0.06,
    });
  });
  playNoise(0.08, { filterType: 'highpass', freq: 4800, gain: 0.09 });
}

const DELIVERY_PENTATONIC = [N.C5, N.D5, N.E5, N.G5, N.A5, N.C6];

/**
 * Delivery outcome chime:
 * - Numeric `streak` (default 0): climbs warm pentatonic SNES chime scale (C5→D5→E5→G5→A5→C6)
 *   for streaks `0..5+`, softened through a cozy lowpass filter.
 * - Backwards-compatible boolean callers: `false` plays the wistful miss sigh;
 *   `true` plays the classic cheerful rising C-major triad with warm lowpass polish.
 */
export function playDeliveryChime(streak = 0) {
  if (streak === false) {
    playTone(N.G4, 0.16, { type: 'triangle', delay: 0.0, gain: 0.2, filterFreq: 1600 });
    playTone(N.E4, 0.24, { type: 'triangle', endFreq: N.D4, delay: 0.13, gain: 0.18, filterFreq: 1400 });
    return;
  }

  if (streak === true) {
    playTone(N.C5, 0.12, { type: 'triangle', delay: 0.0, gain: 0.22, filterFreq: 2400 });
    playTone(N.E5, 0.12, { type: 'triangle', delay: 0.075, gain: 0.22, filterFreq: 2600 });
    playTone(N.G5, 0.18, { type: 'sine', delay: 0.15, gain: 0.18, filterFreq: 2900 });
    playTone(N.C6, 0.26, { type: 'triangle', delay: 0.22, gain: 0.2, filterFreq: 3100 });
    return;
  }

  const parsed = Number(streak);
  const idx = Math.max(
    0,
    Math.min(DELIVERY_PENTATONIC.length - 1, Math.floor(Number.isFinite(parsed) ? parsed : 0))
  );
  const root = DELIVERY_PENTATONIC[idx];
  const cutoff = 2200 + idx * 240; // 2200 Hz → 3400 Hz warm lowpass ceiling
  const mainDelay = idx > 0 ? 0.045 : 0.0;

  // Brief ascending pentatonic grace note from the previous combo step
  if (idx > 0) {
    const prev = DELIVERY_PENTATONIC[idx - 1];
    playTone(prev, 0.1, {
      type: 'triangle',
      delay: 0.0,
      gain: 0.11,
      filterFreq: Math.max(1800, cutoff - 350),
    });
  }

  // Warm bell fundamental + soft wooden/celesta body
  playTone(root, 0.26 + idx * 0.025, {
    type: 'sine',
    delay: mainDelay,
    attack: 0.008,
    gain: 0.23,
    filterFreq: cutoff,
  });
  playTone(root, 0.14, {
    type: 'triangle',
    delay: mainDelay,
    attack: 0.006,
    gain: 0.13,
    filterFreq: cutoff * 0.85,
  });

  // Gentle octave bell shimmer
  playTone(root * 2, 0.18, {
    type: 'sine',
    delay: mainDelay + 0.014,
    attack: 0.006,
    gain: 0.055,
    filterFreq: Math.min(3600, cutoff + 400),
  });

  // Subtle celebratory sparkle tail at max combo (5+ → C6)
  if (idx >= DELIVERY_PENTATONIC.length - 1) {
    playTone(N.E5 * 2, 0.24, {
      type: 'sine',
      delay: mainDelay + 0.065,
      attack: 0.01,
      gain: 0.06,
      filterFreq: 3500,
    });
    playTone(N.G5 * 2, 0.28, {
      type: 'triangle',
      delay: mainDelay + 0.11,
      attack: 0.01,
      gain: 0.04,
      filterFreq: 3600,
    });
  }
}

/** Joyful two-chord SNES sleigh/church bell flourish for Year 3 Wedding & Generational Handoff. */
export function playWeddingBells() {
  const chord1 = [N.G4, N.B4, N.D5, N.G5];
  const chord2 = [N.C5, N.E5, N.G5, N.C6];

  // First warm rolled church-bell peal (G major)
  chord1.forEach((freq, i) => {
    const t = i * 0.028;
    playTone(freq, 0.44, {
      type: 'sine',
      delay: t,
      attack: 0.008,
      gain: 0.12,
      filterFreq: 2800,
    });
    playTone(freq, 0.34, {
      type: 'triangle',
      delay: t,
      attack: 0.006,
      gain: 0.055,
      detune: i % 2 === 0 ? -4 : 4,
      filterFreq: 2400,
    });
  });

  // Second resonant resolving peal (C major) with gentle detuned bell overtones
  chord2.forEach((freq, i) => {
    const t = 0.28 + i * 0.032;
    playTone(freq, 0.72, {
      type: 'sine',
      delay: t,
      attack: 0.008,
      gain: 0.14,
      filterFreq: 3200,
    });
    playTone(freq * 2, 0.32, {
      type: 'sine',
      delay: t + 0.01,
      attack: 0.006,
      gain: 0.035,
      detune: 5,
      filterFreq: 3400,
    });
  });

  // Airy sleigh-bell shimmer framing the resolving chord
  playNoise(0.14, { filterType: 'bandpass', freq: 4400, q: 1.8, delay: 0.29, gain: 0.065 });
  playTone(2093, 0.26, { type: 'triangle', delay: 0.31, gain: 0.06, filterFreq: 3200 });
}

/** Subtle, non-piercing brass/synth double-blip warning when Era 4 mall searchlights spot the sleigh. */
export function playSpottedAlarm() {
  // Subtle relay tick when beam locks on
  playNoise(0.035, { filterType: 'bandpass', freq: 920, q: 1.6, gain: 0.06 });

  // Blip 1: warm lowpass brassy D4 pulse
  playTone(N.D4, 0.11, {
    type: 'sawtooth',
    endFreq: N.Cs4,
    delay: 0.0,
    attack: 0.008,
    gain: 0.095,
    filterFreq: 1050,
    filterQ: 0.9,
  });
  playTone(N.D4 * 0.5, 0.12, {
    type: 'triangle',
    delay: 0.0,
    attack: 0.01,
    gain: 0.13,
    filterFreq: 680,
  });

  // Blip 2: gentle minor-third warning repeat (F4)
  playTone(N.F4, 0.15, {
    type: 'sawtooth',
    endFreq: N.E4,
    delay: 0.135,
    attack: 0.008,
    gain: 0.105,
    filterFreq: 1200,
    filterQ: 0.9,
  });
  playTone(N.F4 * 0.5, 0.16, {
    type: 'triangle',
    delay: 0.135,
    attack: 0.01,
    gain: 0.14,
    filterFreq: 740,
  });
}

/** Crisp anvil/spark chime scaled by forge tier: 'gold' | 'silver' | 'bronze' | 'miss'. */
export function playForgeStrike(tier = 'silver') {
  const key = String(tier || 'silver').toLowerCase();

  if (key === 'miss') {
    // Dull muffled iron/wood clunk — no sparkle ring
    playTone(105, 0.11, { type: 'triangle', endFreq: 48, gain: 0.28, filterFreq: 420 });
    playNoise(0.065, { filterType: 'lowpass', freq: 520, gain: 0.18 });
    playTone(185, 0.12, {
      type: 'sawtooth',
      endFreq: 130,
      delay: 0.012,
      gain: 0.085,
      filterFreq: 760,
    });
    return;
  }

  if (key === 'gold') {
    // Heroic luminous anvil ring + spark shimmer
    playTone(150, 0.11, { type: 'triangle', endFreq: 70, gain: 0.3, filterFreq: 700 });
    playNoise(0.055, { filterType: 'bandpass', freq: 2600, q: 1.5, gain: 0.16 });
    playTone(N.E5, 0.42, { type: 'sine', delay: 0.008, gain: 0.2, filterFreq: 3400 });
    playTone(N.B5, 0.36, { type: 'triangle', delay: 0.015, gain: 0.14, detune: 3, filterFreq: 3600 });
    playTone(N.E5 * 2, 0.28, { type: 'sine', delay: 0.032, gain: 0.08, detune: -4, filterFreq: 3600 });
    playNoise(0.09, { filterType: 'highpass', freq: 3800, delay: 0.04, gain: 0.065 });
    return;
  }

  if (key === 'bronze') {
    // Warm lower forge clink
    playTone(120, 0.1, { type: 'triangle', endFreq: 58, gain: 0.24, filterFreq: 540 });
    playNoise(0.05, { filterType: 'bandpass', freq: 1500, q: 1.3, gain: 0.14 });
    playTone(N.A4, 0.22, { type: 'sine', delay: 0.008, gain: 0.18, filterFreq: 2200 });
    playTone(N.E5, 0.18, { type: 'triangle', delay: 0.018, gain: 0.09, filterFreq: 2100 });
    return;
  }

  // Default: 'silver' — clean crisp harmonic anvil strike
  playTone(135, 0.1, { type: 'triangle', endFreq: 65, gain: 0.26, filterFreq: 620 });
  playNoise(0.05, { filterType: 'bandpass', freq: 2100, q: 1.4, gain: 0.15 });
  playTone(N.C5, 0.3, { type: 'sine', delay: 0.008, gain: 0.19, filterFreq: 3000 });
  playTone(N.G5, 0.24, { type: 'triangle', delay: 0.016, gain: 0.11, detune: 3, filterFreq: 2900 });
}

/** Warm wood-mallet thunk + bright wooden chime for building an HQ room. */
export function playRoomBuild() {
  // Soft mallet wood thunk
  playTone(175, 0.095, {
    type: 'triangle',
    endFreq: 72,
    attack: 0.005,
    gain: 0.3,
    filterFreq: 680,
  });
  playNoise(0.055, {
    filterType: 'bandpass',
    freq: 920,
    endFreq: 420,
    q: 1.6,
    attack: 0.004,
    gain: 0.16,
  });
  // Bright hollow wooden chime settle (G4 → D5)
  playTone(N.G4, 0.16, {
    type: 'triangle',
    delay: 0.06,
    attack: 0.006,
    gain: 0.2,
    filterFreq: 2100,
  });
  playTone(N.D5, 0.22, {
    type: 'sine',
    delay: 0.11,
    attack: 0.007,
    gain: 0.18,
    filterFreq: 2600,
  });
  playTone(N.D5 * 2, 0.12, {
    type: 'sine',
    delay: 0.118,
    attack: 0.006,
    gain: 0.04,
    filterFreq: 3000,
  });
}

/** Ascending crisp two-note chisel/sparkle triad for upgrading an HQ room. */
export function playRoomUpgrade() {
  // Crisp chisel tap
  playNoise(0.04, {
    filterType: 'bandpass',
    freq: 2800,
    q: 1.8,
    attack: 0.003,
    gain: 0.13,
  });
  playTone(N.A4, 0.12, {
    type: 'triangle',
    attack: 0.005,
    gain: 0.18,
    filterFreq: 2400,
  });
  // Ascending sparkle triad (C#5 → E5 → A5)
  playTone(N.Cs5, 0.16, {
    type: 'sine',
    delay: 0.065,
    attack: 0.006,
    gain: 0.19,
    filterFreq: 2800,
  });
  playTone(N.E5, 0.19, {
    type: 'triangle',
    delay: 0.125,
    attack: 0.006,
    gain: 0.16,
    filterFreq: 3000,
  });
  playTone(N.A5, 0.28, {
    type: 'sine',
    delay: 0.185,
    attack: 0.008,
    gain: 0.19,
    filterFreq: 3300,
  });
  playTone(N.A5 * 2, 0.16, {
    type: 'sine',
    delay: 0.195,
    attack: 0.006,
    gain: 0.04,
    filterFreq: 3500,
  });
}

/** Gentle brass bell "ding!" for upgrading the central shaft to a Permafrost Elevator. */
export function playElevatorDing() {
  // Soft clapper strike
  playNoise(0.025, {
    filterType: 'highpass',
    freq: 3600,
    attack: 0.002,
    gain: 0.08,
  });
  // Classic warm brass service bell fundamental + bell partials (E5 + B5 shimmer)
  playTone(N.E5, 0.52, {
    type: 'sine',
    attack: 0.005,
    gain: 0.2,
    filterFreq: 3100,
  });
  playTone(N.E5, 0.34, {
    type: 'triangle',
    attack: 0.004,
    gain: 0.09,
    detune: 3,
    filterFreq: 2600,
  });
  playTone(N.E5 * 2, 0.26, {
    type: 'sine',
    delay: 0.006,
    attack: 0.004,
    gain: 0.055,
    detune: -4,
    filterFreq: 3500,
  });
  playTone(N.B5, 0.19, {
    type: 'sine',
    delay: 0.01,
    attack: 0.005,
    gain: 0.035,
    filterFreq: 3400,
  });
}

/** Celebratory 16-bit SNES era-advancement fanfare with distinct Era 1–4 voicings. */
export function playEraFanfare(era) {
  const eraNum = Math.max(1, Math.min(4, Math.floor(Number(era) || 2)));

  if (eraNum === 1) {
    // Era 1 — Dawn Hearth: warm primitive fifths (D3 / A3 / D4 / A4)
    const notes = [
      { f: N.D3, d: 0.48, t: 0.0, g: 0.18 },
      { f: N.A3, d: 0.44, t: 0.08, g: 0.16 },
      { f: N.D4, d: 0.46, t: 0.18, g: 0.18 },
      { f: N.A4, d: 0.56, t: 0.3, g: 0.16 },
    ];
    for (const n of notes) {
      playTone(n.f, n.d, { type: 'triangle', delay: n.t, attack: 0.024, gain: n.g, filterFreq: 1800 });
    }
    playTone(N.D5, 0.42, { type: 'sine', delay: 0.36, attack: 0.02, gain: 0.11, filterFreq: 2200 });
    return;
  }

  if (eraNum === 2) {
    // Era 2 — Age of Letters: festive hearth triad (F major celesta/music-box)
    const notes = [
      { f: N.F4, d: 0.18, t: 0.0 },
      { f: N.A4, d: 0.18, t: 0.095 },
      { f: N.C5, d: 0.22, t: 0.19 },
      { f: N.F5, d: 0.48, t: 0.29 },
    ];
    for (const n of notes) {
      playTone(n.f, n.d, { type: 'sine', delay: n.t, attack: 0.01, gain: 0.19, filterFreq: 2800 });
      playTone(n.f * 0.5, n.d + 0.06, { type: 'triangle', delay: n.t, attack: 0.014, gain: 0.12, filterFreq: 1800 });
    }
    // Warm held F triad cushion
    [N.F4, N.A4, N.C5].forEach((f, idx) => {
      playTone(f, 0.46, { type: 'triangle', delay: 0.29 + idx * 0.015, attack: 0.02, gain: 0.06, filterFreq: 2200 });
    });
    playTone(N.F5 * 2, 0.26, { type: 'sine', delay: 0.31, attack: 0.008, gain: 0.045, filterFreq: 3400 });
    return;
  }

  if (eraNum === 3) {
    // Era 3 — World & Guilds: brass guild chord (G major stately fanfare)
    const arp = [
      { f: N.G4, d: 0.14, t: 0.0 },
      { f: N.B4, d: 0.14, t: 0.09 },
      { f: N.D5, d: 0.16, t: 0.18 },
    ];
    for (const n of arp) {
      playTone(n.f, n.d, { type: 'sawtooth', delay: n.t, attack: 0.014, gain: 0.09, filterFreq: 1900 });
      playTone(n.f * 0.5, n.d + 0.04, { type: 'triangle', delay: n.t, attack: 0.012, gain: 0.15, filterFreq: 1400 });
    }
    [N.G3, N.B3, N.D4, N.G4, N.B4, N.D5].forEach((f, idx) => {
      playTone(f, 0.54, {
        type: idx < 3 ? 'triangle' : 'sawtooth',
        delay: 0.28 + idx * 0.012,
        attack: 0.018,
        gain: idx < 3 ? 0.1 : 0.055,
        filterFreq: 2100,
      });
    });
    playTone(N.G5, 0.44, { type: 'sine', delay: 0.31, attack: 0.01, gain: 0.11, filterFreq: 3200 });
    return;
  }

  // Era 4 — Malls & Future: shimmering bell arpeggio (Eb major starlight shimmer)
  const shimmer = [N.Eb5, N.G5, N.Bb5, N.D6, N.Eb5 * 2];
  shimmer.forEach((f, idx) => {
    const t = idx * 0.075;
    playTone(f, idx === shimmer.length - 1 ? 0.58 : 0.34, {
      type: 'sine',
      delay: t,
      attack: 0.008,
      gain: 0.13,
      detune: idx % 2 === 0 ? -4 : 4,
      filterFreq: 3600,
    });
    playTone(f * 0.5, 0.3, {
      type: 'triangle',
      delay: t + 0.01,
      attack: 0.01,
      gain: 0.06,
      filterFreq: 2600,
    });
  });
  playNoise(0.14, { filterType: 'highpass', freq: 4400, delay: 0.26, gain: 0.045 });
}

/** Brisk sleigh-whoosh + double sleigh-bell gallop burst when pushing reindeer. */
export function playPushReindeer() {
  playNoise(0.18, { filterType: 'bandpass', freq: 950, q: 0.9, gain: 0.16 });
  playTone(240, 0.14, { type: 'triangle', endFreq: 440, gain: 0.2 });
  // Double jingle gallop
  playTone(2349, 0.11, { type: 'triangle', delay: 0.04, gain: 0.12 });
  playTone(2793, 0.12, { type: 'square', delay: 0.11, gain: 0.07 });
  playTone(3136, 0.14, { type: 'triangle', delay: 0.15, gain: 0.12 });
}

/** Crisp parchment page-turn rustle for Almanac chapter/step navigation. */
export function playPageTurn() {
  playNoise(0.085, { filterType: 'bandpass', freq: 2100, q: 1.4, gain: 0.16 });
  playNoise(0.06, { filterType: 'highpass', freq: 3200, delay: 0.035, gain: 0.09 });
  playTone(360, 0.045, { type: 'triangle', endFreq: 520, gain: 0.09 });
}

/** Bright 16-bit gold/brass coin clink for Hiring elves and Buying Upgrades. */
export function playCoinClink() {
  playTone(1318.5, 0.08, { type: 'triangle', gain: 0.2 });
  playTone(1975.5, 0.16, { type: 'triangle', delay: 0.055, gain: 0.22 });
  playTone(2637.0, 0.14, { type: 'square', delay: 0.065, gain: 0.07 });
}

/** Low wooden/mechanical grumble for Robot Unrest, Elf Strikes, or Releases. */
export function playGrumble() {
  playTone(155, 0.16, { type: 'sawtooth', endFreq: 96, gain: 0.15 });
  playTone(118, 0.22, { type: 'triangle', endFreq: 78, delay: 0.05, gain: 0.24 });
  playNoise(0.11, { filterType: 'lowpass', freq: 420, delay: 0.02, gain: 0.16 });
}

/** Soft filtered white-noise footstep / snow-bounce thud for Santa steps and roof bounces. */
export function playSnowCrunch() {
  const jitter = 0.94 + Math.random() * 0.12;
  // Soft powdery snow crunch body
  playNoise(0.095, {
    filterType: 'lowpass',
    freq: 1400 * jitter,
    endFreq: 520 * jitter,
    q: 0.9,
    attack: 0.008,
    gain: 0.14,
  });
  // Delicate snow-crystal crispness
  playNoise(0.065, {
    filterType: 'bandpass',
    freq: 2200 * jitter,
    endFreq: 1100 * jitter,
    q: 1.4,
    delay: 0.008,
    attack: 0.006,
    gain: 0.065,
  });
  // Warm muffled boot/roof thud
  playTone(135 * jitter, 0.085, {
    type: 'triangle',
    endFreq: 56,
    attack: 0.006,
    gain: 0.16,
    filterFreq: 380,
  });
}

/** Airy lowpass wind-sweep whoosh for sleigh push, launch, and gust transitions. */
export function playSleighWhoosh() {
  // Rising airy wind swell
  playNoise(0.38, {
    filterType: 'lowpass',
    freq: 340,
    endFreq: 1650,
    q: 0.85,
    attack: 0.09,
    gain: 0.12,
  });
  // Gentle trailing gust taper
  playNoise(0.32, {
    filterType: 'lowpass',
    freq: 1450,
    endFreq: 300,
    q: 0.75,
    delay: 0.11,
    attack: 0.07,
    gain: 0.085,
  });
  // Warm low-mid runner whisper for SNES fullness
  playTone(175, 0.34, {
    type: 'triangle',
    endFreq: 310,
    attack: 0.09,
    gain: 0.065,
    filterFreq: 560,
  });
}

/** Crisp warm two-note wooden/coin swap sound for Supply Barter trades. */
export function playBarterClink() {
  // Beat 1: wooden token knock + warm lower coin clink (E5)
  playTone(360, 0.065, {
    type: 'triangle',
    endFreq: 240,
    attack: 0.004,
    gain: 0.17,
    filterFreq: 1400,
  });
  playNoise(0.032, {
    filterType: 'bandpass',
    freq: 1550,
    q: 1.8,
    attack: 0.003,
    gain: 0.075,
  });
  playTone(N.E5, 0.12, {
    type: 'sine',
    attack: 0.005,
    gain: 0.16,
    filterFreq: 2400,
  });

  // Beat 2: lighter wooden settle + answering warm coin chime (A5)
  playTone(480, 0.06, {
    type: 'triangle',
    endFreq: 330,
    delay: 0.072,
    attack: 0.004,
    gain: 0.13,
    filterFreq: 1600,
  });
  playTone(N.A5, 0.2, {
    type: 'sine',
    delay: 0.072,
    attack: 0.005,
    gain: 0.18,
    filterFreq: 2800,
  });
  playTone(N.A5, 0.14, {
    type: 'triangle',
    delay: 0.072,
    attack: 0.005,
    gain: 0.08,
    filterFreq: 2400,
  });
  playTone(N.A5 * 2, 0.11, {
    type: 'sine',
    delay: 0.08,
    attack: 0.005,
    gain: 0.035,
    filterFreq: 3200,
  });
}

/** Soft airy paper rustle (bandpass sweep 1800 → 950 Hz) when switching letters on Santa's Desk. */
export function playParchmentFlip() {
  playNoise(0.08, {
    filterType: 'bandpass',
    freq: 1800,
    endFreq: 950,
    q: 1.5,
    attack: 0.012,
    gain: 0.14,
  });
  playNoise(0.045, {
    filterType: 'bandpass',
    freq: 2400,
    endFreq: 1300,
    q: 1.8,
    delay: 0.025,
    attack: 0.008,
    gain: 0.06,
  });
}

/** Crisp warm winter announcement chime (G5 → D6) when locking a Seasonal Event choice. */
export function playEventChime() {
  // First gentle bell note (G5)
  playTone(N.G5, 0.34, {
    type: 'sine',
    delay: 0.0,
    attack: 0.008,
    gain: 0.17,
    filterFreq: 2600,
  });
  playTone(N.G5, 0.22, {
    type: 'triangle',
    delay: 0.0,
    attack: 0.006,
    gain: 0.08,
    filterFreq: 2200,
  });

  // Answering warm bell note (D6) with soft shimmer harmonic
  playTone(N.D6, 0.52, {
    type: 'sine',
    delay: 0.115,
    attack: 0.008,
    gain: 0.18,
    filterFreq: 2900,
  });
  playTone(N.D6, 0.3, {
    type: 'triangle',
    delay: 0.115,
    attack: 0.006,
    gain: 0.075,
    detune: 3,
    filterFreq: 2600,
  });
  playTone(N.G5 * 2, 0.26, {
    type: 'sine',
    delay: 0.125,
    attack: 0.01,
    gain: 0.04,
    filterFreq: 3100,
  });
}

/** Muted low brass two-note union horn (D3 → C3) when an Elf Guild Walkout triggers. */
export function playWalkoutHorn() {
  // Note 1: D3 muted low brass (warm lowpass sawtooth + triangle body)
  playTone(N.D3, 0.3, {
    type: 'sawtooth',
    delay: 0.0,
    attack: 0.032,
    gain: 0.11,
    filterFreq: 520,
    filterQ: 0.85,
  });
  playTone(N.D3, 0.32, {
    type: 'triangle',
    delay: 0.0,
    attack: 0.028,
    gain: 0.18,
    filterFreq: 480,
  });

  // Note 2: C3 heavier descending resolution
  playTone(N.C3, 0.46, {
    type: 'sawtooth',
    endFreq: N.C3 * 0.985,
    delay: 0.26,
    attack: 0.036,
    gain: 0.12,
    filterFreq: 460,
    filterQ: 0.85,
  });
  playTone(N.C3, 0.48, {
    type: 'triangle',
    endFreq: N.C3 * 0.985,
    delay: 0.26,
    attack: 0.032,
    gain: 0.2,
    filterFreq: 420,
  });

  // Subtle breathy brass onset puff
  playNoise(0.06, {
    filterType: 'lowpass',
    freq: 380,
    delay: 0.01,
    attack: 0.015,
    gain: 0.055,
  });
}

/**
 * Distinct Year 12 Dynasty Legacy reveal fanfare.
 * Mute-safe via playTone/playNoise; zero retained WebAudio nodes.
 */
export function playLegacyReveal(legacyId) {
  const id = String(legacyId || '').toLowerCase();

  if (id === 'hearthkeeper' || id === 'guild_architect' || id === 'mall_buster') {
    // Triumphant golden brass/bell chord progression (Gmaj → Cmaj → Gmaj/D resolution)
    const prog = [
      { notes: [N.G3, N.B3, N.D4, N.G4], delay: 0.0, dur: 0.42, gain: 0.11 },
      { notes: [N.C4, N.E4, N.G4, N.C5], delay: 0.28, dur: 0.44, gain: 0.12 },
      { notes: [N.G4, N.B4, N.D5, N.G5], delay: 0.56, dur: 0.85, gain: 0.13 },
    ];
    for (const chord of prog) {
      chord.notes.forEach((f, idx) => {
        playTone(f, chord.dur, {
          type: idx === 0 ? 'triangle' : 'sawtooth',
          delay: chord.delay + idx * 0.018,
          attack: 0.016,
          gain: idx === 0 ? chord.gain : chord.gain * 0.55,
          filterFreq: 2400,
        });
        playTone(f * 2, chord.dur * 0.65, {
          type: 'sine',
          delay: chord.delay + idx * 0.02 + 0.01,
          attack: 0.01,
          gain: 0.032,
          filterFreq: 3400,
        });
      });
    }
    playNoise(0.14, { filterType: 'highpass', freq: 4200, delay: 0.58, gain: 0.05 });
    return;
  }

  if (id === 'bargain_claus') {
    // Crisp brass / industrial gear-chime chord
    playNoise(0.045, { filterType: 'bandpass', freq: 1850, q: 2.2, delay: 0.0, gain: 0.12 });
    playNoise(0.045, { filterType: 'bandpass', freq: 2350, q: 2.4, delay: 0.14, gain: 0.1 });
    [N.C4, N.G4, N.C5].forEach((f, idx) => {
      playTone(f, 0.34, {
        type: 'sawtooth',
        delay: 0.04 + idx * 0.03,
        attack: 0.008,
        gain: 0.085,
        filterFreq: 1800,
      });
    });
    [N.D4, N.A4, N.E5].forEach((f, idx) => {
      playTone(f, 0.56, {
        type: 'triangle',
        delay: 0.28 + idx * 0.025,
        attack: 0.01,
        gain: 0.11,
        filterFreq: 2300,
      });
    });
    return;
  }

  if (id === 'hollow_chimney') {
    // Quiet sparse winter wind-chime minor fifth (A4 → E5 → C5)
    playNoise(0.55, {
      filterType: 'lowpass',
      freq: 900,
      endFreq: 420,
      q: 0.8,
      attack: 0.14,
      gain: 0.06,
    });
    playTone(N.A4, 0.65, { type: 'sine', delay: 0.04, attack: 0.02, gain: 0.11, filterFreq: 1900 });
    playTone(N.E5, 0.72, { type: 'sine', delay: 0.34, attack: 0.025, gain: 0.1, filterFreq: 2200 });
    playTone(N.C5, 0.82, { type: 'triangle', delay: 0.64, attack: 0.03, gain: 0.08, filterFreq: 1700 });
    return;
  }

  // 'steady_lantern' | 'stubborn_miracle' (and fallback): resilient warm minor-to-major cadence (Dm → D)
  [N.D4, N.F4, N.A4].forEach((f, idx) => {
    playTone(f, 0.42, {
      type: 'triangle',
      delay: idx * 0.024,
      attack: 0.018,
      gain: 0.12,
      filterFreq: 1850,
    });
  });
  [N.D4, N.Fs4, N.A4, N.D5].forEach((f, idx) => {
    playTone(f, 0.72, {
      type: idx === 3 ? 'sine' : 'triangle',
      delay: 0.34 + idx * 0.028,
      attack: 0.02,
      gain: idx === 3 ? 0.14 : 0.11,
      filterFreq: 2600,
    });
  });
}

/**
 * Subtle warm two-note memory chime when a Last Winter Echo fires on Dec 26.
 * Mute-safe via playTone; zero retained WebAudio nodes.
 */
export function playEchoRipple() {
  playTone(N.E5, 0.38, {
    type: 'sine',
    delay: 0.0,
    attack: 0.016,
    gain: 0.12,
    filterFreq: 2500,
  });
  playTone(N.A5, 0.56, {
    type: 'sine',
    delay: 0.14,
    attack: 0.018,
    gain: 0.13,
    filterFreq: 2800,
  });
  playTone(N.E5 * 2, 0.28, {
    type: 'triangle',
    delay: 0.15,
    attack: 0.012,
    gain: 0.035,
    filterFreq: 3100,
  });
}
