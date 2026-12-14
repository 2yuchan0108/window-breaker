# 구역 2 「네트워크」 + 중간 저장 — 확정 설계

【기획】= 사용자 기획(바꾸지 말 것). 기본 약속은 [CONTRACT.md](CONTRACT.md), [STAGE4.md](STAGE4.md).

## 흐름
- 터미널에서 바이러스·네트워크 포탈이 **둘 다 열려 있고 아무 구역이나 고를 수 있다**【기획】. 나머지 2개는 잠금.
- 구역을 깨면 터미널로 복귀. 열린 두 구역을 모두 깨면 `world.win()`.
- 네트워크 구역: 보스 3개, 보스 앞 웨이브 각 60~80초(바이러스 구역과 비슷한 길이·난이도: 보통 탄 평균 35~60, 최대 150, 분당 피해 8~11).
- 배경(`world.zone='network'`): 흐르는 데이터 회선, 노드, 패킷 불빛.
- 기존 몹도 섞는다.

## 몹
- `spam` 스팸【기획】: 본체가 죽을 때까지 바탕화면에 **움직이지 않는 광고창**을 뿌린다. 2.5초마다 1개, 전체 최대 8개. 죽으면 자기 광고창이 모두 닫힌다.
- `firewall` 방화벽【기획】: 벽 탄막이 나올 때 **그 구멍을 막고 있다**. 벽이 닿기 전에 부수면 구멍이 열린다(약 1.5초 집중 사격). 부수지 못해도 피할 방법(대시 등)이 있어야 한다.
- `packet` 패킷: 줄지어 날아오며 조준탄.
- `worm`(기존)【기획】: **이 구역에 웜이 있으면 모든 것이 느려진다** → `world.timeScale = 0.5`, 웜이 모두 사라지면 즉시 1. 구역을 벗어나거나 보스전 시작·게임 종료 때도 반드시 1.

## 보스
### 1. 멀티태스크 `multitask`【기획】
- 창을 나눈다. 나누기 전에 **점선**이 먼저 나오고 그 선으로 나뉜다. 선에 겹친 적은 잘려 죽는다.
- 점선 예고 2초 → `world.splitWindow({x,y,gap:56})` → 몇 초 뒤 `world.unsplit()`.
- 【기획】선에 겹친 **내**가 있으면 체력 -2 (엔진 `splitWindow` 가 처리). 적은 콘텐츠가 처치(보스 본체 제외).
- 세로·가로 분할, 후반에는 둘 다(4조각). 대각선 없음. 선 위치는 플레이어 이동 범위 안쪽(|x|<=halfW*0.4 정도), 각 조각이 피할 수 있을 만큼 넓게.
- 조각마다 다른 공격이 동시에. 분할 중에는 내 조각에서 피할 수 있는 패턴만.
### 2. Youtube `youtube`【기획】
- **되감기**: `world.bulletTime = -1` 로 1.2초쯤 탄이 거꾸로 갔다가 1 로.
- **버퍼링**: `world.bulletTime = 0` 으로 1초쯤 멈췄다 재개. (두 경우 모두 사전 예고, 끝나면 반드시 1.)
- **좋아하는 채널 추가/불러오기**: 앞서 만난 적/보스의 공격을 "즐겨찾기"에 저장(저장 중 일정 피해를 주면 취소)했다가 한꺼번에 재생.
- 로고와 화면은 직접 그린 패러디(실제 로고 이미지 사용 금지).
### 3. 디도스 `ddos`
- 봇 창(기존 `satellite` 명령)과 연동된 `bot` 적들이 요청 패킷을 퍼붓고, 봇을 부술수록 약해진다. 과부하 때 잠깐 `timeScale` 0.6.

## 중간 저장【기획】
- 콘텐츠는 저장 지점에서 `world.emit('checkpoint', {stage, zone, bossIndex, zonesCleared, label})` 를 보낸다: 각 스테이지 시작, 구역의 보스를 하나 깰 때마다, 구역을 깨고 터미널에 돌아왔을 때.
  - `stage` 0~3, `zone` null|'virus'|'network', `bossIndex` 다음에 싸울 보스(0~2), `zonesCleared` 배열, `label` 화면에 보일 이름(예: "구역 「네트워크」 · 보스 2 앞").
- 이어하기 때 `world.checkpoint` 에 그 값이 있고 `world.startStage = checkpoint.stage`. 콘텐츠는 그 지점부터 시작한다(구역 중간이면 해당 보스 앞 웨이브부터). 점수·파워·폭탄 복원과 저장/불러오기는 main.js 가 이미 처리.
- UI: `ui.showTitle({hiScores, checkpoint})` 에 "이어하기" 버튼, `showGameOver({..., checkpoint})` 에 "중간 저장부터" 버튼 → `handlers.onContinue()`. 버튼에 `checkpoint.label` 과 난이도 표시.
- 저장 시 콘텐츠는 짧은 `banner` 로 "중간 저장"을 알려 준다.

## 엔진 추가 (구현 완료 — src/core, src/main.js 수정 금지)
- `world.timeScale`(0.1~1, 전체 감속), `world.bulletTime`(적 탄만: 0 정지, 음수 되감기)
- `world.split` {x|null, y|null, gap} (게임 창 중심 기준 **화면** 좌표), `splitWindow()`, `unsplit()` (플레이어를 조각 안에 가둠)
- `world.checkpoint`, `world.restore()`

## 화면/창
- 렌더러: `world.split` 이 있으면 게임 화면을 조각별로 **gap/2 씩 바깥으로 밀어** 그리고 가운데 띠는 어둡게(창 효과 off 일 때 보임). 점선 예고는 콘텐츠가 `world.splitPreview = {x,y,t,warn}` 로 알려 주고 렌더러가 그린다. HUD 가 띠에 심하게 잘리지 않게.
- 창: `windowFx.setSplit(split|null)` — `BrowserWindow.setShape` 로 가운데 띠를 도려낸다(동작 확인됨). 띠 중심 = 콘텐츠 중심 + (x 또는 y), 폭 gap, zoom 반영. null 이면 `setShape([])`. 창 크기가 바뀌면 다시 적용. 일시정지·종료 때 main.js 가 null 을 보낸다.
- overlays 새 종류: `ad`(스팸 광고창 `{w:230,h:150, variant:0~5, owner}`; 직접 만든 가짜 광고, 실제 상표·링크·결제 문구 금지), `video`(Youtube `{w:320,h:220, state:'play'|'buffering'|'rewind'|'adding', progress 0~1, favorites:[이름]}`). 모두 클릭 통과. 창 최대 개수는 14.
- sprite: `spam, firewall, packet, bot, boss_multitask, boss_youtube, boss_ddos`
- sfx: `split, rewind, buffer, subscribe, lag` / music: `network`

## 담당 (기존 담당자가 이어서)
B 콘텐츠 `src/content/**`, `tests/content.test.mjs` · C 그래픽/UI `src/render/**`, `src/ui/**`, `styles.css` · D 창/사운드 `electron/**`, `src/window/**`, `src/audio/**`, `*.html`(index.html 제외) · 리드 `src/core/**`, `src/main.js`, 문서, 통합

## 1차 개선 (사용자 피드백: "보스 패턴도 몹도 쉽고 아쉽다")

### 새 몹【기획】
- `fiber` 광섬유: 정면이 아니라 **창의 아래 또는 위**에서 들어와, 위 또는 아래로 **지그재그**로 이동하며 공격한다.
  - 거의 플레이어 평면(z=120)에서 움직인다. 들어오기 약 1초 전에 지그재그 경로를 예고한다. 마우스로 조준해 쏠 수 있다. 몸에 닿으면 피해(콘텐츠가 XY 거리로 판정, `contactDamage:0`).
  - `e.data = {path:[{x,y}...], warn:남은 예고 초, dir:up|down}` (렌더러가 경로를 그린다)
- `bird` 트위터: 많은 **군집**을 이루고, 특정 타이밍에 플레이어에게 **돌격**한다. 유도탄처럼 따라와 **하나씩 없애는 것 말고는 피할 수 없다**.
  - 대시·이동으로 못 따돌린다. 무적인 동안에는 z=120 에서 기다렸다가 덮친다. 닿으면 피해 1 후 사라진다. 폭탄으로는 없어진다(해석).
  - 체력은 한 번의 사격에 죽을 만큼. 돌격은 한 마리씩 시차를 둬서(보통 0.35~0.5초) 조준을 옮기면 모두 막을 수 있어야 한다. 군집: 쉬움 7, 보통 11, 어려움 14 안팎.
  - `e.data.state = flock|charge` (돌격 중은 눈에 띄게). 돌격 직전에 모두에게 예고한다.
  - 이름은 기획대로 "트위터", 새 모양은 직접 그린다(실제 로고 사용 금지).

### 난이도·보스
- 네트워크 구역은 바이러스 구역보다 **확실히 어렵게**: 보통 분당 피해 11~14, 탄 평균 35~65(최대 160).
- 보스 3종 패턴을 개성 있게 다시: 단순 조준탄·장판 반복을 줄이고 보스만의 규칙을 전면에. 광섬유와 트위터를 보스전에도 활용.
- 엔진: `world.bulletTime > 1` 이면 탄만 배속(Youtube 2배속 등). 반드시 1 로 원복.

### 창 분열【기획 정정】
사용자가 원한 것은 틈을 내는 것이 아니라 **창이 여러 개로 분열되는 것**이다. (앞의 "가운데 띠를 도려낸다" 방식은 폐기)
- 점선대로 잘린 조각들이 서로 멀리 떨어져 나가, 각자 **제목 줄과 테두리를 가진 별개의 창**처럼 보이고 사이로 바탕화면이 넓게 보인다.
- 구현: 게임은 분열 전 크기로 계산·렌더하고, 게임 창을 커다란 stage 로 키운 뒤 조각 위치에만 창 모양(`setShape`)을 남긴다.
- 배치는 `src/core/splitLayout.js` (구현 완료). main.js 가 `world.splitView = {logicalW,logicalH,stageW,stageH,scale,pieces:[{src,dst}]}` 를 매 프레임 설정하고 `windowFx.setSplit(layout|null)` 을 부른다. `dst` 는 stage 좌표(stage 는 창 콘텐츠 중앙에 놓인다).
- 렌더러: `world.splitView` 가 있으면 logical 크기의 화면을 따로 렌더한 뒤 조각별로 `src → dst` 에 그리고 제목 줄·테두리를 입힌다. 조각 밖은 투명 대신 검게(창 효과 off 일 때 보임).
- 창(D): `setSplit(layout)` 이면 게임 창을 stage 크기로 키운다(현재 위치 중심, 작업 영역 안). 벌어지는 0.45초 동안 값이 매 프레임 바뀐다. null 이면 원래 크기·위치로 복원.
- **정정(2026-12-14):** `setShape` 와 틈 가림 창은 쓰지 않는다. 조각 밖은 화면 쪽에서 투명하게 비운다(`src/render/windowClip.js`). 창 모양을 잘라내면 게임 창이 그 자리의 마우스를 못 받아, 잠근 커서가 창 밖으로 나가 뒤의 앱을 누르고 일시정지됐다(DROP TABLE). DROP TABLE 의 지운 영역도 같은 방식이다.
