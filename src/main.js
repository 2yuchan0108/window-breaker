// 조립 지점: 엔진 · 콘텐츠 · 렌더러 · UI · 오디오 · 창 효과
import { VIEW, closeButton } from './core/shared.js';
import { createWorld } from './core/world.js';
import { createInput } from './core/input.js';
import { aimFromScreen } from './core/aim.js';
import { splitLayout, stageToLogical } from './core/splitLayout.js';
import { erasedLayout } from './core/erased.js';
import { clipPathFor } from './render/windowClip.js';
import * as content from './content/index.js';
import { createRenderer } from './render/renderer.js';
import { createUI } from './ui/ui.js';
import { createAudio } from './audio/audio.js';
import { createWindowFx } from './window/windowFx.js';

const STEP = 1 / 60;
const query = new URLSearchParams(location.search);
const desktop = window.desktop ?? null;

const canvas = document.getElementById('game');
const renderer = createRenderer(canvas);
const input = createInput(window);
const audio = createAudio();
const windowFx = createWindowFx(desktop);
let popupText = null; // 창 프로세스가 '떠 있다'고 알려 준 조건 팝업의 문장
desktop?.onPopup?.((text) => { popupText = text; });

let world = null;
let paused = false;
let difficulty = 'normal';
let startStage = 0; // 스테이지 선택(연습)으로 시작하면 최고 점수를 남기지 않는다
let hitstop = 0;
let acc = 0;
let cursor = null; // 게임 창 중심 기준 조준점
let last = performance.now();
let endTimer = null;

const hiKey = 'windowbreaker.hiscores';
const saveKey = 'windowbreaker.checkpoint';
let runCheckpoint = null; // 이번 판에서 저장했거나 이어받은 중간 저장
function loadCheckpoint() {
  try {
    return JSON.parse(localStorage.getItem(saveKey));
  } catch {
    return null;
  }
}
// ── 창 분열 ──
// 게임은 분열 직전의 크기(logical)로 계속 계산하고, 보이는 것만 조각 창들로 흩어진다.
const SPLIT_OPEN = 0.45;
let logical = { w: window.innerWidth, h: window.innerHeight };
let splitAge = 0;
let layout = null;

function stageSize() {
  // 창 효과가 꺼져 있으면 지금 창 안에서 조각을 벌린다
  if (!desktop || !ui.getSettings().windowFx) return { w: logical.w, h: logical.h };
  const zoom = window.outerWidth / window.innerWidth || 1;
  return {
    w: Math.min(1500, Math.floor(window.screen.availWidth / zoom) - 16),
    h: Math.min(820, Math.floor(window.screen.availHeight / zoom) - 8)
  };
}

// 조각 밖을 투명하게 해 바탕화면이 비치게 하고, 데스크톱 창에는 stage 크기를 알린다
let clipShown = '';
function showCut(cut) {
  windowFx.setSplit?.(cut);
  const path = desktop ? clipPathFor(cut, window.innerWidth, window.innerHeight) : '';
  if (path === clipShown) return;
  clipShown = path;
  document.body.style.clipPath = path;
  document.documentElement.classList.toggle('cut', !!path);
}

let erasedShown = false;

// DROP TABLE 이 지운 영역: 그 자리를 투명하게 비워 바탕화면이 보인다
function updateErased() {
  const holes = world.erased;
  if (holes.length && !world.overlaysInCanvas) {
    showCut(erasedLayout(holes, logical.w, logical.h));
    erasedShown = true;
  } else if (erasedShown) {
    showCut(null);
    erasedShown = false;
  }
}

function updateSplit(dt) {
  if (!world?.split) {
    if (layout) endSplit();
    updateErased();
    return;
  }
  splitAge += dt;
  const stage = stageSize();
  const next = splitLayout(world.split, logical.w, logical.h, stage.w, stage.h, splitAge / SPLIT_OPEN);
  layout = next;
  world.splitView = next;
  showCut(world.overlaysInCanvas ? null : next);
  input.setView({
    width: logical.w,
    height: logical.h,
    fromWindow: (x, y) => stageToLogical(next, x - (window.innerWidth - next.stageW) / 2, y - (window.innerHeight - next.stageH) / 2)
  });
}

function endSplit() {
  layout = null;
  splitAge = 0;
  if (world) world.splitView = null;
  input.setView(null);
  showCut(null);
}

// 화면이 기울어져 있어도 조작과 조준은 보이는 화면 기준이 되도록 되돌린다
function rotate(x, y, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return { x: x * c - y * s, y: x * s + y * c };
}
function untilt(sampled, tilt) {
  if (!tilt) return;
  const move = rotate(sampled.moveX, sampled.moveY, -tilt);
  sampled.moveX = move.x;
  sampled.moveY = move.y;
  if (sampled.pointer) {
    const at = rotate(sampled.pointer.x - logical.w / 2, sampled.pointer.y - logical.h / 2, -tilt);
    sampled.pointer = { x: at.x + logical.w / 2, y: at.y + logical.h / 2 };
  }
}

function clearViews() {
  windowFx.syncOverlays?.([]);
  endSplit();
  erasedShown = false;
}
function loadHi() {
  try {
    return { easy: 0, normal: 0, hard: 0, ...JSON.parse(localStorage.getItem(hiKey)) };
  } catch {
    return { easy: 0, normal: 0, hard: 0 };
  }
}

const ui = createUI(document.getElementById('ui'), {
  onStart: (d, stage = 0) => start(d, { stage }),
  onResume: () => setPaused(false),
  onRestart: () => start(difficulty, { stage: startStage }),
  onContinue: () => {
    const cp = runCheckpoint ?? loadCheckpoint();
    if (cp) start(cp.difficulty, { checkpoint: cp });
  },
  onTitle: () => toTitle(),
  onQuit: () => (desktop ? desktop.quit() : window.close()),
  onSettings: (s) => applySettings(s),
  onSound: (name) => { audio.resume(); audio.play(name); }
});

function applySettings(s) {
  audio.setVolume(s.sfxVolume, s.musicVolume);
  windowFx.setEnabled(s.windowFx);
  input.setSensitivity(0.4 + s.mouseSense * 2);
}

function resize() {
  let w = window.innerWidth;
  let h = window.innerHeight;
  renderer.resize(w, h, window.devicePixelRatio || 1);
  // 분열 중(또는 복원 중인 커진 창)에는 게임 화면 크기를 바꾸지 않는다
  const stage = layout ? layout.stageW : 0;
  if (world?.split || (stage && w >= stage - 2)) {
    w = logical.w;
    h = logical.h;
  } else {
    logical = { w, h };
  }
  world?.setBounds(w / 2 - VIEW.MARGIN, h / 2 - VIEW.MARGIN);
}
window.addEventListener('resize', resize);

function start(d, opts = {}) {
  clearTimeout(endTimer);
  difficulty = d;
  const checkpoint = opts.checkpoint ?? null;
  // 이어하기는 처음 시작했던 스테이지를 이어받는다 (최고 점수 기록 여부)
  startStage = checkpoint ? checkpoint.originStage ?? 0 : opts.stage ?? 0;
  runCheckpoint = checkpoint;
  clearViews();
  audio.resume();
  windowFx.reset();
  world = createWorld({ difficulty: d, seed: opts.seed, content });
  world.startStage = checkpoint ? checkpoint.stage : opts.stage ?? 0;
  if (checkpoint) {
    world.checkpoint = checkpoint;
    world.restore(checkpoint);
  }
  world.on('checkpoint', (data) => {
    // 시작하자마자의 저장은 무시한다: 새 게임을 눌렀다고 이전 중간 저장이 지워지면 안 된다
    if (world.stats.timeSec < 1) return;
    runCheckpoint = {
      ...data, difficulty, originStage: startStage,
      score: world.score, power: world.player.power, bombs: world.player.bombs
    };
    if (!query.has('autoplay')) localStorage.setItem(saveKey, JSON.stringify(runCheckpoint));
  });
  world.god = !!opts.god;
  world.startBoss = opts.boss; // 테스트용: 스테이지 4 구역의 N번째 보스부터
  world.startZone = opts.zone; // 테스트용: 'virus' | 'network'
  renderer.attach(world);
  audio.attach(world);
  windowFx.attach(world);
  world.on('hitstop', ({ duration }) => { hitstop = Math.max(hitstop, duration); });
  world.on('state', ({ state }) => finish(state));
  paused = false;
  hitstop = 0;
  acc = 0;
  ui.hide();
  input.reset(); // 메뉴에서 누른 Space 가 시작하자마자 대시가 되지 않게
  setCursorHidden(true);
  resize();
}

// 플레이 중에는 조준 레티클이 커서를 대신하고, 마우스를 창에 잠근다.
// 원시 입력(unadjustedMovement)이어야 창이 움직여도 조준점이 튀지 않는다.
let wantLock = false;
let locking = false;  // 요청 중에 또 요청하면 서로 취소된다
let hadLock = false;  // 실제로 잠겼다가 풀린 경우만 일시정지
function lockMouse() {
  if (query.has('autoplay') || document.pointerLockElement || locking) return;
  // 잠글 수 없으면(사용자 동작이 아닐 때 등) 일반 커서 조준으로 동작하고, 다음 클릭에 다시 시도한다
  locking = true;
  canvas.requestPointerLock({ unadjustedMovement: true })
    .catch(() => {})
    .finally(() => { locking = false; });
}

function setCursorHidden(hidden) {
  document.body.classList.toggle('playing', hidden);
  wantLock = hidden;
  if (hidden) lockMouse();
  else document.exitPointerLock();
}

document.addEventListener('pointerlockchange', () => {
  // Esc 등으로 잠금이 풀리면 일시정지
  const locked = !!document.pointerLockElement;
  if (!locked && hadLock && wantLock) setPaused(true);
  hadLock = locked;
});
window.addEventListener('pointerdown', (e) => {
  if (wantLock && !e.target.closest?.('#titlebar')) lockMouse();
});
// Esc 직후에는 잠시 잠금이 거부되므로, 다음 키 입력(이동 등) 때 다시 시도한다
window.addEventListener('keydown', (e) => {
  if (wantLock && e.code !== 'Escape') lockMouse();
});

function finish(state) {
  const ended = world;
  clearViews();
  if (state === 'clear') {
    runCheckpoint = null;
    localStorage.removeItem(saveKey);
  }
  const hi = loadHi();
  const isNewRecord = !ended.god && startStage === 0 && ended.score > hi[difficulty];
  if (isNewRecord) {
    hi[difficulty] = ended.score;
    localStorage.setItem(hiKey, JSON.stringify(hi));
  }
  endTimer = setTimeout(() => {
    if (world !== ended) return;
    windowFx.reset();
    setCursorHidden(false);
    const result = {
      score: ended.score, difficulty, stats: ended.stats, graze: ended.graze,
      hiCombo: ended.hiCombo, hiScore: hi[difficulty], isNewRecord,
      checkpoint: runCheckpoint
    };
    if (state === 'clear') ui.showClear(result);
    else ui.showGameOver(result);
  }, 1800);
}

function setPaused(p) {
  if (!world || world.state !== 'playing') return;
  paused = p;
  windowFx.pause(p);
  if (p) clearViews(); // 일시정지 중에는 보조 창과 창 분할을 치운다
  setCursorHidden(!p);
  input.reset();
  if (p) ui.showPause();
  else { ui.hide(); audio.resume(); }
}

function toTitle() {
  clearTimeout(endTimer);
  clearViews();
  world = null;
  paused = false;
  windowFx.reset();
  setCursorHidden(false);
  audio.music('title');
  ui.showTitle({ hiScores: loadHi(), checkpoint: loadCheckpoint() });
}

document.getElementById('btn-min').addEventListener('click', () => { setPaused(true); desktop?.minimize(); });
document.getElementById('btn-close').addEventListener('click', () => (desktop ? desktop.quit() : window.close()));
// 위성 창이 뜨면 포커스가 잠깐 옮겨갈 수 있으므로, 실제로 앱이 포커스를 잃었을 때만 일시정지
window.addEventListener('blur', () => {
  setTimeout(() => {
    if (!document.hasFocus() && !query.has('autoplay')) setPaused(true);
  }, 250);
});
window.addEventListener('pointerdown', () => audio.resume());

function botInput(w) {
  // 테스트용 자동 조종: 가까운 적을 따라가며 사격. 포탈이 열리면 들어가고, 가리는 창은 X 를 누른다.
  const p = w.player;
  const portal = w.portals.find((o) => !o.locked && !o.cleared);
  const target = portal ?? w.boss ?? w.enemies.find((e) => !e.dead);
  const idiot = w.overlays.find((o) => o.kind === 'idiot' && o.state === 'open');
  const tx = target ? target.x : Math.sin(w.t) * 200;
  const ty = target ? target.y : 100;
  return {
    moveX: Math.max(-1, Math.min(1, (tx - p.x) / 60)),
    moveY: Math.max(-1, Math.min(1, (ty - p.y) / 60)),
    fire: true, focus: false,
    bombPressed: Math.floor(w.t * 60) % 900 === 899,
    dashPressed: false,
    click: idiot && Math.floor(w.t * 60) % 45 === 0 ? closeButton(idiot) : null
  };
}

function frame(now) {
  // 먼저 예약해 두면 한 프레임에서 예외가 나도 게임이 멈추지 않는다
  requestAnimationFrame(frame);
  // rAF 타임스탬프는 performance.now() 보다 앞설 수 있으므로 음수를 막는다
  const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
  last = now;

  if (input.consumePause() && world && !ui.isOpen()) setPaused(true);

  if (!world) {
    renderer.renderIdle(dt);
  } else if (!paused) {
    if (hitstop > 0) {
      hitstop -= dt;
    } else {
      acc += dt;
      while (acc >= STEP) {
        const sampled = input.sample();
        if (ui.getSettings().autoFire) sampled.fire = true;
        untilt(sampled, world.tilt);
        if (sampled.pointer) {
          sampled.aim = aimFromScreen(world, sampled.pointer.x, sampled.pointer.y, logical.w, logical.h, world.aim?.target);
          if (sampled.clicked) {
            sampled.click = { x: sampled.pointer.x - logical.w / 2, y: sampled.pointer.y - logical.h / 2 };
          }
          cursor = { x: sampled.pointer.x - logical.w / 2, y: sampled.pointer.y - logical.h / 2 };
        }
        // manual: 테스트에서 건너뛴 뒤에는 실제 입력으로 조작한다
        world.update(STEP, query.has('autoplay') && !query.has('manual') ? botInput(world) : sampled);
        acc -= STEP;
      }
    }
    // 창 효과를 끄면(또는 데스크톱이 아니면) 창형 객체를 게임 화면 안에 그린다
    world.overlaysInCanvas = !desktop || !ui.getSettings().windowFx;
    if (world.state === 'playing') windowFx.syncOverlays?.(world.overlaysInCanvas ? [] : world.overlays, cursor);
    if (world.state === 'playing') updateSplit(dt);
    world.popupText = popupText;
    world.cursor = cursor; // 캔버스에 그린 창 위에도 조준점을 보여 주기 위해
    renderer.render(world, dt);
  }
}

applySettings(ui.getSettings());
resize();
if (query.has('autoplay')) {
  start(query.get('difficulty') ?? 'normal', {
    stage: Number(query.get('stage') ?? 0), god: query.has('god'), seed: 12345,
    boss: query.has('boss') ? Number(query.get('boss')) : undefined,
    zone: query.get('zone') ?? undefined,
    // 테스트용: 저장해 둔 중간 저장 지점에서 시작
    checkpoint: query.has('resume') ? loadCheckpoint() : null
  });
  // 테스트용: 앞의 N초를 즉시 시뮬레이션해 보스 장면을 바로 확인
  for (let i = 0; i < Number(query.get('skip') ?? 0) / STEP && world.state === 'playing'; i++) {
    world.update(STEP, botInput(world));
  }
  window.__world = world; // 테스트 훅
} else {
  toTitle();
}
requestAnimationFrame(frame);
