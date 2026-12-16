// 화면별 마크업. 값은 모두 숫자/고정 문구만 넣는다.
const DIFFS = [
  { id: 'easy', name: '쉬움', desc: '느린 탄, 넉넉한 체력', pips: 1 },
  { id: 'normal', name: '보통', desc: '권장 난이도', pips: 2 },
  { id: 'hard', name: '어려움', desc: '빽빽하고 빠른 탄막', pips: 3 }
];

export const STAGES = ['부팅 섹터', '메모리 협곡', '커널 코어', '터미널', '디스플레이', '아케이드'];

export const stageNote = (stage) => (stage > 0
  ? `연습 모드: STAGE ${stage + 1}부터 시작하면 최고 점수가 저장되지 않습니다${stage === 3 ? ' · 구역 2곳 + 최종 보스 KERNEL' : stage === 4 ? ' · 보스 3(GLASS 까지)' : stage === 5 ? ' · 보스 3 + 최종 보스 JACKPOT' : ''}`
  : 'STAGE 1부터 끝까지 · 최고 점수 기록');

const num = (v) => Math.max(0, Math.round(Number(v) || 0)).toLocaleString('en-US');

const button = (action, text, extra = '') =>
  `<button type="button" tabindex="-1" class="btn" data-nav data-action="${action}" ${extra}>${text}</button>`;

// 중간 저장의 이름은 저장 파일에서 읽으므로 그대로 마크업에 넣지 않는다
const escape = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// 이어할 수 있는 중간 저장인지
export const validSave = (cp) => (cp && typeof cp === 'object' && DIFFS.some((d) => d.id === cp.difficulty) ? cp : null);

function continueButton(cp, text) {
  const diff = DIFFS.find((d) => d.id === cp.difficulty).name;
  const stage = Number(cp.stage) || 0;
  const where = cp.label || `STAGE ${stage + 1} ${STAGES[stage] ?? ''}`;
  const practice = Number(cp.originStage) > 0 ? ' · 연습' : '';
  return `
    <button type="button" tabindex="-1" class="continue" data-nav data-action="continue" data-default>
      <strong>${text}</strong>
      <span>${escape(where)}</span>
      <small>${diff}${practice}${Number.isFinite(cp.score) ? ` · ${num(cp.score)}점` : ''}</small>
    </button>`;
}

export function title({ hiScores = {}, difficulty, stage = 0, checkpoint }) {
  const save = validSave(checkpoint);
  const stages = STAGES.map((name, i) => `
    <button type="button" tabindex="-1" class="stage ${i === stage ? 'on last' : ''}" data-nav data-action="stage" data-stage="${i}"
      aria-pressed="${i === stage}">
      <b>STAGE ${i + 1}</b><span>${name}</span>${i === 5 ? '<em>NEW</em>' : ''}
    </button>`).join('');
  const cards = DIFFS.map((d) => `
    <button type="button" tabindex="-1" class="card ${d.id} ${d.id === difficulty ? 'last' : ''}"
      data-nav data-action="start" data-diff="${d.id}" ${d.id === difficulty && !save ? 'data-default' : ''}>
      <span class="pips">${'<i></i>'.repeat(d.pips)}</span>
      <strong>${d.name}</strong>
      <small>${d.desc}</small>
      <span class="best">최고 <b>${num(hiScores[d.id])}</b></span>
    </button>`).join('');
  return `
  <section class="title-screen ${save ? 'has-save' : ''}">
    <h1 class="logo" aria-label="WINDOW BREAKER"><span data-text="WINDOW">WINDOW</span><span data-text="BREAKER">BREAKER</span></h1>
    <p class="tagline">당신의 바탕화면 창이 전장이 된다</p>
    ${save ? `${continueButton(save, '▶ 이어하기')}
    <p class="save-note">새 게임에서 다음 저장 지점에 닿으면 덮어써집니다</p>` : ''}
    <p class="caption">${save ? '새 게임 · ' : ''}스테이지 선택</p>
    <div class="stages" data-row>${stages}</div>
    <p class="stage-note ${stage > 0 ? 'practice' : ''}">${stageNote(stage)}</p>
    <p class="caption second">난이도를 골라 시작</p>
    <div class="cards" data-row>${cards}</div>
    <div class="menu horizontal" data-row>
      ${button('howto', '조작법')}${button('options', '옵션')}${button('quit', '종료')}
    </div>
    <p class="hint"><kbd>←</kbd><kbd>→</kbd><kbd>↑</kbd><kbd>↓</kbd> 선택 <kbd>Enter</kbd> 확인 <kbd>1</kbd>~<kbd>6</kbd> 스테이지 <span class="pad-hint">· 패드 LB/RB</span></p>
  </section>`;
}

export function pause() {
  return `
  <section class="panel narrow">
    <h2>일시정지</h2>
    <div class="menu">
      ${button('resume', '계속하기', 'data-default')}
      ${button('restart', '다시 시작')}
      ${button('howto', '조작법')}
      ${button('options', '옵션')}
      ${button('title', '타이틀로')}
      ${button('quit', '게임 종료')}
    </div>
    <p class="hint"><kbd>Esc</kbd> 계속하기</p>
  </section>`;
}

export function howto({ tab = 0 }) {
  const row = (keys, text) => `<dt>${keys.map((k) => `<kbd>${k}</kbd>`).join('')}</dt><dd>${text}</dd>`;
  const item = (icon, html) => `<li><i class="ico ${icon}"></i><span>${html}</span></li>`;
  const tabButton = (i, name) =>
    `<button type="button" tabindex="-1" class="tab ${i === tab ? 'on last' : ''}" data-nav data-action="tab" data-tab="${i}">${name}</button>`;
  const basic = `
      <dl>
        ${row(['WASD', '방향키'], '이동')}
        ${row(['마우스'], '조준')}
        ${row(['왼쪽 클릭'], '사격 (누르고 있기)')}
        ${row(['Shift'], '정밀 이동 · 판정점 표시')}
        ${row(['Space'], '대시 (잠깐 무적)')}
        ${row(['E'], '폭탄 (탄 소거)')}
        ${row(['Esc', 'P'], '일시정지')}
        <dt class="pad">게임패드</dt><dd class="pad">스틱 이동 · A 사격 · B 폭탄 · X 대시 · RB 정밀</dd>
      </dl>
      <ul>
        ${item('reticle', '<b>레티클</b>을 적에게 올리면 연두색이 되고, 그 적을 향해 쏩니다.')}
        ${item('marker', '<b>착탄 마커</b>: 줄어드는 원이 겹치는 순간 탄이 닿습니다. 노란 눈금이 뜨면 비키세요.')}
        ${item('graze', '탄을 스치면(<b>그레이즈</b>) 점수와 오버드라이브가 찹니다.')}
        ${item('zone', '점선 <b>장판·레이저</b>는 안쪽이 다 차면 발사됩니다.')}
      </ul>`;
  const terminal = `
      <ul>
        ${item('portal', '<b>포탈</b>은 점선 원 안에 서서 들어갑니다. <b>바이러스·네트워크·하드웨어·데이터베이스</b> 중 <b>아무 두 곳</b>만 깨면 됩니다. 이미 깬 곳은 <em>접근 거부</em>.')}
        ${item('kernel', '두 곳을 깨면 남은 구역의 적이 터미널로 쏟아지고, 그 힘을 <b>흡수한</b> 최종 보스 <b>KERNEL</b> 이 나타납니다. <b>남긴 구역의 공격</b>을 쓰니 골라서 남기세요.')}
        ${item('popup', '<b>You are an idiot</b> 창은 조준점을 <b>X</b>에 두고 <kbd>클릭</kbd> 3번이면 터집니다. 누를 때마다 달아납니다.')}
        ${item('bomb', '<b>Danger</b> 창 속의 몹을 없애면 창이 <b>논리 폭탄</b>이 되어 돌진합니다. <kbd>Space</kbd> 대시로 피하세요. 화면 밖의 창은 가장자리 화살표로 표시됩니다.')}
      </ul>
      <ul>
        ${item('lock', '<b>랜섬웨어</b>는 체력 대신 <b>해제 포인트</b>를 시간 안에 모읍니다. 암호화 파일을 부수면 많이 오르고, 시간이 다 되면 <em>체력 -3</em>.')}
        ${item('key', '<b>키 암호화</b>에 걸리면 대시나 폭탄이 몇 초 동안 잠깁니다. 왼쪽 아래에 남은 시간이 보입니다.')}
        ${item('trojan', '<b>트로이 목마</b>는 아이템처럼 위장합니다. 아래 틈에서 붉은 눈이 깜빡이면 가짜입니다.')}
      </ul>`;
  const network = `
      <ul>
        ${item('split', '<b>창 분열</b>: 점선대로 창이 여러 개로 흩어집니다. 선에 걸치면 <em>체력 -2</em>. 그동안은 <b>내 창</b>(밝은 테두리) 안에서만 움직입니다.')}
        ${item('lag', '이 구역의 <b>웜</b>은 모든 것을 느리게 합니다(<b>LAG</b>). 모두 없애면 풀립니다.')}
        ${item('wall', '<b>방화벽</b>은 탄막의 구멍을 막고 섭니다. 닿기 전에 집중 사격으로 부수거나 대시로 넘기세요.')}
        ${item('popup', '<b>스팸</b>을 없애야 광고창이 닫힙니다.')}
        ${item('fiber', '<b>광섬유</b>는 위아래에서 지그재그로 파고듭니다. 예고선에서 비키거나 조준해 쏘세요.')}
      </ul>
      <ul>
        ${item('video', '<b>영상 보스</b>: <b>버퍼링</b>은 탄과 내 몸이 함께 멈추고, <b>되감기</b>는 지나간 탄이 돌아와 맞으면 아픕니다. 즐겨찾기에 저장할 때 많이 쏘면 취소됩니다.')}
        ${item('bird', '<b>트위터</b> 새 떼의 <em>돌격</em>은 피할 수 없습니다. 붉게 달려드는 새를 <b>하나씩 쏘아</b> 떨어뜨리세요.')}
        ${item('bot', '<b>디도스</b>는 봇을 부술수록 약해집니다.')}
        ${item('save', '<b>중간 저장</b>은 스테이지 시작과 구역 보스를 깰 때. <b>이어하기</b> / <b>중간 저장부터</b>로 돌아옵니다.')}
      </ul>`;
  const hardware = `
      <ul>
        ${item('heat', '<b>과열</b>: 계속 쏘면 총이 멈춥니다. 조준점의 고리가 차기 전에 <b>끊어 쏘세요</b>. 오버드라이브 중에는 달아오르지 않습니다.')}
        ${item('wind', '<b>쿨링 팬</b>은 위나 아래 절반에 바람을 일으킵니다. 나와 탄을 밀지만 총을 식혀 줍니다. 부수면 멎습니다.')}
        ${item('battery', '<b>배터리</b>는 터지면 둘레에 전기 장판을 남깁니다.')}
        ${item('usb', '<b>USB</b>는 한 번에 안 꽂힙니다. 뒤집은 뒤의 돌진을 조심하세요.')}
      </ul>
      <ul>
        ${item('core', '<b>CPU</b>의 코어를 부수면 그 공격이 사라지고 본체가 약해집니다.')}
        ${item('tilt', '<b>GPU</b>가 화면을 돌려도 이동과 조준은 <b>보이는 화면 그대로</b>입니다.')}
        ${item('dark', '<b>전원 버튼</b>이 불을 끄면 조준점이 손전등입니다. 착탄 마커와 장판 예고는 어둠 속에서도 보입니다.')}
      </ul>`;
  const database = `
      <ul>
        ${item('query', '<b>쿼리</b>: 화면이 칸으로 나뉘고 위에 문장이 뜹니다. 시간이 다 되면 <em>조건에 맞는 칸이 삭제</em>됩니다. <b>AND·NOT</b> 까지 읽고 남는 칸으로 가세요.')}
        ${item('dupe', '<b>중복 데이터</b>는 하나만 없애면 되살아납니다. <b>둘 다 빨리</b> 처치하세요.')}
        ${item('indexed', '<b>인덱스</b>는 내가 지나온 자리를 기억했다가 한꺼번에 공격합니다.')}
        ${item('nul', '<b>NULL</b>은 보이지 않습니다. 레티클을 가져가면 윤곽이 드러납니다.')}
        ${item('syringe', '<b>SQL 인젝션</b>의 주사기에 맞으면 <em>좌우가 반대</em>가 됩니다. 쏘아 떨어뜨리세요.')}
      </ul>
      <ul>
        ${item('deadlock', '<b>데드락</b>은 한쪽만 때리면 다른 쪽이 회복합니다. <b>번갈아</b> 때리세요.')}
        ${item('save', '<b>백업 서버</b>가 복원하기 전에 연동된 <b>저장 장치</b>를 부수세요.')}
        ${item('drop', '<b>DROP TABLE</b>은 전장, 화면 정보, 창까지 지웁니다. 피해를 주면 되돌아옵니다. 조준선이 지워지면 <b>흰 점</b>이 조준 위치입니다.')}
      </ul>`;
  const support = `
      <ul>
        ${item('sp', '전투 중에 <b>흰 점선 고리</b>를 두른 <b>지원 아이콘</b>이 떠다닙니다. <b>조준해서 쏘아</b> 부수면 효과를 얻고, 놓치면 사라집니다. 체력이 적으면 더 자주 옵니다.')}
        ${item('sp-shield', '<b>보호막</b>(하늘색 방패): 다음 피격 <b>한 번</b>을 막습니다. 맞을 때까지 남습니다.')}
        ${item('sp-scan', '<b>백신</b>(민트색 십자): 탄과 장판을 지우고 <b>2초</b> 동안 새 탄도 지웁니다. 지워진 칸과 쿼리는 남습니다.')}
      </ul>
      <ul>
        ${item('sp-slow', '<b>감속</b>(보라색 모래시계): <b>6초</b> 동안 적 탄이 느려집니다. 장판의 속도는 그대로입니다.')}
        ${item('sp-helper', '<b>도우미</b>(주황색 지원기): <b>10초</b> 동안 지원기 2대가 적을 알아서 쏩니다.')}
        ${item('sp-restore', '<b>복원</b>(분홍색 화살표): 체력 <b>+2</b>. 다쳤을 때만 나옵니다.')}
        ${item('reticle', '마우스를 아이콘에 올려 <b>조준이 잡힌 동안</b> 쏴야 합니다. 흘린 탄에는 터지지 않습니다(마우스 없이 할 때는 <kbd>Shift</kbd>·<kbd>RB</kbd> 정밀 이동 중 사격). 폭탄으로는 부서지지 않습니다. 남은 시간은 왼쪽 아래에 보입니다.')}
      </ul>`;
  const display = `
      <ul>
        ${item('pixel', '<b>데드 픽셀</b>은 격자 칸으로 <b>순간 이동</b>합니다. 옮겨 갈 칸에 점선 윤곽이 먼저 뜹니다.')}
        ${item('select', '<b>커서</b>는 점선 <b>선택 상자</b>를 끌어 그립니다. 상자가 다 그려지면 클릭하고, 그 안은 <em>피해</em>입니다. 상자 밖으로 나가세요.')}
        ${item('scan', '<b>주사선</b>은 틈이 난 선으로 화면을 훑습니다. <b>틈 안에 서면</b> 지나갑니다. 가로선과 세로선이 겹칠 때는 두 틈이 만나는 점에 서세요.')}
        ${item('burn', '<b>번인</b>은 지나온 자리에 <b>잔상</b>을 남기고, 잔상이 고리를 다 채우면 쏩니다. 쏘아서 없애면 쏘지 않습니다.')}
      </ul>
      <ul>
        ${item('mosaic', '<b>MOSAIC</b>와 GLASS 의 <b>해상도 저하</b>: 화면이 큰 네모로 뭉개지고 창이 줄어듭니다. 판정은 그대로이니 탄의 윤곽을 읽으세요.')}
        ${item('tear', '<b>V-SYNC</b>가 화면을 <b>위아래로 찢습니다</b>. 점선에서 벗어나 내 조각 안에서 피하세요. 선에 걸치면 <em>체력 -2</em>.')}
        ${item('mirror', '<b>GLASS</b>의 <b>반사</b>: 유리에 비친 내 모습이 멈추면 그 자리에서 나를 쏩니다. 멈추기 전에 자리를 옮기세요.')}
        ${item('crack', '<b>균열</b>은 한 점에서 갈라지는 금입니다. 중심에서 벗어나 금과 금 사이로 서세요. 창이 흔들리고 네 조각으로 갈라지기도 합니다.')}
      </ul>`;
  const arcade = `
      <ul>
        ${item('token', '<b>토큰</b>은 던져 올린 동전입니다. 앞면은 조준 부채꼴, 뒷면은 <b>앞질러 쏘는</b> 직선.')}
        ${item('stick', '<b>조이스틱</b>은 <b>8방향</b>으로만 기울여 쏩니다. 기운 방향이 눈금에 켜지고, 이어서 옆 방향으로 한 칸씩 돌아갑니다.')}
        ${item('pinball', '<b>핀볼</b>은 용수철을 당겼다 놓으면 공이 <b>옆 벽에 한 번 튕겨</b> 날아옵니다. 벽을 보고 어디로 올지 읽으세요.')}
        ${item('slot', '<b>슬롯머신</b>은 릴이 멈춘 그림이 곧 공격입니다. 체리 = 부채꼴, 종 = 고리, 막대 = 십자 띠, 7 = 장판과 고리.')}
        ${item('ticket', '<b>티켓 배출기</b>는 종이띠를 길게 뽑습니다. 띠가 놓일 줄은 먼저 표시됩니다.')}
      </ul>
      <ul>
        ${item('crane', '<b>CRANE</b>: 집게가 레일을 달려와 내려옵니다. 케이블 아래와 사슬이 휘두르는 곳을 피하세요. 3페이즈에서는 집게가 <b>창을 집어 올렸다 떨어뜨립니다</b>.')}
        ${item('beat', '<b>BEAT</b>: 박자마다 한 레인씩 음표가 떨어집니다. 예고가 한 칸씩 먼저 보이니 빈 레인으로 옮기세요.')}
        ${item('jackpot', '<b>JACKPOT</b>은 체력 1이지만 <b>모든 샷이 빗나갑니다</b>(MISS). 폭탄과 도우미도 소용없습니다. 뼈 공격을 6라운드 버티면 <b>지쳐서 7초 동안</b> 몸을 내줍니다. 그때 쏘면 끝납니다. 3라운드 끝의 지친 척은 낚시입니다.')}
        ${item('bone', '<b>뼈</b>는 솟기 전에 모양이 먼저 보입니다. 틈이나 복도로 서세요. <b>하늘색</b>(STOP)은 멈춰 있어야, <b>연두색</b>(GO)은 움직여야 안전합니다.')}
        ${item('gravity', '<b>중력</b>: 화살표 경고 뒤 <b>창이 그쪽 가장자리로 끌려가 찌그러지고</b> 기체도 같은 쪽으로 끌립니다. 뼈는 그쪽 바닥에서 솟습니다. 끝나면 창이 튕겨 돌아옵니다.')}
      </ul>`;
  const pages = [basic, terminal, network, hardware, database, support, display, arcade];
  return `
  <section class="panel wide">
    <h2>조작법</h2>
    <div class="tabs" data-row>${tabButton(0, '기본')}${tabButton(1, '터미널·바이러스')}${tabButton(2, '네트워크·저장')}${tabButton(3, '하드웨어')}${tabButton(4, '데이터베이스')}${tabButton(5, '지원 아이콘')}${tabButton(6, '디스플레이')}${tabButton(7, '아케이드')}</div>
    <div class="howto">${pages[tab] ?? basic}</div>
    <div class="menu horizontal">${button('back', '돌아가기', 'data-default')}</div>
  </section>`;
}

export function options({ settings }) {
  const slider = (key, name, extra = '') => {
    const pct = Math.round(settings[key] * 100);
    return `
    <div class="option slider" data-nav data-type="slider" data-key="${key}" ${extra}>
      <span class="name">${name}</span>
      <span class="track"><span class="bar"><span class="fill" style="width:${pct}%"></span></span></span>
      <span class="value">${pct}</span>
    </div>`;
  };
  const toggle = (key, name, desc) => `
    <div class="option toggle ${settings[key] ? 'on' : ''}" data-nav data-type="toggle" data-key="${key}">
      <span class="name">${name}<small>${desc}</small></span>
      <span class="switch"><i></i></span>
      <span class="value">${settings[key] ? '켜짐' : '꺼짐'}</span>
    </div>`;
  return `
  <section class="panel medium">
    <h2>옵션</h2>
    <div class="menu options">
      ${slider('sfxVolume', '효과음', 'data-default')}
      ${slider('musicVolume', '배경음악')}
      ${slider('mouseSense', '마우스 감도')}
      ${toggle('windowFx', '창 효과', '창 흔들림·이동·크기 변화, 보조 창')}
      ${toggle('screenShake', '화면 흔들림', '게임 화면 안의 흔들림')}
      ${toggle('autoFire', '자동 사격', '누르지 않아도 계속 발사')}
    </div>
    <div class="menu horizontal">${button('back', '돌아가기')}</div>
  </section>`;
}

function rank(r) {
  const s = r.stats ?? {};
  const penalty = (s.damageTaken ?? 0) * 2 + (s.bombsUsed ?? 0);
  return penalty <= 2 ? 'S' : penalty <= 8 ? 'A' : penalty <= 18 ? 'B' : 'C';
}

function results(r, clear, stage = 0) {
  const s = r.stats ?? {};
  const sec = Math.floor(s.timeSec ?? 0);
  const acc = s.shotsFired > 0 ? Math.min(100, Math.round((100 * (s.hits ?? 0)) / s.shotsFired)) : 0;
  const diff = DIFFS.find((d) => d.id === r.difficulty)?.name ?? '-';
  const stat = (name, value) => `<div><dt>${name}</dt><dd>${value}</dd></div>`;
  const save = clear ? null : validSave(r.checkpoint);
  return `
  <section class="panel medium result ${clear ? 'clear' : 'over'}">
    <h2>${clear ? 'ALL CLEAR' : 'GAME OVER'}</h2>
    <p class="subtitle">${clear ? 'KERNEL 을 멈춰 세우고 화면 속까지 파고들어 유리를 깼다. 오락실에서 마지막 동전까지 넘겼다. 게임 끝.' : '프로세스가 응답을 멈췄습니다.'}</p>
    <div class="score-line">
      ${clear ? `<span class="rank rank-${rank(r)}" title="피해와 폭탄 사용이 적을수록 높다">${rank(r)}</span>` : ''}
      <div>
        <span class="score">${num(r.score)}</span>
        ${r.isNewRecord ? '<span class="record">최고 기록 경신!</span>' : `<span class="best">${stage > 0 ? `연습 모드(STAGE ${stage + 1}) · 기록 안 함 · ` : ''}최고 ${num(r.hiScore)}</span>`}
      </div>
    </div>
    <dl class="stats">
      ${stat('난이도', diff)}
      ${stat('플레이 시간', `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`)}
      ${stat('처치', num(s.kills))}
      ${stat('명중률', `${acc}%`)}
      ${stat('그레이즈', num(r.graze))}
      ${stat('최대 콤보', num(r.hiCombo))}
      ${stat('폭탄 사용', num(s.bombsUsed))}
      ${stat('받은 피해', num(s.damageTaken))}
    </dl>
    ${save ? `<div class="menu save-row">${continueButton(save, '▶ 중간 저장부터')}</div>` : ''}
    <div class="menu horizontal" data-row>
      ${button('restart', save ? '처음부터 다시' : '다시 도전', save ? '' : 'data-default')}${button('title', '타이틀로')}
    </div>
  </section>`;
}

export const gameover = ({ result, stage }) => results(result, false, stage);
export const clear = ({ result, stage }) => results(result, true, stage);
