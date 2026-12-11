# 스테이지 4 「터미널」 — 확정 설계

【기획】= 사용자 기획(바꾸지 말 것), 나머지는 채운 부분. 기본 계약은 [CONTRACT.md](CONTRACT.md).

## 흐름
1. ROOT 격파 → 스테이지 4 (stageIndex 3). 【기획】초반에 몹이 조금씩 나온다. 다른 맵으로 이동하는 느낌.
2. 【기획】포탈 4개가 다가오고, 들어간 포탈의 구역으로 이동한다.
3. 【기획】구역 1 「바이러스」만 열려 있고 나머지 3개는 **잠금**("접근 거부").
4. 【기획】한 구역에는 **보스 3개**. 구역 1: 랜섬웨어 → 웜 퀸 → 제로데이 (사이사이에 웨이브).
5. 【기획】구역을 깨면 **터미널로 복귀**. 포탈에 "완료" 표시. 남은 포탈이 모두 잠겨 있으므로 잠깐 보여 준 뒤 `world.win()`.
6. 타이틀에 스테이지 선택(1~4) 추가. 1 이 아닌 곳에서 시작하면 최고 점수를 남기지 않는다(main.js 처리 완료).

## 구역 1 「바이러스」
배경: 【기획】오류 난 큐브들이 떠다닌다.

### 【기획】You are an idiot (창)
- 실제 창이며 화면을 가린다. X 버튼을 **3번** 누르면 폭발한다.
- 게임 창 위를 느리게 튕겨 다니고, X 를 누를 때마다 다른 곳으로 달아난다. 동시에 최대 3개.
- 웃는 얼굴은 직접 그린다. 원본 노래·빠른 깜빡임 금지.

### 【기획】논리 폭탄 (창)
- 화면 아무 곳(게임 창 바깥 바탕화면 포함)에 몹 그림 + "Danger" 창이 생긴다.
- 그 몹을 없애면 창이 폭탄 표시로 바뀌어 게임 창으로 돌진해 피해를 준다. 일정 시간 뒤 자동으로 사라진다.
- 10초 유지, 돌진 전 1초 예고, 피해 1, 대시 무적으로 피할 수 있다.
- 대상은 지금 나오는 몹 종류(virus, worm, trojan) 중 하나.

### 몹
- `virus` 바이러스체: 조준탄 기본 몹
- `worm` 웜: 마디가 줄지어 움직임
- `trojan` 트로이 목마: 아이템처럼 위장했다가 가까워지면 탄을 터뜨림

## 보스
### 1. 랜섬웨어 `ransomware` 【기획】
- 약 **90초**가 표시된 창이 생기고, 시간 안에 일정 포인트를 모아야 한다. 포인트는 내 점수가 아니라 **랜섬웨어 창**에 쌓인다.
- 체력 바 대신 포인트 게이지가 승리 조건. 본체를 맞히면 조금, `cryptfile`(암호화 파일) 몹을 부수면 많이.
- 【기획】시간 초과 시 **체력 -3** (`damagePlayer(3, 'ransom', {force:true})`) 후, 살아 있으면 타이머를 다시 시작(모은 포인트는 절반 유지).
- 공격: 자물쇠 장판, 파일 조각 탄 벽, 유도탄, 「키 암호화」(`player.dashLock` 또는 `player.bombLock` 을 몇 초).
- 목표치는 평범한 플레이어가 55~70초에 채우도록.

### 2. 웜 퀸 `wormqueen`
- 긴 몸통의 거대 웜. 자기 복제: 바탕화면에 복제 창(기존 `satellite` 창 명령)이 늘어나고, 연동된 게임 속 알을 부수면 닫힌다. 몸통 돌진, 마디가 뿌리는 탄.

### 3. 제로데이 `zeroday`
- 구역의 최종 보스. 글리치: 모습을 감췄다 나타나고, 가짜 분신을 만든다. 창이 순간이동(`move` duration 아주 짧게), 압축. 마지막 페이즈에 idiot 창과 논리 폭탄을 함께 소환.

탄 수는 기존 밸런스를 따른다(보통 평균 30~60, 최대 150 이하, tests/content.test.mjs 의 상한).

## 모듈 약속

### world 추가 필드 (엔진 구현 완료 — src/core 수정 금지)
- `overlays[]` 창형 객체, `portals[]`, `click`({x,y} 이번 프레임 클릭, 게임 창 중심 기준 논리 px 또는 null)
- `player.dashLock`, `player.bombLock` (남은 초, 콘텐츠가 설정, 엔진이 감소)
- `damagePlayer(amount, source, {force:true})` 는 피격 무적 무시
- `overlaysInCanvas` (main.js 설정): true 면 렌더러가 overlays 를 캔버스에 그린다
- `startStage`(0~3), `startBoss`(테스트용: 스테이지 4 에서 바로 구역 1의 N번째 보스 0~2 로; undefined 면 정상 진행)
- `src/core/shared.js` 의 `closeButton(o)` = X 버튼 중심과 반경

### overlays 객체 (콘텐츠가 생성·갱신·클릭 판정, 창/렌더는 보여 주기만)
공통 `{id(문자열), kind, x, y(게임 창 중심 기준), w, h, state, t}` — 제거는 배열에서 빼기. 콘텐츠는 clearBullets·보스 처치·구역 이동·게임 종료 때 정리한다.
- `idiot`: `w:220,h:170, hitsLeft:3, state:'open'|'exploding'`. 클릭이 `closeButton(o)` 안이면 hitsLeft 감소.
- `bomb`: `w:200,h:210, targetType, state:'warn'(Danger)|'armed'(폭탄, 1초 예고)|'charge', timeLeft, timeMax`. x,y 는 게임 창 바깥일 수 있고, charge 때 0,0 으로 이동.
- `ransom`: `w:320,h:190, timeLeft, timeMax, points, goal, state:'locked'|'failed'|'paid'`. 위치는 게임 창 바깥 위쪽(창 효과 off 면 렌더러가 HUD 로).

### portals (콘텐츠 관리, 렌더러가 그림)
`{id, x, y, z, r, label, color, locked, cleared}` — z 가 0 에 닿을 때 플레이어가 r 안이면 입장. 잠긴 포탈은 "접근 거부"(튕김, 피해 없음). 아무 데도 못 들어갔으면 다시 다가온다.

### 배경/HUD
- `world.zone` = 'terminal' | 'virus' | undefined (콘텐츠 설정; 렌더러가 배경 선택), `world.stageName` (HUD 표시용 문자열)
- 보스 `e.gauge === true` 면 HUD 는 체력 바 대신 `ransom` overlay 의 포인트/시간을 보여 준다.

### 새 sprite / sfx / music
- sprite: `virus, worm, trojan, cryptfile, egg, boss_ransomware, boss_worm, boss_zeroday`
- sfx: `portal, locked, click, glitch` / music: `terminal, virus` (보스는 기존 boss, finalBoss)

### 창 (src/window, electron)
- `windowFx.syncOverlays(list, cursor)` — main.js 가 매 프레임 호출(빈 배열 = 모두 닫기). cursor = 게임 창 중심 기준 조준점 또는 null.
- overlay 창은 포커스를 받지 않고 **클릭이 통과**해야 한다(마우스 잠금 중 클릭은 게임이 판정). idiot 창이 조준점을 가리면 창 위에 조준점을 그린다.
- 창 효과 off 면 list 가 비어 오고 렌더러가 대신 그린다.
- 문구는 게임 속 연출임이 분명해야 한다(실제 OS 오류창, 결제 정보, 보안 경고를 흉내 내지 말 것).

## 담당
| 담당 | 파일 |
|---|---|
| B 콘텐츠 | `src/content/**`, `tests/content.test.mjs` |
| C 그래픽/UI | `src/render/**`, `src/ui/**`, `styles.css` |
| D 창/사운드 | `electron/**`, `src/window/**`, `src/audio/**`, `satellite.html` |
| 리드 | `src/core/**`, `src/main.js`, 문서, 통합·검증 |

Git 규칙은 CONTRACT.md 와 동일(자기 파일만, 경로 지정 커밋).
