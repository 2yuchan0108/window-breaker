# 모듈 계약

순수 ES 모듈(JS). 번들러·외부 라이브러리·외부 에셋 없음. Electron 39, `file://` 로드.
`src/core`, `src/content` 는 **DOM 없이 Node에서도 import 가능**해야 한다 (헤드리스 테스트).
화면에 보이는 문구는 한국어 위주(고유명사/보스 이름은 영어 가능).
공용 상수/투영/난수/이벤트: `src/core/shared.js`. `src/main.js` 가 모듈들을 조립한다 (먼저 읽을 것).

## 좌표
- x 오른쪽+, y 아래+, z 깊이+ (플레이어 평면 z=0, 생성 지점 z=VIEW.Z_FAR=1600). 원점 = 창 중앙.
- 1 월드 단위 = z=0 에서 1 논리 px. 이동 가능 영역 `world.bounds = {halfW, halfH}` 는 창 크기에서 나온다(창이 줄면 전장이 줄어든다).
- 시간 단위는 초, 속도는 단위/초.

## 엔진 — `src/core/world.js` (A)
`export function createWorld({ difficulty, seed, content })` — content = `src/content/index.js` 의 모듈 네임스페이스.
`difficulty` 는 'easy'|'normal'|'hard' (content.DIFFICULTIES 의 키).

world 필드/메서드:
- `on(type, fn)`, `emit(type, data)`
- `rng` (shared.createRng), `t`, `time`(=t), `diff` (content.DIFFICULTIES[difficulty])
- `bounds`, `setBounds(halfW, halfH)`  (플레이어를 즉시 안으로 clamp)
- `state`: 'playing' | 'gameover' | 'clear'
- `update(dt, input)` — dt 고정 1/60. input = `{moveX,moveY(-1..1), fire, focus, bombPressed, dashPressed, aim?}` (aim = `src/core/aim.js` 가 만든 마우스 조준점 `{x,y,z,target}`)
- `player`: `{x,y,vx,vy,hp,maxHp,bombs,power(1..5),overdrive(0..1),overdriveTime,invuln,dashTime,dashCooldown,focus,hitR,grazeR,firing,alive}`
- `bullets` (적 탄), `shots` (아군 탄), `enemies`, `hazards`, `items` : 배열. 죽은 객체는 update 끝에서 제거.
- `boss`: 현재 보스 enemy 또는 null
- `score, hiCombo, combo, graze, stageIndex, stats{kills, shotsFired, hits, timeSec, bombsUsed, damageTaken}`
- `spawnBullet(o)`: `{x,y,z=VIEW.Z_FAR,vx=0,vy=0,vz,r=10,kind='orb',color='#ff4d8d', update?(b,dt,world), data?, life?}` → bullet. 필드에 `age, prevZ, grazed, dead` 추가. `update` 는 속도 변경용(적분은 엔진이 한다). 속도에 난이도 배율을 **엔진은 곱하지 않는다**(콘텐츠 책임). 상한 2500발.
  - kind: 'orb'|'needle'|'ring'|'big'|'mine'|'star'|'shard'|'pixel'|'coin'|'bone'
- `spawnEnemy(type, o)`: content.ENEMY_TYPES[type] 사용 → enemy `{type,x,y,z,vx,vy,vz,r,hp,maxHp,score,sprite,color,age,hitFlash,dead,isBoss,invulnerable,data, ...o}`. 이후 def.init?.(e,world,o).
- `spawnHazard(o)`: 플레이어 평면(z=0) 장판. `{shape:'circle',x,y,r}` 또는 `{shape:'line',x1,y1,x2,y2,width}`, 공통 `{warn:1.0, active:0.4, color, damage:1, update?(h,dt,world)}`. 엔진이 `age` 관리, `h.firing = age>=warn`, `age>=warn+active` 에 제거.
- `spawnItem(kind, x, y, z)`: 'power'|'score'|'bomb'|'life'. 플레이어 쪽으로 다가오며 가까우면 자석처럼 끌린다.
- `clearBullets({toScore})`, `damageEnemy(e, amount)`, `damagePlayer(amount, source)`
  - `damageEnemy`: `invulnerable` 이면 피해 없이 `def.onMiss?.(e, amount, world)` 만 부른다. 샷이 맞을 때는 `world.damageSource = 그 샷` 이 잠깐 설정된다(보스가 도우미 지원기의 샷을 가려내는 데 쓴다).
  - `e.phantom` 이 참인 적은 아군 샷이 그냥 지나간다(한 발당 한 번 `onMiss`). 스테이지 6 의 JACKPOT.
  - 장판의 `condition(player, hazard, world)` 가 있고 거짓이면 닿아도 피해가 없다(멈춰/움직여 뼈).
- `killEnemy(e)`: 점수/콤보/드랍/폭발. def.onDeath?.(e,world). e.dropTable 선택.
- `win()` : state='clear'
- `playerShots`: shots 는 `{x,y,z,vx,vy,vz,power,kind:'main'|'side'|'homing',dead}`. 적의 z를 통과할 때 XY 거리 < e.r + 샷 반경이면 명중(조준이 너무 빡빡하지 않게 넉넉히).
- 적 탄 명중: z 가 0 을 통과(prevZ>0, z<=0)할 때 XY 거리 < b.r*0.7 + hitR. 그레이즈: < b.r + grazeR. z≈0 근처에 머무는 탄(vz=0)은 |z|<20 이면 거리 판정.
- 적이 z<=20 까지 돌진해 겹치면 접촉 피해.
- world 생성 시 `content.createDirector(world)` 를 만들고 update 마다 `director.update(dt)` 호출.

## 지원 아이콘 — `src/content/support.js`
content 가 `SUPPORTS` 를 내보내면 엔진이 매 프레임 갱신하고, 샷 판정·보호막·게임 종료 원복에서 부른다.
`world.supports`(아이콘), `world.buffs = {shield, scan, slow, helper}`, `world.bulletSlow`, `world.spawnSupport(kind)`, `world.damageSupport(s, amount)`.
`'support'` 이벤트 `{phase:'spawn'|'get'|'end'|'block'|'miss', kind, x,y,z}`. 그림은 `src/render/support.js`.

## 이벤트 (world.emit)
- `'sfx'` `{name}`: shoot, hit, explode, bigExplode, graze, playerHit, bomb, dash, item, power, warn, laser, bossIntro, bossPhase, bossDie, overdrive, gameover, clear, select, window, shatter
- `'music'` `{track}`: 'title'|'stage1'|'stage2'|'stage3'|'boss'|'finalBoss'|'none'
- `'fx'` `{kind, x,y,z, color?, size?}`: explosion, spark, graze, muzzle, playerHit, bombWave, dash, pickup, bossDeath, clearBullet, gap(벽의 통과 지점, size=반경, life=초)
- `'shake'` `{power(px), duration}` : 캔버스 흔들림 / `'hitstop'` `{duration}` / `'flash'` `{color, duration}`
- `'banner'` `{title, subtitle, duration, style:'stage'|'warning'|'spell'}`
- `'state'` `{state}` : 'gameover'|'clear' 전환 시 1회
- `'window'` : 아래 창 명령

### 창 명령 `emit('window', {action, ...})` (콘텐츠/엔진이 보내고 D가 처리, 좌표는 논리 px)
- `{action:'shake', power, duration}`
- `{action:'resize', width, height, duration}` — 중심 유지. 허용 560×480 ~ 1200×800
- `{action:'move', dx, dy, duration}` — 처음 위치 기준 오프셋. 화면 밖으로 나가지 않게 clamp
- `{action:'wander', radius, speed, duration}` — 창이 8자로 떠다님
- `{action:'reset', duration}` — 원래 크기/위치
- `{action:'satellite', id, side:'left'|'right'|'top'|'bottom', offset(-1..1), kind:'eye'|'popup'|'terminal', title, text}` — 메인 창 주변에 작은 장식 창
- `{action:'satelliteState', id, hp(0..1), charge(0..1)}`
- `{action:'closeSatellite', id, shatter}` / `{action:'closeAllSatellites'}`
- 팝업 문구는 명백히 게임 속 연출이어야 한다 (실제 Windows 오류창/보안 경고를 흉내 내지 말 것).

## 콘텐츠 — `src/content/index.js` (B)
- `export const DIFFICULTIES = { easy:{name:'쉬움', bulletSpeed, density, enemyHp, playerHp, bombs}, normal:{...}, hard:{...} }` (엔진은 playerHp, bombs 사용)
- `export const ENEMY_TYPES = { type: {hp, r, score, sprite, color, isBoss?, init?(e,world,o), update(e,dt,world), onDeath?(e,world), onDamage?(e,amount,world)} }` — 이동은 def.update 가 e.x/y/z 를 직접 갱신(엔진도 vx/vy/vz 적분함).
- `export function createDirector(world, {startStage=0}) → { update(dt) }` — 스테이지 진행, 배너/음악, `world.stageIndex` 갱신, 마지막 보스 격파 후 `world.win()`. world 는 두 번째 인자 없이 호출하며, 시작 스테이지는 `world.startStage` 를 읽는다.
- sprite 값(C가 그림): 'drone','charger','turret','splitter','splitlet','sniper','mine','shield','satellite','boss_gatekeeper','boss_compressor','boss_root'
- 보스 enemy 추가 필드: `name, title, phase(0..), phaseCount, phaseName, phaseHp, phaseMaxHp, timeLeft`. HUD 는 이 값을 읽는다. 엔진은 보스를 hp<=0 이 되어도 자동 처치하지 않고, def.onDamage 에서 콘텐츠가 페이즈를 넘긴 뒤 마지막에 `world.killEnemy(e)` 를 호출한다. (엔진: `if(e.hp<=0 && !e.isBoss) killEnemy(e)`, 보스는 onDamage 에 위임; `world.boss` 는 isBoss 생성 시 설정, killEnemy 시 null.)

## 그래픽 — `src/render/renderer.js` (C)
`export function createRenderer(canvas) → { resize(cssW, cssH, dpr), attach(world), render(world, dt), renderIdle(dt) }`
- attach 는 world 이벤트(fx, shake, flash, banner)를 구독. renderIdle 은 타이틀 화면 배경.
- HUD(체력, 폭탄, 점수, 콤보, 그레이즈, 오버드라이브, 보스 바)는 캔버스에 그린다. 창은 560×480 까지 줄 수 있으니 반응형.
- 상단 28px 는 프레임 없는 창의 드래그 바(`#titlebar`, index.html)가 덮는다.

## UI — `src/ui/ui.js` (C)
`export function createUI(root, handlers) → { showTitle({hiScores}), showPause(), showGameOver(result), showClear(result), hide(), getSettings(), isOpen() }`
- handlers: `onStart(difficulty)`, `onResume()`, `onRestart()`, `onTitle()`, `onQuit()`, `onSettings(settings)`, `onSound(name)`
- settings: `{sfxVolume(0..1), musicVolume(0..1), windowFx(bool), autoFire(bool), screenShake(bool)}` — localStorage 저장.
- result: `{score, difficulty, stats, graze, hiCombo, hiScore, isNewRecord}` / hiScores: `{easy,normal,hard}`
- 메뉴는 DOM, 키보드(방향키/WASD, Enter/Space, Esc)와 마우스 모두 지원. `root` = `#ui`.

## 입력 — `src/core/input.js` (A)
`export function createInput(target = window) → { sample(), consumePause(), reset() }` — 키는 `e.code` 사용(한글 입력기 상태에서도 동작). 게임패드 지원. blur 시 reset.

## 창/데스크톱 — `electron/` + `src/window/windowFx.js` (D)
- `electron/preload.cjs` 는 `window.desktop` 노출: `windowCommand(cmd)`, `quit()`, `minimize()`, `onBlur?`…
- 프레임 없는 메인 창, 콘텐츠 논리 크기 VIEW.W×VIEW.H. 화면(workArea)이 작으면 zoomFactor<1 로 전체 축소해 **CSS 픽셀 = 논리 px** 유지.
- `export function createWindowFx(desktop) → { attach(world), reset(), setEnabled(bool) }`. desktop 이 없으면(브라우저) no-op. 비활성화 시 shake/resize/move/wander/satellite 전부 무시.
- `export function createAudio() → { attach(world), play(name), music(track), setVolume(sfx, music), resume() }` in `src/audio/audio.js` (WebAudio 합성).

## 테스트 훅
- `index.html?autoplay=1&stage=0..2&god=1&difficulty=normal` : main.js 가 처리.
- 환경변수 `SMOKE=1` (D, main.cjs): 위 쿼리를 `SMOKE_QUERY` 환경변수에서 받아 로드, `SMOKE_SHOTS`(초 목록, 예 "2,8,20") 시점마다 `.smoke/shot-<t>.png` 캡처(위성 창이 있으면 `.smoke/sat-<t>-<id>.png` 도), 마지막 캡처 후 종료. 렌더러 console 오류는 stdout 에 출력.

## Git 규칙 (필수)
- **자기 담당 파일만** 수정·커밋. 의미 있는 단위마다 커밋(최소 2회).
- `git add <파일들>` 후 `git commit -m "..." -- <파일들>`. `git add -A`/`git add .`/reset/checkout/stash/rebase 금지.
- index.lock 오류면 잠시 후 재시도(잠금 파일을 지우지 말 것).
- 커밋 메시지 끝에 빈 줄 후 `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`
