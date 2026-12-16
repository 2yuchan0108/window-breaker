# 인계 문서 (2026-12-16, VS Code 세션 → 다른 세션)

이 문서는 이전 대화에서만 알 수 있던 맥락을 적은 것이다. 규칙은 [CLAUDE.md](../CLAUDE.md).

## 지금 상태
- `main` 이 최신이고 정상 동작한다(`npm test` 통과).
- 완성: 스테이지 1~3, 스테이지 5, 스테이지 6(`feature/stage6`, 미병합), 스테이지 4 터미널의 4개 구역(바이러스, 네트워크, 하드웨어, 데이터베이스), 각 구역 보스 3종, 중간 저장, 창 기믹(분열, 16칸 삭제, 팝업 등).
- 마지막 작업: 보스 15종의 고유 공격과 움직임 개편, 쉬워진 난이도 복구, 공격 모양과 애니메이션 다시 그리기.

## 터미널 개편 (2026-12-14 완료)
구역 2개를 깨면 남은 구역의 잡몹 웨이브 뒤에 최종 보스 KERNEL(남은 두 구역의 능력 흡수, 4페이즈)이 나온다.
설계와 약속은 [TERMINAL.md](TERMINAL.md), 6조합 테스트는 `tests/terminal.test.mjs`.

## 스테이지 5 「디스플레이」 (`feature/stage5`, 미병합)
KERNEL 격파 뒤 `win()` 대신 스테이지 5(`src/content/stage5.js`)로 이어진다. 엔딩은 GLASS 뒤.
- 몹 4종 `src/content/display.js`(데드 픽셀·커서·주사선·번인+잔상), 보스 `bosses/mosaic.js` `vsync.js` `glass.js`, 공용 `bosses/displayKit.js`.
- 새 효과: `w.pixel`(해상도 저하, 렌더만. `effects.js` 가 따라가고 `restoreEffects` 가 1 로), 보스 `data.mirror`/`data.cracks`(그림 `render/displayfx.js`), 장판 스타일 `scan`/`crack`, 탄 `pixel`.
- 저장: `{stage: 4, bossIndex: 0..2}` = 그 구간의 웨이브 앞. 테스트 훅: `world.startBoss`(startStage 4 일 때만), `world.lastStage = 3` 이면 KERNEL 에서 끝낸다(스테이지 4 테스트용).
- 테스트 `tests/stage5.test.mjs`. 기존 테스트는 "KERNEL 뒤 clear" 가정만 `lastStage = 3` 으로 고쳤다.
- 확인 못 한 것: 실제 창(분열·크기 계단·흔들림), 소리(`display`, `glassBoss` 곡), 사람이 하는 난이도.

## 스테이지 6 「아케이드」 (`feature/stage6`, 미병합)
GLASS 뒤 `win()` 대신 스테이지 6(`src/content/stage6.js`)으로 이어진다. 엔딩은 JACKPOT 뒤. 설계는 [STAGE6.md](STAGE6.md).
- 몹 5종 `src/content/arcade.js`(토큰·조이스틱·핀볼·슬롯·티켓), 보스 `bosses/crane.js` `beat.js` `jackpot.js`, 공용 `bosses/arcadeKit.js`(뼈, 중력).
- **JACKPOT 은 체력 1이지만 모든 샷을 피한다**(`e.phantom`, `onMiss`). 6라운드(공격 순서가 끝나야 넘어감)를 버티면 지쳐서 7초 동안 몸을 내주고, 그때 한 발이면 끝난다. 3라운드 끝의 지친 척은 낚시.
  원작이 있는 캐릭터(다른 게임의 해골)가 아니라 규칙만 가져온 원작 캐릭터(금화 도깨비)다.
- 엔진 변경: `damageEnemy` 의 `onMiss`, `e.phantom`, `world.damageSource`, 장판 `condition`(`world.js`), 탄 kind `coin`/`bone`, 장판 style `bone`/`ticket`/`note`/`field`.
- 새 효과: 중력(`data.pull` → 바람, `data.gravity` → HUD/가장자리 화살표 `render/arcadefx.js`). 창 명령은 기존 `move`/`resize`/`shake`/`reset` 만 쓴다.
- 저장 `{stage: 5, bossIndex: 0..2}`. 테스트 훅: `world.startBoss`(`startStage` 5), `world.lastStage`(3 = KERNEL, 4 = GLASS, 기본 5 = JACKPOT). 기존 테스트의 "GLASS 에서 끝난다" 가정만 `lastStage = 4` 로 고쳤다.
- 테스트 `tests/stage6.test.mjs`. 측정 방법과 수치는 `docs/REVIEW.md` "스테이지 6 점검".
- **확인 못 한 것**: 실제 창(중력으로 가장자리에 붙고 찌그러지는 모습, CRANE 의 창 집어 올리기), 소리(`arcade`, `arcadeBoss`, `jackpotBoss`, `miss`, `coin`, `gravity`), 사람이 하는 난이도(특히 JACKPOT 의 6라운드와 몸을 내주는 7초가 읽히는지).

## 지원 아이콘 (`feature/support-objects`)
전투 중에 떠다니는 아이콘(보호막·백신·감속·도우미·복원)을 쏘면 효과를 얻는다. 수치는 `src/content/support.js` 의 `SUPPORT`,
그림은 `src/render/support.js`, 테스트는 `tests/support.test.mjs`. 적 목록과 분리된 `world.supports` 를 쓰고,
조준한 아이콘만 닳고(`world.aim.target`) 샷은 뚫고 지나간다
(흘린 탄에 터지거나 화력을 뺏으면 탄 수 상한·착탄 마커·랜섬웨어 시간 같은 균형 테스트가 흔들린다). 감속은 `world.bulletSlow` 로
보스의 `bulletTime` 과 곱해진다.

## 다음 할 일
- 지원 아이콘의 빈도·세기를 사용자가 직접 플레이하고 조정하기.
- 사용자가 직접 플레이한 피드백 받기(최종 보스 난이도·길이, 잔여 웨이브가 늘어지는지).
- 새 기믹의 그림 설명 카드(`docs/REVIEW.md`).

## 사용자와 일하는 법
- 새 구역·큰 기능은 `docs/` 에 설계안을 쓰고 질문 2~3개(추천 포함)를 한 뒤 만든다. 사용자는 보통 "추천대로"나 번호로 답한다.
- 큰 작업은 에이전트를 나눠 맡기고, 작은 수정은 직접 하되 **그렇게 한다고 먼저 말한다.**
- 사용량 한도를 신경 쓴다. 중간에 멈춰도 게임이 돌아가게 단위마다 커밋한다.
- 설명은 쉬운 말로, 표를 곁들여 짧게.

## 이 프로젝트에서 실제로 겪은 함정
- **"한 번 됐다"로 확인을 끝내지 말 것.** 쿼리 팝업 누락은 보스전만 검사해서 두 번 놓쳤다(원인: `updateOverlays` 가 모르는 종류를 광고창으로 취급).
- **창 문제는 화면을 직접 봐야 한다.** 창 조각 사이가 Windows 11 에서 흰색으로 칠해진 것은 창 속성 조회로는 안 보였다(해결: 투명 창).
- **난이도는 "탄 수"로 재지 말 것.** 위협(분당 피해)과 "예고를 보고 피하는 플레이어" 기준을 함께 본다. 사람은 아무도 처음부터 끝까지 재보지 않았다.
- **수정 전 코드와 비교**하면 "쉬워졌다"류를 잘 잡는다(`git worktree` 로 이전 커밋을 꺼내 같은 봇으로 측정).
- 화력이 높으면 보스가 공격을 못 보여주고 죽는다 → 초당 피해 상한(`src/content/boss.js` 의 `PHASE_MIN`).
- `npm test | grep` 뒤에 커밋을 `&&` 로 잇지 말 것(실패해도 커밋된다). `# fail 0` 을 확인하고 커밋한다.

## 알려진 남은 점
- ROOT, COMPRESSOR 는 화력이 낮으면 제한시간을 넘긴다. CPU, POWER 의 벽 공격은 순간 탄이 140발가량.
- DROP TABLE, DEADLOCK, 랜섬웨어는 개편 전보다 수치가 약간 낮다.
- 데이터베이스 구역이 가장 길다(약 11분).
- 새 기믹이 처음 나올 때의 그림 설명 카드가 없다(`docs/REVIEW.md`).
- 소리는 아무도 귀로 검증하지 않았다. 게임패드는 클릭이 없어 idiot 창을 닫을 수 없다.
