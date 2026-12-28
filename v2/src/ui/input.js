// North Pole Manager v2 — Unified SNES Controller + Keyboard Input Layer (Sprint 17)
// Polls navigator.getGamepads() via RAF and maps keyboard symmetrically.
// Exports createSnesInput(handler) returning { destroy() }.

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
  [4, 'l'],       // SNES L bumper
  [5, 'r'],       // SNES R bumper
  [8, 'select'],  // SNES Select
  [9, 'start'],   // SNES Start
];

function isEditableTarget(target) {
  if (!target) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(target.isContentEditable);
}

export function createSnesInput(handler) {
  let destroyed = false;
  let rafId = null;

  // Gamepad previous-frame state for edge triggers & directional repeat
  const prevButtons = new Map();
  const dirState = {
    up: { held: false, nextFireMs: 0 },
    down: { held: false, nextFireMs: 0 },
    left: { held: false, nextFireMs: 0 },
    right: { held: false, nextFireMs: 0 },
  };

  function emit(action, meta) {
    if (destroyed || typeof handler !== 'function') return;
    handler(action, meta);
  }

  function onKeyDown(e) {
    if (destroyed) return;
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
      }
    }

    rafId = requestAnimationFrame(pollGamepads);
  }

  window.addEventListener('keydown', onKeyDown);
  rafId = requestAnimationFrame(pollGamepads);

  return {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      window.removeEventListener('keydown', onKeyDown);
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    },
  };
}
