# WINDOW BREAKER

Electron + Canvas 2D 유사 3D 탄막 슈팅. 사용자와는 한국어로 대화한다.

## 먼저 읽을 것
- **`docs/HANDOFF.md` 지금 상태와 다음 할 일(가장 먼저)**
- `README.md` 게임 설명 · `Plan.md` 계획 · `docs/CONTRACT.md` 모듈 계약
- 구역 설계: `docs/STAGE4.md`, `NETWORK.md`, `HARDWARE.md`, `DATABASE.md`, 스테이지 6 `docs/STAGE6.md`
- `docs/REVIEW.md` 평가와 남은 작업 · `docs/TERMINAL.md` 터미널과 최종 보스(완료)

## 작업 규칙
- 작업마다 브랜치를 만들고 커밋한 뒤 `main` 에 `--no-ff` 로 합친다. 브랜치는 지우지 않는다.
- 합치기 전에 `npm test` 가 모두 통과해야 한다(몇 분 걸린다). 테스트는 `npm install` 없이 Node 만으로 돈다(Electron 은 받을 필요 없다).
- `src/core`, `src/content` 는 DOM 없이 Node 에서 돌아야 한다.
- 화면에 보이는 문구는 한국어. 외부 에셋 없이 코드로 그리고 소리를 합성한다.

## 사용자 취향 (지금까지의 피드백)
- 탄을 늘려 어렵게 하지 말고 영리하고 역동적인 공격으로.
- 보스는 모습에서 나온 공격을 하고 실제로 움직여야 한다. 공격을 다 보여줄 만큼 버텨야 한다.
- 디자인을 고치면 애니메이션(시간에 따른 움직임)까지 확인한다.

## 클라우드 세션에서 할 수 없는 것
Windows 실제 창(분열, 팝업, 투명, 마우스 잠금)은 여기서 확인할 수 없다. 창 관련 코드를 바꾸면
"PC 에서 확인 필요"라고 분명히 보고한다. 지난 버그(흰 화면, 팝업 누락)는 화면을 직접 봐야 드러났다.
