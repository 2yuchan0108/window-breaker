// 게임 엔진: 플레이어, 탄, 적, 장판, 아이템, 판정, 점수. DOM 의존 없음.
import { VIEW, clamp, createRng, createEmitter, windAt } from './shared.js';

// 손맛 관련 수치는 전부 여기서 조정한다.
export const TUNE = {
  speed: 470,
  focusSpeed: 210,
  accel: 20,            // 속도가 목표값에 붙는 빠르기 (1/s)
  decel: 26,
  dashSpeed: 1300,
  dashTime: 0.15,
  dashInvuln: 0.26,
  dashCooldown: 0.85,
  dashBuffer: 0.12,     // 쿨다운 직전에 누른 대시를 기억하는 시간
  hitR: 6,
  grazeR: 36,
  hitInvuln: 1.8,
  hitClearR: 150,       // 피격 시 주변 탄 정리 반경

  fireInterval: 0.085,
  odFireInterval: 0.062,
  odDamage: 1.4,
  odDuration: 6,
  shotSpeed: 2400,
  homingSpeed: 1500,
  assistRadius: 64,     // 적 반경 + 이 값 안의 샷은 살짝 끌려간다
  assistSpeed: 230,

  comboTime: 3,
  grazeScore: 20,
  grazeGauge: 0.025,

  bombTime: 1.0,
  bombInvuln: 2.2,
  bombDamage: 20,       // 첫 타
  bombTickDamage: 8,    // 이후 폭탄이 끝날 때까지 0.2초마다
  maxBombs: 6,

  maxBullets: 2500,
  itemSpeed: 460,
  magnetR: 140,
  pickupR: 34,
  itemLinger: 6
};

// 파워 단계별 샷 구성. [x오프셋, vx, 데미지]
const VOLLEYS = [
  null,
  { main: [[-9, 0, 1], [9, 0, 1]], side: [], homingEvery: 0 },
  { main: [[-14, 0, 1], [0, 0, 1], [14, 0, 1]], side: [], homingEvery: 0 },
  { main: [[-14, 0, 1], [0, 0, 1], [14, 0, 1]], side: [[-26, -80, 0.7], [26, 80, 0.7]], homingEvery: 0 },
  { main: [[-14, 0, 1], [0, 0, 1], [14, 0, 1]], side: [[-26, -80, 0.7], [26, 80, 0.7]], homingEvery: 3 },
  {
    main: [[-18, 0, 1], [-6, 0, 1], [6, 0, 1], [18, 0, 1]],
    side: [[-28, -70, 0.7], [28, 70, 0.7], [-34, -170, 0.6], [34, 170, 0.6]],
    homingEvery: 2
  }
];
const HOMING_DAMAGE = 0.6;
const SHOT_R = { main: 14, side: 12, homing: 16 };
const MAX_CLEAR_FX = 120;

function compact(arr) {
  let n = 0;
  for (let i = 0; i < arr.length; i++) {
    const o = arr[i];
    if (!o.dead) arr[n++] = o;
  }
  arr.length = n;
}

function segmentDist2(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? clamp(((px - x1) * dx + (py - y1) * dy) / len2, 0, 1) : 0;
  const ex = px - (x1 + dx * t);
  const ey = py - (y1 + dy * t);
  return ex * ex + ey * ey;
}

export function createWorld({ difficulty = 'normal', seed, content }) {
  const emitter = createEmitter();
  const diff = content.DIFFICULTIES[difficulty] ?? content.DIFFICULTIES.normal;
  const bounds = { halfW: VIEW.W / 2 - VIEW.MARGIN, halfH: VIEW.H / 2 - VIEW.MARGIN };

  const player = {
    x: 0, y: bounds.halfH * 0.4, vx: 0, vy: 0,
    hp: diff.playerHp, maxHp: diff.playerHp,
    bombs: diff.bombs, power: 1,
    overdrive: 0, overdriveTime: 0,
    invuln: 1.2, hitInvuln: 0,
    dashTime: 0, dashCooldown: 0, bombTime: 0,
    dashLock: 0, bombLock: 0, // 남은 시간 동안 대시/폭탄 사용 불가
    heat: 0, overheat: 0,     // 과열 구역에서의 총 온도(0~1)와 사격 불가 시간
    confused: 0,              // 남은 시간 동안 좌우 조작이 반대
    frozen: false,            // 버퍼링: 이동·대시 불가, 장판도 함께 멈춘다
    focus: false, hitR: TUNE.hitR, grazeR: TUNE.grazeR,
    firing: false, alive: true
  };

  let director = null;
  let fireTimer = 0;
  let volley = 0;
  let dashBuffer = 0;
  let dashX = 0;
  let dashY = 0;
  let bombTick = 0;
  let clearFxLeft = MAX_CLEAR_FX;
  const sfxReady = {};

  const world = {
    on: emitter.on,
    emit: emitter.emit,
    rng: createRng(seed),
    t: 0,
    get time() { return this.t; },
    diff,
    difficulty,
    bounds,
    state: 'playing',
    startStage: 0,
    god: false,
    player,
    bullets: [],
    shots: [],
    enemies: [],
    overlays: [], // 창형 객체 (콘텐츠가 관리)
    portals: [],  // 포탈 (콘텐츠가 관리)
    click: null,  // 이번 프레임의 클릭 위치 (게임 창 중심 기준)
    timeScale: 1,   // 전체 감속 (0.1~1)
    bulletTime: 1,  // 적 탄만의 시간: 0 = 정지, 음수 = 되감기, 1 초과 = 배속
    heatEnabled: false, // 계속 쏘면 과열
    wind: null,     // {x, y} 플레이어를 미는 바람 (단위/초)
    tilt: 0,        // 화면 기울기(라디안) — 그리기와 조작 변환용
    darkness: 0,    // 0~1, 커서 주변만 보이는 어둠
    quiet: false,   // true 인 동안 새 적 탄이 생기지 않는다 (조건을 읽는 시간)
    query: null,    // 화면에 띄울 쿼리 {text, left(남은 초)}
    erased: [],     // 지워진 화면 영역 [{x,y,w,h}] (게임 창 중심 기준 좌상단 좌표)
    hudHidden: null, // 지워진 HUD {vitals, reticle, score, power}
    split: null,    // 창 분할 {x, y, gap} (게임 창 중심 기준 화면 좌표, 선이 없는 축은 null)
    checkpoint: null, // 이어하기로 시작할 때의 중간 저장 (콘텐츠가 읽는다)
    splitWindow,
    unsplit,
    restore,
    hazards: [],
    items: [],
    supports: [],   // 떠다니는 지원 아이콘 (content/support.js)
    buffs: { shield: 0, scan: 0, slow: 0, helper: 0 },
    bulletSlow: 1,  // 감속 효과의 적 탄 속도 배율
    boss: null,
    score: 0,
    combo: 0,
    comboTimer: 0,
    hiCombo: 0,
    graze: 0,
    stageIndex: 0,
    stats: { kills: 0, shotsFired: 0, hits: 0, timeSec: 0, bombsUsed: 0, damageTaken: 0 },
    setBounds,
    update,
    spawnBullet,
    spawnEnemy,
    spawnHazard,
    spawnItem,
    clearBullets,
    damageEnemy,
    damagePlayer,
    killEnemy,
    spawnSupport,
    damageSupport,
    win
  };

  // 지원 아이콘은 content 가 SUPPORTS 를 내보낼 때만 있다
  const support = content.SUPPORTS ?? null;
  support?.initSupports(world, seed);
  function spawnSupport(kind, o) { return support?.spawnSupport(world, kind, o) ?? null; }
  function damageSupport(u, amount) { return support?.damageSupport(world, u, amount) ?? false; }

  const emit = emitter.emit;
  const fx = (kind, x, y, z, extra) => emit('fx', { kind, x, y, z, ...extra });
  const shake = (power, duration) => emit('shake', { power, duration });

  // 같은 효과음이 한 프레임에 수십 번 겹치지 않게 간격을 둔다.
  function sfx(name, gap = 0) {
    if (gap > 0) {
      if (world.t < (sfxReady[name] ?? 0)) return;
      sfxReady[name] = world.t + gap;
    }
    emit('sfx', { name });
  }

  function addScore(base) {
    // 결과가 확정된 뒤에는 점수가 변하지 않는다 (main.js 는 state 이벤트 시점의 점수를 저장한다).
    if (world.state !== 'playing') return;
    const comboMul = 1 + Math.min(world.combo, 100) * 0.02;
    const odMul = player.overdriveTime > 0 ? 1.5 : 1;
    world.score += Math.round(base * comboMul * odMul);
  }

  // ---------------------------------------------------------------- 창 분할 / 이어하기
  // z=0 의 화면 위치는 카메라가 따라가는 만큼 덜 움직인다
  const SCREEN = 1 - VIEW.CAM_FOLLOW;
  const SPLIT_PAD = 18;
  let side = { x: 1, y: 1 };

  function splitWindow({ x = null, y = null, gap = 56 } = {}) {
    world.split = { x, y, gap };
    const reach = gap / 2 + SPLIT_PAD;
    let caught = false;
    for (const axis of ['x', 'y']) {
      const line = world.split[axis];
      if (line === null) continue;
      const at = player[axis] * SCREEN;
      side[axis] = at < line ? -1 : 1;
      if (Math.abs(at - line) < reach) caught = true;
    }
    // 선에 걸쳐 있었다면 잘리는 피해를 입고 가까운 조각으로 밀려난다
    if (caught) damagePlayer(2, 'split', { force: true });
    confineToPiece();
    return caught;
  }

  function unsplit() {
    world.split = null;
  }

  function confineToPiece() {
    const cut = world.split;
    if (!cut) return;
    for (const axis of ['x', 'y']) {
      if (cut[axis] === null) continue;
      const limit = (cut[axis] + side[axis] * (cut.gap / 2 + SPLIT_PAD)) / SCREEN;
      if (side[axis] < 0 ? player[axis] > limit : player[axis] < limit) player[axis] = limit;
    }
  }

  function restore({ score, power, bombs } = {}) {
    if (Number.isFinite(score)) world.score = score;
    if (Number.isFinite(power)) player.power = clamp(power, 1, 5);
    if (Number.isFinite(bombs)) player.bombs = Math.max(player.bombs, bombs);
  }

  function setBounds(halfW, halfH) {
    bounds.halfW = Math.max(40, halfW);
    bounds.halfH = Math.max(40, halfH);
    player.x = clamp(player.x, -bounds.halfW, bounds.halfW);
    player.y = clamp(player.y, -bounds.halfH, bounds.halfH);
  }

  // ---------------------------------------------------------------- 생성

  function spawnBullet(o) {
    const b = {
      x: 0, y: 0, z: VIEW.Z_FAR, vx: 0, vy: 0, vz: -400,
      r: 10, kind: 'orb', color: '#ff4d8d',
      ...o,
      age: 0, grazed: false, dead: false
    };
    if (world.quiet) {
      b.dead = true;
      return b;
    }
    b.prevZ = b.z;
    // 상한을 넘으면 목록에 넣지 않고 죽은 객체를 돌려준다.
    if (world.bullets.length >= TUNE.maxBullets) b.dead = true;
    else world.bullets.push(b);
    return b;
  }

  function spawnEnemy(type, o = {}) {
    const def = content.ENEMY_TYPES[type];
    if (!def) throw new Error(`unknown enemy type: ${type}`);
    const e = {
      type,
      x: 0, y: 0, z: VIEW.Z_FAR, vx: 0, vy: 0, vz: 0,
      r: def.r, hp: def.hp, score: def.score, sprite: def.sprite, color: def.color,
      isBoss: !!def.isBoss, invulnerable: false, data: {},
      ...o,
      age: 0, hitFlash: 0, dead: false
    };
    e.maxHp = o.maxHp ?? e.hp;
    e.prevZ = e.z;
    world.enemies.push(e);
    if (e.isBoss) world.boss = e;
    def.init?.(e, world, o);
    return e;
  }

  function spawnHazard(o) {
    const h = {
      shape: 'circle', warn: 1.0, active: 0.4, color: '#ff3355', damage: 1,
      ...o,
      age: 0, firing: false, dead: false
    };
    world.hazards.push(h);
    return h;
  }

  function spawnItem(kind, x = 0, y = 0, z = 400) {
    const it = {
      kind, x, y, z: Math.max(0, z),
      vx: world.rng.range(-50, 50), vy: world.rng.range(-50, 50), vz: -TUNE.itemSpeed,
      age: 0, linger: 0, magnet: false, dead: false
    };
    world.items.push(it);
    return it;
  }

  // ---------------------------------------------------------------- 피해 / 처치

  function removeBullet(b, toScore) {
    b.dead = true;
    if (toScore && world.state === 'playing') world.score += 10;
    if (clearFxLeft > 0) {
      clearFxLeft--;
      fx('clearBullet', b.x, b.y, b.z, { color: b.color });
    }
  }

  function clearBullets({ toScore = false } = {}) {
    passed.length = 0;
    for (const b of world.bullets) {
      if (!b.dead) removeBullet(b, toScore);
    }
  }

  function damageEnemy(e, amount) {
    if (!e || e.dead || !(amount > 0)) return false;
    if (e.invulnerable) {
      // 피하는 보스(JACKPOT 등)가 "빗나감" 연출을 할 수 있게 알린다
      content.ENEMY_TYPES[e.type]?.onMiss?.(e, amount, world);
      return false;
    }
    e.hp -= amount;
    e.hitFlash = 0.08;
    content.ENEMY_TYPES[e.type]?.onDamage?.(e, amount, world);
    if (!e.isBoss && e.hp <= 0 && !e.dead) killEnemy(e);
    return true;
  }

  // dropTable: ['power', ...] 또는 [{kind, chance=1, count=1}] 또는 {kind: chance}
  function dropItems(e) {
    const rng = world.rng;
    const table = e.dropTable ?? content.ENEMY_TYPES[e.type]?.dropTable;
    const drop = (kind) => spawnItem(
      kind,
      e.x + rng.range(-e.r, e.r) * 0.6,
      e.y + rng.range(-e.r, e.r) * 0.6,
      e.z
    );
    if (Array.isArray(table)) {
      for (const d of table) {
        if (typeof d === 'string') drop(d);
        else if (rng() < (d.chance ?? 1)) for (let i = 0; i < (d.count ?? 1); i++) drop(d.kind);
      }
    } else if (table) {
      for (const kind in table) if (rng() < table[kind]) drop(kind);
    } else if (e.isBoss) {
      for (let i = 0; i < 6; i++) drop('score');
      drop('power');
      drop('power');
      drop('bomb');
      drop('life');
    } else {
      const roll = rng();
      if (roll < 0.1) drop('power');
      else if (roll < 0.115) drop('bomb');
      else if (roll < 0.123) drop('life');
      else if (roll < 0.4) drop('score');
    }
  }

  function killEnemy(e) {
    if (!e || e.dead) return;
    e.dead = true;
    world.stats.kills++;
    world.combo++;
    world.comboTimer = TUNE.comboTime;
    world.hiCombo = Math.max(world.hiCombo, world.combo);
    addScore(e.score ?? 0);
    gainOverdrive(e.isBoss ? 0.25 : 0.01);
    dropItems(e);

    const color = e.color;
    if (e.isBoss) {
      if (world.boss === e) world.boss = null;
      clearBullets({ toScore: true });
      for (const h of world.hazards) h.dead = true;
      fx('bossDeath', e.x, e.y, e.z, { color, size: e.r });
      sfx('bossDie');
      shake(18, 0.9);
      emit('hitstop', { duration: 0.22 });
      emit('flash', { color: '#ffffff', duration: 0.35 });
    } else {
      const big = e.r >= 45;
      fx('explosion', e.x, e.y, e.z, { color, size: e.r });
      sfx(big ? 'bigExplode' : 'explode', 0.04);
      if (big) {
        shake(6, 0.2);
        emit('hitstop', { duration: 0.05 });
      }
    }
    content.ENEMY_TYPES[e.type]?.onDeath?.(e, world);
  }

  // force: 피격 무적을 무시한다 (시간 초과 벌칙 등 피할 수 없는 피해)
  function damagePlayer(amount = 1, source, { force = false } = {}) {
    const p = player;
    if (world.god || !p.alive || world.state !== 'playing' || (p.invuln > 0 && !force) || !(amount > 0)) return false;
    // 보호막: 체력·화력·콤보를 잃지 않고 한 번 막는다
    if (support?.absorbHit(world)) {
      clearNear();
      return true;
    }
    p.hp = Math.max(0, p.hp - amount);
    world.stats.damageTaken += amount;
    p.invuln = TUNE.hitInvuln;
    p.hitInvuln = TUNE.hitInvuln;
    p.power = Math.max(1, p.power - 1);
    world.combo = 0;
    world.comboTimer = 0;

    clearNear();

    fx('playerHit', p.x, p.y, 0, { source });
    sfx('playerHit');
    shake(14, 0.35);
    emit('hitstop', { duration: 0.12 });
    emit('flash', { color: '#ff2255', duration: 0.18 });

    if (p.hp <= 0) die();
    return true;
  }

  // 연속 피격을 막기 위해 가까운 탄은 지운다.
  function clearNear() {
    const p = player;
    const r2 = TUNE.hitClearR * TUNE.hitClearR;
    for (const b of world.bullets) {
      const dx = b.x - p.x;
      const dy = b.y - p.y;
      if (!b.dead && b.z < 260 && dx * dx + dy * dy < r2) removeBullet(b, false);
    }
  }

  function die() {
    support?.clearSupports(world);
    player.alive = false;
    player.firing = false;
    player.overdriveTime = 0;
    player.overdrive = 0;
    world.state = 'gameover';
    fx('explosion', player.x, player.y, 0, { color: '#66e0ff', size: 60 });
    sfx('gameover');
    emit('music', { track: 'none' });
    shake(20, 0.8);
    emit('state', { state: 'gameover' });
  }

  function win() {
    if (world.state !== 'playing') return;
    clearBullets({ toScore: true });
    world.state = 'clear';
    player.firing = false;
    for (const h of world.hazards) h.dead = true;
    support?.clearSupports(world);
    sfx('clear');
    emit('state', { state: 'clear' });
  }

  function gainOverdrive(v) {
    const p = player;
    if (p.overdriveTime > 0 || !p.alive) return;
    p.overdrive = Math.min(1, p.overdrive + v);
    if (p.overdrive >= 1) {
      p.overdriveTime = TUNE.odDuration;
      sfx('overdrive');
      emit('flash', { color: '#ffd84d', duration: 0.2 });
      shake(5, 0.2);
    }
  }

  // ---------------------------------------------------------------- 플레이어

  function updatePlayer(dt, input) {
    const p = player;
    p.invuln = Math.max(0, p.invuln - dt);
    p.hitInvuln = Math.max(0, p.hitInvuln - dt);
    p.dashCooldown = Math.max(0, p.dashCooldown - dt);
    if (p.overdriveTime > 0) {
      p.overdriveTime = Math.max(0, p.overdriveTime - dt);
      p.overdrive = p.overdriveTime / TUNE.odDuration;
    }
    if (!p.alive) return;

    p.confused = Math.max(0, p.confused - dt);
    let mx = clamp(input.moveX || 0, -1, 1) * (p.confused > 0 ? -1 : 1);
    let my = clamp(input.moveY || 0, -1, 1);
    const len = Math.hypot(mx, my);
    if (len > 1) {
      mx /= len;
      my /= len;
    }
    p.focus = !!input.focus;

    if (p.frozen) {
      mx = my = p.vx = p.vy = p.dashTime = dashBuffer = 0;
    } else if (input.dashPressed) dashBuffer = TUNE.dashBuffer;
    p.dashLock = Math.max(0, p.dashLock - dt);
    p.bombLock = Math.max(0, p.bombLock - dt);
    if (dashBuffer > 0 && p.dashCooldown <= 0 && p.dashLock <= 0) startDash(mx, my);
    dashBuffer = Math.max(0, dashBuffer - dt);

    if (p.dashTime > 0) {
      p.dashTime = Math.max(0, p.dashTime - dt);
      p.vx = dashX * TUNE.dashSpeed;
      p.vy = dashY * TUNE.dashSpeed;
      if (p.dashTime === 0) {
        p.vx = dashX * TUNE.speed;
        p.vy = dashY * TUNE.speed;
      }
    } else {
      const max = p.focus ? TUNE.focusSpeed : TUNE.speed;
      const k = Math.min(1, dt * (mx || my ? TUNE.accel : TUNE.decel));
      p.vx += (mx * max - p.vx) * k;
      p.vy += (my * max - p.vy) * k;
    }

    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.x < -bounds.halfW || p.x > bounds.halfW) {
      p.x = clamp(p.x, -bounds.halfW, bounds.halfW);
      p.vx = 0;
    }
    if (p.y < -bounds.halfH || p.y > bounds.halfH) {
      p.y = clamp(p.y, -bounds.halfH, bounds.halfH);
      p.vy = 0;
    }

    if (input.bombPressed) useBomb();

    updateHeat(dt, !!input.fire);
    p.firing = !!input.fire && p.overheat <= 0 && world.state === 'playing';
    fireTimer -= dt;
    if (p.firing && fireTimer <= 0) {
      const interval = p.overdriveTime > 0 ? TUNE.odFireInterval : TUNE.fireInterval;
      fireTimer = Math.max(fireTimer + interval, 0);
      fireVolley();
    } else if (!p.firing) {
      fireTimer = Math.max(fireTimer, 0);
    }
  }

  const HEAT_FULL = 4;   // 연속 사격으로 가득 차는 시간
  const HEAT_COOL = 2;   // 쉬면 식는 시간
  const HEAT_JAM = 1.6;  // 과열되면 쏠 수 없는 시간

  function updateHeat(dt, wantsFire) {
    const p = player;
    if (!world.heatEnabled) {
      p.heat = 0;
      p.overheat = 0;
      return;
    }
    if (p.overheat > 0) {
      p.overheat = Math.max(0, p.overheat - dt);
      p.heat = p.overheat / HEAT_JAM;
    } else if (wantsFire && p.overdriveTime <= 0) {
      p.heat = Math.min(1, p.heat + dt / HEAT_FULL);
      if (p.heat >= 1) {
        p.overheat = HEAT_JAM;
        sfx('overheat');
      }
    } else {
      p.heat = Math.max(0, p.heat - dt / HEAT_COOL);
    }
  }

  function startDash(mx, my) {
    const p = player;
    let dx = mx;
    let dy = my;
    if (!dx && !dy) {
      dx = p.vx;
      dy = p.vy;
    }
    const len = Math.hypot(dx, dy);
    // 정지 상태의 대시는 제자리 회피(무적만)
    dashX = len > 0.01 ? dx / len : 0;
    dashY = len > 0.01 ? dy / len : 0;
    p.dashTime = TUNE.dashTime;
    p.dashCooldown = TUNE.dashCooldown;
    p.invuln = Math.max(p.invuln, TUNE.dashInvuln);
    dashBuffer = 0;
    fx('dash', p.x, p.y, 0);
    sfx('dash');
  }

  function addShot(kind, x, vx, damage) {
    const vz = kind === 'homing' ? TUNE.homingSpeed : TUNE.shotSpeed;
    let vy = 0;
    const aim = world.aim;
    if (aim) {
      // 조준점에서 모이도록 기울인다. vx 는 샷마다의 퍼짐으로 더해진다.
      const time = Math.max(120, aim.z) / vz;
      vx += (aim.x - x) / time;
      vy = (aim.y - player.y) / time;
    }
    world.shots.push({
      kind, x, y: player.y, z: 0, prevZ: -30,
      vx, vy, vz,
      power: damage * (player.overdriveTime > 0 ? TUNE.odDamage : 1),
      r: SHOT_R[kind], age: 0, dead: false
    });
    world.stats.shotsFired++;
  }

  function fireVolley() {
    const p = player;
    const v = VOLLEYS[clamp(p.power | 0, 1, 5)];
    volley++;
    for (const [ox, vx, dmg] of v.main) addShot('main', p.x + ox, vx, dmg);
    for (const [ox, vx, dmg] of v.side) addShot('side', p.x + ox, vx, dmg);
    const every = p.overdriveTime > 0 ? 2 : v.homingEvery;
    if (every && volley % every === 0) {
      addShot('homing', p.x - 30, -320, HOMING_DAMAGE);
      addShot('homing', p.x + 30, 320, HOMING_DAMAGE);
    }
    fx('muzzle', p.x, p.y, 0);
    sfx('shoot');
  }

  // ---------------------------------------------------------------- 폭탄

  function useBomb() {
    const p = player;
    if (p.bombs <= 0 || p.bombTime > 0 || p.bombLock > 0 || world.state !== 'playing') return;
    p.bombs--;
    world.stats.bombsUsed++;
    p.bombTime = TUNE.bombTime;
    p.invuln = Math.max(p.invuln, TUNE.bombInvuln);
    bombTick = 0.2;
    clearBullets({ toScore: true });
    bombDamage(TUNE.bombDamage);
    fx('bombWave', p.x, p.y, 0);
    sfx('bomb');
    shake(12, 0.6);
    emit('hitstop', { duration: 0.08 });
    emit('flash', { color: '#bfefff', duration: 0.3 });
  }

  function bombDamage(amount) {
    // 처치 중에 새로 생긴 적(분열체 등)은 다음 타에 맞는다.
    const n = world.enemies.length;
    for (let i = 0; i < n; i++) damageEnemy(world.enemies[i], amount);
  }

  function updateBomb(dt) {
    const p = player;
    if (p.bombTime <= 0) return;
    p.bombTime = Math.max(0, p.bombTime - dt);
    clearBullets({ toScore: true });
    bombTick -= dt;
    if (bombTick <= 0 && p.bombTime > 0) {
      bombTick += 0.2;
      bombDamage(TUNE.bombTickDamage);
    }
  }

  // ---------------------------------------------------------------- 적

  function updateEnemies(dt) {
    const list = world.enemies;
    const p = player;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (e.dead) continue;
      e.prevZ = e.z;
      const fromX = e.x;
      const fromY = e.y;
      e.age += dt;
      e.hitFlash = Math.max(0, e.hitFlash - dt);
      content.ENEMY_TYPES[e.type]?.update?.(e, dt, world);
      if (e.dead) continue;
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      e.z += e.vz * dt;
      e.velX = (e.x - fromX) / dt;
      e.velY = (e.y - fromY) / dt;
      e.velZ = (e.z - e.prevZ) / dt;

      if (!e.isBoss) {
        if (e.hp <= 0) {
          killEnemy(e);
          continue;
        }
        if (e.z < VIEW.Z_BEHIND || e.z > VIEW.Z_FAR + 600 || Math.abs(e.x) > 4000 || Math.abs(e.y) > 4000) {
          e.dead = true;
          continue;
        }
      }
      if (p.alive && e.z <= 20 && e.z > -60) {
        const dx = e.x - p.x;
        const dy = e.y - p.y;
        const rr = e.r * 0.8 + p.hitR;
        if (dx * dx + dy * dy < rr * rr) damagePlayer(e.contactDamage ?? 1, e);
      }
    }
  }

  // ---------------------------------------------------------------- 아군 탄

  function homingTarget(s) {
    let best = null;
    let bestScore = Infinity;
    for (const e of world.enemies) {
      if (e.dead || e.invulnerable || e.z < s.z) continue;
      const score = Math.hypot(e.x - s.x, e.y - s.y) + (e.z - s.z) * 0.35;
      if (score < bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }

  function steerShot(s, dt) {
    if (s.kind === 'homing') {
      const e = homingTarget(s);
      if (!e) return;
      const dx = e.x - s.x;
      const dy = e.y - s.y;
      const dz = Math.max(60, e.z - s.z);
      const f = TUNE.homingSpeed / Math.hypot(dx, dy, dz);
      const k = Math.min(1, dt * 10);
      s.vx += (dx * f - s.vx) * k;
      s.vy += (dy * f - s.vy) * k;
      s.vz += (dz * f - s.vz) * k;
      return;
    }
    // 지원 아이콘을 조준 중이면 뒤의 큰 적에게 끌려가지 않는다
    if (world.aim?.target?.support) return;
    // 조준 보조: 앞쪽에서 거의 맞을 위치의 가장 가까운 적에게 살짝 끌린다.
    let target = null;
    for (const e of world.enemies) {
      if (e.dead || e.invulnerable || e.z < s.z || (target && e.z >= target.z)) continue;
      const dx = e.x - s.x;
      const dy = e.y - s.y;
      const rr = e.r + TUNE.assistRadius;
      if (dx * dx + dy * dy < rr * rr) target = e;
    }
    if (!target) return;
    const step = TUNE.assistSpeed * dt;
    const dead = target.r * 0.4;
    const dx = target.x - s.x;
    const dy = target.y - s.y;
    if (Math.abs(dx) > dead) s.x += clamp(dx, -step, step);
    if (Math.abs(dy) > dead) s.y += clamp(dy, -step, step);
  }

  function updateShots(dt) {
    for (const s of world.shots) {
      if (s.dead) continue;
      s.age += dt;
      steerShot(s, dt);
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;

      let hit = null;
      for (const e of world.enemies) {
        if (e.dead || (hit && e.z >= hit.z)) continue;
        // 이번 프레임에 샷이 지나간 깊이 구간과 적이 지나간 구간이 겹치는지
        const lo = Math.min(e.z, e.prevZ) - 12;
        const hi = Math.max(e.z, e.prevZ) + 12;
        if (s.z < lo || s.prevZ > hi) continue;
        const dx = e.x - s.x;
        const dy = e.y - s.y;
        const rr = e.r + s.r;
        if (dx * dx + dy * dy >= rr * rr) continue;
        // 피하는 중인 보스(phantom)는 샷이 그냥 지나간다: 한 발당 한 번 "빗나감"만 알린다
        if (e.phantom) {
          if (!s.missed) {
            s.missed = true;
            content.ENEMY_TYPES[e.type]?.onMiss?.(e, s.power, world);
          }
          continue;
        }
        hit = e;
      }
      // 지원 아이콘은 겨눠서 쏴야 닳는다(흘린 탄에는 안 터진다). 마우스 조준이 없으면 정밀 이동 중의 사격.
      // 샷은 뚫고 지나간다: 앞을 지나가도 적에게 갈 화력을 뺏지 않는다
      if (!s.drone && !s.icon) {
        for (const u of world.supports) {
          if (!(world.aim ? world.aim.target === u : player.focus)) continue;
          if (u.dead || (hit && u.z >= hit.z) || s.z < u.z - 12 || s.prevZ > u.z + 12) continue;
          const dx = u.x - s.x;
          const dy = u.y - s.y;
          const rr = u.r + s.r;
          if (dx * dx + dy * dy >= rr * rr) continue;
          s.icon = true; // 한 발은 한 번만
          fx('spark', s.x, s.y, u.z, { color: u.color });
          damageSupport(u, s.power);
          sfx('hit', 0.05);
          break;
        }
      }
      s.prevZ = s.z;

      if (hit) {
        s.dead = true;
        fx('spark', s.x, s.y, hit.z, { color: hit.invulnerable ? '#8899aa' : hit.color });
        world.damageSource = s; // 보스가 도우미 지원기의 샷을 가려내는 데 쓴다
        const landed = damageEnemy(hit, s.power);
        world.damageSource = null;
        if (landed) {
          world.stats.hits++;
          if (world.combo > 0) world.comboTimer = Math.max(world.comboTimer, 1.2);
          sfx('hit', 0.05);
        }
      } else if (s.z > VIEW.Z_FAR + 200 || s.age > 1.8) {
        s.dead = true;
      }
    }
  }

  // ---------------------------------------------------------------- 적 탄

  // 되감기: 화면 뒤로 지나가 사라진 탄을 잠시 기억했다가, 시간을 거꾸로 돌릴 때 되살린다
  const REWIND_MEMORY = 2; // 기억하는 탄 시간(초)
  const passed = [];
  let bulletClock = 0;

  function updateBullets(dt) {
    const list = world.bullets;
    const p = player;
    const live = p.alive && world.state === 'playing';
    const grazeable = live && p.hitInvuln <= 0 && p.bombTime <= 0;
    const flow = world.bulletTime;
    if (flow > 0) dt *= flow * world.bulletSlow; // 1 보다 크면 탄만 배속, 감속 효과면 감속
    if (flow > 0) {
      bulletClock += dt;
      while (passed.length && passed[0].at < bulletClock - REWIND_MEMORY) passed.shift();
    } else if (flow < 0) {
      bulletClock += dt * flow;
      while (passed.length && passed[passed.length - 1].at >= bulletClock) {
        const { b } = passed.pop();
        b.dead = false;
        list.push(b);
      }
    }
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (b.dead) continue;
      b.prevZ = b.z;
      if (flow <= 0) {
        // 정지/되감기: 나이 없이 위치만 거꾸로 움직인다. 되돌아오며 평면을 지나는 탄은 맞는다.
        b.x += b.vx * dt * flow;
        b.y += b.vy * dt * flow;
        b.z = Math.min(VIEW.Z_FAR, b.z + b.vz * dt * flow);
        if (live && flow < 0 && (b.prevZ <= 0) !== (b.z <= 0)) {
          const d = Math.hypot(b.x - p.x, b.y - p.y);
          if (d < b.r * 0.7 + p.hitR && damagePlayer(b.damage ?? 1, b)) b.dead = true;
        }
        continue;
      }
      b.age += dt;
      if (b.update) b.update(b, dt, world);
      if (b.dead) continue;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;

      if (live) {
        let x = null;
        let y = 0;
        if (b.prevZ > 0 && b.z <= 0) {
          // 평면을 통과한 순간의 XY 로 판정
          const back = dt * (1 - b.prevZ / (b.prevZ - b.z));
          x = b.x - b.vx * back;
          y = b.y - b.vy * back;
        } else if (b.z < 20 && b.z > -20 && Math.abs(b.vz) < 60) {
          x = b.x;
          y = b.y;
        }
        if (x !== null) {
          const dx = x - p.x;
          const dy = y - p.y;
          const d2 = dx * dx + dy * dy;
          const hitR = b.r * 0.7 + p.hitR;
          const grazeR = b.r + p.grazeR;
          if (d2 < hitR * hitR) {
            if (damagePlayer(b.damage ?? 1, b)) {
              b.dead = true;
              continue;
            }
          } else if (d2 < grazeR * grazeR && !b.grazed && grazeable) {
            b.grazed = true;
            onGraze(x, y, b);
          }
        }
      }

      if ((b.life !== undefined && b.age >= b.life) ||
          b.z < VIEW.Z_BEHIND || b.z > VIEW.Z_FAR + 400 ||
          b.x > 3000 || b.x < -3000 || b.y > 3000 || b.y < -3000) {
        b.dead = true;
        if (b.z < VIEW.Z_BEHIND) passed.push({ b, at: bulletClock });
      }
    }
  }

  function onGraze(x, y, b) {
    world.graze++;
    addScore(TUNE.grazeScore);
    gainOverdrive(TUNE.grazeGauge);
    if (world.combo > 0) world.comboTimer = Math.max(world.comboTimer, 1.5);
    fx('graze', (x + player.x) / 2, (y + player.y) / 2, 0, { color: b.color });
    sfx('graze', 0.05);
  }

  // ---------------------------------------------------------------- 장판

  function updateHazards(dt) {
    const list = world.hazards;
    const p = player;
    if (p.frozen) return; // 버퍼링: 장판도 멈춘다(못 움직이는 동안 맞지 않게)
    for (let i = 0; i < list.length; i++) {
      const h = list[i];
      if (h.dead) continue;
      h.age += dt;
      h.update?.(h, dt, world);
      const wasFiring = h.firing;
      h.firing = h.age >= h.warn;
      if (h.age >= h.warn + h.active) {
        h.dead = true;
        continue;
      }
      if (!h.firing) continue;
      if (!wasFiring && h.shape === 'line') sfx('laser', 0.08);
      if (!p.alive) continue;
      let inside;
      if (h.shape === 'rect') {
        // x,y 중심, w,h 크기
        inside = Math.abs(p.x - h.x) < h.w / 2 && Math.abs(p.y - h.y) < h.h / 2;
      } else if (h.shape === 'line') {
        const rr = h.width / 2 + p.hitR;
        inside = segmentDist2(p.x, p.y, h.x1, h.y1, h.x2, h.y2) < rr * rr;
      } else {
        const dx = h.x - p.x;
        const dy = h.y - p.y;
        const rr = h.r + p.hitR;
        inside = dx * dx + dy * dy < rr * rr;
      }
      // 조건부 장판(멈춰야 안전한 뼈 등): 조건이 거짓이면 닿아도 피해가 없다
      if (inside && h.condition && !h.condition(p, h, world)) inside = false;
      if (inside) damagePlayer(h.damage, h);
    }
  }

  // ---------------------------------------------------------------- 아이템

  function collect(it) {
    const p = player;
    it.dead = true;
    let sound = 'item';
    if (it.kind === 'power') {
      if (p.power < 5) {
        p.power++;
        sound = 'power';
      } else {
        addScore(500);
      }
    } else if (it.kind === 'bomb') {
      if (p.bombs < TUNE.maxBombs) p.bombs++;
      else addScore(1000);
    } else if (it.kind === 'life') {
      if (p.hp < p.maxHp) p.hp++;
      else addScore(1500);
    } else {
      addScore(200);
      gainOverdrive(0.01);
    }
    fx('pickup', p.x, p.y, 0, { item: it.kind });
    sfx(sound, 0.03);
  }

  function updateItems(dt) {
    const p = player;
    for (const it of world.items) {
      if (it.dead) continue;
      it.age += dt;
      const dx = p.x - it.x;
      const dy = p.y - it.y;
      const dist = Math.hypot(dx, dy);

      if (p.alive && !it.magnet && it.z < 260 &&
          (dist < TUNE.magnetR || p.overdriveTime > 0 || world.state === 'clear')) {
        it.magnet = true;
      }

      if (it.magnet && p.alive) {
        const speed = 520 + it.age * 260;
        const step = Math.min(dist, speed * dt);
        if (dist > 0) {
          it.x += (dx / dist) * step;
          it.y += (dy / dist) * step;
        }
        it.z = Math.max(0, it.z - 900 * dt);
      } else {
        it.x += it.vx * dt;
        it.y += it.vy * dt;
        it.z = Math.max(0, it.z + it.vz * dt);
        // 평면에 가까워지면 이동 가능 영역 안으로 모은다.
        if (it.z < 500) {
          const k = Math.min(1, dt * 5);
          it.x += (clamp(it.x, -bounds.halfW, bounds.halfW) - it.x) * k;
          it.y += (clamp(it.y, -bounds.halfH, bounds.halfH) - it.y) * k;
        }
        if (it.z === 0) {
          it.linger += dt;
          const damp = Math.max(0, 1 - dt * 2);
          it.vx *= damp;
          it.vy *= damp;
          if (it.linger > TUNE.itemLinger) it.dead = true;
        }
      }

      if (p.alive && it.z < 40 && Math.hypot(p.x - it.x, p.y - it.y) < TUNE.pickupR) collect(it);
    }
  }

  // ---------------------------------------------------------------- 루프

  function update(frameDt, input = {}) {
    const dt = frameDt * clamp(world.timeScale, 0.1, 1);
    world.aim = input?.aim ?? null;
    world.click = input?.click ?? null;
    // main.js 가 startStage 를 설정하고 이벤트를 구독한 뒤에 director 를 만든다.
    director ??= content.createDirector(world);
    world.t += dt;
    clearFxLeft = MAX_CLEAR_FX;

    if (world.state === 'playing') {
      world.stats.timeSec += dt;
      if (world.comboTimer > 0) {
        world.comboTimer -= dt;
        if (world.comboTimer <= 0) {
          world.comboTimer = 0;
          world.combo = 0;
        }
      }
    }

    updatePlayer(dt, input);
    const gust = player.alive && !player.frozen ? windAt(world.wind, player.y) : null;
    if (gust) {
      player.x = clamp(player.x + gust.x * dt, -bounds.halfW, bounds.halfW);
      player.y = clamp(player.y + gust.y * dt, -bounds.halfH, bounds.halfH);
    }
    confineToPiece();
    if (world.state === 'playing') director.update(dt);
    updateEnemies(dt);
    updateShots(dt);
    support?.updateSupports(world, dt);
    updateBomb(dt);
    updateBullets(dt);
    updateHazards(dt);
    updateItems(dt);

    compact(world.shots);
    compact(world.bullets);
    compact(world.enemies);
    compact(world.hazards);
    compact(world.items);
    compact(world.supports);
    if (world.boss?.dead) world.boss = null;
  }

  return world;
}
