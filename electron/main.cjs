// Electron 메인 프로세스: 프레임 없는 게임 창, 창 연출 루프(단 하나), 위성 창, SMOKE 테스트.
'use strict';

const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { app, BrowserWindow, Menu, ipcMain, screen } = require('electron');
const { parseCommand } = require('./commands.cjs');
const { createMotion, pixelStep, BASE_W, BASE_H } = require('./windowMotion.cjs');
const { createSatellites } = require('./satellites.cjs');
const { createOverlays } = require('./overlays.cjs');
const { stageBounds, pieceRects, holeRects } = require('./windowShape.cjs');
const { createGapGuard } = require('./gapGuard.cjs');

const ROOT = path.join(__dirname, '..');
const SMOKE = process.env.SMOKE === '1';

// 출력을 받던 터미널/파이프가 먼저 닫혀도 오류 대화상자를 띄우지 않는다
for (const stream of [process.stdout, process.stderr]) {
  stream?.on('error', (error) => { if (error.code !== 'EPIPE') throw error; });
}

if (SMOKE) {
  // 테스트가 실제 설정/최고 점수를 건드리지 않게 하고, 가려진 창도 계속 그리게 한다
  app.setPath('userData', path.join(os.tmpdir(), 'window-breaker-smoke'));
  app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
}

// 창 연출용 시계. 일시정지 동안에는 멈춘다.
let pausedAt = null;
let pausedTotal = 0;
const now = () => (pausedAt ?? performance.now() / 1000) - pausedTotal;

function setPaused(paused) {
  const real = performance.now() / 1000;
  if (paused && pausedAt === null) pausedAt = real;
  else if (!paused && pausedAt !== null) {
    pausedTotal += real - pausedAt;
    pausedAt = null;
    wake();
  }
}
const motion = createMotion();

let win = null;
let zoom = 1;
let timer = null;
let lastTick = 0;
let applied = null; // 마지막으로 setBounds 한 값
let dragging = false;
let split = null; // 창 분열 중이면 {stageW, stageH, pieces}
let beforeSplit = null; // 분열 직전의 창 bounds
let shapeKey = '[]'; // 마지막으로 setShape 한 모양

const alive = () => win && !win.isDestroyed();

// 화면이 작으면 전체를 축소한다. 창 크기가 4:3 이면서 물리 픽셀에 딱 맞는 배율만 고른다.
function zoomFor({ workArea: wa, scaleFactor }) {
  const unit = BASE_W / 4; // 960x720 = 240 * (4:3)
  const step = pixelStep(scaleFactor);
  const fit = Math.min(1, (wa.width - 4) / BASE_W, (wa.height - 4) / BASE_H);
  return (Math.floor((fit * unit) / step) * step) / unit;
}

const homeDisplay = () =>
  screen.getDisplayNearestPoint({ x: Math.round(motion.home.x), y: Math.round(motion.home.y) });

const mainBounds = () => (dragging || !applied ? win.getBounds() : applied);
// 위성/창형 객체의 기준. 분열 중에도 원래 게임 화면 자리를 쓴다.
const gameBounds = () => (split ? beforeSplit : mainBounds());

const satellites = createSatellites({
  getMain: () => win,
  getMainBounds: gameBounds,
  getZoom: () => zoom,
  onWindow: (w, id) => SMOKE && logConsole(w.webContents, `sat:${id}`),
  wake
});

// 조건 팝업 문제 추적용 기록 (사용자 데이터 폴더의 popup.log, 1MB 를 넘으면 새로 시작)
function popupLog(message) {
  try {
    const file = path.join(app.getPath('userData'), 'popup.log');
    if (fs.existsSync(file) && fs.statSync(file).size > 1e6) fs.unlinkSync(file);
    fs.appendFileSync(file, `${new Date().toISOString()} ${message}\n`);
  } catch {
    // 기록 실패는 게임에 영향이 없어야 한다
  }
}
let queryAsked = null;

const overlays = createOverlays({
  log: popupLog,
  onQueryShown: (text) => { if (alive()) win.webContents.send('wb:popup', text); },
  getMain: () => win,
  getMainBounds: gameBounds,
  getZoom: () => zoom,
  onWindow: (w, id) => SMOKE && logConsole(w.webContents, `ovl:${id}`),
  wake
});

const gapGuard = createGapGuard({ getMain: () => win });

// 분열 중이면 조각 자리만 남기고, 나머지는 틈 가림 창이 덮는다. force 는 화면 배율이 바뀌었을 때.
function applyShape(bounds = mainBounds(), force = false) {
  if (!alive()) return;
  const { width, height } = bounds;
  const rects = split ? pieceRects(width, height, zoom, split) : [];
  // 빈 목록은 "네모난 창"이라는 뜻이므로, 분열 중 조각이 하나도 없으면 직전 모양을 둔다
  if (split && !rects.length) return;
  gapGuard.cover(bounds, rects.length ? holeRects(width, height, rects) : []);
  const key = JSON.stringify(rects);
  if (key === shapeKey && !(force && split)) return;
  shapeKey = key;
  win.setShape(rects);
}

// 분열 중에는 창을 stage 크기로 고정한다. 그동안 온 resize/move/wander/shake 는
// motion 에만 쌓이고, 분열이 끝나면 그 상태(= 원래 크기/위치)로 돌아간다.
function targetBounds(t) {
  const display = homeDisplay();
  return split
    ? stageBounds(split, beforeSplit, display.workArea, zoom, display.scaleFactor)
    : motion.bounds(t, display.workArea, zoom, display.scaleFactor);
}

function applyBounds(t) {
  if (!alive() || dragging || win.isMinimized()) return;
  const b = targetBounds(t);
  if (applied && b.x === applied.x && b.y === applied.y &&
      b.width === applied.width && b.height === applied.height) return;
  applied = b;
  win.setBounds(b);
  applyShape();
}

function setSplit(layout) {
  if (layout && !split) {
    if (win.isMinimized()) return;
    dragging = false;
    beforeSplit = { ...mainBounds() };
    split = layout;
    // 커진 네모가 번쩍이지 않게 모양을 먼저 정하고 키운다
    applyShape(targetBounds(now()));
    applyBounds(now());
  } else if (layout) {
    split = layout;
    applyBounds(now()); // stage 크기가 같으면 아무것도 하지 않는다
    applyShape();
  } else if (split) {
    split = null;
    applyBounds(now()); // 먼저 줄이고 나서 모양을 푼다
    applyShape();
    wake();
  }
}

// 화면 구성이 바뀌었다. 분열 중의 stage 위치는 원래 자리로 삼지 않는다.
function screenChanged(b) {
  if (!split) return rehome(b);
  applied = null;
  applyBounds(now());
  applyShape(mainBounds(), true);
}

function tick() {
  if (!alive()) return stopLoop();
  const t = now();
  const dt = Math.min(0.05, t - lastTick);
  lastTick = t;
  const animating = pausedAt === null && motion.active(t);
  if (pausedAt === null) applyBounds(t);
  const following = satellites.tick(dt);
  // 돌진 연출은 일시정지와 상관없이 실제 시간으로 (일시정지 때는 overlay 를 모두 닫는다)
  const charging = overlays.tick(Math.max(0, dt));
  if (!animating && !following && !charging) stopLoop();
}

function wake() {
  if (timer || !alive()) return;
  lastTick = now() - 1 / 60;
  timer = setInterval(tick, 15);
}

function stopLoop() {
  clearInterval(timer);
  timer = null;
}

// 루프가 쉬는 동안 OS 단축키 등으로 창이 옮겨졌으면 그 위치를 기준으로 삼는다
function adoptExternalMove() {
  if (split || timer || dragging || !applied || win.isMinimized()) return;
  const b = win.getBounds();
  const dx = b.x + b.width / 2 - (applied.x + applied.width / 2);
  const dy = b.y + b.height / 2 - (applied.y + applied.height / 2);
  if (Math.abs(dx) > 3 || Math.abs(dy) > 3) rehome(b);
}

function setZoom(z) {
  if (z === zoom || !alive()) return;
  zoom = z;
  win.webContents.setZoomFactor(zoom);
  satellites.zoomChanged();
  overlays.zoomChanged();
  applyShape();
}

function rehome(b) {
  motion.setHome(b.x + b.width / 2, b.y + b.height / 2, now());
  setZoom(zoomFor(screen.getDisplayMatching(b)));
  applied = null;
  applyBounds(now());
}

function handleCommand(raw) {
  const cmd = parseCommand(raw);
  if (!cmd || !alive()) return;
  switch (cmd.action) {
    case 'pause': setPaused(cmd.paused); return;
    case 'satellite': satellites.open(cmd); break;
    case 'satelliteState': satellites.setState(cmd); return;
    case 'closeSatellite': satellites.close(cmd.id, cmd.shatter); return;
    case 'closeAllSatellites': satellites.closeAll(); return;
    // 일시정지 중의 빈 목록은 연출 없이 바로 닫는다
    case 'overlays': {
      const asked = cmd.list.find((o) => o.kind === 'query')?.text ?? null;
      if (asked !== queryAsked) popupLog(asked ? `query 요청 ${asked}` : 'query 요청 없음');
      queryAsked = asked;
    }
    overlays.sync(cmd.list, cmd.cursor, pausedAt !== null); return;
    case 'closeAllOverlays': overlays.destroyAll(); return;
    case 'split': setSplit(cmd.layout); return;
    default:
      adoptExternalMove();
      motion.apply(cmd, now());
  }
  wake();
}

function logConsole(contents, label) {
  contents.on('console-message', (event) => {
    if (event.level === 'error' || event.level === 'warning') {
      console.log(`[${label}:${event.level}] ${event.message} (${event.sourceId}:${event.lineNumber})`);
    }
  });
  contents.on('preload-error', (_e, file, error) => console.log(`[${label}:preload-error] ${file} ${error}`));
  contents.on('render-process-gone', (_e, details) => console.log(`[${label}:gone] ${details.reason}`));
  contents.on('did-fail-load', (_e, code, desc) => console.log(`[${label}:load-failed] ${code} ${desc}`));
}

async function capture(w, file) {
  try {
    const image = await w.webContents.capturePage();
    fs.writeFileSync(file, image.toPNG());
    return true;
  } catch (error) {
    console.log(`[smoke] capture failed ${path.basename(file)}: ${error.message}`);
    return false;
  }
}

function runSmoke() {
  const dir = path.join(ROOT, '.smoke');
  fs.mkdirSync(dir, { recursive: true });
  const times = (process.env.SMOKE_SHOTS || '3')
    .split(',').map((s) => s.trim()).filter((s) => s !== '' && Number.isFinite(Number(s)) && Number(s) >= 0)
    .sort((a, b) => a - b);
  if (!times.length) times.push('3');
  setTimeout(() => app.exit(1), (Number(times.at(-1)) + 30) * 1000); // 멈춤 대비

  win.webContents.once('did-finish-load', async () => {
    const start = Date.now();
    for (const t of times) {
      await new Promise((r) => setTimeout(r, Math.max(0, Number(t) * 1000 - (Date.now() - start))));
      if (!alive()) return;
      await capture(win, path.join(dir, `shot-${t}.png`));
      for (const e of satellites.entries()) {
        const safe = e.id.replace(/[^\w.-]/g, '_');
        await capture(e.win, path.join(dir, `sat-${t}-${safe}.png`));
      }
      for (const e of overlays.entries()) {
        const safe = e.data.id.replace(/[^\w.-]/g, '_');
        await capture(e.win, path.join(dir, `ovl-${t}-${safe}.png`));
      }
      const b = win.getBounds();
      console.log(`[smoke] t=${t} bounds=${b.x},${b.y},${b.width}x${b.height} zoom=${zoom} satellites=${satellites.entries().length} overlays=${overlays.entries().length}`);
    }
    app.quit();
  });
}

function createMainWindow() {
  const display = screen.getPrimaryDisplay();
  const { workArea: wa, scaleFactor } = display;
  zoom = zoomFor(display);
  motion.setHome(wa.x + wa.width / 2, wa.y + wa.height / 2, now());
  const initial = motion.bounds(now(), wa, zoom, scaleFactor);

  win = new BrowserWindow({
    ...initial,
    useContentSize: true,
    frame: false,
    thickFrame: false,
    // 불투명 창을 setShape 로 도려내면 Windows 11 이 그 자리를 흰색으로 칠한다. 투명 창이어야 바탕화면이 비친다.
    transparent: true,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    show: false,
    backgroundColor: '#00000000',
    title: 'WINDOW BREAKER',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: !SMOKE,
      autoplayPolicy: 'no-user-gesture-required',
      zoomFactor: zoom
    }
  });
  applied = initial;
  win.setBounds(initial);

  const contents = win.webContents;
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', (event) => event.preventDefault());
  contents.on('did-finish-load', () => {
    contents.setZoomFactor(zoom);
    contents.setVisualZoomLevelLimits(1, 1).catch(() => {});
  });

  win.once('ready-to-show', () => win.show());
  win.on('will-move', (event) => {
    if (split) event.preventDefault(); // 조각 창은 끌 수 없다
    else dragging = true;
  });
  win.on('move', () => { if (dragging) wake(); }); // 위성 창이 따라오게
  win.on('moved', () => {
    if (split) return;
    dragging = false;
    rehome(win.getBounds());
    wake();
  });
  win.on('blur', () => contents.send('wb:blur'));
  win.on('restore', () => { applied = null; applyBounds(now()); wake(); });
  win.on('close', () => {
    satellites.destroyAll();
    overlays.destroyAll();
    gapGuard.destroy();
  });
  win.on('closed', () => {
    stopLoop();
    win = null;
    app.quit();
  });

  const query = SMOKE ? (process.env.SMOKE_QUERY || '').replace(/^\?/, '') : '';
  if (SMOKE) {
    logConsole(contents, 'renderer');
    runSmoke();
  }
  win.loadFile(path.join(ROOT, 'index.html'), query ? { search: query } : undefined);
}

const fromMain = (event) => alive() && event.sender === win.webContents;
ipcMain.on('wb:window', (event, cmd) => { if (fromMain(event)) handleCommand(cmd); });
ipcMain.on('wb:quit', (event) => { if (fromMain(event)) win.close(); });
ipcMain.on('wb:minimize', (event) => { if (fromMain(event)) win.minimize(); });

app.whenReady().then(() => {
  Menu.setApplicationMenu(null); // 확대/새로고침 단축키가 게임 키와 부딪히지 않게
  createMainWindow();
  screen.on('display-metrics-changed', () => { if (alive()) screenChanged(mainBounds()); });
  screen.on('display-removed', () => { if (alive()) screenChanged(win.getBounds()); });
});

app.on('window-all-closed', () => app.quit());
