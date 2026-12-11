// 키보드 + 마우스(조준/사격) + 게임패드 입력. e.code 를 쓰므로 한글 입력기 상태에서도 동작한다.

const KEYS = {
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  focus: ['ShiftLeft', 'ShiftRight'],
  bomb: ['KeyE'],
  dash: ['Space'],
  pause: ['Escape', 'KeyP']
};

const PAD = { fire: 0, bomb: 1, dash: 2, focus: 5, pause: 9, up: 12, down: 13, left: 14, right: 15 };
const DEADZONE = 0.22;

function readPad() {
  const pads = globalThis.navigator?.getGamepads?.();
  if (!pads) return null;
  for (const pad of pads) if (pad && pad.connected !== false) return pad;
  return null;
}

const button = (pad, i) => !!pad?.buttons[i]?.pressed;

export function createInput(target = window) {
  const held = new Set();
  // 눌린 순간은 소비될 때까지 보관한다 (히트스톱 중에 눌러도 씹히지 않게).
  let bombLatch = false;
  let dashLatch = false;
  let pauseLatch = false;
  let pointer = null; // 마지막 커서 위치 (창 좌표)
  let mouseFire = false;
  let clickLatch = false;
  let sensitivity = 1.4;
  let view = null; // 창 분열 중: {width, height, fromWindow(x,y)} — 원래 게임 화면 좌표계
  const viewWidth = () => view?.width ?? globalThis.innerWidth;
  const viewHeight = () => view?.height ?? globalThis.innerHeight;
  // null = 아직 모름. 처음 읽을 때 이미 눌려 있던 버튼은 새 입력으로 치지 않는다.
  let padBomb = null;
  let padDash = null;
  let padPause = null;

  const down = (name) => KEYS[name].some((code) => held.has(code));

  function onKeyDown(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    held.add(e.code);
    if (e.repeat) return;
    if (KEYS.bomb.includes(e.code)) bombLatch = true;
    if (KEYS.dash.includes(e.code)) dashLatch = true;
    if (KEYS.pause.includes(e.code)) pauseLatch = true;
  }

  function onKeyUp(e) {
    held.delete(e.code);
  }

  const inside = (v, max) => Math.max(0, Math.min(max ?? Infinity, v));

  function onPointer(e) {
    if (globalThis.document?.pointerLockElement) {
      // 마우스 잠금: 창이 움직여도 영향이 없도록 마우스가 움직인 양만 더한다
      const w = viewWidth();
      const h = viewHeight();
      pointer ??= { x: w / 2, y: h / 2 };
      if (e.type === 'pointermove') {
        pointer = {
          x: inside(pointer.x + e.movementX * sensitivity, w),
          y: inside(pointer.y + e.movementY * sensitivity, h)
        };
      }
    } else {
      pointer = view ? view.fromWindow(e.clientX, e.clientY) : { x: e.clientX, y: e.clientY };
    }
  }

  // 누름/뗌은 mousedown/mouseup 으로만 판단한다. 마우스 잠금(원시 입력) 중의 이동 이벤트는
  // 버튼을 누르고 있어도 buttons=0 으로 오기 때문에 믿으면 안 된다.
  function onMouseDown(e) {
    // 제목 줄(창 끌기, 닫기 버튼)을 누른 것은 사격이 아니다
    if (e.button === 0 && !e.target?.closest?.('#titlebar')) mouseFire = clickLatch = true;
  }

  function onMouseUp(e) {
    if (e.button === 0) mouseFire = false;
  }

  function reset() {
    held.clear();
    mouseFire = clickLatch = false;
    bombLatch = dashLatch = pauseLatch = false;
    padBomb = padDash = padPause = null;
  }

  // capture 단계에서 받는다: UI 핸들러가 reset() 을 부른 뒤에 같은 키가 다시 기록되지 않게.
  target.addEventListener('keydown', onKeyDown, true);
  target.addEventListener('keyup', onKeyUp, true);
  target.addEventListener('blur', reset);
  for (const type of ['pointerdown', 'pointermove']) target.addEventListener(type, onPointer, true);
  target.addEventListener('mousedown', onMouseDown, true);
  target.addEventListener('mouseup', onMouseUp, true);

  function sample() {
    const pad = readPad();
    let moveX = (down('right') ? 1 : 0) - (down('left') ? 1 : 0);
    let moveY = (down('down') ? 1 : 0) - (down('up') ? 1 : 0);
    let fire = mouseFire;
    let focus = down('focus');
    let bombPressed = bombLatch;
    let dashPressed = dashLatch;
    bombLatch = dashLatch = false;
    const clicked = clickLatch;
    clickLatch = false;

    if (pad) {
      const ax = pad.axes[0] ?? 0;
      const ay = pad.axes[1] ?? 0;
      const mag = Math.hypot(ax, ay);
      if (mag > DEADZONE) {
        // 데드존 바깥을 0..1 로 다시 펴서 미세 조작이 되게 한다.
        const scale = Math.min(1, (mag - DEADZONE) / (0.95 - DEADZONE)) / mag;
        moveX += ax * scale;
        moveY += ay * scale;
      }
      moveX += (button(pad, PAD.right) ? 1 : 0) - (button(pad, PAD.left) ? 1 : 0);
      moveY += (button(pad, PAD.down) ? 1 : 0) - (button(pad, PAD.up) ? 1 : 0);
      fire ||= button(pad, PAD.fire);
      focus ||= button(pad, PAD.focus);
      const bomb = button(pad, PAD.bomb);
      const dash = button(pad, PAD.dash);
      bombPressed ||= bomb && padBomb === false;
      dashPressed ||= dash && padDash === false;
      padBomb = bomb;
      padDash = dash;
    }

    return {
      moveX: Math.max(-1, Math.min(1, moveX)),
      moveY: Math.max(-1, Math.min(1, moveY)),
      fire, focus, bombPressed, dashPressed,
      ...(clicked && { clicked }),
      // 창이 줄어들면 조준점도 창 안으로
      ...(pointer && { pointer: { x: inside(pointer.x, viewWidth()), y: inside(pointer.y, viewHeight()) } })
    };
  }

  function consumePause() {
    let pressed = pauseLatch;
    pauseLatch = false;
    const pad = readPad();
    if (pad) {
      const now = button(pad, PAD.pause);
      pressed ||= now && padPause === false;
      padPause = now;
    }
    return pressed;
  }

  const setSensitivity = (value) => { sensitivity = value; };

  const setView = (value) => { view = value; };

  return { sample, consumePause, reset, setSensitivity, setView };
}
