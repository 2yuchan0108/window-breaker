// 마우스 커서(캔버스 좌표) → 월드 조준점. 커서 아래에 적이 있으면 그 적의 깊이를 조준한다.
import { VIEW, project } from './shared.js';

const AIM_Z = 800; // 빈 곳을 가리킬 때의 조준 깊이

export function aimFromScreen(world, sx, sy, width, height) {
  const p = world.player;
  const view = { cx: width / 2, cy: height / 2, camX: p.x * VIEW.CAM_FOLLOW, camY: p.y * VIEW.CAM_FOLLOW };
  let target = null;
  let best = 1;
  for (const e of world.enemies) {
    if (e.dead || !(e.z > 10)) continue;
    const q = project(e.x, e.y, e.z, view);
    const ratio = Math.hypot(sx - q.x, sy - q.y) / (Math.max(20, e.r * q.s) + 14);
    if (ratio < best) {
      best = ratio;
      target = e;
    }
  }
  if (target) return { x: target.x, y: target.y, z: target.z, target };
  const s = VIEW.FOCAL / (VIEW.FOCAL + AIM_Z);
  return { x: view.camX + (sx - view.cx) / s, y: view.camY + (sy - view.cy) / s, z: AIM_Z, target: null };
}
