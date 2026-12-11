// world 의 'window' 이벤트를 데스크톱 창 명령으로 전달한다. desktop 이 없으면 아무것도 하지 않는다.

const STATE_STEP = 0.02;

export function createWindowFx(desktop) {
  let enabled = true;
  let off = null;
  const sent = new Map(); // 위성 id -> 마지막으로 보낸 {hp, charge}

  const send = (cmd) => desktop?.windowCommand(cmd);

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
    send({ action: 'reset', duration: 0.45 });
  }

  return {
    attach(world) {
      off?.();
      off = world.on('window', handle) ?? null;
    },
    reset,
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
