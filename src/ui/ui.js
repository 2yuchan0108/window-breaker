// 메뉴 UI (DOM): 타이틀, 일시정지, 게임오버, 클리어, 조작법, 옵션. 키보드·마우스·게임패드.
import { loadSettings, saveSettings } from './settings.js';
import * as screens from './screens.js';

const DIFF_KEY = 'windowbreaker.difficulty';
const END_LOCK_MS = 700; // 결과 화면: 연타하던 키로 바로 넘어가지 않게

const KEY_DIRS = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right'
};

export function createUI(root, handlers = {}) {
  let screen = null; // 'title' | 'pause' | 'gameover' | 'clear' | null
  let sub = null;    // 'howto' | 'options' | null
  let data = {};
  let rows = [];
  let row = 0;
  let col = 0;
  let lockUntil = 0;
  let returnTo = null; // 다시 그린 뒤 선택할 항목의 선택자
  let stage = 0; // 타이틀에서 고른 시작 스테이지 (0~5)
  let tab = 0; // 조작법 쪽

  const sound = () => handlers.onSound?.('select');

  function lastDifficulty() {
    const d = localStorage.getItem(DIFF_KEY);
    return d === 'easy' || d === 'hard' ? d : 'normal';
  }

  function render() {
    root.dataset.screen = screen ?? '';
    const view = sub ?? screen;
    root.innerHTML = screens[view]({ ...data, settings: loadSettings(), difficulty: lastDifficulty(), from: screen, stage, tab });

    // [data-row] 안의 항목은 좌우로, 줄끼리는 위아래로 이동
    rows = [];
    const seen = new Set();
    for (const el of root.querySelectorAll('[data-nav]')) {
      const group = el.closest('[data-row]');
      if (!group) rows.push([el]);
      else if (!seen.has(group)) {
        seen.add(group);
        rows.push([...group.querySelectorAll('[data-nav]')]);
      }
    }

    const wanted = returnTo ?? '[data-default]';
    returnTo = null;
    const start = root.querySelector(wanted);
    row = 0;
    col = 0;
    rows.forEach((items, i) => {
      const j = items.indexOf(start);
      if (j >= 0) { row = i; col = j; }
    });
    highlight();
  }

  const current = () => rows[row]?.[Math.min(col, rows[row].length - 1)];

  function highlight() {
    const target = current();
    for (const items of rows) for (const el of items) el.classList.toggle('sel', el === target);
    target?.scrollIntoView({ block: 'nearest' });
  }

  function select(el) {
    if (el === current()) return;
    rows.forEach((items, i) => {
      const j = items.indexOf(el);
      if (j >= 0) { row = i; col = j; }
    });
    highlight();
    sound();
  }

  function show(name, extra = {}, lock = 0) {
    screen = name;
    sub = null;
    data = extra;
    lockUntil = performance.now() + lock;
    root.hidden = false;
    root.classList.toggle('locked', lock > 0);
    if (lock > 0) setTimeout(() => root.classList.remove('locked'), lock);
    render();
    startPad();
  }

  function hide() {
    screen = null;
    sub = null;
    root.hidden = true;
    root.innerHTML = '';
    root.dataset.screen = '';
    rows = [];
    stopPad();
  }

  function openSub(name) {
    sub = name;
    tab = 0;
    render();
  }

  function back() {
    if (sub) {
      returnTo = `[data-action="${sub}"]`;
      sub = null;
      sound();
      render();
    } else if (screen === 'pause') {
      sound();
      handlers.onResume?.();
    } else if (screen === 'gameover' || screen === 'clear') {
      sound();
      handlers.onTitle?.();
    }
  }

  function setStage(n) {
    stage = Math.max(0, Math.min(screens.STAGES.length - 1, n | 0));
    for (const el of root.querySelectorAll('[data-stage]')) {
      const on = Number(el.dataset.stage) === stage;
      el.classList.toggle('on', on);
      el.classList.toggle('last', on);
      el.setAttribute('aria-pressed', String(on));
    }
    const note = root.querySelector('.stage-note');
    if (note) {
      note.textContent = screens.stageNote(stage);
      note.classList.toggle('practice', stage > 0);
    }
  }

  function setTab(n) {
    if (n === tab) return;
    tab = n;
    returnTo = `[data-tab="${n}"]`;
    render();
  }

  function setSetting(key, value) {
    const s = saveSettings({ [key]: value });
    handlers.onSettings?.(s);
    const el = root.querySelector(`[data-key="${key}"]`);
    if (!el) return;
    if (el.dataset.type === 'slider') {
      const pct = Math.round(s[key] * 100);
      el.querySelector('.fill').style.width = `${pct}%`;
      el.querySelector('.value').textContent = `${pct}`;
    } else {
      el.classList.toggle('on', s[key]);
      el.querySelector('.value').textContent = s[key] ? '켜짐' : '꺼짐';
    }
  }

  function adjust(el, dir) {
    const key = el.dataset.key;
    if (el.dataset.type === 'slider') {
      const v = Math.round((loadSettings()[key] + dir * 0.1) * 10) / 10;
      setSetting(key, v);
    } else {
      setSetting(key, dir > 0);
    }
    sound();
  }

  function activate(el) {
    if (!el || performance.now() < lockUntil) return;
    if (el.dataset.type === 'toggle') {
      setSetting(el.dataset.key, !loadSettings()[el.dataset.key]);
      sound();
      return;
    }
    const action = el.dataset.action;
    if (!action) return;
    sound();
    switch (action) {
      case 'start':
        localStorage.setItem(DIFF_KEY, el.dataset.diff);
        handlers.onStart?.(el.dataset.diff, stage);
        break;
      case 'continue': {
        const cp = screens.validSave(data.result?.checkpoint ?? data.checkpoint);
        if (!cp) break;
        localStorage.setItem(DIFF_KEY, cp.difficulty);
        stage = Number(cp.originStage) || 0; // 결과 화면의 연습 모드 표시용
        handlers.onContinue?.();
        break;
      }
      case 'stage': setStage(Number(el.dataset.stage)); break;
      case 'tab': setTab(Number(el.dataset.tab)); break;
      case 'howto': openSub('howto'); break;
      case 'options': openSub('options'); break;
      case 'back': back(); break;
      case 'resume': handlers.onResume?.(); break;
      case 'restart': handlers.onRestart?.(); break;
      case 'title': handlers.onTitle?.(); break;
      case 'quit': handlers.onQuit?.(); break;
      default: break;
    }
  }

  function move(dir) {
    const el = current();
    if (!el) return;
    if (dir === 'up' || dir === 'down') {
      row = (row + (dir === 'up' ? -1 : 1) + rows.length) % rows.length;
      // 난이도 줄로 돌아오면 마지막에 고른 카드로
      const preferred = rows[row].findIndex((x) => x.classList.contains('last'));
      if (preferred >= 0) col = preferred;
      else col = Math.min(col, rows[row].length - 1);
      highlight();
      sound();
    } else if (el.dataset.key) {
      adjust(el, dir === 'left' ? -1 : 1);
    } else if (rows[row].length > 1) {
      const n = rows[row].length;
      col = (Math.min(col, n - 1) + (dir === 'left' ? -1 : 1) + n) % n;
      if (el.dataset.diff) {
        for (const x of rows[row]) x.classList.toggle('last', x === rows[row][col]);
      }
      highlight();
      sound();
      // 스테이지와 쪽은 옮기는 즉시 고른다
      const now = current();
      if (now.dataset.stage !== undefined) setStage(Number(now.dataset.stage));
      else if (now.dataset.tab !== undefined) setTab(Number(now.dataset.tab));
    }
  }

  const onTitleScreen = () => screen === 'title' && !sub;

  window.addEventListener('keydown', (e) => {
    if (!screen || e.ctrlKey || e.altKey || e.metaKey) return;
    const dir = KEY_DIRS[e.code];
    const digit = /^(?:Digit|Numpad)([1-6])$/.exec(e.code);
    if (digit && onTitleScreen()) {
      e.preventDefault();
      if (!e.repeat) { setStage(Number(digit[1]) - 1); sound(); }
    } else if (dir) {
      e.preventDefault();
      move(dir);
    } else if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) activate(current());
    } else if (e.code === 'Escape' || e.code === 'Backspace' || (e.code === 'KeyP' && screen === 'pause')) {
      e.preventDefault();
      if (!e.repeat && performance.now() >= lockUntil) back();
    } else if (e.code === 'Tab') {
      e.preventDefault();
      move(e.shiftKey ? 'up' : 'down');
    }
  });

  // 메뉴가 뜰 때 커서 밑에 있던 항목이 저절로 선택되지 않게, 실제로 움직인 뒤에만 반응한다
  let rest = null;
  root.addEventListener('mousemove', (e) => {
    const screen = e.target.closest('section') ?? root.firstElementChild;
    if (!rest || rest.screen !== screen) rest = { screen, x: e.screenX, y: e.screenY, moved: false };
    rest.moved ||= Math.hypot(e.screenX - rest.x, e.screenY - rest.y) > 8;
    if (!rest.moved) return;
    const el = e.target.closest('[data-nav]');
    if (el) select(el);
  });
  // 버튼이 포커스를 가져가면 Space 가 두 번 눌린 것처럼 동작한다
  root.addEventListener('mousedown', (e) => {
    e.preventDefault();
    const track = e.target.closest('.track');
    if (!track) return;
    const el = track.closest('[data-nav]');
    select(el);
    const drag = (ev) => {
      const r = track.getBoundingClientRect();
      setSetting(el.dataset.key, Math.round(((ev.clientX - r.left) / r.width) * 20) / 20);
    };
    const up = () => {
      window.removeEventListener('mousemove', drag);
      window.removeEventListener('mouseup', up);
      sound();
    };
    window.addEventListener('mousemove', drag);
    window.addEventListener('mouseup', up);
    drag(e);
  });
  root.addEventListener('click', (e) => {
    const el = e.target.closest('[data-nav]');
    if (!el || e.target.closest('.track')) return;
    select(el);
    activate(el);
  });

  // --- 게임패드 (메뉴가 열려 있을 때만 확인)
  let padFrame = 0;
  let padPrev = null;
  let padRepeat = 0;

  function readPad() {
    const pad = [...(navigator.getGamepads?.() ?? [])].find(Boolean);
    if (!pad) return null;
    const b = (i) => !!pad.buttons[i]?.pressed;
    const ax = pad.axes[0] ?? 0;
    const ay = pad.axes[1] ?? 0;
    return {
      dir: b(12) || ay < -0.5 ? 'up' : b(13) || ay > 0.5 ? 'down'
        : b(14) || ax < -0.5 ? 'left' : b(15) || ax > 0.5 ? 'right' : null,
      a: b(0), b: b(1), start: b(9), lb: b(4), rb: b(5)
    };
  }

  function pollPad(now) {
    padFrame = requestAnimationFrame(pollPad);
    const p = readPad();
    if (!p) return;
    const prev = padPrev ?? p; // 처음부터 눌려 있던 버튼은 무시
    padPrev = p;
    if (p.dir && (p.dir !== prev.dir || now > padRepeat)) {
      padRepeat = now + (p.dir !== prev.dir ? 380 : 130);
      if (prev !== p) move(p.dir);
    }
    if (onTitleScreen() && ((p.lb && !prev.lb) || (p.rb && !prev.rb))) {
      setStage((stage + (p.rb ? 1 : screens.STAGES.length - 1)) % screens.STAGES.length);
      sound();
    }
    if (p.a && !prev.a) activate(current());
    else if (p.b && !prev.b) back();
    else if (p.start && !prev.start && screen === 'pause') handlers.onResume?.();
  }

  function startPad() {
    stopPad();
    padFrame = requestAnimationFrame(pollPad);
  }

  function stopPad() {
    cancelAnimationFrame(padFrame);
    padPrev = null;
  }

  return {
    showTitle: ({ hiScores, checkpoint } = {}) => show('title', { hiScores: hiScores ?? {}, checkpoint }),
    showPause: () => show('pause'),
    showGameOver: (result) => show('gameover', { result: result ?? {} }, END_LOCK_MS),
    showClear: (result) => show('clear', { result: result ?? {} }, END_LOCK_MS),
    hide,
    getSettings: () => loadSettings(),
    isOpen: () => screen !== null
  };
}
