// 창형 객체 'ad'(스팸 광고)와 'video'(영상 패러디)의 캔버스 버전.
// 문구와 배치는 보조 창(src/window/overlay.js)과 맞춘다. 전부 게임 속 농담이며 클릭할 것이 없다.
import { TAU, clamp } from '../core/shared.js';
import { fitText, FONT_MONO, FONT_UI } from './util.js';

// [큰 글, 작은 글, 가짜 버튼, 색, 그림]
const ADS = [
  ['회피 3일 완성!', '당신도 안 맞을 수 있습니다 (아마도)', '수강하는 척', '#4de1ff', 'M-26 8L2-22L-2-4L24-8L-6 24L0 6Z'],
  ['근처의 웜이 기다려요', '꿈틀꿈틀… 지금 당신의 회선 위에', '못 본 척하기', '#ff6bb5', 'M0 24C-34 2-22-28 0-10C22-28 34 2 0 24Z'],
  ['1,000,000번째 탄 당첨!', '경품: 유도탄 1발 (반품 불가)', '안 받을래요', '#ffe14d', 'M0-27L8-8L28-7L12 6L18 26L0 14L-18 26L-12 6L-28-7L-8-8Z'],
  ['탄막 청소기 E-1000', 'E 키 한 번에 화면이 반짝!', '광고를 믿어 보기', '#4dffb0', 'M-9 0A9 9 0 1 0 9 0A9 9 0 1 0-9 0ZM-24 0A24 24 0 1 0 24 0A24 24 0 1 0-24 0ZM-18 0A18 18 0 1 1 18 0A18 18 0 1 1-18 0Z'],
  ['대시 근육 키우기', '하루 5분, Space 만 누르세요', '운동은 내일부터', '#ff9a3d', 'M-28-16h11v32h-11zM17-16h11v32H17zM-17-5h34v10h-34z'],
  ['신작: 창 부수기 2', '출시일: 이 광고가 닫히는 날', '기대하는 척', '#b36bff', 'M-26-22H26V20H-26ZM-21-11V15H21V-11ZM-4-11L4 2L-6 8L2 15L-2 15L-11 7L-1 1L-8-11Z']
];

const paths = [];

// frame(ctx, o, 색, 제목) 은 windows.js 의 창 틀
export function drawAd(ctx, o, frame) {
  const i = ((o.variant ?? 0) % ADS.length + ADS.length) % ADS.length || 0;
  const [headline, sub, button, color, art] = ADS[i] ?? ADS[0];
  const { w } = o;
  frame(ctx, o, color, 'SPAM 광고');
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(232,246,255,0.6)';
  ctx.font = `600 9px ${FONT_UI}`;
  ctx.fillText('게임 속 가짜 광고', w - 6, 44);
  ctx.save();
  ctx.translate(w / 2, 63);
  ctx.scale(0.62, 0.62);
  paths[i] ??= new Path2D(art);
  ctx.fillStyle = color;
  ctx.fill(paths[i], 'evenodd');
  ctx.restore();
  ctx.textAlign = 'center';
  ctx.fillStyle = color;
  fitText(ctx, headline, w / 2, 93, w - 14, 17, 800, FONT_MONO);
  ctx.fillStyle = '#e8f6ff';
  fitText(ctx, sub, w / 2, 111, w - 12, 11, 500);
  ctx.font = `700 11px ${FONT_UI}`;
  const bw = Math.min(w - 24, ctx.measureText(button).width + 26);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.strokeRect((w - bw) / 2, 124, bw, 18);
  ctx.fillStyle = color;
  ctx.fillText(button, w / 2, 133.5);
}

const VIDEO_ACCENT = { play: '#ff8a3d', buffering: '#9aa8c8', rewind: '#4de1ff', adding: '#ffe14d' };
const VIDEO_STATUS = { play: '재생 중', buffering: '버퍼링…', rewind: '되감는 중', adding: '즐겨찾기에 저장 중! 쏘면 취소' };

// 직접 그린 장면: 지평선을 날아가는 기체
function scene(ctx, w, t, dim) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 36, w, 90);
  ctx.clip();
  ctx.globalAlpha *= dim;
  ctx.fillStyle = '#0b0f24';
  ctx.fillRect(0, 36, w, 90);
  const cx = w / 2;
  ctx.strokeStyle = '#2a3566';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const y of [99, 113]) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
  for (const k of [-3, -1, 0, 1, 3]) { ctx.moveTo(cx + k * 18, 85); ctx.lineTo(cx + k * 62, 126); }
  ctx.stroke();
  ctx.fillStyle = '#ffb02e';
  ctx.beginPath(); ctx.arc(cx + 92, 63, 14, 0, TAU); ctx.fill();
  ctx.fillStyle = '#7df9ff';
  ctx.beginPath(); ctx.moveTo(cx - 14, 107); ctx.lineTo(cx, 75); ctx.lineTo(cx + 14, 107); ctx.lineTo(cx, 100); ctx.fill();
  ctx.fillStyle = '#ff4d8d';
  for (let i = 0; i < 4; i++) {
    const u = (((t * 0.3 + i * 0.27) % 1) + 1) % 1;
    ctx.beginPath(); ctx.arc(cx + (i % 2 ? 1 : -1) * (30 + u * 110), 60 + i * 11 + u * 14, 3 + u * 5, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

export function drawVideo(ctx, o, frame, t) {
  const { w } = o;
  const state = VIDEO_ACCENT[o.state] ? o.state : 'play';
  const accent = VIDEO_ACCENT[state];
  frame(ctx, o, accent, 'Youtube');
  scene(ctx, w, state === 'rewind' ? -t * 2 : state === 'play' ? t : 0, state === 'play' || state === 'rewind' ? 1 : 0.45);
  const x = w / 2;
  const y = 81;
  if (state === 'buffering') {
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(x, y, 19, 0, TAU); ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(x, y, 19, t * 5, t * 5 + Math.PI / 2); ctx.stroke();
  } else if (state === 'rewind') {
    ctx.fillStyle = '#ffffff';
    for (const dx of [-16, 14]) {
      ctx.beginPath(); ctx.moveTo(x + dx + 14, y - 17); ctx.lineTo(x + dx - 14, y); ctx.lineTo(x + dx + 14, y + 17); ctx.fill();
    }
  } else if (state === 'adding') {
    ctx.fillStyle = '#ffe14d';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i / 10) * TAU;
      const r = i % 2 ? 11 : 25;
      ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(0, 126, w, 6);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 126, w * clamp(o.progress ?? 0, 0, 1), 6);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#e8f6ff';
  fitText(ctx, VIDEO_STATUS[state], x, 144, w - 16, 12, 700);
  ctx.font = `700 10px ${FONT_UI}`;
  ctx.fillStyle = 'rgba(232,246,255,0.75)';
  ctx.fillText('★ 즐겨찾기', x, 162);
  const names = (o.favorites ?? []).map(String);
  if (!names.length) {
    ctx.fillStyle = 'rgba(232,246,255,0.45)';
    ctx.fillText('비어 있음', x, 178);
    return;
  }
  // 이름표를 줄 바꿔 가며 놓는다 (두 줄까지)
  ctx.font = `600 11px ${FONT_UI}`;
  const rows = [[]];
  let used = 0;
  for (const name of names) {
    const bw = Math.min(w - 24, ctx.measureText(name).width + 14);
    if (used + bw > w - 16 && rows.at(-1).length) {
      rows.push([]);
      used = 0;
    }
    rows.at(-1).push([name, bw]);
    used += bw + 5;
  }
  rows.slice(0, 2).forEach((row, r) => {
    let left = x - (row.reduce((sum, [, bw]) => sum + bw + 5, -5)) / 2;
    for (const [name, bw] of row) {
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1;
      ctx.strokeRect(left, 171 + r * 19, bw, 16);
      ctx.fillStyle = '#e8f6ff';
      fitText(ctx, name, left + bw / 2, 179.5 + r * 19, bw - 6, 11, 600);
      left += bw + 5;
    }
  });
}
