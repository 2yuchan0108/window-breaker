// 엔진의 전역 효과(감속, 탄 시간, 창 분할, 과열, 바람, 기울기, 어둠, 조작 반전, 쿼리, 지워진 영역·HUD)를 한곳에서 계산하고 원복한다.

import { windAt } from '../core/shared.js';

// 모든 종료 경로(보스 처치, 페이즈 전환, 구역 이동, 게임 종료)에서 호출한다.
export function restoreEffects(w) {
  w.timeScale = 1;
  w.bulletTime = 1;
  w.splitPreview = null;
  if (w.split) w.unsplit();
  w.heatEnabled = false;
  w.wind = null;
  w.tilt = 0;
  w.darkness = 0;
  w.pixel = 1;
  if (w.player) {
    w.player.confused = 0;
    w.player.frozen = false;
  }
  w.query = null;
  w.queryPending = false;
  w.quiet = false;
  if (w.overlays?.some((o) => o.kind === 'query')) w.overlays = w.overlays.filter((o) => o.kind !== 'query');
  w.erased = [];
  w.hudHidden = null;
  w.residue = null; // 터미널에 남은 구역의 기믹(과열·쿼리 화력·웜 감속)
  w.tint = null;
  if (w.boss?.data) Object.assign(w.boss.data, { mirror: null, ghost: null, pull: null, gravity: null });
}

export const WORM_SLOW = 0.5;
export const DB_THIN = 0.68;
export const TILT_SPEED = 0.55;   // rad/s
export const DARK_SPEED = 0.6;    // 1/s
export const PIXEL_SPEED = 12;    // 화면이 뭉개지는 속도(네모 크기/s)
export const WIND_BULLET = 0.3;   // 바람이 적 탄을 미는 비율
const WIND_COOL = 0.9;            // 바람 속에서 총이 식는 속도(1/s)
const MARKER_ETA = 0.75;          // 착탄 표시가 뜬 탄은 더 밀지 않는다

const toward = (from, to, step) => (Math.abs(to - from) <= step ? to : from + Math.sign(to - from) * step);

// 불고 있는 팬들의 바람 목록. 팬마다 자기 절반(band)에만 분다.
const WIND_MAX = 300;
function windOf(w) {
  const bands = new Map();
  for (const e of w.enemies) {
    if (e.type !== 'fan' || e.dead || !e.data.blowing) continue;
    const band = e.data.band ?? 0;
    const sum = bands.get(band) ?? { x: 0, y: 0, band };
    sum.x += e.data.wx;
    sum.y += e.data.wy;
    bands.set(band, sum);
  }
  if (!bands.size) return null;
  return [...bands.values()].map(({ x, y, band }) => {
    const k = Math.min(1, WIND_MAX / (Math.hypot(x, y) || 1));
    return { x: x * k, y: y * k, band };
  });
}

// 직선탄만 민다. 속도에 더하므로 착탄 표시는 계속 맞는다.
function pushBullets(w) {
  for (const b of w.bullets) {
    if (b.dead || b.update) continue;
    const gust = windAt(w.wind, b.y);
    const wx = (gust?.x ?? 0) * WIND_BULLET;
    const wy = (gust?.y ?? 0) * WIND_BULLET;
    if ((b.windX ?? 0) === wx && (b.windY ?? 0) === wy) continue;
    if (b.vz < 0 && b.z / -b.vz < MARKER_ETA) continue;
    b.vx += wx - (b.windX ?? 0);
    b.vy += wy - (b.windY ?? 0);
    b.windX = wx;
    b.windY = wy;
  }
}

// 매 프레임: 지금의 구역과 적, 보스 상태에서 전역 효과를 정한다.
// 자세 값이 더 흐르지 않으면(연출이 끝났는데 남은 것) 원래 모습으로 돌린다. 모으기(charge)를 오래 쥐는 것도 여기서 끝난다.
const POSE_STALE = 1.5;
function relaxPose(w, dt) {
  const d = w.boss?.data;
  if (!d) return;
  const key = d.pose ? `${d.pose.name}:${d.pose.t.toFixed(3)}` : '';
  d.poseStale = key && key === d.poseKey ? (d.poseStale ?? 0) + dt : 0;
  d.poseKey = key;
  if (d.poseStale > POSE_STALE) d.pose = null;
}

export function updateAmbient(w, dt) {
  relaxPose(w, dt);
  // 데이터베이스는 표와 문장을 읽어야 하므로 탄을 덜 쏜다
  const at = w.residue ?? w.zone;
  const fight = w.boss?.data.state === 'fight' ? w.boss.data : null;
  w.thin = at === 'database' ? DB_THIN : 1;
  // 네트워크 구역에 웜이 있으면 모든 것이 느려진다. 디도스의 과부하(data.lag)도 여기서 반영.
  let scale = 1;
  if (at === 'network' && w.enemies.some((e) => e.type === 'worm' && !e.dead)) scale = WORM_SLOW;
  else if (w.boss?.data.lag) scale = w.boss.data.lag;
  if (scale < 1 && !(w.timeScale < 1)) w.emit('sfx', { name: 'lag' });
  w.timeScale = scale;

  w.heatEnabled = at === 'hardware' || !!fight?.heat;
  w.wind = fight?.pull ? [{ ...fight.pull, band: 0 }] : windOf(w); // 핵이 빨아들이는 힘, JACKPOT 의 중력도 바람처럼
  pushBullets(w);
  const p = w.player;
  if (windAt(w.wind, p.y) && !(p.overheat > 0) && p.heat > 0) p.heat = Math.max(0, p.heat - WIND_COOL * dt);

  // 버퍼링 중에는 플레이어도 멈춘다(탄이 다시 흐르면 저절로 풀린다)
  p.frozen = !!fight?.freeze && w.bulletTime === 0;

  w.tilt = toward(w.tilt ?? 0, w.boss?.data.tilt ?? 0, TILT_SPEED * dt);
  w.darkness = toward(w.darkness ?? 0, w.boss?.data.dark ?? 0, DARK_SPEED * dt);
  w.pixel = toward(w.pixel ?? 1, fight?.pixel ?? 1, PIXEL_SPEED * dt);
}
