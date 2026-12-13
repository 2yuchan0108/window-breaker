// 창형 객체 화면: idiot(웃는 얼굴 + X) / bomb(논리 폭탄) / ransom(타이머 + 포인트 게이지)
// ad(스팸의 가짜 광고) / video(패러디 영상 플레이어)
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

  const TITLES = { idiot: 'IDIOT', bomb: '논리 폭탄', ransom: 'RANSOMWARE', ad: 'SPAM 광고', video: 'Youtube', query: 'QUERY · 조건에 맞는 칸이 삭제된다' };

  // 게임 속 농담 광고. 실제 상표·링크·결제 문구는 쓰지 않는다. [큰 글, 작은 글, 가짜 버튼, 색, 그림]
  const ADS = [
    ['회피 3일 완성!', '당신도 안 맞을 수 있습니다 (아마도)', '수강하는 척', '#4de1ff',
      '<path d="M-26 8 L2 -22 L-2 -4 L24 -8 L-6 24 L0 6 Z" fill="#4de1ff"/>'],
    ['근처의 웜이 기다려요', '꿈틀꿈틀… 지금 당신의 회선 위에', '못 본 척하기', '#ff6bb5',
      '<path d="M0 24 C-34 2 -22 -28 0 -10 C22 -28 34 2 0 24 Z" fill="#ff6bb5"/>'],
    ['1,000,000번째 탄 당첨!', '경품: 유도탄 1발 (반품 불가)', '안 받을래요', '#ffe14d',
      '<path d="M0 -27 L8 -8 L28 -7 L12 6 L18 26 L0 14 L-18 26 L-12 6 L-28 -7 L-8 -8 Z" fill="#ffe14d"/>'],
    ['탄막 청소기 E-1000', 'E 키 한 번에 화면이 반짝!', '광고를 믿어 보기', '#4dffb0',
      '<circle r="9" fill="#4dffb0"/><circle r="18" fill="none" stroke="#4dffb0" stroke-width="4"/><circle r="27" fill="none" stroke="#4dffb0" stroke-width="2" stroke-dasharray="6 6"/>'],
    ['대시 근육 키우기', '하루 5분, Space 만 누르세요', '운동은 내일부터', '#ff9a3d',
      '<g fill="#ff9a3d"><rect x="-28" y="-16" width="11" height="32"/><rect x="17" y="-16" width="11" height="32"/><rect x="-20" y="-5" width="40" height="10"/></g>'],
    ['신작: 창 부수기 2', '출시일: 이 광고가 닫히는 날', '기대하는 척', '#b36bff',
      '<g fill="none" stroke="#b36bff" stroke-width="4"><rect x="-26" y="-22" width="52" height="42"/><path d="M-26 -11H26M-4 -11L4 2L-6 8L2 20"/></g>']
  ];

  const VIDEO_SCENE = `
    <rect x="-160" y="-45" width="320" height="90" fill="#0b0f24"/>
    <g stroke="#2a3566" stroke-width="1" fill="none"><path d="M-160 18H160M-160 32H160M-40 4L-120 45M0 4V45M40 4L120 45"/></g>
    <circle cx="92" cy="-18" r="14" fill="#ffb02e"/>
    <g fill="#7df9ff"><path d="M-14 26 L0 -6 L14 26 L0 19 Z"/></g>
    <g fill="#ff4d8d"><circle cx="-74" cy="-14" r="7"/><circle cx="-48" cy="2" r="5"/><circle cx="42" cy="-24" r="6"/><circle cx="66" cy="14" r="4"/></g>`;

  const VIDEO_ICONS = {
    play: '',
    buffering: '<circle r="19" fill="none" stroke="#ffffff33" stroke-width="6"/><path d="M0 -19 A19 19 0 0 1 19 0" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round"/>',
    rewind: '<path d="M-2 -17 L-30 0 L-2 17 Z M28 -17 L0 0 L28 17 Z" fill="#fff"/>',
    adding: '<path d="M0 -24 L7 -8 L24 -6 L11 6 L15 23 L0 14 L-15 23 L-11 6 L-24 -6 L-7 -8 Z" fill="#ffe14d" stroke="#5a4200" stroke-width="2"/>'
  };
  const VIDEO_STATUS = {
    play: '재생 중', buffering: '버퍼링…', rewind: '되감는 중', adding: '즐겨찾기에 저장 중! 쏘면 취소'
  };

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

  function buildAd(msg, body) {
    const [headline, sub, button, color, art] = ADS[msg.variant] ?? ADS[0];
    panel.style.setProperty('--accent', color);
    const text = el('div', 'headline', headline);
    body.append(
      el('div', 'tag', '게임 속 가짜 광고'),
      svg('-30 -30 60 60', art),
      text,
      el('div', 'sub', sub),
      el('div', 'fake', button)
    );
  }

  function buildVideo(msg, body) {
    const screen = el('div', 'screen');
    screen.append(svg('-160 -45 320 90', VIDEO_SCENE));
    if (VIDEO_ICONS[msg.state]) {
      const icon = svg('-30 -30 60 60', VIDEO_ICONS[msg.state]);
      icon.classList.add('icon');
      screen.append(icon);
    }
    const seek = el('div', 'seek');
    seek.append((parts.seek = el('span')));
    parts.status = el('div', 'status');
    parts.list = el('div', 'favorites');
    body.append(screen, seek, parts.status, parts.list);
  }

  // 조건을 글 대신 그림으로: 행/열은 작은 격자에 칠해서, 색은 도형과 함께 보여 준다
  const SWATCH = { 빨강: ['#ff5d73', '●'], 파랑: ['#4ea8ff', '■'], 노랑: ['#ffd84d', '▲'] };
  function chip(term, rows, cols) {
    const node = el('div', term.not ? 'chip not' : 'chip');
    if (term.key === '색') {
      const [color, mark] = SWATCH[term.value] ?? ['#ffffff', '◆'];
      const big = el('span', 'swatch', mark);
      big.style.color = color;
      const name = el('b', '', term.value);
      name.style.color = color;
      node.append(big, name);
    } else {
      const grid = el('div', 'mini');
      grid.style.gridTemplateColumns = `repeat(${cols}, 12px)`;
      for (let r = 1; r <= rows; r++) {
        for (let c = 1; c <= cols; c++) {
          grid.append(el('i', ((term.key === '행' ? r : c) === term.value) !== !!term.not ? 'on' : ''));
        }
      }
      // 칠해진 칸이 곧 해당되는 칸 ('아닌' 조건이면 반대로 칠해진다)
      node.append(grid, el('b', '', `${term.value}${term.key}`));
    }
    if (term.not) node.append(el('em', '', '아닌 곳'));
    return node;
  }

  function buildQuery(msg, body) {
    const line = el('div', 'sentence');
    (msg.terms ?? []).forEach((term, i) => {
      if (i) line.append(el('span', 'join', msg.join === 'OR' ? '또는' : '겹치는 곳'));
      line.append(chip(term, msg.rows, msg.cols));
    });
    line.append(el('span', 'verb', '삭제'));
    const bar = el('div', 'countdown');
    bar.append((parts.bar = el('span')));
    body.append(line, bar);
  }

  function build(msg) {
    parts = {};
    panel.className = `${msg.kind} ${msg.state}`;
    panel.style.width = `${msg.w}px`;
    panel.style.height = `${msg.h}px`;
    panel.style.removeProperty('--accent');
    const body = el('div', 'body');
    panel.replaceChildren(head(TITLES[msg.kind]), body);
    if (msg.kind === 'idiot') buildIdiot(msg, body);
    else if (msg.kind === 'bomb') buildBomb(msg, body);
    else if (msg.kind === 'ad') buildAd(msg, body);
    else if (msg.kind === 'video') buildVideo(msg, body);
    else if (msg.kind === 'query') buildQuery(msg, body);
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
    if (msg.kind === 'ad') return;
    if (msg.kind === 'query') {
      parts.bar.style.transform = `scaleX(${ratio(msg.left, msg.total)})`;
      return;
    }
    if (msg.kind === 'video') {
      parts.seek.style.transform = `scaleX(${msg.progress})`;
      parts.status.textContent = VIDEO_STATUS[msg.state] ?? '';
      const names = msg.favorites ?? [];
      parts.list.replaceChildren(
        el('b', '', '★ 즐겨찾기'),
        ...(names.length ? names.map((name) => el('span', '', name)) : [el('em', '', '비어 있음')])
      );
    } else if (msg.kind === 'idiot') {
      parts.count.textContent = msg.hitsLeft > 0 ? `X 를 ${msg.hitsLeft}번 더` : '펑!';
      parts.pips.forEach((p, i) => p.classList.toggle('on', i < msg.hitsLeft));
    } else if (msg.kind === 'bomb') {
      parts.note.textContent =
        msg.state === 'warn' ? `이 몹을 없애면 폭발 · ${Math.ceil(msg.timeLeft)}초` : '대시로 피해라!';
      parts.bar.style.transform = `scaleX(${msg.state === 'warn' ? ratio(msg.timeLeft, msg.timeMax) : 1})`;
    } else {
      parts.clock.textContent = clockText(msg.timeLeft);
      parts.clock.classList.toggle('low', msg.state !== 'paid' && msg.timeLeft <= 15);
      parts.score.textContent = `해제 포인트 ${Math.min(msg.points, msg.goal)} / ${msg.goal}`;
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
    const variety = { bomb: `${msg.state}:${msg.targetType}`, ad: msg.variant, video: msg.state, query: msg.text }[msg.kind] ?? '';
    const look = `${msg.kind}:${msg.w}x${msg.h}:${variety}`;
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
