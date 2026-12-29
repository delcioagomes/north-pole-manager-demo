// North Pole Manager v2 — Unified SNES Controller + Keyboard Input Layer (Sprint 17)
// Polls navigator.getGamepads() via RAF and maps keyboard symmetrically.
// Tracks active input device ('keyboard' | 'gamepad' | 'touch') for device-aware prompts.
// Exports createSnesInput(handler), getActiveInputDevice(), isTouchDevice(),
// formatPrompt(action), onInputDeviceChange(cb), and registerInputInterceptor(fn).

const DIR_REPEAT_INITIAL_MS = 260;
const DIR_REPEAT_INTERVAL_MS = 135;
const STICK_DEADZONE = 0.45;

const KEY_TO_ACTION = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  Enter: 'confirm',
  KeyZ: 'confirm',
  Space: 'confirm',
  Escape: 'cancel',
  KeyX: 'cancel',
  KeyQ: 'l',
  KeyE: 'r',
  Tab: 'select',
  Equal: 'zoom_in',
  NumpadAdd: 'zoom_in',
  Minus: 'zoom_out',
  NumpadSubtract: 'zoom_out',
};

const GAMEPAD_BUTTON_ACTIONS = [
  [0, 'confirm'], // SNES A / Bottom face button
  [1, 'cancel'],  // SNES B / Right face button
  [2, 'xray'],    // SNES X / Left face button (secondary: forge context hint)
  [3, 'help'],    // SNES Y / Top face button (secondary: push in flight context)
  [4, 'l'],       // SNES L bumper
  [5, 'r'],       // SNES R bumper
  [8, 'select'],  // SNES Select
  [9, 'start'],   // SNES Start
];

const PROMPT_LABELS = {
  keyboard: {
    confirm: '[ENTER]',
    cancel: '[ESC]',
    nav: '[↑/↓]',
    nav_v: '[↑/↓]',
    up_down: '[↑/↓]',
    nav_h: '[←/→]',
    left_right: '[←/→]',
    up: '[↑]',
    down: '[↓]',
    left: '[←]',
    right: '[→]',
    select: '[TAB]',
    start: '[ENTER]',
    l: '[Q]',
    r: '[E]',
    xray: '[TAB]',
    help: '[H / ?]',
    drop: '[SPACE]',
    push: '[SHIFT]',
    nice: '[N]',
    coal: '[C]',
    forge: '[SPACE]',
    zoom_in: '[+]',
    zoom_out: '[-]',
  },
  gamepad: {
    confirm: '[A]',
    cancel: '[B]',
    nav: '[D-PAD]',
    nav_v: '[D-PAD ↑/↓]',
    up_down: '[D-PAD ↑/↓]',
    nav_h: '[D-PAD ←/→]',
    left_right: '[D-PAD ←/→]',
    up: '[D-PAD ↑]',
    down: '[D-PAD ↓]',
    left: '[D-PAD ←]',
    right: '[D-PAD →]',
    select: '[SELECT]',
    start: '[START]',
    l: '[L]',
    r: '[R]',
    xray: '[X]',
    help: '[Y]',
    drop: '[A]',
    push: '[Y]',
    nice: '[A]',
    coal: '[B]',
    forge: '[X]',
    zoom_in: '[+]',
    zoom_out: '[-]',
  },
};

const MODIFIER_ONLY_KEYS = new Set(['Shift', 'Control', 'Alt', 'Meta']);

function detectInitialInputDevice() {
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    const coarse = window.matchMedia('(pointer: coarse)')?.matches;
    const fine = window.matchMedia('(any-pointer: fine)')?.matches;
    if (coarse && !fine) return 'touch';
  }
  return 'keyboard';
}

let activeDevice = detectInitialInputDevice();
const deviceListeners = new Set();
const inputInterceptors = [];

function syncBodyDatasetDevice() {
  if (typeof document !== 'undefined' && document.body && document.body.dataset) {
    document.body.dataset.inputDevice = activeDevice;
  }
}

function setActiveInputDevice(nextDevice) {
  const normalized =
    nextDevice === 'gamepad' || nextDevice === 'touch' ? nextDevice : 'keyboard';
  const changed = normalized !== activeDevice;
  activeDevice = normalized;
  syncBodyDatasetDevice();
  if (changed) {
    for (const cb of deviceListeners) {
      try {
        cb(activeDevice);
      } catch {
        // Ignore subscriber errors so input dispatch never breaks
      }
    }
  }
}

export function getActiveInputDevice() {
  return activeDevice;
}

export function isTouchDevice() {
  return activeDevice === 'touch';
}

export function formatPrompt(action) {
  if (activeDevice === 'touch') return '';
  const key = String(action || '').toLowerCase();
  const table = PROMPT_LABELS[activeDevice] || PROMPT_LABELS.keyboard;
  return table[key] || `[${key.toUpperCase()}]`;
}

export function onInputDeviceChange(cb) {
  if (typeof cb !== 'function') return () => {};
  deviceListeners.add(cb);
  return () => {
    deviceListeners.delete(cb);
  };
}

export function registerInputInterceptor(fn) {
  if (typeof fn !== 'function') return () => {};
  inputInterceptors.push(fn);
  return () => {
    const idx = inputInterceptors.indexOf(fn);
    if (idx !== -1) inputInterceptors.splice(idx, 1);
  };
}

function isEditableTarget(target) {
  if (!target) return false;
  const tag = String(target.tagName || '').toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(target.isContentEditable);
}

// Keep body dataset initialized when DOM is already ready
syncBodyDatasetDevice();

export function createSnesInput(handler) {
  let destroyed = false;
  let rafId = null;

  // Ensure dataset is synced once game boots (in case script loaded early)
  syncBodyDatasetDevice();

  // Gamepad previous-frame state for edge triggers & directional repeat
  const prevButtons = new Map();
  const prevAnyButtons = new Map();
  const dirState = {
    up: { held: false, nextFireMs: 0 },
    down: { held: false, nextFireMs: 0 },
    left: { held: false, nextFireMs: 0 },
    right: { held: false, nextFireMs: 0 },
  };

  function emit(action, meta) {
    if (destroyed) return;
    if (meta?.source === 'gamepad' || meta?.source === 'keyboard') {
      setActiveInputDevice(meta.source);
    }

    // Give active modal/menu interceptors first shot (LIFO)
    for (let i = inputInterceptors.length - 1; i >= 0; i--) {
      if (inputInterceptors[i](action, meta)) {
        if (meta?.event) {
          meta.event.__npmConsumed = true;
          if (typeof meta.event.preventDefault === 'function') {
            meta.event.preventDefault();
          }
        }
        return;
      }
    }

    if (typeof handler !== 'function') return;
    handler(action, meta);
  }

  function onKeyDown(e) {
    if (destroyed) return;
    if (!MODIFIER_ONLY_KEYS.has(e.key)) {
      setActiveInputDevice('keyboard');
    }

    if (e.__npmConsumed || e.defaultPrevented) return;
    if (isEditableTarget(e.target)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    // Never auto-repeat confirm / Enter / Space on held keys
    if (e.repeat && (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyZ')) return;

    let action = KEY_TO_ACTION[e.code];
    if (!action && (e.key === '+' || e.key === '=')) {
      action = 'zoom_in';
    } else if (!action && e.key === '-') {
      action = 'zoom_out';
    }
    if (!action) return;

    // Non-directional buttons should not auto-repeat when key is held
    const isDir =
      action === 'up' ||
      action === 'down' ||
      action === 'left' ||
      action === 'right' ||
      action === 'zoom_in' ||
      action === 'zoom_out';
    if (e.repeat && !isDir) return;

    emit(action, {
      source: 'keyboard',
      code: e.code,
      event: e,
      repeat: Boolean(e.repeat),
    });
  }

  function pollGamepads(nowMs) {
    if (destroyed) return;

    const getGamepads =
      typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function'
        ? navigator.getGamepads.bind(navigator)
        : null;

    if (getGamepads) {
      const pads = getGamepads() || [];
      let activePad = null;
      for (let i = 0; i < pads.length; i++) {
        if (pads[i] && pads[i].connected) {
          activePad = pads[i];
          break;
        }
      }

      if (activePad) {
        const btns = activePad.buttons || [];
        const axes = activePad.axes || [];
        const axX = Number(axes[0]) || 0;
        const axY = Number(axes[1]) || 0;

        // Detect any button edge or stick axis input to switch device prompt cleanly
        let anyGamepadActivity = false;
        for (let i = 0; i < btns.length; i++) {
          const isDown = Boolean(btns[i]?.pressed);
          const wasDown = Boolean(prevAnyButtons.get(i));
          if (isDown && !wasDown) anyGamepadActivity = true;
          prevAnyButtons.set(i, isDown);
        }
        for (let i = 0; i < axes.length; i++) {
          if (Math.abs(Number(axes[i]) || 0) > STICK_DEADZONE) {
            anyGamepadActivity = true;
            break;
          }
        }
        if (anyGamepadActivity) {
          setActiveInputDevice('gamepad');
        }

        // 1. Directional D-Pad (12..15) + Left Stick with repeat delay
        const pressedDirs = {
          up: Boolean(btns[12]?.pressed) || axY < -STICK_DEADZONE,
          down: Boolean(btns[13]?.pressed) || axY > STICK_DEADZONE,
          left: Boolean(btns[14]?.pressed) || axX < -STICK_DEADZONE,
          right: Boolean(btns[15]?.pressed) || axX > STICK_DEADZONE,
        };

        for (const dir of ['up', 'down', 'left', 'right']) {
          const st = dirState[dir];
          if (pressedDirs[dir]) {
            if (!st.held) {
              st.held = true;
              st.nextFireMs = nowMs + DIR_REPEAT_INITIAL_MS;
              emit(dir, { source: 'gamepad', repeat: false });
            } else if (nowMs >= st.nextFireMs) {
              st.nextFireMs = nowMs + DIR_REPEAT_INTERVAL_MS;
              emit(dir, { source: 'gamepad', repeat: true });
            }
          } else {
            st.held = false;
            st.nextFireMs = 0;
          }
        }

        // 2. Edge-triggered SNES face & shoulder buttons
        for (const [btnIdx, action] of GAMEPAD_BUTTON_ACTIONS) {
          const isDown = Boolean(btns[btnIdx]?.pressed);
          const wasDown = Boolean(prevButtons.get(btnIdx));
          if (isDown && !wasDown) {
            emit(action, { source: 'gamepad', button: btnIdx, repeat: false });
          }
          prevButtons.set(btnIdx, isDown);
        }
      } else {
        for (const dir of ['up', 'down', 'left', 'right']) {
          dirState[dir].held = false;
          dirState[dir].nextFireMs = 0;
        }
        prevButtons.clear();
        prevAnyButtons.clear();
      }
    }

    rafId = requestAnimationFrame(pollGamepads);
  }

  function onPointerDown(e) {
    if (destroyed) return;
    if (e?.pointerType === 'touch') {
      setActiveInputDevice('touch');
    } else if (e?.pointerType === 'mouse' && activeDevice === 'touch') {
      setActiveInputDevice('keyboard');
    }
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('pointerdown', onPointerDown, { passive: true });
  rafId = requestAnimationFrame(pollGamepads);

  return {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', onPointerDown);
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    },
  };
}
