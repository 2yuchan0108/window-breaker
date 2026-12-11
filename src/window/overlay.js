// 창형 객체 화면: idiot(웃는 얼굴 + X) / bomb(논리 폭탄) / ransom(타이머 + 포인트 게이지)
// 보여 주기만 한다. 클릭 판정은 게임이 한다.
(() => {
  'use strict';

  const PAD = 36; // overlay.css 의 --pad 와 같은 값
  const panel = document.getElementById('panel');
  const fx = document.getElementById('fx');

  let parts = {};
  let built = null; // 'kind:모양' — 바뀔 때만 다시 만든다
  let exploded = false;

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  // 아래 SVG 는 전부 고정 문자열이다 (게임에서 온 값은 넣지 않는다)
  const svg = (viewBox, inner) => {
    const box = el('div');
    box.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${inner}</svg>`;
    return box.firstChild;
  };

  const SMILEY = `
    <circle r="46" fill="#ffe14d" stroke="#8a6200" stroke-width="4"/>
    <ellipse cx="-16" cy="-12" rx="6" ry="11" fill="#1a1100"/>
    <ellipse cx="16" cy="-12" rx="6" ry="11" fill="#1a1100"/>
    <path d="M-28 10 Q0 46 28 10 Z" fill="#1a1100"/>
    <path d="M-12 27 Q0 36 12 27 Q0 20 -12 27 Z" fill="#ff6b8a"/>`;

  const spikes = Array.from({ length: 10 }, (_, i) =>
    `<g transform="rotate(${i * 36})"><rect x="-3" y="-44" width="6" height="18" fill="#7dff5a"/><circle cy="-44" r="6" fill="#b8ff9a"/></g>`).join('');

  const MOBS = {
    virus: `${spikes}<circle r="29" fill="#3fae2a" stroke="#b8ff9a" stroke-width="3"/>
      <circle cx="-10" cy="-6" r="6" fill="#0a1404"/><circle cx="11" cy="-6" r="6" fill="#0a1404"/>
      <path d="M-13 13 L-6 8 L0 13 L6 8 L13 13" fill="none" stroke="#0a1404" stroke-width="3"/>`,
    worm: `<g fill="#ff6bb5" stroke="#6b1040" stroke-width="3">
        <circle cx="-38" cy="18" r="11"/><circle cx="-22" cy="6" r="14"/><circle cx="-2" cy="12" r="17"/><circle cx="23" cy="-2" r="23"/>
      </g>
      <circle cx="16" cy="-9" r="5" fill="#fff"/><circle cx="33" cy="-9" r="5" fill="#fff"/>
      <circle cx="17" cy="-8" r="2.5" fill="#1a0010"/><circle cx="32" cy="-8" r="2.5" fill="#1a0010"/>
      <path d="M17 10 Q25 4 33 10" fill="none" stroke="#1a0010" stroke-width="3"/>`,
    trojan: `<g fill="#d89a4a" stroke="#5a3408" stroke-width="3" stroke-linejoin="round">
        <path d="M-30 -2 H14 L18 -30 L28 -42 L31 -30 L45 -18 L40 -8 L28 -14 V22 H-30 Z"/>
        <rect x="-26" y="22" width="9" height="13"/><rect x="14" y="22" width="9" height="13"/>
        <rect x="-38" y="35" width="72" height="7"/>
      </g>
      <circle cx="-24" cy="43" r="5" fill="#5a3408"/><circle cx="20" cy="43" r="5" fill="#5a3408"/>
      <circle cx="29" cy="-25" r="3" fill="#ff3d3d"/><rect x="-16" y="3" width="18" height="12" fill="#5a3408"/>`
  };

  const BOMB = `
    <circle cx="-4" cy="9" r="31" fill="#171a2b" stroke="#ff4d5e" stroke-width="4"/>
    <rect x="3" y="-31" width="18" height="15" rx="3" fill="#2b3050" stroke="#ff4d5e" stroke-width="3" transform="rotate(35 12 -23)"/>
    <path d="M17 -29 Q28 -46 40 -34" fill="none" stroke="#e8d6a0" stroke-width="4"/>
    <path d="M40 -46 L43 -37 L52 -34 L43 -31 L40 -22 L37 -31 L28 -34 L37 -37 Z" fill="#ffe14d"/>
    <ellipse cx="-17" cy="-3" rx="7" ry="10" fill="#fff" opacity=".35" transform="rotate(35 -17 -3)"/>`;

  const RETICLE = `
    <g fill="none" stroke="#001018" stroke-width="5"><circle r="11"/><path d="M-17 0H-7M7 0H17M0 -17V-7M0 7V17"/></g>
    <g fill="none" stroke="#7df9ff" stroke-width="2"><circle r="11"/><path d="M-17 0H-7M7 0H17M0 -17V-7M0 7V17"/></g>
    <circle r="2" fill="#fff"/>`;

  const TITLES = { idiot: 'IDIOT', bomb: '논리 폭탄', ransom: 'RANSOMWARE' };

  function head(title) {
    const node = el('header');
    node.append(el('i'), el('b', '', title), el('small', '', 'WINDOW BREAKER'));
    return node;
  }

  function buildIdiot(msg, body) {
    body.append(svg('-52 -52 104 104', SMILEY), el('div', 'shout', 'You are an idiot!'));
    const hits = el('div', 'hits');
    hits.append((parts.count = el('span')));
    parts.pips = [0, 1, 2].map(() => hits.appendChild(el('span', 'pip')));
    body.append(hits);
    const close = el('div', 'close');
    // 중심이 closeButton(o) = (w - 22, 18) 과 일치
    close.style.left = `${msg.w - 22 - 16}px`;
    close.style.top = `${18 - 16}px`;
    panel.append(close);
  }

  function buildBomb(msg, body) {
    const warn = msg.state === 'warn';
    body.append(
      svg('-56 -52 112 100', warn ? MOBS[msg.targetType] ?? MOBS.virus : BOMB),
      el('div', 'word', warn ? 'Danger' : msg.state === 'armed' ? '폭탄 가동' : '돌진!'),
      (parts.note = el('div', 'note'))
    );
    const bar = el('div', 'bar');
    bar.append((parts.bar = el('span')));
    body.append(bar);
  }

  function buildRansom(body) {
    const gauge = el('div', 'gauge');
    gauge.append((parts.gauge = el('span')));
    body.append(
      (parts.clock = el('div', 'clock')),
      (parts.score = el('div', 'score')),
      gauge,
      (parts.status = el('div', 'status'))
    );
  }

  function build(msg) {
    parts = {};
    panel.className = `${msg.kind} ${msg.state}`;
    panel.style.width = `${msg.w}px`;
    panel.style.height = `${msg.h}px`;
    const body = el('div', 'body');
    panel.replaceChildren(head(TITLES[msg.kind]), body);
    if (msg.kind === 'idiot') buildIdiot(msg, body);
    else if (msg.kind === 'bomb') buildBomb(msg, body);
    else buildRansom(body);
  }

  const ratio = (a, b) => (b > 0 ? Math.max(0, Math.min(1, a / b)) : 0);
  const clockText = (sec) => {
    const s = Math.ceil(sec);
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  };

  const RANSOM_STATUS = {
    locked: '본체를 쏘고 암호화 파일을 부숴 점수를 모아라',
    failed: '시간 초과! 체력이 깎였다',
    paid: '잠금 해제 성공!'
  };

  function update(msg) {
    if (msg.kind === 'idiot') {
      parts.count.textContent = msg.hitsLeft > 0 ? `X 를 ${msg.hitsLeft}번 더` : '펑!';
      parts.pips.forEach((p, i) => p.classList.toggle('on', i < msg.hitsLeft));
    } else if (msg.kind === 'bomb') {
      parts.note.textContent =
        msg.state === 'warn' ? `이 몹을 없애면 폭발 · ${Math.ceil(msg.timeLeft)}초` : '대시로 피해라!';
      parts.bar.style.transform = `scaleX(${msg.state === 'warn' ? ratio(msg.timeLeft, msg.timeMax) : 1})`;
    } else {
      parts.clock.textContent = clockText(msg.timeLeft);
      parts.clock.classList.toggle('low', msg.state !== 'paid' && msg.timeLeft <= 15);
      parts.score.textContent = `해독 포인트 ${Math.min(msg.points, msg.goal)} / ${msg.goal}`;
      parts.gauge.style.transform = `scaleX(${ratio(msg.points, msg.goal)})`;
      parts.status.textContent = RANSOM_STATUS[msg.state] ?? '';
    }
  }

  function reticle(cursor) {
    let mark = document.querySelector('.reticle');
    if (!cursor) {
      mark?.remove();
      return;
    }
    if (!mark) {
      mark = svg('-18 -18 36 36', RETICLE);
      mark.classList.add('reticle');
      document.body.append(mark);
    }
    mark.style.left = `${PAD + cursor.x}px`;
    mark.style.top = `${PAD + cursor.y}px`;
  }

  function boom() {
    if (exploded) return;
    exploded = true;
    reticle(null);
    const blast = el('div', 'blast');
    fx.append(blast);
    const colors = ['#ffe14d', '#ff9a3d', '#ff3d6e', '#fff'];
    for (let i = 0; i < 22; i++) {
      const shard = el('div', 'shard');
      shard.style.left = '50%';
      shard.style.top = '50%';
      shard.style.background = colors[i % colors.length];
      fx.append(shard);
      const angle = (i / 22) * Math.PI * 2 + Math.random() * 0.3;
      const reach = 0.35 + Math.random() * 0.2;
      shard.animate(
        [
          { transform: 'translate(0, 0) rotate(0) scale(1.6)', opacity: 1 },
          {
            transform: `translate(${Math.cos(angle) * innerWidth * reach}px, ${Math.sin(angle) * innerHeight * reach}px) rotate(${(Math.random() - 0.5) * 500}deg) scale(.4)`,
            opacity: 0
          }
        ],
        { duration: 620, easing: 'cubic-bezier(.15,.7,.4,1)', fill: 'forwards' }
      );
    }
    panel.classList.add('gone');
  }

  window.satellite?.onMessage((msg) => {
    if (!msg) return;
    if (msg.type === 'boom') return boom();
    if (msg.type !== 'state' || exploded || !TITLES[msg.kind]) return;
    // 모양이 달라지는 값이 바뀔 때만 다시 만든다
    const look = `${msg.kind}:${msg.w}x${msg.h}:${msg.kind === 'bomb' ? `${msg.state}:${msg.targetType}` : ''}`;
    if (look !== built) {
      built = look;
      build(msg);
    }
    panel.className = `${msg.kind} ${msg.state}`;
    update(msg);
    if (msg.state === 'exploding') boom();
    else reticle(msg.cursor);
  });
})();
