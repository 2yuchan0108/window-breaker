// 스테이지 4 의 웨이브: 터미널, 구역 1 「바이러스」, 2 「네트워크」, 3 「하드웨어」, 4 「데이터베이스」. 구역마다 보스 앞에 하나씩.
// 논리 폭탄이 떠 있는 동안에는 대상 몹이 함께 나온다: 그 몹은 피해서 나머지만 골라 쏜다.
import { VIEW } from '../core/shared.js';
import { wave, row, gates, tunnelRings, checker, scanLines, blooms } from './stages.js';
import { spawnIdiot, spawnBomb } from './overlays.js';
import { spawnWorm } from './virus.js';
import { queryRound } from './query.js';
import { calmWindow } from './boss.js';
import { spawnPackets, firewalls, spawnFiber, flock } from './network.js';

const virusRow = (n, fy) =>
  Array.from({ length: n }, (_, i) => ['virus', n === 1 ? 0 : -0.7 + (1.4 * i) / (n - 1), fy, {}, i ? 0.3 : 0]);
const trojans = (...spots) => spots.map(([fx, fy], i) => ['trojan', fx, fy, {}, i ? 0.8 : 0]);

// 편성 + 웜. 웜은 편성과 함께 들어온다.
function* mixed(w, list, worms = [], timeout = 10) {
  for (const o of worms) spawnWorm(w, o);
  yield* wave(w, list, timeout);
}

// 편성 + 패킷 행렬
function* traffic(w, list, packets = [], timeout = 10) {
  for (const o of packets) spawnPackets(w, o);
  yield* wave(w, list, timeout);
}

// 터미널 초반: 몹이 조금씩
export function* terminalWaves(w) {
  yield* mixed(w, [...virusRow(2, -0.3), ...row('drone', 2, 0.3)], [], 7);
  yield* mixed(w, [['turret', 0, -0.35], ...virusRow(2, 0.3)], [{ length: 4, fy: 0 }], 9);
  w.spawnItem('power', 0, 40, 900);
  yield* mixed(w, [...virusRow(3, 0.2), ['charger', -0.6, -0.4], ['charger', 0.6, -0.4, { wait: 1.6 }]], [], 8);
}

// 구간 안의 소제목 배너. 잠깐 숨을 돌릴 틈이 된다.
function* theme(w, title, subtitle) {
  w.emit('banner', { title, subtitle, duration: 2, style: 'spell' });
  w.emit('sfx', { name: 'glitch' });
  yield 1.2;
}

// 보급품은 지금 플레이어가 있는 곳으로 보낸다(긴 구간에서 놓치지 않게).
function supply(w, ...kinds) {
  kinds.forEach((kind, i) => w.spawnItem(kind, w.player.x + (i - (kinds.length - 1) / 2) * 50, w.player.y, 700));
}

// 웜 행렬: 좌우에서 번갈아 줄지어 지나간다.
function* wormParade(w, rows, gap = 2.2) {
  for (let i = 0; i < rows.length; i++) {
    spawnWorm(w, { fy: rows[i], dir: i % 2 ? -1 : 1 });
    yield gap;
  }
}

// 패킷 홍수: 높이를 바꿔 가며 양쪽에서
function* packetStorm(w, rows, gap = 1.4) {
  for (let i = 0; i < rows.length; i++) {
    spawnPackets(w, { fy: rows[i], dir: i % 2 ? -1 : 1 });
    yield gap;
  }
}

// 광섬유 다발: 위아래에서 번갈아 지그재그
function* fiberStorm(w, count, gap = 1.2) {
  for (let i = 0; i < count; i++) {
    spawnFiber(w, { dir: i % 2 ? 'down' : 'up', offset: i % 3 === 2 ? w.rng.range(-160, 160) : 0 });
    yield gap;
  }
}

// 트로이 매복: 네 귀퉁이에서 한꺼번에 위장한 채 다가온다.
const ambush = (spread, rise) => [[-spread, -rise], [spread, rise], [spread, -rise], [-spread, rise]]
  .map(([fx, fy], i) => ['trojan', fx, fy, {}, i ? 0.5 : 0]);

export const VIRUS_WAVES = [
  // 랜섬웨어 전: 감염 입구 → 큐브 오류 지대 → 웜 행렬
  function* (w) {
    yield* theme(w, '감염 입구', '바이러스가 몰려온다');
    yield* mixed(w, [...virusRow(3, -0.3), ...row('drone', 3, 0.35, 0.4)], [], 8);
    yield* mixed(w, [...trojans([-0.5, -0.2], [0.5, 0.2]), ['turret', 0, -0.35], ['charger', 0, 0.4, { wait: 1.8 }]], [], 10);
    spawnIdiot(w);
    yield* mixed(w, [['mine', -0.5, -0.3], ['mine', 0.5, -0.3], ['mine', 0, 0.4, {}, 1.2]],
      [{ fy: -0.35, dir: 1 }, { fy: 0.35, dir: -1 }], 10);

    yield* theme(w, '큐브 오류 지대', '깨진 벽의 틈을 찾아라');
    for (const e of virusRow(2, -0.5)) w.spawnEnemy(e[0], { x: 0, y: 0, z: VIEW.Z_FAR, fx: e[1], fy: e[2] });
    yield* gates(w, 5, '#7dff5a');
    supply(w, 'life', 'power');
    yield* tunnelRings(w, 4, '#7dff5a');

    yield* theme(w, '웜 행렬', '머리를 노려라');
    spawnIdiot(w);
    yield* wormParade(w, [-0.4, 0.3, -0.1]);
    yield* mixed(w, [['sniper', -0.8, -0.6], ['sniper', 0.8, 0.5, {}, 1]], [{ fy: 0.45, dir: -1 }], 9);
    yield* mixed(w, [['splitter', 0, -0.1], ...virusRow(3, -0.45), ['trojan', 0, 0.3, {}, 1.5], ['sniper', 0.8, -0.6]], [], 11);
  },
  // 웜 퀸 전: 논리 폭탄 → 트로이 매복 → 역류 → 감염된 둥지
  function* (w) {
    yield* theme(w, '지뢰밭 프로세스', 'Danger 창의 몹은 쏘지 마라');
    spawnBomb(w, 'virus');
    // 바이러스는 두고 드론과 포탑만 골라 쏜다
    yield* mixed(w, [...virusRow(2, -0.1), ['turret', -0.6, -0.35], ...row('drone', 3, 0.4, 0.4), ['sniper', 0.8, -0.6, {}, 1]], [], 10);
    yield* mixed(w, [['shield', 0, 0], ...trojans([-0.6, 0.3], [0.6, -0.2]), ...row('charger', 3, -0.5, 0.8, { wait: 1.2 })], [], 10);

    yield* theme(w, '트로이 매복', '아이템처럼 보여도 믿지 마라');
    supply(w, 'power', 'bomb'); // 진짜 보급품 사이로 위장한 목마가 섞여 온다
    yield* mixed(w, [...ambush(0.75, 0.5), ['drone', 0, -0.5, {}, 1]], [], 9);
    yield* mixed(w, [...ambush(0.45, 0.3), ['sniper', 0, -0.75], ...row('charger', 2, 0.1, 0.9, { wait: 1.3 })], [], 9);
    supply(w, 'life');
    spawnIdiot(w);

    yield* theme(w, '역류 구간', '웜이 거꾸로 올라온다');
    yield* wormParade(w, [0.4, -0.35], 2.5);
    yield* tunnelRings(w, 5, '#ffd84d');

    yield* theme(w, '감염된 둥지', '웜 사이로 골라 쏴라');
    spawnBomb(w, 'worm');
    yield* mixed(w, [['splitter', -0.4, -0.2], ['sniper', -0.8, -0.6], ['sniper', 0.8, -0.6, {}, 1], ...virusRow(2, 0.45)],
      [{ fy: 0.1, dir: -1 }], 11);
    yield* gates(w, 3, '#9bf6a0');
    yield* mixed(w, [['turret', -0.55, -0.2], ['turret', 0.55, -0.2], ...virusRow(3, 0.35)], [{ fy: -0.4, dir: 1 }], 11);
  },
  // 제로데이 전: 연쇄 폭탄 → 팝업 폭주 → 큐브 붕괴 → 시스템 붕괴
  function* (w) {
    yield* theme(w, '연쇄 폭탄', '대상이 계속 바뀐다');
    spawnIdiot(w);
    spawnBomb(w, 'trojan');
    yield* mixed(w, [...trojans([-0.35, 0], [0.35, 0.1]), ['shield', 0, -0.3], ['sniper', -0.8, -0.6], ...virusRow(3, 0.45), ['trojan', 0, 0.4, {}, 3]], [], 10);
    spawnBomb(w, 'virus');
    yield* mixed(w, [...virusRow(3, 0.1), ['turret', -0.65, -0.35], ['splitter', 0.5, -0.2], ...row('mine', 3, 0.55, 0.4)],
      [{ fy: -0.4, dir: -1 }], 11);
    supply(w, 'life', 'power');

    yield* theme(w, '팝업 폭주', 'X 를 눌러 시야를 되찾아라');
    for (let i = 0; i < 3; i++) spawnIdiot(w);
    yield* mixed(w, [['shield', -0.4, 0], ['shield', 0.4, 0, {}, 1], ...row('drone', 4, -0.5, 0.5)], [], 10);
    yield* mixed(w, [['turret', 0, -0.35], ['splitter', -0.5, 0.3], ...row('mine', 3, 0.5, 0.6)], [], 9);

    yield* theme(w, '큐브 붕괴', '칸을 옮겨 다녀라');
    supply(w, 'bomb');
    yield* checker(w, 4, '#9bf6a0');
    yield* scanLines(w, 4);
    yield* blooms(w, 2, '#7dff5a');

    yield* theme(w, '시스템 붕괴', '마지막 감염 파동');
    supply(w, 'life');
    spawnBomb(w, 'worm');
    yield* mixed(w, [['shield', -0.45, 0], ['turret', 0.55, -0.3], ['sniper', 0, -0.75, {}, 1], ['trojan', 0, 0.3, {}, 1],
      ...row('charger', 3, 0.6, 0.7, { wait: 1.6 })], [{ fy: 0, dir: 1 }, { fy: -0.5, dir: -1 }], 13);
  }
];

// ── 네트워크 ──
export const NETWORK_WAVES = [
  // 멀티태스크 전: 접속 → 스팸 → 방화벽
  function* (w) {
    yield* theme(w, '접속 시도', '패킷이 쏟아진다');
    yield* traffic(w, row('drone', 3, -0.35), [{ fy: 0.1, dir: 1 }], 8);
    yield* theme(w, '광섬유 구간', '아래위에서 지그재그로 들어온다');
    yield* fiberStorm(w, 4);
    yield* traffic(w, [['turret', 0, -0.3]], [{ fy: -0.5, dir: -1 }], 9);

    yield* theme(w, '스팸 폭격', '본체를 부숴야 광고가 닫힌다');
    yield* traffic(w, [['spam', -0.5, -0.4], ['charger', 0.5, 0.2, { wait: 1.5 }], ['charger', -0.2, 0.4, { wait: 2.4 }]], [], 11);
    yield* traffic(w, [['spam', 0.55, -0.35], ...row('drone', 3, 0.35, 0.4), ['sniper', -0.8, -0.6]], [], 11);
    supply(w, 'life', 'power');

    yield* theme(w, '방화벽', '구멍을 막은 벽돌을 부숴라 (안 되면 대시)');
    yield* firewalls(w, 3);
    yield* traffic(w, [['splitter', 0, -0.1], ['spam', 0, -0.6]], [{ fy: 0.4, dir: -1 }], 11);
    yield* theme(w, '트위터 습격', '돌격하는 새는 쏘아야만 막을 수 있다');
    yield* flock(w, { share: 0.65 });
  },
  // 유튜브 전: 지연(웜) → 패킷 홍수 → 광고 숲
  function* (w) {
    yield* theme(w, '지연 구간', '웜이 있는 동안 모든 것이 느려진다');
    yield* mixed(w, [['spam', -0.6, -0.45], ...row('drone', 3, 0.35, 0.4)], [{ fy: -0.1, dir: 1 }], 8);
    yield* traffic(w, [['turret', -0.55, -0.2], ['turret', 0.55, -0.2]], [{ fy: 0.3, dir: 1 }], 9);

    yield* flock(w);

    yield* theme(w, '패킷 홍수', '줄 사이를 지나가라');
    supply(w, 'life', 'bomb');
    yield* packetStorm(w, [-0.55, 0.15, -0.2, 0.55, -0.4, 0.35]);
    yield* firewalls(w, 2);
    yield* fiberStorm(w, 6, 1.0);
    yield* tunnelRings(w, 3, '#48dbfb');

    yield* theme(w, '광고 숲', '가린 화면 너머를 읽어라');
    supply(w, 'power');
    yield* traffic(w, [['spam', -0.55, -0.3], ['spam', 0.55, -0.3, {}, 1], ...row('mine', 3, 0.45, 0.5)], [], 11);
    yield* flock(w, { share: 0.8 });
    yield* traffic(w, [['shield', -0.4, 0], ['turret', 0.5, -0.3], ['spam', 0, -0.6]], [{ fy: 0.2, dir: 1 }], 11);
  },
  // 디도스 전: 트래픽 폭증 → 이중 방화벽 → 마비
  function* (w) {
    yield* theme(w, '트래픽 폭증', '요청이 몰려온다');
    yield* traffic(w, [['spam', 0, -0.55], ['turret', -0.65, -0.2], ['turret', 0.65, -0.2]], [{ fy: 0.35, dir: 1 }], 11);
    yield* packetStorm(w, [-0.5, 0.45, 0, -0.3], 1.2);
    yield* fiberStorm(w, 8, 0.9);
    supply(w, 'life', 'power');

    yield* theme(w, '방화벽 연속 구간', '벽돌을 부수거나 대시로 뚫어라');
    yield* firewalls(w, 3);

    yield* theme(w, '대규모 습격', '새 떼가 온다');
    yield* flock(w);

    yield* theme(w, '회선 마비', '느려진 사이에 골라 쏴라');
    supply(w, 'life', 'bomb');
    yield* mixed(w, [['spam', -0.5, -0.4], ...row('drone', 3, 0.4, 0.4)], [{ fy: 0, dir: 1 }], 8);
    yield* traffic(w, [['shield', 0, -0.1], ['turret', -0.65, -0.3], ['spam', 0.65, -0.4], ['splitter', 0.4, 0.2], ...row('charger', 3, 0.5, 0.7, { wait: 1.6 })],
      [{ fy: -0.55, dir: -1 }, { fy: 0.2, dir: 1 }], 13);
  }
];

// ── 하드웨어 ── 총이 달아오른다: 끊어 쏘고, 필요한 것부터 부순다.
const batteries = (...spots) => spots.map(([fx, fy], i) => ['battery', fx, fy, {}, i ? 0.5 : 0]);
const usbs = (n, fy) => row('usb', n, fy, 0.9, { wait: 1.0 });
const fanAt = (fx, fy = -0.2, stay = 12) => ['fan', fx, fy, { stay }];

export const HARDWARE_WAVES = [
  // CPU 전: 부팅 → 냉각 → 배터리
  function* (w) {
    yield* theme(w, '전원 투입', '총이 달아오른다. 끊어 쏴라');
    yield* wave(w, [...row('drone', 4, -0.3), ...usbs(2, 0.3)], 9);
    yield* wave(w, [['turret', 0, -0.35], ...usbs(3, 0.15)], 10);

    yield* theme(w, '냉각 팬', '바람이 밀지만 총은 식는다');
    yield* wave(w, [fanAt(-0.75), ...row('drone', 4, 0.35, 0.4), ['sniper', 0.8, -0.6, {}, 1]], 11);
    yield* gates(w, 3, '#a0e7ff');
    supply(w, 'life', 'power');

    yield* theme(w, '배터리 창고', '터진 자리에 전기가 남는다');
    yield* wave(w, [...batteries([-0.55, -0.35], [0.55, -0.35], [0, 0.2]), ['charger', 0, -0.6, { wait: 1.6 }]], 11);
    yield* tunnelRings(w, 6, '#ffe066');
    yield* wave(w, [...batteries([-0.7, 0.3], [0.7, 0.3]), ['splitter', 0, -0.1], ...usbs(2, -0.45)], 11);
    yield* wave(w, [fanAt(0.75), ...batteries([-0.4, 0], [0.1, -0.4]), ...row('mine', 3, 0.5, 0.4)], 11);
  },
  // GPU 전: USB 소켓 → 바람 골짜기 → 과전류
  function* (w) {
    yield* theme(w, 'USB 소켓', '두 번째가 진짜다');
    yield* wave(w, [...usbs(4, -0.3), ['turret', 0, 0.2]], 11);
    yield* wave(w, [...usbs(3, 0.35), ['shield', 0, -0.1], ['sniper', -0.8, -0.6]], 11);
    supply(w, 'life', 'bomb');

    yield* theme(w, '바람 골짜기', '바람의 방향이 바뀐다');
    yield* wave(w, [fanAt(-0.75, -0.3, 8), ...batteries([0.5, -0.3], [0.2, 0.35]), ...row('drone', 3, 0.1, 0.4)], 10);
    yield* wave(w, [fanAt(0.75, 0.2, 8), ...usbs(3, -0.4), ['splitter', -0.4, 0.1]], 10);
    yield* gates(w, 3, '#a0e7ff');
    supply(w, 'power');

    yield* theme(w, '과전류', '장판 사이에서 쉬어 가라');
    yield* tunnelRings(w, 2, '#ff9f43');
    yield* wave(w, [...batteries([-0.65, -0.4], [0.65, -0.4], [-0.35, 0.3], [0.35, 0.3])], 10);
    yield* wave(w, [['turret', -0.55, -0.2], ['turret', 0.55, -0.2], ...usbs(3, 0.45)], 11);
  },
  // 전원 전: 폭풍 → 합선 → 비상
  function* (w) {
    yield* theme(w, '냉각 폭풍', '팬을 남길지 부술지 골라라');
    yield* wave(w, [fanAt(-0.75, -0.35), fanAt(0.75, 0.3, 7), ...row('drone', 4, 0, 0.4), ['sniper', 0, -0.75, {}, 1]], 11);
    yield* wave(w, [fanAt(0.75, -0.3), ...usbs(4, 0.3), ['shield', -0.4, 0]], 11);
    yield* blooms(w, 2, '#ffe066');
    supply(w, 'life', 'power');

    yield* theme(w, '합선', '연쇄 방전');
    yield* wave(w, [...batteries([-0.7, 0], [0, -0.45], [0.7, 0], [0, 0.4]), ['turret', 0, -0.1]], 11);
    yield* wave(w, [['splitter', -0.5, 0.1], ['splitter', 0.5, 0.1], ...batteries([-0.3, -0.4], [0.3, -0.4])], 11);
    yield* tunnelRings(w, 7, '#ff9f43');
    supply(w, 'life', 'bomb');

    yield* theme(w, '비상 전원', '마지막 장치들');
    yield* wave(w, [fanAt(-0.75, 0), ['shield', 0, -0.1], ['turret', 0.6, -0.35], ...usbs(3, 0.5)], 11);
    yield* wave(w, [...batteries([-0.5, -0.3], [0.5, 0.3]), ['sniper', -0.8, -0.6], ['sniper', 0.8, -0.6, {}, 1],
      ...row('charger', 3, 0.6, 0.7, { wait: 1.6 }), ...usbs(2, -0.45)], 13);
  }
];

// ── 데이터베이스 ── 쿼리를 읽고, 중복은 둘 다, NULL 은 조준으로 찾고, 주사기는 쏘아 떨어뜨린다.
const dupes = (fy, fx = -0.45, delay = 0) => ['dupe', fx, fy, {}, delay];

function* queries(w, count, level) {
  for (let i = 0; i < count; i++) {
    yield* queryRound(w, level);
    yield 0.7;
  }
}

// 몹이 떠 있는 채로 쿼리가 온다
function* queriesWith(w, list, count, level) {
  for (const [type, fx, fy] of list) w.spawnEnemy(type, { x: 0, y: 0, z: VIEW.Z_FAR, fx, fy });
  yield 1.0;
  yield* queries(w, count, level);
}

export const DATABASE_WAVES = [
  // 데드락 전: 접속 → 쿼리 입문 → NULL
  function* (w) {
    yield* theme(w, '테이블 접속', '똑같은 둘은 함께 없애라');
    yield* wave(w, [dupes(-0.3), ...row('drone', 3, 0.35, 0.4)], 9);
    yield* wave(w, [['turret', 0, -0.35], dupes(0.2, -0.6)], 10);

    yield* theme(w, '쿼리 입문', '문장을 읽고 안전한 칸으로');
    yield* queries(w, 2, 1);
    supply(w, 'life', 'power');

    yield* theme(w, 'NULL 참조', '조준을 대면 드러난다');
    yield* wave(w, [['nullobj', -0.55, -0.3], ['nullobj', 0.55, -0.3, {}, 0.6], ...row('drone', 3, 0.3, 0.4)], 11);
    yield* gates(w, 3, '#c77dff');
    yield* wave(w, [dupes(-0.4), dupes(0.35, -0.65, 1), ['nullobj', 0, -0.1]], 11);
    yield* wave(w, [['splitter', 0, -0.2], dupes(0.3), ['charger', 0, 0.5, { wait: 1.5 }]], 11);
    yield* queriesWith(w, [['drone', -0.6, -0.5], ['drone', 0.6, -0.5]], 1, 1);
  },
  // 백업 서버 전: 색인 → 인젝션 → 조건 쿼리
  function* (w) {
    yield* theme(w, '색인 작업', '지나온 자리가 한꺼번에 터진다');
    yield* wave(w, [['index', 0, -0.4], ...row('drone', 4, 0.3, 0.4)], 11);
    yield* wave(w, [['index', -0.6, -0.2], dupes(0.2, -0.5), ['turret', 0.6, -0.35]], 11);

    yield* theme(w, 'SQL 인젝션', '주사기는 쏘아 떨어뜨려라');
    yield* wave(w, [['injector', -0.6, -0.35], ['injector', 0.6, -0.35, {}, 1], ...row('mine', 3, 0.45, 0.5)], 11);
    supply(w, 'life', 'bomb', 'power');
    yield* tunnelRings(w, 4, '#c77dff');

    yield* theme(w, '조건 검색', 'AND 와 NOT 을 읽어라');
    yield* queries(w, 2, 2);
    yield* wave(w, [['injector', 0, -0.5], ['nullobj', -0.55, 0.2], ['nullobj', 0.55, 0.2], ['shield', 0, 0]], 11);
    yield* wave(w, [dupes(-0.35), ['index', 0, -0.1, {}, 1], ['sniper', 0.8, -0.6], ...row('charger', 2, 0.5, 0.8, { wait: 1.4 })], 11);
    yield* gates(w, 3, '#c77dff');
    yield* wave(w, [['index', 0.55, -0.35], ['injector', -0.55, -0.35], dupes(0.3, -0.35), ...row('drone', 3, 0.5, 0.4)], 11);
  },
  // DROP TABLE 전: 무결성 붕괴 → 트랜잭션 → 마지막 질의
  function* (w) {
    yield* theme(w, '무결성 붕괴', '깨진 데이터가 몰려온다');
    yield* wave(w, [dupes(-0.4), dupes(0.3, -0.7, 0.8), ['index', 0, -0.1], ['sniper', 0.8, -0.6]], 11);
    yield* wave(w, [['injector', -0.65, -0.3], ['turret', 0.55, -0.2], ['nullobj', 0, 0.3], ...row('drone', 3, -0.5, 0.4)], 11);
    yield* blooms(w, 2, '#c77dff');
    supply(w, 'life', 'power');

    yield* theme(w, '트랜잭션', '몹 사이에서도 문장을 읽어라');
    yield* queriesWith(w, [['nullobj', -0.7, -0.4], ['nullobj', 0.7, -0.4]], 1, 2);
    yield* queries(w, 1, 3);
    yield* tunnelRings(w, 4, '#c77dff');
    yield* wave(w, [['index', -0.55, -0.35], ['index', 0.55, -0.35, {}, 1.2], ['splitter', 0, 0.2]], 11);
    supply(w, 'life', 'bomb');

    yield* theme(w, '마지막 질의', '테이블이 통째로 흔들린다');
    yield* wave(w, [['injector', 0, -0.5], dupes(0.1, -0.6), ['shield', 0, -0.1], ['turret', 0.65, -0.35]], 11);
    yield* wave(w, [['injector', -0.6, -0.4], ['injector', 0.6, -0.4, {}, 1], ['nullobj', 0, 0.35], ['index', 0, -0.2],
      ...row('charger', 3, 0.6, 0.7, { wait: 1.6 })], 12);
  }
];

// ── 터미널의 잔여 웨이브 ── 두 구역을 깬 뒤, 깨지 않은 구역의 몹이 터미널까지 번진다. 구역당 60~80초.
// 구역의 창 기믹은 한두 개만 섞는다. (과열·웜 감속은 world.residue 를 보고 effects.js 가 켠다)
export const RESIDUE_WAVES = {
  virus: function* (w) {
    yield* theme(w, '감염 잔재', '바이러스가 터미널까지 번졌다');
    yield* mixed(w, [...virusRow(3, -0.3), ...row('drone', 3, 0.35, 0.4), ...trojans([-0.5, 0.1], [0.5, -0.2])], [{ fy: 0.3, dir: 1 }], 10);
    yield* gates(w, 4, '#7dff5a');
    yield* theme(w, '남은 폭탄', 'Danger 창의 몹은 쏘지 마라');
    spawnBomb(w, 'virus');
    spawnIdiot(w);
    yield* mixed(w, [...virusRow(2, -0.1), ['turret', -0.6, -0.35], ['shield', 0, 0], ...row('charger', 3, 0.5, 0.7, { wait: 1.4 })], [], 11);
    supply(w, 'life', 'power');
    yield* wormParade(w, [-0.4, 0.35, -0.05]);
    yield* mixed(w, [['splitter', -0.4, -0.2], ['splitter', 0.4, -0.2, {}, 1], ...trojans([-0.7, 0.4], [0.7, 0.4])], [{ fy: 0.1, dir: -1 }], 11);
    yield* tunnelRings(w, 5, '#7dff5a');
    yield* mixed(w, [['turret', 0, -0.35], ['sniper', -0.8, -0.6], ['sniper', 0.8, -0.6, {}, 1], ...virusRow(3, 0.45)], [{ fy: -0.45, dir: 1 }], 11);
  },
  network: function* (w) {
    yield* theme(w, '열린 연결', '패킷이 터미널로 흘러든다');
    yield* traffic(w, row('drone', 4, -0.35), [{ fy: 0.15, dir: 1 }, { fy: -0.5, dir: -1 }], 10);
    yield* fiberStorm(w, 3, 1.0);
    yield* theme(w, '스팸과 지연', '웜이 있는 동안 모든 것이 느려진다');
    yield* mixed(w, [['spam', -0.55, -0.4], ['turret', 0.55, -0.2], ...row('drone', 3, 0.4, 0.4)], [{ fy: 0, dir: 1 }], 10);
    supply(w, 'life', 'power');
    yield* firewalls(w, 3);
    yield* packetStorm(w, [-0.5, 0.2, -0.15, 0.4]);
    yield* theme(w, '새 떼', '돌격하는 새는 쏘아서 막아라');
    yield* flock(w, { share: 0.7 });
    yield* traffic(w, [['splitter', 0, -0.1], ['turret', -0.6, -0.3], ...row('charger', 3, 0.5, 0.7, { wait: 1.4 })], [{ fy: 0.35, dir: -1 }], 11);
    yield* tunnelRings(w, 2, '#48dbfb');
  },
  hardware: function* (w) {
    yield* theme(w, '장치 잔류 전류', '총이 달아오른다. 끊어 쏴라');
    yield* wave(w, [...row('drone', 4, -0.3), ...usbs(3, 0.3)], 10);
    yield* wave(w, [fanAt(-0.75), ['turret', 0.4, -0.35], ...usbs(2, 0.1)], 11);
    yield* gates(w, 4, '#ff9f43');
    supply(w, 'life', 'power');
    yield* theme(w, '배터리 폭주', '터진 자리에 전기가 남는다');
    yield* wave(w, [...batteries([-0.55, -0.35], [0.55, -0.35], [0, 0.2]), ...row('charger', 3, -0.5, 0.8, { wait: 1.5 })], 11);
    yield* tunnelRings(w, 6, '#ffe066');
    yield* wave(w, [...batteries([-0.7, 0.3], [0.7, 0.3]), ['splitter', 0, -0.1], ...usbs(3, -0.45)], 11);
    yield* wave(w, [['shield', 0, -0.1], ['turret', -0.6, -0.35], ...usbs(3, 0.45), ...row('mine', 3, 0.55, 0.4)], 11);
  },
  database: function* (w) {
    yield* theme(w, '새어 나온 기록', '똑같은 둘은 함께 없애라');
    yield* wave(w, [dupes(-0.3), ...row('drone', 3, 0.35, 0.4), ['turret', 0, -0.35]], 10);
    yield* wave(w, [['index', 0, -0.4], ['nullobj', -0.55, 0.1], ['nullobj', 0.55, 0.1, {}, 0.6]], 11);
    yield* theme(w, '마지막 질의', '문장을 읽고 안전한 칸으로');
    yield* queries(w, 2, 2);
    calmWindow(w);
    supply(w, 'life', 'power');
    yield* wave(w, [['injector', -0.6, -0.35], ['injector', 0.6, -0.35, {}, 1], dupes(0.3), ...row('mine', 3, 0.5, 0.5)], 11);
    yield* gates(w, 3, '#c77dff');
    yield* wave(w, [['index', -0.55, -0.3], dupes(0.25, -0.5), ['shield', 0, 0], ['sniper', 0.8, -0.6], ...row('charger', 2, 0.5, 0.8, { wait: 1.4 })], 11);
    yield* tunnelRings(w, 4, '#c77dff');
  }
};
