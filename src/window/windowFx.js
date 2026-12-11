// world 의 'window' 이벤트를 데스크톱 창 명령으로 전달한다. desktop 이 없으면 아무것도 하지 않는다.

const STATE_STEP = 0.02;
const MAX_OVERLAYS = 8;
const NOTHING = '[[],null]';

// 화면에 보이는 단위로만 값을 잘라, 바뀐 것이 없으면 IPC 를 보내지 않게 한다
function snapshot(o) {
  const s = { id: String(o.id), kind: o.kind, x: Math.round(o.x), y: Math.round(o.y), w: o.w, h: o.h, state: o.state };
  if (o.kind === 'idiot') s.hitsLeft = o.hitsLeft;
  else {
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

export function createWindowFx(desktop) {
  let enabled = true;
  let off = null;
  const sent = new Map(); // 위성 id -> 마지막으로 보낸 {hp, charge}

  let shown = NOTHING; // 마지막으로 보낸 overlay 상태

  const send = (cmd) => desktop?.windowCommand(cmd);

  /** 매 프레임 호출. list = world.overlays, cursor = 게임 창 중심 기준 조준점 또는 null */
  function syncOverlays(list, cursor) {
    if (!desktop) return;
    const items = enabled && Array.isArray(list) ? list.slice(0, MAX_OVERLAYS).map(snapshot) : [];
    // 조준점은 창에 가려질 때만 필요하다. 랜섬웨어 창은 옆으로 옮겨질 수 있어 가장자리 조준도 보낸다.
    const aim = cursor && items.some((o) => covers(o, cursor) || (o.kind === 'ransom' && (Math.abs(cursor.x) > 380 || cursor.y < -280)))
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
    send({ action: 'reset', duration: 0.45 });
  }

  return {
    attach(world) {
      off?.();
      off = world.on('window', handle) ?? null;
    },
    reset,
    syncOverlays,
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
