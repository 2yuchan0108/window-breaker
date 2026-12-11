// 메인 창의 크기/위치 상태. 실제 setBounds 는 main.cjs 의 루프 하나에서만 호출한다.
//
// 창 크기를 getBounds 로 되읽어 누적하지 않는다. 항상 논리 상태(home, size, offset)에서
// 새로 계산하므로 125/150% 배율의 반올림 오차가 쌓이지 않는다.
'use strict';

const BASE_W = 960; // src/core/shared.js 의 VIEW.W / VIEW.H 와 같은 값
const BASE_H = 720;

const clamp = (v, a, b) => (v < a ? a : v > b ? Math.max(a, b) : v);
const smooth = (t) => { const c = clamp(t, 0, 1); return c * c * (3 - 2 * c); };
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);

// DIP 값이 물리 픽셀에 정확히 떨어지는 최소 간격 (125% → 4, 150% → 2)
function pixelStep(scale) {
  for (let n = 1; n <= 8; n++) if (Math.abs(n * scale - Math.round(n * scale)) < 1e-3) return n;
  return 1;
}

function createTween(x, y) {
  let from = [x, y];
  let to = [x, y];
  let start = 0;
  let dur = 0;
  let ease = easeInOut;
  const progress = (now) => (dur <= 0 ? 1 : clamp((now - start) / dur, 0, 1));
  const value = (now) => {
    const k = ease(progress(now));
    return [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k];
  };
  return {
    value,
    active: (now) => progress(now) < 1,
    target: () => to.slice(),
    to(now, nx, ny, duration) {
      // 이동 중에 새 명령이 오면 감속 곡선을 써서 다시 멈칫하지 않게 한다
      ease = progress(now) < 1 ? easeOut : easeInOut;
      from = value(now);
      to = [nx, ny];
      start = now;
      dur = duration;
    },
    jump(nx, ny) { from = [nx, ny]; to = [nx, ny]; dur = 0; }
  };
}

function createMotion() {
  const size = createTween(BASE_W, BASE_H);
  const offset = createTween(0, 0);
  let wander = null; // {radius, omega, start, duration}
  let shakes = []; // {power, start, duration}
  const home = { x: 0, y: 0 }; // 창 중심 (DIP)

  function wanderAt(now) {
    if (!wander) return [0, 0];
    const t = now - wander.start;
    if (t >= wander.duration) return [0, 0];
    const ramp = Math.min(0.9, wander.duration / 2);
    const env = smooth(t / ramp) * smooth((wander.duration - t) / ramp);
    const a = t * wander.omega;
    return [wander.radius * env * Math.sin(a), wander.radius * 0.55 * env * Math.sin(a * 2)];
  }

  // 진행 중인 wander 위치를 offset 으로 옮겨 담아 끊김 없이 다른 동작으로 넘어간다
  function bakeWander(now) {
    if (!wander) return;
    const w = wanderAt(now);
    const o = offset.value(now);
    const t = offset.target();
    wander = null;
    offset.jump(o[0] + w[0], o[1] + w[1]);
    offset.to(now, t[0], t[1], 0.5);
  }

  function shakeAmp(now) {
    let amp = 0;
    for (const s of shakes) {
      const k = 1 - (now - s.start) / s.duration;
      if (k > 0) amp = Math.max(amp, s.power * Math.pow(k, 1.4));
    }
    return amp;
  }

  return {
    home,
    apply(cmd, now) {
      switch (cmd.action) {
        case 'shake':
          if (cmd.duration > 0) {
            shakes.push({ power: cmd.power, start: now, duration: cmd.duration });
            if (shakes.length > 8) shakes.shift();
          }
          break;
        case 'resize': {
          const t = size.target();
          size.to(now, cmd.width ?? t[0], cmd.height ?? t[1], cmd.duration);
          break;
        }
        case 'move':
          bakeWander(now);
          offset.to(now, cmd.dx, cmd.dy, cmd.duration);
          break;
        case 'wander':
          bakeWander(now);
          if (cmd.duration > 0) {
            // speed: 10 이하면 각속도(rad/s), 그보다 크면 대략적인 이동 속도(px/s)
            const omega = cmd.speed <= 10 ? cmd.speed : cmd.speed / Math.max(40, cmd.radius);
            wander = { radius: cmd.radius, omega: Math.min(5, omega), start: now, duration: cmd.duration };
          }
          break;
        case 'reset':
          bakeWander(now);
          shakes = [];
          size.to(now, BASE_W, BASE_H, cmd.duration);
          offset.to(now, 0, 0, cmd.duration);
          break;
      }
    },

    /** 사용자가 창을 직접 옮겼다: 지금 위치가 새 기준 */
    setHome(x, y, now) {
      home.x = x;
      home.y = y;
      offset.jump(0, 0);
      if (wander && now - wander.start >= wander.duration) wander = null;
    },

    active(now) {
      if (wander && now - wander.start >= wander.duration) wander = null;
      shakes = shakes.filter((s) => now - s.start < s.duration);
      return !!wander || shakes.length > 0 || size.active(now) || offset.active(now);
    },

    /** workArea(DIP), zoom, 화면 배율에 맞춘 이번 프레임의 창 bounds */
    bounds(now, wa, zoom, scale = 1) {
      const [lw, lh] = size.value(now);
      const [ox, oy] = offset.value(now);
      const [wx, wy] = wanderAt(now);
      // 어긋난 좌표는 125% 에서 창이 1px 커졌다 작아져 canvas 가 계속 다시 만들어진다
      const step = pixelStep(scale);
      const snap = (v) => Math.round(v / step) * step;
      const width = Math.min(wa.width, snap(lw * zoom));
      const height = Math.min(wa.height, snap(lh * zoom));
      const amp = shakeAmp(now) * zoom;
      // 가장자리에 붙어 있어도 흔들림이 보이도록 진폭만큼 안쪽에 둔다
      const mx = Math.min(amp, (wa.width - width) / 2);
      const my = Math.min(amp, (wa.height - height) / 2);
      let x = clamp(home.x + (ox + wx) * zoom - width / 2, wa.x + mx, wa.x + wa.width - width - mx);
      let y = clamp(home.y + (oy + wy) * zoom - height / 2, wa.y + my, wa.y + wa.height - height - my);
      if (amp > 0.5) {
        x += (Math.random() * 2 - 1) * amp;
        y += (Math.random() * 2 - 1) * amp;
      }
      const place = (v, start, room) => {
        const local = clamp(v - start, 0, room);
        const snapped = snap(local);
        return start + (snapped > room ? snapped - step : snapped);
      };
      return {
        x: Math.round(place(x, wa.x, wa.width - width)),
        y: Math.round(place(y, wa.y, wa.height - height)),
        width,
        height
      };
    }
  };
}

module.exports = { createMotion, pixelStep, BASE_W, BASE_H };
