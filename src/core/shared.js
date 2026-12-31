// 모든 모듈이 공유하는 상수와 유틸. (리드 소유 — 수정 금지)

export const VIEW = {
  W: 960,          // 기본 창 콘텐츠 크기 (논리 px)
  H: 720,
  FOCAL: 600,      // 원근 투영 초점거리
  Z_FAR: 1600,     // 적/탄 생성 깊이
  Z_BEHIND: -220,  // 이보다 뒤로 가면 제거
  MARGIN: 36,      // 창 가장자리와 플레이어 이동 한계 사이 여백
  CAM_FOLLOW: 0.12 // 카메라가 플레이어를 따라가는 비율
};

export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;

// 결정적 난수 (mulberry32)
export function createRng(seed = Date.now() >>> 0) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.range = (a, b) => a + next() * (b - a);
  next.int = (a, b) => Math.floor(next.range(a, b + 1));
  next.pick = (arr) => arr[Math.floor(next() * arr.length)];
  next.sign = () => (next() < 0.5 ? -1 : 1);
  // 제자리에서 섞고 돌려준다(Fisher–Yates)
  next.shuffle = (arr) => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };
  return next;
}

export function createEmitter() {
  const map = new Map();
  return {
    on(type, fn) {
      if (!map.has(type)) map.set(type, new Set());
      map.get(type).add(fn);
      return () => map.get(type).delete(fn);
    },
    emit(type, data = {}) {
      const set = map.get(type);
      if (set) for (const fn of set) fn(data);
    }
  };
}

// 월드 좌표(x 오른쪽, y 아래, z 깊이) → 캔버스 좌표.
// view = { cx, cy, camX, camY }  /  반환 s 는 크기 배율.
export function project(x, y, z, view) {
  const s = VIEW.FOCAL / (VIEW.FOCAL + Math.max(z, -VIEW.FOCAL * 0.75));
  return {
    x: view.cx + (x - view.camX) * s,
    y: view.cy + (y - view.camY) * s,
    s
  };
}

// 화면에 떠 있는 창형 객체(world.overlays)의 X 버튼 위치. x,y 는 게임 창 중심 기준 논리 px.
export const closeButton = (o) => ({ x: o.x + o.w / 2 - 22, y: o.y - o.h / 2 + 18, r: 20 });

/** 바람 목록 [{x, y, band}] 이 높이 y 에서 미는 힘. band: -1 위 절반, 1 아래 절반, 0(없음) 전체. 없으면 null. */
export function windAt(winds, y) {
  let wx = 0;
  let wy = 0;
  let any = false;
  for (const w of winds ?? []) {
    if (w.band && (y < 0 ? -1 : 1) !== w.band) continue;
    any = true;
    wx += w.x;
    wy += w.y;
  }
  return any ? { x: wx, y: wy } : null;
}
