// 보스 공통 틀: 등장 → 페이즈(스펠) 반복 → 격파 연출.
import { VIEW, clamp, lerp } from '../core/shared.js';
import { createScript } from './script.js';
import { clearOverlays } from './overlays.js';
import { restoreEffects } from './effects.js';

const INTRO = 3.0;
const BREAK = 2.2;
const DYING = 2.6;
const HOME_Z = 700;
// 화력이 아무리 높아도 페이즈의 공격을 보여 줄 수 있게, 초당 피해에 상한을 둔다.
// 상한 = 최대 체력 / PHASE_MIN. 넘는 피해는 OVERFLOW 만큼만 들어간다. 화력이 낮으면 영향이 없다.
export const PHASE_MIN = 25;
const OVERFLOW = 0.05;
const BURST = 1.5; // 잠깐 쉬었다 쏘면 이 시간(초)치까지는 한 번에 들어간다

export const windowCmd = (w, action, extra = {}) => w.emit('window', { action, ...extra });

export function calmWindow(w, duration = 0.8) {
  windowCmd(w, 'closeAllSatellites');
  windowCmd(w, 'reset', { duration });
}

// 남은 탄·장판·부하·방해 창을 치우고 감속·되감기·분할을 원복한다. data.keep 인 부속(보스 몸통)은 남긴다.
export function sweep(w, toScore) {
  w.clearBullets({ toScore });
  for (const h of w.hazards) h.dead = true;
  for (const o of w.enemies) if (!o.isBoss && !o.data?.keep) o.dead = true;
  clearOverlays(w, ['idiot', 'bomb', 'ad']);
  restoreEffects(w);
}

function startPhase(e, w, spec, index) {
  const d = e.data;
  const phase = spec.phases[index];
  const hp = Math.round(phase.hp * w.diff.enemyHp);
  Object.assign(d, { state: 'fight', pt: 0, override: null });
  e.phase = index;
  e.phaseName = phase.name;
  e.hp = e.maxHp = e.phaseHp = e.phaseMaxHp = hp;
  e.timeLeft = phase.time;
  e.invulnerable = false;
  d.lastHp = hp;
  d.minPhase = phase.minPhase ?? spec.minPhase ?? PHASE_MIN; // 페이즈마다 따로 줄 수 있다(공격 가짓수가 많은 페이즈는 더 오래)
  d.gap = spec.gap;
  d.budget = (hp / d.minPhase) * BURST;
  w.emit('banner', { title: phase.name, subtitle: phase.hint ?? '', duration: 2.2, style: 'spell' });
  w.emit('sfx', { name: 'bossPhase' });
  phase.enter?.(w, e);
  d.scripts = phase.scripts.map((gen) => createScript(gen(w, e)));
}

// broken: 체력을 다 깎았는지(아니면 시간 초과)
function endPhase(e, w, spec, broken) {
  const d = e.data;
  const last = e.phase >= spec.phases.length - 1;
  d.scripts = [];
  d.override = null;
  d.state = last ? 'dying' : 'break';
  d.pt = 0;
  d.boom = 0;
  e.invulnerable = true;
  e.phaseHp = 0;
  e.hp = 1;
  e.timeLeft = 0;
  sweep(w, broken);
  calmWindow(w);
  w.emit('flash', { color: spec.color, duration: 0.25 });
  w.emit('shake', { power: 12, duration: 0.5 });
  w.emit('hitstop', { duration: 0.12 });
  w.emit('fx', { kind: 'explosion', x: e.x, y: e.y, z: e.z, color: spec.color, size: e.r });
  w.emit('sfx', { name: 'bigExplode' });
  if (broken && !last) {
    w.spawnItem('power', e.x - 60, e.y, e.z);
    for (let i = 0; i < 4; i++) w.spawnItem('score', e.x - 45 + i * 30, e.y + 40, e.z);
    if (e.phase % 2 === 1) w.spawnItem('bomb', e.x + 60, e.y, e.z);
  }
}

// 격파 직전의 연쇄 폭발. 매 프레임 호출한다.
export function dyingFx(e, w, dt, color) {
  const d = e.data;
  e.x += Math.sin(d.t * 60) * 120 * dt;
  d.boom -= dt;
  if (d.boom > 0) return;
  d.boom = 0.18;
  w.emit('fx', {
    kind: 'explosion', size: w.rng.range(30, 70), color,
    x: e.x + w.rng.range(-e.r, e.r), y: e.y + w.rng.range(-e.r, e.r), z: e.z
  });
  w.emit('sfx', { name: 'explode' });
}

export function drift(e, dt, w) {
  const d = e.data;
  const { halfW, halfH } = w.bounds;
  const to = d.override ?? {
    x: Math.sin(d.t * 0.55) * Math.min(halfW * 0.4, 190),
    y: -halfH * 0.1 + Math.sin(d.t * 0.9) * halfH * 0.15,
    z: HOME_Z
  };
  const k = Math.min(1, dt * (d.override ? 6 : 1.8));
  e.x += (clamp(to.x, -halfW, halfW) - e.x) * k;
  e.y += (clamp(to.y, -halfH, halfH) - e.y) * k;
  e.z += (to.z - e.z) * k;
}

export function createBoss(spec) {
  return {
    hp: 1000, r: spec.r, score: spec.score, sprite: spec.sprite, color: spec.color, isBoss: true,
    dropTable: [
      { kind: 'score', count: 10 }, { kind: 'power', count: 2 }, { kind: 'bomb' }, { kind: 'life', count: 2 }
    ],
    init(e, w) {
      Object.assign(e, {
        name: spec.name, title: spec.title, phase: 0, phaseCount: spec.phases.length,
        phaseName: '', phaseHp: 1, phaseMaxHp: 1, timeLeft: 0, invulnerable: true
      });
      e.data = { state: 'intro', t: 0, pt: 0, scripts: [], override: null, boom: 0 };
      e.x = 0; e.y = -w.bounds.halfH * 0.3; e.z = VIEW.Z_FAR;
      w.emit('sfx', { name: 'bossIntro' });
      w.emit('banner', { title: spec.name, subtitle: spec.title, duration: INTRO, style: 'warning' });
      w.emit('shake', { power: 8, duration: 1.2 });
      windowCmd(w, 'shake', { power: 10, duration: 1.0 });
    },
    update(e, dt, w) {
      // 게임이 끝난 뒤에는 공격도 창 명령도 하지 않는다.
      if (w.state !== 'playing') return;
      const d = e.data;
      d.t += dt;
      d.pt += dt;
      if (d.state === 'intro') {
        const u = Math.min(1, d.pt / INTRO);
        e.z = lerp(VIEW.Z_FAR, HOME_Z, 1 - (1 - u) * (1 - u));
        if (u >= 1) startPhase(e, w, spec, 0);
      } else if (d.state === 'fight') {
        drift(e, dt, w);
        e.timeLeft = Math.max(0, e.timeLeft - dt);
        const rate = e.phaseMaxHp / d.minPhase;
        d.budget = Math.min(rate * BURST, d.budget + rate * dt);
        e.phaseHp = Math.max(0, e.hp);
        if (e.hp <= 0) endPhase(e, w, spec, true);
        else if (e.timeLeft <= 0) endPhase(e, w, spec, false);
        else for (const s of d.scripts) {
          s.update(dt);
          if (d.state !== 'fight') break;
        }
      } else if (d.state === 'break') {
        drift(e, dt, w);
        if (d.pt >= BREAK) startPhase(e, w, spec, e.phase + 1);
      } else {
        dyingFx(e, w, dt, spec.color);
        if (d.pt >= DYING) w.killEnemy(e);
      }
    },
    onDamage(e, amount, w) {
      const d = e.data;
      if (d.state !== 'fight') { e.hp = Math.max(1, e.hp); return; }
      // 방어막 등이 먼저 되돌려 준 뒤의 실제 감소량을 기준으로 한다
      const taken = d.lastHp - e.hp;
      d.raw = (d.raw ?? 0) + Math.max(0, taken); // 상한 적용 전의 누적 타격량 (취소 판정용)
      if (taken > d.budget) {
        e.hp += (taken - d.budget) * (1 - OVERFLOW);
        d.budget = 0;
      } else if (taken > 0) {
        d.budget -= taken;
      }
      d.lastHp = e.hp;
      e.phaseHp = Math.max(0, e.hp);
      if (e.hp <= 0) endPhase(e, w, spec, true);
    },
    // 폭발 연출(fx/shake/hitstop)과 탄 소거, 드랍은 엔진 killEnemy 가 처리한다.
    onDeath(e, w) {
      e.data.scripts = [];
      sweep(w, true);
      calmWindow(w, 1.2);
      w.emit('music', { track: 'none' });
    }
  };
}
