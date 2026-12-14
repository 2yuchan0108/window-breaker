// HUD: 점수/콤보/그레이즈, 체력, 폭탄, 파워, 오버드라이브, 보스 바. 560×480 ~ 1200×800 대응.
import { TAU, clamp, lerp, project } from '../core/shared.js';
import { rgba, pathPoints, polyPath, fitText, FONT_UI, FONT_MONO } from './util.js';
import { THEMES, themeIndex } from './background.js';
import { padlock } from './spritekit.js';
import { largestPiece } from './split.js';
import { drawGlyph } from './support.js';
import { SUPPORT_KINDS, BUFF_KINDS } from '../content/support.js';

const TOP = 36; // 타이틀 바(28px) 아래

function panel(ctx, x, y, w, h, color = '#6ff4ff', cut = 8) {
  pathPoints(ctx, [x + cut, y, x + w, y, x + w, y + h - cut, x + w - cut, y + h, x, y + h, x, y + cut]);
  ctx.fillStyle = 'rgba(4,8,20,0.62)';
  ctx.fill();
  ctx.strokeStyle = rgba(color, 0.35);
  ctx.lineWidth = 1;
  ctx.stroke();
}

function label(ctx, text, x, y, color = '#8fb4c8', align = 'left') {
  ctx.font = `700 10px ${FONT_UI}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

const ransomOf = (world) => world.overlays?.find((o) => o.kind === 'ransom') ?? null;

const clock = (sec) => {
  const s = Math.max(0, Math.ceil(sec || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function createHud() {
  let shownScore = 0;
  let lastCombo = 0;
  let comboPop = 0;
  let lastHp = null;
  let hpHit = 0;
  let boss = null;
  let bossShown = 1;
  let bossTrail = 1;
  let bossPhase = 0;
  let bossIn = 0;
  let points = null; // 랜섬웨어 포인트 변화 표시
  let gain = 0;
  let gainLife = 0;
  const fade = { bl: 1, br: 1, tl: 1, tr: 1 };

  function reset() {
    shownScore = lastCombo = comboPop = hpHit = bossIn = 0;
    lastHp = null;
    boss = null;
    points = null;
    gain = gainLife = 0;
    for (const k of Object.keys(fade)) fade[k] = 1;
  }

  function update(dt, world) {
    const score = world.score ?? 0;
    shownScore += (score - shownScore) * Math.min(1, dt * 12);
    if (Math.abs(score - shownScore) < 2) shownScore = score;
    const combo = world.combo ?? 0;
    if (combo > lastCombo) comboPop = 1;
    lastCombo = combo;
    comboPop = Math.max(0, comboPop - dt * 5);
    const hp = world.player?.hp ?? 0;
    if (lastHp !== null && hp < lastHp) hpHit = 1;
    lastHp = hp;
    hpHit = Math.max(0, hpHit - dt * 2);

    const b = world.boss;
    if (b) {
      const max = b.phaseMaxHp || b.maxHp || 1;
      const k = clamp((b.phaseHp ?? b.hp ?? max) / max, 0, 1);
      if (b !== boss || (b.phase ?? 0) !== bossPhase) {
        if (b !== boss) bossIn = 0;
        boss = b;
        bossPhase = b.phase ?? 0;
        bossShown = bossTrail = k;
      }
      bossShown = lerp(bossShown, k, Math.min(1, dt * 18));
      bossTrail = Math.max(bossShown, bossTrail - dt * 0.22);
      bossIn = Math.min(1, bossIn + dt * 2.5);
    } else {
      boss = null;
    }

    const ransom = ransomOf(world);
    gainLife = Math.max(0, gainLife - dt);
    if (ransom && points !== null && ransom.points > points) {
      // 0.8초 단위로 묶어 보여 준다
      if (gainLife <= 0) {
        gain = 0;
        gainLife = 0.8;
      }
      gain += ransom.points - points;
    }
    points = ransom ? ransom.points : null;
  }

  // 기체가 HUD 뒤에 있으면 그 패널을 옅게
  function fadeFor(key, dt, px, py, x, y, w, h) {
    const under = px > x - 40 && px < x + w + 40 && py > y - 40 && py < y + h + 40;
    fade[key] = lerp(fade[key], under ? 0.28 : 1, Math.min(1, dt * 10));
    return fade[key];
  }

  function drawScore(ctx, world, compact) {
    const w = compact ? 164 : 208;
    panel(ctx, 12, TOP, w, 46);
    label(ctx, 'SCORE', 22, TOP + 14);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${compact ? 21 : 25}px ${FONT_MONO}`;
    ctx.fillText(String(Math.round(shownScore)).padStart(8, '0'), 22, TOP + 38);
  }

  function drawStageInfo(ctx, world, W, compact) {
    const w = compact ? 124 : 168;
    const x = W - 12 - w;
    const stage = world.stageIndex ?? 0;
    panel(ctx, x, TOP, w, 46);
    label(ctx, `STAGE ${stage + 1}`, W - 22, TOP + 14, '#8fb4c8', 'right');
    ctx.textAlign = 'right';
    ctx.fillStyle = '#e8f6ff';
    const name = world.stageName || THEMES[themeIndex(stage, world.zone)]?.name || '';
    fitText(ctx, name, W - 22, TOP + 28, w - 20, 13, 700);
    ctx.font = `600 11px ${FONT_MONO}`;
    ctx.fillStyle = '#8ff0ff';
    ctx.fillText(`GRAZE ${world.graze ?? 0}`, W - 22, TOP + 41);
  }

  function drawCombo(ctx, world, W, y) {
    const combo = world.combo ?? 0;
    if (combo < 2) return;
    const s = 1 + comboPop * 0.3;
    ctx.save();
    ctx.translate(W - 18, y);
    ctx.scale(s, s);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    const color = combo >= 50 ? '#ff8fd2' : combo >= 20 ? '#ffd45e' : '#9ff4ff';
    ctx.font = `italic 800 26px ${FONT_UI}`;
    ctx.strokeText(`${combo}`, 0, 0);
    ctx.fillStyle = color;
    ctx.fillText(`${combo}`, 0, 0);
    ctx.font = `700 10px ${FONT_UI}`;
    ctx.strokeText('COMBO', 0, 20);
    ctx.fillText('COMBO', 0, 20);
    ctx.restore();
  }

  function drawVitals(ctx, world, H, compact) {
    const p = world.player;
    const maxHp = Math.max(1, p.maxHp ?? p.hp ?? 1);
    const hp = Math.max(0, p.hp ?? 0);
    const bombs = Math.max(0, p.bombs ?? 0);
    const cell = Math.min(compact ? 17 : 21, 160 / maxHp);
    const w = Math.max(compact ? 148 : 176, maxHp * (cell + 3) + 20, Math.min(bombs, 8) * 18 + 62);
    const x = 12;
    const y = H - 70;
    panel(ctx, x, y, w, 58, hp <= 1 ? '#ff4668' : '#6ff4ff');
    label(ctx, 'SHIELD', x + 10, y + 14, hp <= 1 ? '#ff8aa0' : '#8fb4c8');
    const shake = hpHit > 0 ? Math.sin(hpHit * 40) * hpHit * 4 : 0;
    for (let i = 0; i < maxHp; i++) {
      const cx = x + 10 + i * (cell + 3) + shake;
      pathPoints(ctx, [cx + 4, y + 20, cx + cell, y + 20, cx + cell - 4, y + 31, cx, y + 31]);
      ctx.fillStyle = i < hp ? (hp <= 1 ? '#ff4668' : '#52f2d0') : 'rgba(255,255,255,0.1)';
      ctx.fill();
    }
    const locked = (p.bombLock ?? 0) > 0;
    label(ctx, 'BOMB', x + 10, y + 49, locked ? '#ff8aa0' : '#ffb27a');
    ctx.save();
    if (locked) ctx.globalAlpha *= 0.3;
    if (bombs > 8) {
      label(ctx, `×${bombs}`, x + 50, y + 49, '#ffb27a');
    } else {
      for (let i = 0; i < Math.max(bombs, 0); i++) {
        const cx = x + 54 + i * 18;
        polyPath(ctx, 6, 6.5, Math.PI / 6, cx, y + 45);
        ctx.fillStyle = '#ff9142';
        ctx.fill();
        ctx.fillStyle = '#fff1dd';
        ctx.beginPath(); ctx.arc(cx, y + 45, 2.2, 0, TAU); ctx.fill();
      }
    }
    ctx.restore();
    if (locked) padlock(ctx, x + 62, y + 46, 11, '#ff6a88');
    return w;
  }

  function drawPower(ctx, world, W, H, compact, t) {
    const p = world.player;
    const w = compact ? 160 : 208;
    const x = W - 12 - w;
    const y = H - 70;
    const power = clamp(Math.floor(p.power ?? 1), 1, 5);
    const active = (p.overdriveTime ?? 0) > 0;
    panel(ctx, x, y, w, 58, active ? '#ffb02e' : '#6ff4ff');
    label(ctx, 'POWER', x + 10, y + 16);
    const seg = (w - 92) / 5;
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i < power ? '#5dff9b' : 'rgba(255,255,255,0.1)';
      ctx.fillRect(x + 54 + i * seg, y + 8, seg - 3, 9);
    }
    label(ctx, power >= 5 ? 'MAX' : `Lv${power}`, x + w - 8, y + 16, '#bfffd8', 'right');
    label(ctx, active ? 'OVERDRIVE 발동!' : 'OVERDRIVE', x + 10, y + 33, active ? '#ffd45e' : '#8fb4c8');
    const bw = w - 20;
    const k = clamp(p.overdrive ?? 0, 0, 1); // 발동 중에는 남은 시간 비율
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.fillRect(x + 10, y + 39, bw, 9);
    const grad = ctx.createLinearGradient(x + 10, 0, x + 10 + bw, 0);
    grad.addColorStop(0, active ? '#ff7a2f' : '#4b8bff');
    grad.addColorStop(1, active ? '#fff1a8' : '#8ff4ff');
    ctx.fillStyle = grad;
    ctx.fillRect(x + 10, y + 39, bw * k, 9);
    if (active) {
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      const off = (t * 80) % 24;
      for (let sx = off; sx < bw * k - 6; sx += 24) ctx.fillRect(x + 10 + sx, y + 39, 5, 9);
      label(ctx, `${p.overdriveTime.toFixed(1)}s`, x + w - 10, y + 33, '#ffd45e', 'right');
    }
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    for (let i = 1; i < 10; i++) ctx.fillRect(x + 10 + (bw * i) / 10, y + 39, 1, 9);
    return w;
  }

  // area = 가로 방향으로 보스 바를 놓을 구간 (창이 갈라지면 넓은 쪽)
  function drawBoss(ctx, area) {
    if (!boss) return;
    const w = Math.min(600, area.w - 28);
    const x = area.x + (area.w - w) / 2;
    const y = TOP + 52 - (1 - bossIn) * 14;
    ctx.globalAlpha = bossIn;
    panel(ctx, x, y, w, 40, '#ff6a88', 10);
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.font = `900 15px ${FONT_UI}`;
    ctx.fillStyle = '#ffffff';
    const name = boss.name ?? 'BOSS';
    ctx.fillText(name, x + 10, y + 16);
    let used = ctx.measureText(name).width + 18;
    // 페이즈 마름모
    const count = clamp(boss.phaseCount ?? 1, 1, 10);
    const phase = boss.phase ?? 0;
    const timeLeft = boss.timeLeft;
    const hasTime = Number.isFinite(timeLeft) && timeLeft > 0;
    const pipsX = x + w - (hasTime ? 48 : 14);
    for (let i = 0; i < count; i++) {
      const cx = pipsX - (count - 1 - i) * 13;
      polyPath(ctx, 4, 5, 0, cx, y + 11);
      ctx.fillStyle = i < phase ? 'rgba(255,255,255,0.18)' : i === phase ? '#ffd45e' : '#ff6a88';
      ctx.fill();
    }
    if (hasTime) {
      ctx.textAlign = 'right';
      ctx.font = `700 14px ${FONT_MONO}`;
      ctx.fillStyle = timeLeft < 8 ? '#ff6a88' : '#d6e8f5';
      ctx.fillText(String(Math.max(0, Math.ceil(timeLeft))), x + w - 10, y + 16);
    }
    const room = pipsX - count * 13 - (x + used) - 4;
    const sub = boss.phaseName || boss.title || '';
    if (sub && room > 50) {
      ctx.textAlign = 'left';
      ctx.fillStyle = '#ffb9c8';
      fitText(ctx, sub, x + used, y + 16, room, 12, 600);
    }
    const bw = w - 20;
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.fillRect(x + 10, y + 23, bw, 10);
    ctx.fillStyle = '#ffe9b0';
    ctx.fillRect(x + 10, y + 23, bw * bossTrail, 10);
    const grad = ctx.createLinearGradient(x + 10, 0, x + 10 + bw, 0);
    grad.addColorStop(0, '#ff2f6d');
    grad.addColorStop(1, '#ff9a4a');
    ctx.fillStyle = boss.invulnerable ? '#7f93a8' : grad;
    ctx.fillRect(x + 10, y + 23, bw * bossShown, 10);
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fillRect(x + 10, y + 23, bw * bossShown, 3);
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    for (let i = 1; i < 8; i++) ctx.fillRect(x + 10 + (bw * i) / 8, y + 23, 1, 10);
    ctx.globalAlpha = 1;
  }

  // 키 암호화: 남은 시간을 체력 패널 위에
  function drawLocks(ctx, p, H) {
    let y = H - 96;
    for (const [left, text] of [[p.dashLock ?? 0, '대시 잠김'], [p.bombLock ?? 0, '폭탄 잠김']]) {
      if (left <= 0) continue;
      panel(ctx, 12, y, 128, 22, '#ff4668', 6);
      padlock(ctx, 25, y + 13, 10, '#ff6a88');
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.font = `800 11px ${FONT_UI}`;
      ctx.fillStyle = '#ffd0d8';
      ctx.fillText(text, 37, y + 15);
      ctx.textAlign = 'right';
      ctx.font = `700 12px ${FONT_MONO}`;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(`${left.toFixed(1)}s`, 132, y + 15);
      y -= 26;
    }
    return y;
  }

  // 지원 효과: 이름과 남은 시간(보호막은 남은 횟수). 체력 패널 위에 쌓는다.
  function drawBuffs(ctx, world, y, t) {
    for (const kind of BUFF_KINDS) {
      const left = world.buffs?.[kind] ?? 0;
      if (!(left > 0)) continue;
      const { name, color, time } = SUPPORT_KINDS[kind];
      panel(ctx, 12, y, 148, 22, color, 6);
      ctx.save();
      ctx.translate(25, y + 11);
      drawGlyph(ctx, kind, 8, t);
      ctx.restore();
      ctx.textBaseline = 'alphabetic';
      ctx.textAlign = 'left';
      ctx.font = `800 11px ${FONT_UI}`;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(name, 39, y + 14);
      ctx.textAlign = 'right';
      ctx.font = `700 12px ${FONT_MONO}`;
      // 끝나 갈 때는 깜빡인다
      ctx.fillStyle = time && left < 2 && (left * 4) % 1 < 0.5 ? '#ff8aa0' : '#ffffff';
      ctx.fillText(time ? `${left.toFixed(1)}s` : '1회', 152, y + 15);
      ctx.fillStyle = color;
      ctx.fillRect(39, y + 17, 76 * (time ? clamp(left / time, 0, 1) : 1), 2);
      y -= 26;
    }
  }

  // 랜섬웨어: 체력 대신 포인트 게이지와 남은 시간
  function drawRansom(ctx, o, area, t) {
    const w = Math.min(600, area.w - 28);
    const x = area.x + (area.w - w) / 2;
    const y = TOP + 52 - (boss ? (1 - bossIn) * 14 : 0);
    const state = o?.state ?? 'locked';
    const accent = state === 'failed' ? '#ff4d5e' : state === 'paid' ? '#4dffb0' : '#b36bff';
    ctx.globalAlpha = boss ? bossIn : 1;
    panel(ctx, x, y, w, 64, accent, 10);
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    padlock(ctx, x + 18, y + 14, 11, accent, '#12081f', state === 'paid');
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 15px ${FONT_UI}`;
    const name = boss?.name ?? 'RANSOMWARE';
    ctx.fillText(name, x + 30, y + 17);
    const used = ctx.measureText(name).width + 38;
    const sub = boss?.phaseName || boss?.title || '';
    if (sub && w - used - 90 > 50) {
      ctx.fillStyle = '#d9c2ff';
      fitText(ctx, sub, x + used, y + 17, w - used - 90, 12, 600);
    }
    const goal = Math.max(1, o?.goal ?? 1);
    const got = Math.min(goal, Math.max(0, o?.points ?? 0));
    const low = state !== 'paid' && o && o.timeLeft <= 15;
    ctx.textAlign = 'right';
    ctx.font = `800 20px ${FONT_MONO}`;
    ctx.fillStyle = low ? '#ff7a8a' : '#ffffff';
    ctx.fillText(o ? clock(o.timeLeft) : '--:--', x + w - 12, y + 19);

    const bx = x + 10;
    const bw = w - 20;
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.fillRect(bx, y + 25, bw, 16);
    const grad = ctx.createLinearGradient(bx, 0, bx + bw, 0);
    grad.addColorStop(0, '#7a3cff');
    grad.addColorStop(1, state === 'paid' ? '#4dffb0' : '#ffd45e');
    ctx.fillStyle = grad;
    ctx.fillRect(bx, y + 25, bw * (got / goal), 16);
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    for (let i = 1; i < 10; i++) ctx.fillRect(bx + (bw * i) / 10, y + 25, 1, 16);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 12px ${FONT_MONO}`;
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    const score = o ? `해제 포인트 ${Math.floor(got)} / ${goal}` : '해제 포인트 대기 중';
    ctx.strokeText(score, x + w / 2, y + 33.5);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(score, x + w / 2, y + 33.5);
    if (gainLife > 0) {
      ctx.globalAlpha *= Math.min(1, gainLife * 2.5);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#ffe9a0';
      ctx.strokeText(`+${Math.round(gain)}`, bx + bw - 6, y + 33.5);
      ctx.fillText(`+${Math.round(gain)}`, bx + bw - 6, y + 33.5);
      ctx.globalAlpha = boss ? bossIn : 1;
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = state === 'locked' ? '#cdb8f5' : accent;
    const status = state === 'failed' ? '시간 초과! 체력 -3 · 타이머를 다시 시작한다'
      : state === 'paid' ? '잠금 해제 성공!' : '시간 안에 모아라: 본체 사격 + 암호화 파일 파괴(많이)';
    fitText(ctx, status, x + w / 2, y + 54, w - 24, 11, 700);
    // 남은 시간 띠
    const k = o?.timeMax > 0 ? clamp(o.timeLeft / o.timeMax, 0, 1) : 0;
    ctx.fillStyle = low ? rgba('#ff4d5e', 0.8 + Math.sin(t * 4) * 0.15) : rgba(accent, 0.8);
    ctx.fillRect(bx, y + 59, bw * k, 3);
    ctx.globalAlpha = 1;
  }

  // DROP TABLE 이 지운 HUD: 빈 점선 칸만 남는다
  function nulled(ctx, x, y, w, h) {
    ctx.save();
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = 'rgba(180,170,230,0.4)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    label(ctx, 'NULL', x + w / 2, y + h / 2 + 4, 'rgba(180,170,230,0.6)', 'center');
    ctx.restore();
  }

  function draw(ctx, world, view, W, H, dt, t, area = largestPiece(world.split, W, H)) {
    const p = world.player;
    if (!p) return;
    const compact = W < 720;
    const q = project(p.x, p.y, 0, view);

    ctx.globalAlpha = fadeFor('tl', dt, q.x, q.y, 12, TOP, compact ? 164 : 208, 46);
    const gone = world.hudHidden ?? {};
    if (gone.score) nulled(ctx, 12, TOP, compact ? 164 : 208, 46);
    else drawScore(ctx, world, compact);
    ctx.globalAlpha = fadeFor('tr', dt, q.x, q.y, W - 180, TOP, 168, 46);
    drawStageInfo(ctx, world, W, compact);
    ctx.globalAlpha = 1;
    const ransom = ransomOf(world);
    const gauge = boss?.gauge === true || (!boss && !!ransom && !!world.overlaysInCanvas);
    if (!gone.score) drawCombo(ctx, world, W, gauge ? TOP + 140 : boss ? TOP + 118 : TOP + 70);
    // 위쪽 띠가 지워졌으면 보스 바도 그만큼 내린다
    ctx.save();
    ctx.translate(0, Math.max(0, (area.y ?? 0) - TOP - 44));
    if (gauge) drawRansom(ctx, ransom, area, t);
    else drawBoss(ctx, area);
    ctx.restore();

    ctx.globalAlpha = fadeFor('bl', dt, q.x, q.y, 12, H - 70, 180, 58);
    const lw = gone.vitals ? 176 : drawVitals(ctx, world, H, compact);
    if (gone.vitals) nulled(ctx, 12, H - 70, lw, 58);
    ctx.globalAlpha = fadeFor('br', dt, q.x, q.y, W - (compact ? 172 : 220), H - 70, compact ? 160 : 208, 58);
    const rw = gone.power ? (compact ? 160 : 208) : drawPower(ctx, world, W, H, compact, t);
    if (gone.power) nulled(ctx, W - 12 - rw, H - 70, rw, 58);
    ctx.globalAlpha = 1;
    drawBuffs(ctx, world, drawLocks(ctx, p, H), t);

    // 포탈이 다가올 때의 안내
    const gates = world.portals ?? [];
    if (!boss && gates.some((o) => !o.locked && !o.cleared && !(o.cracked > 0) && !(o.absorbed > 0))) {
      const roomy = W - lw - rw > 330;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,0.8)';
      ctx.font = `700 12px ${FONT_UI}`;
      const hint = '열린 포탈의 점선 원 안에 서서 맞이하세요';
      const hx = roomy ? (lw + 12 + W - rw - 12) / 2 : W / 2;
      const hy = roomy ? H - 16 : H - 80;
      ctx.strokeText(hint, hx, hy);
      ctx.fillStyle = '#b8ffd6';
      ctx.fillText(hint, hx, hy);
      // 두 곳만 깨면 된다: 남긴 구역은 최종 보스의 힘이 된다
      const left = Math.max(1, 2 - gates.filter((o) => o.cleared).length);
      const note = `앞으로 ${left}곳 · 남긴 구역은 최종 보스가 흡수한다`;
      ctx.font = `600 11px ${FONT_UI}`;
      ctx.strokeText(note, hx, hy - 16);
      ctx.fillStyle = '#ffd0a0';
      ctx.fillText(note, hx, hy - 16);
      return;
    }

    // 공간이 남으면 가운데에 조작 힌트 (시작 직후만)
    if ((world.t ?? 99) < 8 && W - lw - rw > 330) {
      ctx.globalAlpha = clamp(8 - (world.t ?? 8), 0, 1) * 0.75;
      label(ctx, 'Space 대시 · E 폭탄 · Shift 정밀 · Esc 정지', (lw + 12 + W - rw - 12) / 2, H - 16, '#cfe6f5', 'center');
      ctx.globalAlpha = 1;
    }
  }

  return { reset, update, draw };
}
