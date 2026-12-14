// 조준점(창 좌표) → 월드 조준점.
// 커서가 적 근처면 그 적을 잡고, 한 번 잡으면 조금 벗어나도 놓지 않으며, 움직이는 방향을 앞질러 쏜다.
import { VIEW, clamp, project } from './shared.js';

const AIM_Z = 800;        // 빈 곳을 가리킬 때의 조준 깊이
const SHOT_SPEED = 2400;  // 아군 탄 속도 (예측 사격 계산용)
const GRAB = 30;          // 적 그림 바깥으로 잡아 주는 여유(px)
const HOLD = 1.9;         // 이미 잡은 적은 잡기 반경의 이 배까지 유지

export function aimFromScreen(world, sx, sy, width, height, previous = null) {
  const p = world.player;
  const view = { cx: width / 2, cy: height / 2, camX: p.x * VIEW.CAM_FOLLOW, camY: p.y * VIEW.CAM_FOLLOW };
  let target = null;
  let best = 1;
  let held = null;
  // 지원 아이콘도 커서를 올리면 잡힌다
  for (const e of world.supports?.length ? [...world.enemies, ...world.supports] : world.enemies) {
    if (e.dead || e.hidden || !(e.z > 10)) continue; // 숨은 적은 조준이 따라가지 않는다
    const q = project(e.x, e.y, e.z, view);
    const ratio = Math.hypot(sx - q.x, sy - q.y) / (Math.max(20, e.r * q.s) + GRAB);
    if (e === previous && ratio < HOLD) held = e;
    if (ratio < best) {
      best = ratio;
      target = e;
    }
  }
  // 커서가 다른 적을 확실히 가리킬 때만 갈아탄다
  if (held && (!target || best > 0.45)) target = held;

  if (target) {
    const t = target.z / SHOT_SPEED;
    const lead = (v) => clamp(v ?? 0, -600, 600) * t;
    return {
      x: target.x + lead(target.velX),
      y: target.y + lead(target.velY),
      z: Math.max(60, target.z + lead(target.velZ)),
      target
    };
  }
  const s = VIEW.FOCAL / (VIEW.FOCAL + AIM_Z);
  return { x: view.camX + (sx - view.cx) / s, y: view.camY + (sy - view.cy) / s, z: AIM_Z, target: null };
}
