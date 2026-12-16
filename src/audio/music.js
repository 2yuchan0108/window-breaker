// BGM: 베이스 + 드럼 + 아르페지오 + 리드(+패드)를 16분음표 단위로 미리 예약한다.
import { midiHz } from './synth.js';

const MIN = [0, 3, 7];
const MAJ = [0, 4, 7];
const DIM = [0, 3, 6];
const SUS = [0, 5, 7];

// bass: x 근음, o 옥타브, 5 5도 / drums: x 세게, - 약하게
// chords: 한 마디에 하나 [근음 반음, 화음]
// lead: 4마디짜리 두 벌. 각 음은 [16분 위치(0..63), 근음 기준 반음, 길이]
export const TRACKS = {
  title: {
    bpm: 92, root: 45, pad: 0.05, arpGain: 0.05, leadType: 'triangle', leadGain: 0.12,
    chords: [[0, MIN], [-4, MAJ], [3, MAJ], [-2, SUS]],
    bass: 'x.......x.....5.',
    kick: 'x.......x.......',
    snare: '........-.......',
    hat: '..-...-...-...-.',
    arp: [0, 1, 2, 3, 2, 1, 2, 3, 0, 1, 2, 3, 4, 3, 2, 1],
    lead: [
      [[0, 24, 6], [8, 31, 4], [16, 27, 8], [32, 26, 6], [40, 22, 4], [48, 24, 12]],
      [[0, 31, 4], [6, 29, 2], [8, 27, 8], [20, 24, 8], [32, 29, 6], [40, 27, 4], [48, 26, 14]]
    ]
  },
  stage1: {
    bpm: 128, root: 45, arpGain: 0.042, leadType: 'square', leadGain: 0.075,
    chords: [[0, MIN], [0, MIN], [-4, MAJ], [-2, MAJ]],
    bass: 'x.xox.xox.xox.5o',
    kick: 'x...x...x...x...',
    snare: '....x.......x...',
    hat: '..x...x...x...x-',
    arp: [0, 2, 3, 2, 1, 3, 4, 3, 0, 2, 3, 2, 1, 3, 4, 5],
    lead: [
      [[0, 24, 3], [4, 27, 3], [8, 31, 6], [16, 29, 3], [20, 27, 3], [24, 24, 6], [32, 27, 3], [36, 31, 3], [40, 32, 6], [48, 31, 4], [54, 29, 2], [56, 26, 8]],
      [[0, 36, 6], [8, 34, 2], [10, 31, 6], [16, 36, 4], [22, 38, 2], [24, 39, 8], [32, 36, 4], [38, 32, 6], [48, 34, 3], [52, 31, 3], [56, 29, 4], [60, 26, 4]]
    ]
  },
  stage2: {
    bpm: 136, root: 40, arpGain: 0.04, leadType: 'sawtooth', leadGain: 0.065,
    chords: [[0, MIN], [1, MAJ], [0, MIN], [-2, MIN]],
    bass: 'xx.x.xo.xx.x.o5.',
    kick: 'x..x..x...x..x..',
    snare: '....x.......x..-',
    hat: 'x-x-x-x-x-x-x-xx',
    arp: [0, 3, 1, 3, 2, 3, 1, 3, 0, 4, 1, 4, 2, 4, 5, 4],
    lead: [
      [[0, 24, 8], [10, 25, 2], [12, 24, 4], [16, 29, 8], [26, 25, 6], [32, 31, 6], [40, 27, 6], [48, 22, 4], [52, 26, 4], [56, 29, 8]],
      [[0, 36, 3], [3, 37, 3], [6, 36, 2], [8, 31, 8], [16, 37, 3], [19, 36, 3], [22, 32, 2], [24, 29, 8], [32, 36, 4], [38, 39, 4], [44, 43, 4], [48, 41, 6], [56, 37, 8]]
    ]
  },
  stage3: {
    bpm: 146, root: 38, arpGain: 0.042, leadType: 'sawtooth', leadGain: 0.065,
    chords: [[0, MIN], [-4, MAJ], [5, MIN], [-5, MAJ]],
    bass: 'xxoxxxoxxxoxx5o5',
    kick: 'x...x...x...x.x.',
    snare: '....x.......x...',
    hat: '--x---x---x---x-',
    arp: [3, 2, 1, 0, 4, 3, 2, 1, 5, 4, 3, 2, 4, 3, 2, 1],
    lead: [
      [[0, 36, 4], [4, 31, 2], [6, 36, 2], [8, 39, 6], [16, 36, 4], [22, 32, 4], [28, 36, 4], [32, 41, 6], [40, 39, 2], [42, 36, 6], [48, 35, 8], [56, 31, 4], [60, 35, 4]],
      [[0, 43, 8], [8, 41, 2], [10, 39, 2], [12, 38, 4], [16, 39, 8], [24, 36, 8], [32, 41, 4], [36, 44, 4], [40, 48, 8], [48, 47, 6], [54, 43, 2], [56, 50, 8]]
    ]
  },
  // 스테이지 4 터미널: 넓고 조용한 대기실
  terminal: {
    bpm: 104, root: 43, pad: 0.042, arpGain: 0.046, leadType: 'triangle', leadGain: 0.1,
    chords: [[0, MIN], [0, SUS], [-4, MAJ], [-2, SUS]],
    bass: 'x.....x...x.....',
    kick: 'x.........x.....',
    snare: '........-.......',
    hat: '-.-.-.-.-.-.-.--',
    arp: [0, 2, 4, 6, 5, 3, 1, 3, 0, 2, 4, 6, 7, 5, 4, 2],
    lead: [
      [[0, 31, 2], [4, 31, 2], [8, 36, 6], [20, 34, 4], [32, 29, 2], [36, 31, 2], [40, 27, 8], [56, 26, 6]],
      [[0, 36, 8], [12, 38, 4], [16, 39, 8], [28, 34, 4], [32, 32, 8], [44, 31, 4], [48, 29, 4], [54, 31, 8]]
    ]
  },
  // 구역 1 바이러스: 반음이 부딪치는 불안한 맥박
  virus: {
    bpm: 140, root: 42, arpGain: 0.04, leadType: 'square', leadGain: 0.07,
    chords: [[0, MIN], [1, MAJ], [0, DIM], [-1, DIM]],
    bass: 'x.xx..ox.xx.5.ox',
    kick: 'x..x..x.x..x..x.',
    snare: '....x.......x.-.',
    hat: 'xx-x-xx-xx-x-x-x',
    arp: [0, 4, 1, 5, 0, 3, 2, 5, 1, 4, 0, 3, 6, 2, 5, 1],
    lead: [
      [[0, 24, 2], [3, 25, 2], [6, 24, 2], [8, 30, 6], [16, 25, 2], [19, 29, 2], [22, 32, 6], [32, 30, 3], [36, 27, 3], [40, 24, 6], [48, 23, 6], [56, 29, 4], [60, 30, 4]],
      [[0, 36, 3], [4, 37, 3], [8, 36, 2], [10, 31, 6], [16, 37, 4], [22, 41, 4], [28, 37, 4], [32, 36, 2], [35, 36, 2], [38, 39, 2], [40, 42, 8], [48, 41, 4], [54, 38, 2], [56, 35, 8]]
    ]
  },
  // 구역 2 네트워크: 패킷처럼 잘게 흐르는 아르페지오
  network: {
    bpm: 150, root: 43, arpGain: 0.05, leadType: 'triangle', leadGain: 0.11,
    chords: [[0, MIN], [3, MAJ], [-4, MAJ], [-2, MAJ]],
    bass: 'x.o.x.o.x.o.x5o.',
    kick: 'x...x...x..xx...',
    snare: '....x.......x...',
    hat: 'x-xxx-x-x-xxx-xx',
    arp: [0, 1, 2, 3, 4, 3, 5, 3, 1, 2, 3, 4, 5, 4, 6, 4],
    lead: [
      [[0, 31, 2], [2, 31, 2], [6, 34, 2], [8, 36, 6], [16, 34, 2], [18, 34, 2], [22, 31, 2], [24, 27, 6], [32, 32, 2], [34, 32, 2], [38, 36, 2], [40, 39, 8], [48, 38, 4], [54, 34, 2], [56, 29, 8]],
      [[0, 43, 4], [6, 39, 2], [8, 36, 4], [14, 39, 2], [16, 46, 6], [24, 43, 8], [32, 44, 4], [38, 39, 2], [40, 36, 8], [48, 41, 3], [52, 43, 3], [56, 46, 8]]
    ]
  },
  // 구역 3 하드웨어: 쉬지 않고 도는 기계. 쇳소리 같은 16분 하이햇과 규칙적인 타격
  hardware: {
    bpm: 132, root: 41, arpGain: 0.036, leadType: 'square', leadGain: 0.062,
    chords: [[0, MIN], [0, MIN], [-2, SUS], [1, MAJ]],
    bass: 'xx.ox.x.xx.ox.5.',
    kick: 'x..xx...x..xx...',
    snare: '....x..-....x.-x',
    hat: 'x-x-xx-xx-x-xx-x',
    arp: [0, 0, 3, 0, 0, 3, 0, 4, 0, 0, 3, 0, 0, 5, 4, 3],
    lead: [
      [[0, 24, 2], [4, 24, 2], [6, 24, 2], [8, 31, 3], [12, 29, 3], [16, 24, 2], [20, 24, 2], [22, 24, 2], [24, 27, 6], [32, 22, 2], [36, 22, 2], [38, 22, 2], [40, 29, 6], [48, 25, 3], [52, 29, 3], [56, 32, 6]],
      [[0, 36, 2], [2, 36, 2], [8, 36, 2], [10, 34, 2], [12, 31, 4], [16, 36, 2], [18, 36, 2], [24, 39, 8], [32, 34, 2], [34, 34, 2], [40, 41, 6], [48, 37, 2], [50, 37, 2], [52, 41, 4], [56, 44, 8]]
    ]
  },
  // 구역 4 데이터베이스: 규칙적으로 색인을 훑는 차분하지만 조이는 박자
  database: {
    bpm: 144, root: 39, pad: 0.026, arpGain: 0.044, leadType: 'square', leadGain: 0.065,
    chords: [[0, MIN], [-4, MAJ], [-7, MAJ], [-5, SUS]],
    bass: 'x..x..o.x..x..5o',
    kick: 'x...x...x...x..x',
    snare: '....x.......x.-.',
    hat: 'x.x-x.x-x.x-xx-x',
    arp: [0, 2, 4, 2, 1, 3, 5, 3, 0, 2, 4, 2, 6, 4, 3, 1],
    lead: [
      [[0, 31, 3], [3, 31, 3], [6, 36, 2], [8, 34, 8], [16, 32, 3], [19, 32, 3], [22, 36, 2], [24, 39, 8], [32, 36, 3], [35, 36, 3], [38, 32, 2], [40, 29, 8], [48, 31, 6], [56, 26, 8]],
      [[0, 43, 6], [8, 39, 2], [10, 36, 6], [16, 44, 6], [24, 39, 8], [32, 41, 4], [36, 39, 4], [40, 36, 8], [48, 38, 4], [52, 41, 4], [56, 43, 8]]
    ]
  },
  // 스테이지 5 디스플레이: 깜빡이는 16분 아르페지오와 차가운 패드. 화면이 켜졌다 꺼지는 듯한 반음 흔들림
  display: {
    bpm: 138, root: 44, pad: 0.03, arpGain: 0.05, leadType: 'triangle', leadGain: 0.1,
    chords: [[0, MIN], [-2, MAJ], [-4, MAJ], [1, DIM]],
    bass: 'x..xx.o.x..xx.5.',
    kick: 'x...x...x..xx...',
    snare: '....x.......x..-',
    hat: 'x-x-x-xxx-x-x-xx',
    arp: [0, 2, 4, 2, 5, 2, 4, 2, 0, 3, 5, 3, 6, 3, 5, 3],
    lead: [
      [[0, 31, 3], [4, 34, 3], [8, 36, 6], [16, 34, 3], [20, 31, 3], [24, 29, 6], [32, 31, 3], [36, 34, 3], [40, 38, 6], [48, 36, 4], [54, 34, 2], [56, 31, 8]],
      [[0, 43, 4], [6, 41, 2], [8, 38, 6], [16, 43, 4], [22, 46, 2], [24, 45, 8], [32, 43, 3], [36, 41, 3], [40, 38, 6], [48, 41, 4], [52, 43, 4], [56, 46, 8]]
    ]
  },
  // 최종 보스 GLASS: 높고 맑은 음이 부딪치는 긴장. 가장 빠르다
  glassBoss: {
    bpm: 172, root: 40, pad: 0.034, arpGain: 0.046, leadType: 'sawtooth', leadGain: 0.062,
    chords: [[0, MIN], [-2, MAJ], [-5, MAJ], [-7, SUS]],
    bass: 'xxoxxxoxxxoxx5o5',
    kick: 'x.x.x.x.x.x.x.xx',
    snare: '....x.......x.x-',
    hat: 'x-x-x-x-x-x-xxxx',
    arp: [0, 2, 4, 6, 4, 2, 5, 7, 4, 2, 0, 2, 4, 6, 7, 6],
    lead: [
      [[0, 48, 4], [4, 51, 4], [8, 55, 8], [16, 53, 4], [20, 51, 4], [24, 48, 8], [32, 46, 4], [36, 50, 4], [40, 53, 8], [48, 51, 6], [56, 55, 8]],
      [[0, 60, 3], [3, 58, 3], [6, 55, 2], [8, 63, 8], [16, 60, 4], [20, 58, 4], [24, 55, 8], [32, 62, 4], [36, 60, 4], [40, 58, 8], [48, 63, 4], [52, 62, 4], [56, 60, 8]]
    ]
  },
  // 스테이지 6 아케이드: 통통 튀는 8비트 펜타토닉. 동전 소리 같은 높은 아르페지오와 길게 늘어진 오락실 분위기의 베이스
  arcade: {
    bpm: 132, root: 43, pad: 0.026, arpGain: 0.052, leadType: 'square', leadGain: 0.07,
    chords: [[0, MAJ], [5, MAJ], [-3, MIN], [-5, MAJ]],
    bass: 'x.x.xo.xx.x.xo5.',
    kick: 'x...x...x..xx...',
    snare: '....x.......x.x-',
    hat: 'x-x-x-x-x-x-x-xx',
    arp: [0, 2, 4, 2, 0, 2, 5, 2, 1, 3, 5, 3, 1, 3, 6, 3],
    lead: [
      [[0, 31, 2], [2, 34, 2], [4, 38, 4], [10, 36, 2], [12, 34, 4], [20, 31, 2], [22, 36, 2], [24, 38, 6], [32, 39, 2], [34, 38, 2], [36, 34, 4], [44, 31, 4], [48, 34, 6], [56, 33, 6]],
      [[0, 43, 2], [2, 41, 2], [4, 38, 4], [8, 41, 4], [16, 43, 3], [20, 46, 3], [24, 45, 6], [32, 43, 2], [34, 41, 2], [36, 38, 6], [44, 36, 2], [46, 38, 2], [48, 41, 8], [58, 38, 4]]
    ]
  },
  // 크레인과 리듬 게임기: 한 박자를 또렷하게 찍는 보스곡
  arcadeBoss: {
    bpm: 150, root: 38, pad: 0.026, arpGain: 0.046, leadType: 'square', leadGain: 0.068,
    chords: [[0, MIN], [-4, MAJ], [-2, MAJ], [-7, MIN]],
    bass: 'x.xxx.o.x.xxx.o5',
    kick: 'x...x...x.x.x...',
    snare: '....x.......x.x.',
    hat: 'x.x.x.x.x.x.xxxx',
    arp: [0, 3, 5, 3, 0, 4, 5, 4, 1, 3, 6, 3, 2, 4, 6, 4],
    lead: [
      [[0, 38, 3], [4, 41, 3], [8, 45, 4], [14, 43, 2], [16, 41, 4], [24, 38, 4], [28, 36, 4], [32, 38, 3], [36, 43, 3], [40, 46, 6], [48, 45, 4], [52, 43, 4], [56, 41, 6]],
      [[0, 50, 2], [2, 48, 2], [4, 45, 6], [12, 48, 2], [14, 50, 2], [16, 53, 6], [24, 50, 4], [28, 48, 4], [32, 46, 3], [36, 45, 3], [40, 43, 6], [48, 45, 4], [52, 48, 4], [56, 50, 6]]
    ]
  },
  // 최종 보스 JACKPOT: 장난스럽게 건들거리는 스윙 비트(셋잇단 느낌의 엇박)와 가볍고 높은 리드. 간격을 두고 쉰다
  jackpotBoss: {
    bpm: 164, root: 41, pad: 0.03, arpGain: 0.05, leadType: 'triangle', leadGain: 0.1,
    chords: [[0, MIN], [3, MAJ], [-2, MAJ], [-4, SUS]],
    bass: 'x..x..o.x..x.5o.',
    kick: 'x..x..x...x..x..',
    snare: '....x..x....x...',
    hat: 'x-.x-.x-.x-.x-x-',
    arp: [0, 2, 4, 6, 4, 2, 0, 2, 1, 3, 5, 7, 5, 3, 1, 3],
    lead: [
      [[0, 41, 2], [3, 44, 2], [6, 48, 3], [10, 46, 2], [12, 44, 4], [18, 41, 2], [21, 43, 2], [24, 46, 6], [32, 48, 2], [35, 51, 2], [38, 50, 3], [42, 48, 2], [44, 46, 4], [52, 44, 3], [56, 41, 6]],
      [[0, 53, 2], [3, 51, 2], [6, 48, 3], [10, 51, 2], [12, 53, 4], [18, 56, 2], [21, 55, 2], [24, 53, 6], [32, 51, 2], [35, 48, 2], [38, 46, 3], [42, 48, 2], [44, 51, 4], [52, 50, 3], [56, 48, 8]]
    ]
  },
  boss: {
    bpm: 156, root: 36, pad: 0.028, arpGain: 0.042, leadType: 'square', leadGain: 0.07,
    chords: [[0, MIN], [0, MIN], [1, MAJ], [6, DIM]],
    bass: 'xx.xxx.xxx.xo.o.',
    kick: 'x.x.x...x.x.x..x',
    snare: '....x.......x...',
    hat: 'x-x-x-x-x-x-x-x-',
    arp: [0, 3, 0, 4, 0, 3, 0, 5, 0, 3, 0, 4, 2, 3, 4, 5],
    lead: [
      [[0, 36, 2], [3, 36, 2], [6, 39, 2], [8, 36, 6], [16, 43, 4], [20, 42, 4], [24, 39, 8], [32, 37, 2], [35, 37, 2], [38, 41, 2], [40, 44, 8], [48, 42, 6], [56, 45, 8]],
      [[0, 48, 6], [8, 46, 2], [10, 43, 6], [16, 48, 2], [18, 49, 2], [20, 48, 2], [22, 46, 2], [24, 43, 8], [32, 49, 6], [40, 44, 6], [48, 54, 4], [52, 51, 4], [56, 48, 4], [60, 45, 4]]
    ]
  },
  finalBoss: {
    bpm: 168, root: 37, pad: 0.032, arpGain: 0.044, leadType: 'sawtooth', leadGain: 0.065,
    chords: [[0, MIN], [-4, MAJ], [1, MAJ], [-5, MAJ]],
    bass: 'xxoxxoxxxxoxx5o5',
    kick: 'x.x.x.x.x.x.x.xx',
    snare: '....x.......x.--',
    hat: '-x-x-x-x-x-x-x-x',
    arp: [0, 1, 2, 3, 4, 5, 4, 3, 2, 3, 4, 5, 6, 5, 4, 3],
    lead: [
      [[0, 36, 6], [6, 39, 6], [12, 43, 4], [16, 44, 8], [24, 39, 8], [32, 37, 6], [38, 41, 6], [44, 44, 4], [48, 43, 8], [56, 47, 8]],
      [[0, 48, 3], [3, 51, 3], [6, 48, 2], [8, 55, 8], [16, 56, 4], [20, 55, 4], [24, 51, 8], [32, 53, 3], [35, 56, 3], [38, 53, 2], [40, 49, 8], [48, 55, 4], [52, 54, 4], [56, 59, 8]]
    ]
  }
};

function chordNote(chord, i) {
  const [base, shape] = chord;
  return base + shape[i % shape.length] + 12 * Math.floor(i / shape.length);
}

/** out 은 이 곡 전용 GainNode. scheduleUntil(t) 가 그 시각까지의 음을 예약한다. */
export function createSong(synth, out, name) {
  const track = TRACKS[name];
  const { ctx } = synth;
  const stepSec = 60 / track.bpm / 4;

  // 리드/아르페지오용 점8분 딜레이
  const echo = ctx.createDelay(1);
  const feedback = ctx.createGain();
  const damp = ctx.createBiquadFilter();
  echo.delayTime.value = stepSec * 3;
  feedback.gain.value = 0.28;
  damp.type = 'lowpass';
  damp.frequency.value = 2600;
  echo.connect(damp).connect(feedback).connect(echo);
  damp.connect(out);
  const wet = ctx.createGain();
  wet.connect(out);
  wet.connect(echo);

  let step = 0;
  let nextTime = ctx.currentTime + 0.06;

  function drums(t, s, bar) {
    const fill = bar % 8 === 7 && s >= 12;
    if (track.kick[s] !== '.' && !fill) {
      synth.tone(out, t, { f0: 150, f1: 44, dur: 0.15, gain: 0.42, attack: 0.002 });
    }
    const snare = fill ? 'x' : track.snare[s];
    if (snare !== '.') {
      const g = snare === 'x' ? 1 : 0.45;
      synth.noise(out, t, { dur: 0.13, gain: 0.2 * g, type: 'highpass', f0: 1500 });
      synth.tone(out, t, { type: 'triangle', f0: fill ? 330 - (s - 12) * 40 : 200, f1: 110, dur: 0.09, gain: 0.14 * g });
    }
    if (track.hat[s] !== '.') {
      synth.noise(out, t, { dur: 0.035, gain: track.hat[s] === 'x' ? 0.075 : 0.038, type: 'highpass', f0: 8000 });
    }
  }

  function playStep(t) {
    const s = step % 16;
    const bar = Math.floor(step / 16);
    const chord = track.chords[bar % track.chords.length];
    const section = Math.floor(bar / 4) % 4; // 0 반주 · 1 리드A · 2 리드A+옥타브 아르페지오 · 3 리드B

    drums(t, s, bar);

    const b = track.bass[s];
    if (b !== '.') {
      const semi = chord[0] + (b === 'o' ? 12 : b === '5' ? 7 : 0);
      synth.tone(out, t, {
        type: 'sawtooth', f0: midiHz(track.root + semi - (track.root > 41 ? 12 : 0)),
        dur: stepSec * (track.bpm < 100 ? 5 : 1.5), gain: 0.2, filter: { f0: 1100, f1: 180, q: 4 }
      });
    }

    const a = track.arp[s];
    if (a !== undefined && (track.bpm >= 100 || s % 2 === 0)) {
      synth.tone(wet, t, {
        type: 'square', f0: midiHz(track.root + 24 + chordNote(chord, a) + (section === 2 ? 12 : 0)),
        dur: stepSec * 0.9, gain: track.arpGain, filter: { f0: 3000 }
      });
    }

    if (track.pad && s === 0) {
      for (let i = 0; i < 3; i++) {
        synth.tone(out, t, {
          type: 'sawtooth', f0: midiHz(track.root + 12 + chordNote(chord, i)), dur: stepSec * 16,
          gain: track.pad, attack: stepSec * 4, detune: (i - 1) * 7, filter: { f0: 900 }
        });
      }
    }

    if (section > 0) {
      const phrase = track.lead[section === 3 ? 1 : 0];
      const at = step % 64;
      for (const [pos, semi, len] of phrase) {
        if (pos !== at) continue;
        const note = {
          type: track.leadType, f0: midiHz(track.root + semi), dur: stepSec * len * 0.95,
          gain: track.leadGain, attack: 0.012, filter: { f0: 3400 }, vibrato: { rate: 5.5, depth: 12 }
        };
        synth.tone(wet, t, note);
        synth.tone(wet, t, { ...note, gain: note.gain * 0.5, detune: 11 });
      }
    }
  }

  return {
    scheduleUntil(limit) {
      // 타이머가 밀렸으면 놓친 박자를 몰아서 내지 말고 지금부터 이어 간다
      if (nextTime < ctx.currentTime - 0.05) nextTime = ctx.currentTime + 0.03;
      while (nextTime < limit) {
        playStep(nextTime);
        nextTime += stepSec;
        step++;
      }
    },
    dispose() {
      feedback.disconnect();
      echo.disconnect();
      wet.disconnect();
      out.disconnect();
    }
  };
}
