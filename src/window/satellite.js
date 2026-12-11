// 위성 창 화면: eye(충전하는 눈) / popup(게임 속 연출 팝업) / terminal(타이핑 로그)
(() => {
  'use strict';

  const stage = document.getElementById('stage');
  const SVG = 'http://www.w3.org/2000/svg';
  const RING = 2 * Math.PI * 70;

  let panel = null;
  let parts = {};
  let typer = null;
  let blinker = null;
  let lastHp = 1;
  let gone = false;

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function svg(tag, attrs) {
    const node = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    return node;
  }

  const DEFAULTS = {
    eye: { title: 'WATCHER', text: '' },
    popup: { title: 'ROOT 의 메시지', text: '이 창은 이제 내 것이다.' },
    terminal: { title: 'root@kernel', text: '> 침입자 추적 중' }
  };

  function buildEye(body) {
    const root = svg('svg', { viewBox: '-90 -90 180 180', class: 'eye' });
    root.append(
      svg('circle', { r: 70, class: 'ring-bg' }),
      (parts.ring = svg('circle', { r: 70, class: 'ring', transform: 'rotate(-90)', 'stroke-dasharray': RING, 'stroke-dashoffset': RING }))
    );
    const ball = svg('g', { class: 'ball' });
    ball.append(svg('path', { d: 'M-58 0 Q0 -54 58 0 Q0 54 -58 0Z', class: 'white' }));
    const iris = svg('g', { class: 'iris' });
    iris.append(
      svg('circle', { r: 23, class: 'iris-disc' }),
      svg('circle', { r: 17, class: 'iris-lines' }),
      (parts.pupil = svg('ellipse', { rx: 6, ry: 14, class: 'pupil' })),
      svg('circle', { cx: -8, cy: -9, r: 4, class: 'glint' })
    );
    ball.append(iris, svg('path', { d: 'M-58 0 Q0 -54 58 0 Q0 54 -58 0Z', class: 'lid' }));
    root.append(ball);
    body.append(root);
    parts.iris = iris;
    parts.ball = ball;
  }

  function buildPopup(body, text) {
    body.append(el('div', 'badge', '!?'), el('p', 'message', text));
    const row = el('div', 'choices');
    row.append(el('span', 'choice hot', '▶ 맞서 싸운다'), el('span', 'choice', '도망은 없다'));
    body.append(row);
  }

  function buildTerminal(body, text) {
    const log = el('pre', 'log');
    body.append(log);
    const intro = text.split('\n').filter(Boolean);
    const filler = [
      'scan: player.sys ... 위치 확인', 'inject: bullet_pattern.bin', 'chmod 000 /escape',
      'kill -9 hope', 'alloc 0x7FFF 탄막 버퍼', 'trace: 회피 경로 예측 중', 'warn: 방어막 약화 감지'
    ];
    const done = [];
    let line = intro[0] ?? filler[0];
    let next = 1;
    let col = 0;
    let hold = 0;
    typer = setInterval(() => {
      if (hold > 0) { hold--; return; }
      col += 2;
      log.textContent = [...done, `$ ${line.slice(0, col)}▌`].join('\n');
      log.scrollTop = log.scrollHeight;
      if (col >= line.length) {
        done.push(`$ ${line}`);
        if (done.length > 9) done.shift();
        line = next < intro.length ? intro[next] : filler[Math.floor(Math.random() * filler.length)];
        next++;
        col = 0;
        hold = 8;
      }
    }, 28);
  }

  function build(msg) {
    clearInterval(typer);
    clearTimeout(blinker);
    const first = !panel;
    const kind = DEFAULTS[msg.kind] ? msg.kind : 'popup';
    const title = msg.title || DEFAULTS[kind].title;
    const text = msg.text || DEFAULTS[kind].text;
    parts = {};
    panel = el('div', `panel ${kind}`);

    const head = el('header');
    head.append(el('i'), el('b', '', title), el('small', '', 'WINDOW BREAKER'));
    const body = el('main');
    if (kind === 'eye') {
      buildEye(body);
      if (text) body.append(el('div', 'caption', text));
    } else if (kind === 'popup') buildPopup(body, text);
    else buildTerminal(body, text);

    const foot = el('footer');
    const hp = el('div', 'bar hp');
    const charge = el('div', 'bar charge');
    hp.append((parts.hp = el('span')));
    charge.append((parts.charge = el('span')));
    foot.append(hp, charge);

    panel.append(head, body, foot);
    stage.replaceChildren(panel);
    if (first) panel.classList.add('enter');
    if (kind === 'eye') {
      look(msg.side);
      blink();
    }
    lastHp = msg.hp ?? 1;
    setState(msg);
  }

  // 위성이 놓인 반대쪽(= 게임 창)을 노려본다
  function look(side) {
    const toward = { left: [14, 0], right: [-14, 0], top: [0, 8], bottom: [0, -8] }[side] ?? [0, 0];
    const move = () => {
      if (!parts.iris || gone) return;
      const jitter = () => (Math.random() - 0.5) * 7;
      parts.iris.style.transform = `translate(${toward[0] + jitter()}px, ${toward[1] + jitter()}px)`;
    };
    move();
    typer = setInterval(move, 520);
  }

  function blink() {
    blinker = setTimeout(() => {
      if (!parts.ball || gone) return;
      parts.ball.animate(
        [{ transform: 'scaleY(1)' }, { transform: 'scaleY(0.05)' }, { transform: 'scaleY(1)' }],
        { duration: 170 }
      );
      blink();
    }, 1200 + Math.random() * 2200);
  }

  function setState({ hp, charge }) {
    if (!panel) return;
    if (Number.isFinite(hp)) {
      parts.hp.style.transform = `scaleX(${hp})`;
      if (hp < lastHp - 0.001) {
        panel.classList.remove('hurt');
        void panel.offsetWidth;
        panel.classList.add('hurt');
      }
      lastHp = hp;
    }
    if (Number.isFinite(charge)) {
      parts.charge.style.transform = `scaleX(${charge})`;
      panel.style.setProperty('--charge', charge);
      panel.classList.toggle('critical', charge >= 0.8);
      if (parts.ring) {
        parts.ring.setAttribute('stroke-dashoffset', RING * (1 - charge));
        parts.pupil.setAttribute('rx', 6 - charge * 3.5);
      }
    }
  }

  function shatter() {
    if (!panel || gone) return;
    gone = true;
    const rect = { w: panel.offsetWidth, h: panel.offsetHeight, x: panel.offsetLeft, y: panel.offsetTop };
    const cols = 4;
    const rows = 3;
    const grid = [];
    for (let r = 0; r <= rows; r++) {
      grid.push([]);
      for (let c = 0; c <= cols; c++) {
        const edgeX = c === 0 || c === cols;
        const edgeY = r === 0 || r === rows;
        grid[r].push([
          (c / cols) * 100 + (edgeX ? 0 : (Math.random() - 0.5) * 16),
          (r / rows) * 100 + (edgeY ? 0 : (Math.random() - 0.5) * 20)
        ]);
      }
    }
    panel.classList.remove('enter', 'hurt');
    const shards = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const a = grid[r][c];
        const b = grid[r][c + 1];
        const d = grid[r + 1][c];
        const e = grid[r + 1][c + 1];
        for (const tri of [[a, b, d], [b, e, d]]) {
          const shard = panel.cloneNode(true);
          shard.classList.add('shard');
          Object.assign(shard.style, {
            left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.w}px`, height: `${rect.h}px`,
            clipPath: `polygon(${tri.map((p) => `${p[0]}% ${p[1]}%`).join(',')})`
          });
          const cx = (tri[0][0] + tri[1][0] + tri[2][0]) / 3;
          const cy = (tri[0][1] + tri[1][1] + tri[2][1]) / 3;
          shard.style.transformOrigin = `${cx}% ${cy}%`;
          shards.push({ shard, dx: cx - 50, dy: cy - 50 });
        }
      }
    }
    stage.replaceChildren(...shards.map((s) => s.shard));
    for (const { shard, dx, dy } of shards) {
      const push = 0.8 + Math.random() * 0.9;
      const spin = (Math.random() - 0.5) * 220;
      shard.animate(
        [
          { transform: 'translate(0,0) rotate(0) scale(1)', opacity: 1, filter: 'brightness(3)' },
          { transform: `translate(${dx * push * 0.6}px, ${dy * push * 0.6}px) rotate(${spin * 0.4}deg) scale(0.95)`, opacity: 1, filter: 'brightness(1.4)', offset: 0.3 },
          { transform: `translate(${dx * push * 1.3}px, ${dy * push + 60}px) rotate(${spin}deg) scale(0.5)`, opacity: 0, filter: 'brightness(1)' }
        ],
        { duration: 720, easing: 'cubic-bezier(.15,.7,.4,1)', fill: 'forwards' }
      );
    }
    const flash = el('div', 'flash');
    stage.append(flash);
  }

  function close() {
    if (!panel || gone) return;
    gone = true;
    panel.classList.remove('enter', 'hurt');
    panel.classList.add('leave');
  }

  window.satellite?.onMessage((msg) => {
    if (!msg || (gone && msg.type !== 'init')) return;
    if (msg.type === 'init') build(msg);
    else if (msg.type === 'state') setState(msg);
    else if (msg.type === 'shatter') shatter();
    else if (msg.type === 'close') close();
    if (msg.type === 'shatter' || msg.type === 'close') {
      clearInterval(typer);
      clearTimeout(blinker);
    }
  });
})();
