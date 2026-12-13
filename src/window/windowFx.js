// world 의 'window' 이벤트를 데스크톱 창 명령으로 전달한다. desktop 이 없으면 아무것도 하지 않는다.

const STATE_STEP = 0.02;
const MAX_OVERLAYS = 14;
const NOTHING = '[[],null]';

// 화면에 보이는 단위로만 값을 잘라, 바뀐 것이 없으면 IPC 를 보내지 않게 한다
function snapshot(o) {
  const s = { id: String(o.id), kind: o.kind, x: Math.round(o.x), y: Math.round(o.y), w: o.w, h: o.h, state: o.state };
  if (o.kind === 'idiot') s.hitsLeft = o.hitsLeft;
  else if (o.kind === 'ad') s.variant = o.variant;
  else if (o.kind === 'query') {
    s.text = String(o.text);
    s.left = Math.ceil((o.left ?? 0) * 10) / 10;
    s.total = o.total ?? 0;
    s.join = o.join;
    s.rows = o.rows;
    s.cols = o.cols;
    s.terms = (o.terms ?? []).map((t) => ({ key: t.key, value: t.value, not: !!t.not }));
  }
  else if (o.kind === 'video') {
    s.progress = Math.round((o.progress ?? 0) * 100) / 100;
    s.favorites = Array.isArray(o.favorites) ? o.favorites.slice(0, 6).map(String) : [];
  } else {
    s.timeLeft = Math.ceil((o.timeLeft ?? 0) * 10) / 10;
    s.timeMax = o.timeMax ?? 0;
    if (o.kind === 'bomb') s.targetType = o.targetType;
    else {
      s.points = Math.floor(o.points ?? 0);
      s.goal = o.goal ?? 0;
    }
  }
  return s;
}

const covers = (o, c) => Math.abs(c.x - o.x) < o.w / 2 + 24 && Math.abs(c.y - o.y) < o.h / 2 + 24;

// 실제 창 위치가 x,y 와 다를 수 있는 종류는 조준점을 보내 main 이 판단하게 한다:
// 광고창은 화면에 고정되고, 랜섬웨어/영상 창은 게임 창 옆으로 옮겨질 수 있다.
const mayCover = (o, c) =>
  covers(o, c) || o.kind === 'ad' ||
  ((o.kind === 'ransom' || o.kind === 'video') && (Math.abs(c.x) > 380 || c.y < -280));

// 조각의 테두리가 잘리지 않게 바깥쪽 정수로
function pieceOf({ dst }) {
  const x = Math.floor(dst.x);
  const y = Math.floor(dst.y);
  return { x, y, w: Math.ceil(dst.x + dst.w) - x, h: Math.ceil(dst.y + dst.h) - y };
}

export function createWindowFx(desktop) {
  let enabled = true;
  let off = null;
  const sent = new Map(); // 위성 id -> 마지막으로 보낸 {hp, charge}

  let shown = NOTHING; // 마지막으로 보낸 overlay 상태

  let cut = null; // 마지막으로 보낸 창 분할 (JSON)

  const send = (cmd) => desktop?.windowCommand(cmd);

  /** 매 프레임 호출. layout = src/core/splitLayout.js 의 배치 또는 null */
  function setSplit(layout) {
    if (!desktop) return;
    const next = enabled && layout?.pieces?.length
      ? { stageW: layout.stageW, stageH: layout.stageH, pieces: layout.pieces.map(pieceOf) }
      : null;
    const key = next && JSON.stringify(next);
    if (key === cut) return;
    cut = key;
    send({ action: 'split', ...next });
  }

  /** 매 프레임 호출. list = world.overlays, cursor = 게임 창 중심 기준 조준점 또는 null */
  function syncOverlays(list, cursor) {
    if (!desktop) return;
    const items = enabled && Array.isArray(list) ? list.slice(0, MAX_OVERLAYS).map(snapshot) : [];
    // 조준점은 창에 가려질 수 있을 때만 필요하다
    const aim = cursor && items.some((o) => mayCover(o, cursor))
      ? { x: Math.round(cursor.x), y: Math.round(cursor.y) }
      : null;
    const key = JSON.stringify([items, aim]);
    if (key === shown) return;
    shown = key;
    send({ action: 'overlays', list: items, cursor: aim });
  }

  function handle(cmd) {
    if (!enabled || !desktop || !cmd) return;
    if (cmd.action === 'satelliteState') {
      // 콘텐츠가 매 프레임 보내도 IPC 는 눈에 띄게 변할 때만
      const prev = sent.get(cmd.id);
      const changed = (a, b) =>
        a !== undefined && (b === undefined || Math.abs(a - b) >= STATE_STEP || (a !== b && (a === 0 || a === 1)));
      if (prev && !changed(cmd.hp, prev.hp) && !changed(cmd.charge, prev.charge)) return;
      sent.set(cmd.id, { hp: cmd.hp ?? prev?.hp, charge: cmd.charge ?? prev?.charge });
    } else if (cmd.action === 'satellite' || cmd.action === 'closeSatellite') {
      sent.delete(cmd.id);
    } else if (cmd.action === 'closeAllSatellites') {
      sent.clear();
    }
    // world 이벤트 데이터에 섞인 객체 참조 때문에 IPC 복제가 실패하지 않도록 원시값만 보낸다
    const plain = {};
    for (const [key, value] of Object.entries(cmd)) {
      if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) plain[key] = value;
    }
    send(plain);
  }

  function reset() {
    sent.clear();
    send({ action: 'pause', paused: false });
    send({ action: 'closeAllSatellites' });
    shown = NOTHING;
    send({ action: 'closeAllOverlays' });
    cut = null;
    send({ action: 'split' });
    send({ action: 'reset', duration: 0.45 });
  }

  return {
    attach(world) {
      off?.();
      off = world.on('window', handle) ?? null;
    },
    reset,
    syncOverlays,
    setSplit,
    pause(paused) {
      send({ action: 'pause', paused: !!paused });
    },
    setEnabled(value) {
      const next = !!value;
      if (enabled && !next) reset();
      enabled = next;
    }
  };
}
