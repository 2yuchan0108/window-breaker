// 계약의 모든 효과음. gap = 같은 소리를 다시 낼 수 있는 최소 간격(초), low = 붐빌 때 생략 가능
import { midiHz } from './synth.js';

// 짧은 음표 나열 [midi, 시작, 길이]
function notes(s, out, t, list, opts) {
  for (const [m, at, dur] of list) s.tone(out, t + at, { f0: midiHz(m), dur, ...opts });
}

export const SFX = {
  shoot: {
    gap: 0.075, low: true,
    play(s, o, t) {
      s.tone(o, t, { type: 'square', f0: 880 + Math.random() * 60, f1: 240, dur: 0.065, gain: 0.045, filter: { f0: 3200 } });
    }
  },
  hit: {
    gap: 0.045, low: true,
    play(s, o, t) {
      s.noise(o, t, { dur: 0.045, gain: 0.12, type: 'bandpass', f0: 2600, q: 1.5 });
      s.tone(o, t, { type: 'triangle', f0: 420, f1: 180, dur: 0.05, gain: 0.08 });
    }
  },
  explode: {
    gap: 0.06,
    play(s, o, t) {
      s.noise(o, t, { dur: 0.34, gain: 0.34, f0: 3500, f1: 180 });
      s.tone(o, t, { type: 'sine', f0: 170, f1: 40, dur: 0.28, gain: 0.3 });
    }
  },
  bigExplode: {
    gap: 0.12,
    play(s, o, t) {
      s.noise(o, t, { dur: 0.95, gain: 0.5, f0: 4200, f1: 90 });
      s.noise(o, t + 0.09, { dur: 0.6, gain: 0.28, f0: 1400, f1: 80 });
      s.tone(o, t, { type: 'sine', f0: 120, f1: 28, dur: 0.8, gain: 0.5 });
      s.tone(o, t, { type: 'sawtooth', f0: 90, f1: 30, dur: 0.5, gain: 0.14, filter: { f0: 600 } });
    }
  },
  graze: {
    gap: 0.065, low: true,
    play(s, o, t) {
      s.tone(o, t, { type: 'sine', f0: 2300 + Math.random() * 500, f1: 3600, dur: 0.055, gain: 0.07 });
      s.noise(o, t, { dur: 0.04, gain: 0.03, type: 'highpass', f0: 6000 });
    }
  },
  playerHit: {
    gap: 0.15,
    play(s, o, t) {
      s.tone(o, t, { type: 'sawtooth', f0: 520, f1: 55, dur: 0.42, gain: 0.3, filter: { f0: 2400, f1: 300 } });
      s.tone(o, t, { type: 'square', f0: 388, f1: 49, dur: 0.42, gain: 0.14 });
      s.noise(o, t, { dur: 0.25, gain: 0.35, f0: 5000, f1: 300 });
    }
  },
  bomb: {
    gap: 0.3,
    play(s, o, t) {
      s.tone(o, t, { type: 'sine', f0: 60, f1: 900, dur: 0.18, gain: 0.25, attack: 0.1 });
      s.noise(o, t + 0.12, { dur: 1.1, gain: 0.45, type: 'lowpass', f0: 8000, f1: 120 });
      s.tone(o, t + 0.12, { type: 'sine', f0: 140, f1: 30, dur: 0.9, gain: 0.5 });
      notes(s, o, t + 0.12, [[84, 0, 0.5], [79, 0.04, 0.5], [72, 0.08, 0.6]], { type: 'triangle', gain: 0.08 });
    }
  },
  dash: {
    gap: 0.1,
    play(s, o, t) {
      s.noise(o, t, { dur: 0.2, gain: 0.26, attack: 0.03, type: 'bandpass', f0: 600, f1: 4200, q: 2.5 });
      s.tone(o, t, { type: 'triangle', f0: 220, f1: 700, dur: 0.14, gain: 0.08 });
    }
  },
  item: {
    gap: 0.05,
    play(s, o, t) {
      notes(s, o, t, [[83, 0, 0.07], [88, 0.055, 0.12]], { type: 'square', gain: 0.07, filter: { f0: 5000 } });
    }
  },
  power: {
    gap: 0.1,
    play(s, o, t) {
      notes(s, o, t, [[67, 0, 0.1], [71, 0.06, 0.1], [74, 0.12, 0.1], [79, 0.18, 0.28]], { type: 'square', gain: 0.1, filter: { f0: 4000 } });
    }
  },
  support: {
    gap: 0.2,
    play(s, o, t) {
      notes(s, o, t, [[79, 0, 0.12], [86, 0.11, 0.2]], { type: 'sine', gain: 0.14 });
    }
  },
  supportGet: {
    gap: 0.1,
    play(s, o, t) {
      notes(s, o, t, [[72, 0, 0.08], [76, 0.05, 0.08], [79, 0.1, 0.08], [84, 0.15, 0.1], [88, 0.2, 0.3]], { type: 'triangle', gain: 0.16 });
    }
  },
  shieldBreak: {
    gap: 0.1,
    play(s, o, t) {
      s.noise(o, t, { dur: 0.18, gain: 0.22, type: 'highpass', f0: 3000 });
      s.tone(o, t, { type: 'triangle', f0: 1400, f1: 300, dur: 0.3, gain: 0.22 });
    }
  },
  buffEnd: {
    gap: 0.2,
    play(s, o, t) {
      notes(s, o, t, [[76, 0, 0.09], [69, 0.09, 0.18]], { type: 'square', gain: 0.07, filter: { f0: 2400 } });
    }
  },
  warn: {
    gap: 0.25,
    play(s, o, t) {
      for (let i = 0; i < 2; i++) {
        s.tone(o, t + i * 0.17, { type: 'square', f0: 740, dur: 0.11, gain: 0.12, filter: { f0: 2600 } });
        s.tone(o, t + i * 0.17, { type: 'square', f0: 523, dur: 0.11, gain: 0.08, filter: { f0: 2600 } });
      }
    }
  },
  laser: {
    gap: 0.12,
    play(s, o, t) {
      s.tone(o, t, { type: 'sawtooth', f0: 1300, f1: 220, dur: 0.38, gain: 0.14, filter: { type: 'bandpass', f0: 2400, f1: 700, q: 2 }, vibrato: { rate: 42, depth: 90 } });
      s.noise(o, t, { dur: 0.32, gain: 0.14, type: 'highpass', f0: 2500 });
      s.tone(o, t, { type: 'sine', f0: 110, f1: 80, dur: 0.35, gain: 0.2 });
    }
  },
  bossIntro: {
    gap: 1,
    play(s, o, t) {
      for (const [m, d] of [[33, -9], [33, 9], [40, 0], [45, 5]]) {
        s.tone(o, t, { type: 'sawtooth', f0: midiHz(m), dur: 2.1, gain: 0.13, attack: 0.5, detune: d, filter: { f0: 160, f1: 1800 } });
      }
      s.noise(o, t, { dur: 1.5, gain: 0.2, attack: 1.2, type: 'bandpass', f0: 200, f1: 3000, q: 1.5 });
      s.tone(o, t + 1.45, { type: 'sine', f0: 90, f1: 28, dur: 0.9, gain: 0.55 });
    }
  },
  bossPhase: {
    gap: 0.5,
    play(s, o, t) {
      s.noise(o, t, { dur: 0.5, gain: 0.3, f0: 6000, f1: 200 });
      s.tone(o, t, { type: 'sine', f0: 100, f1: 35, dur: 0.55, gain: 0.45 });
      notes(s, o, t + 0.1, [[57, 0, 0.18], [63, 0.1, 0.18], [69, 0.2, 0.45]], { type: 'sawtooth', gain: 0.12, filter: { f0: 3000 } });
    }
  },
  bossDie: {
    gap: 1,
    play(s, o, t) {
      for (let i = 0; i < 7; i++) {
        s.noise(o, t + i * 0.16, { dur: 0.3, gain: 0.26, f0: 3000 + Math.random() * 2000, f1: 150 });
        s.tone(o, t + i * 0.16, { f0: 180 - i * 14, f1: 40, dur: 0.22, gain: 0.24 });
      }
      s.noise(o, t + 1.15, { dur: 1.8, gain: 0.55, f0: 7000, f1: 60 });
      s.tone(o, t + 1.15, { f0: 110, f1: 22, dur: 1.6, gain: 0.55 });
    }
  },
  overdrive: {
    gap: 0.5,
    play(s, o, t) {
      s.tone(o, t, { type: 'sawtooth', f0: 110, f1: 880, dur: 0.5, gain: 0.14, attack: 0.1, filter: { f0: 500, f1: 6000 } });
      notes(s, o, t + 0.15, [[69, 0, 0.1], [76, 0.07, 0.1], [81, 0.14, 0.1], [88, 0.21, 0.5]], { type: 'square', gain: 0.09, filter: { f0: 5000 } });
    }
  },
  gameover: {
    gap: 1,
    play(s, o, t) {
      notes(s, o, t + 0.2, [[64, 0, 0.3], [60, 0.28, 0.3], [57, 0.56, 0.3], [52, 0.84, 1.1]], { type: 'triangle', gain: 0.24 });
      notes(s, o, t + 0.2, [[40, 0.84, 1.3]], { type: 'sawtooth', gain: 0.12, filter: { f0: 500 } });
    }
  },
  clear: {
    gap: 1,
    play(s, o, t) {
      notes(s, o, t, [[67, 0, 0.14], [72, 0.12, 0.14], [76, 0.24, 0.14], [79, 0.36, 0.3], [76, 0.62, 0.14], [79, 0.74, 0.9]], { type: 'square', gain: 0.11, filter: { f0: 3800 } });
      notes(s, o, t + 0.74, [[48, 0, 1], [60, 0, 1], [64, 0, 1], [72, 0, 1]], { type: 'triangle', gain: 0.11 });
    }
  },
  select: {
    gap: 0.04,
    play(s, o, t) {
      notes(s, o, t, [[76, 0, 0.045], [83, 0.035, 0.07]], { type: 'square', gain: 0.07, filter: { f0: 4500 } });
    }
  },
  window: {
    gap: 0.12,
    play(s, o, t) {
      s.noise(o, t, { dur: 0.28, gain: 0.2, attack: 0.08, type: 'bandpass', f0: 300, f1: 2200, q: 3 });
      s.tone(o, t, { type: 'triangle', f0: 180, f1: 520, dur: 0.22, gain: 0.14 });
      s.tone(o, t + 0.2, { type: 'square', f0: 1040, dur: 0.05, gain: 0.05 });
    }
  },
  portal: {
    gap: 0.4,
    play(s, o, t) {
      s.noise(o, t, { dur: 0.9, gain: 0.22, attack: 0.5, type: 'bandpass', f0: 250, f1: 3800, q: 4 });
      s.tone(o, t, { type: 'sine', f0: 90, f1: 720, dur: 0.75, gain: 0.2, attack: 0.3, vibrato: { rate: 11, depth: 45 } });
      notes(s, o, t + 0.35, [[64, 0, 0.5], [71, 0.08, 0.5], [76, 0.16, 0.55], [83, 0.24, 0.6]], { type: 'triangle', gain: 0.08 });
    }
  },
  locked: {
    gap: 0.35,
    play(s, o, t) {
      for (let i = 0; i < 2; i++) {
        s.tone(o, t + i * 0.13, { type: 'square', f0: 155, f1: 140, dur: 0.1, gain: 0.17, filter: { f0: 1300 } });
        s.tone(o, t + i * 0.13, { type: 'sawtooth', f0: 110, dur: 0.1, gain: 0.12, filter: { f0: 900 } });
      }
      s.noise(o, t, { dur: 0.06, gain: 0.14, type: 'bandpass', f0: 900, q: 3 });
    }
  },
  click: {
    gap: 0.03,
    play(s, o, t) {
      s.noise(o, t, { dur: 0.018, gain: 0.3, type: 'highpass', f0: 3200 });
      s.tone(o, t, { type: 'square', f0: 1650, f1: 900, dur: 0.035, gain: 0.1 });
    }
  },
  glitch: {
    gap: 0.12,
    play(s, o, t) {
      // 음높이가 제멋대로 튀는 짧은 조각들
      for (let i = 0; i < 7; i++) {
        const at = t + i * 0.032;
        s.tone(o, at, { type: i % 2 ? 'square' : 'sawtooth', f0: 90 + Math.random() * 2300, dur: 0.028, gain: 0.08 });
        if (i % 3 === 0) s.noise(o, at, { dur: 0.025, gain: 0.2, type: 'bandpass', f0: 500 + Math.random() * 5000, q: 6 });
      }
    }
  },
  split: {
    gap: 0.3,
    play(s, o, t) {
      // 날이 긋고 지나간 뒤 쩍 갈라진다
      s.noise(o, t, { dur: 0.16, gain: 0.26, attack: 0.1, type: 'bandpass', f0: 1200, f1: 7000, q: 3 });
      s.noise(o, t + 0.15, { dur: 0.45, gain: 0.4, f0: 5000, f1: 160 });
      s.tone(o, t + 0.15, { type: 'sine', f0: 150, f1: 36, dur: 0.5, gain: 0.45 });
      s.tone(o, t + 0.15, { type: 'sawtooth', f0: 2100, f1: 300, dur: 0.22, gain: 0.1, filter: { f0: 4000 } });
    }
  },
  rewind: {
    gap: 0.5,
    play(s, o, t) {
      // 점점 높아지는 테이프 되감기
      for (let i = 0; i < 11; i++) {
        const f = 260 + i * 120;
        s.tone(o, t + i * 0.07, { type: 'sawtooth', f0: f * 1.6, f1: f, dur: 0.065, gain: 0.09, filter: { f0: 3000 } });
      }
      s.noise(o, t, { dur: 0.85, gain: 0.13, attack: 0.6, type: 'bandpass', f0: 600, f1: 5200, q: 3 });
    }
  },
  buffer: {
    gap: 0.5,
    play(s, o, t) {
      // 가라앉았다가 같은 음에서 맴돈다
      s.tone(o, t, { type: 'triangle', f0: 620, f1: 150, dur: 0.28, gain: 0.2 });
      notes(s, o, t + 0.3, [[69, 0, 0.09], [69, 0.2, 0.09], [69, 0.4, 0.09]], { type: 'sine', gain: 0.13 });
    }
  },
  subscribe: {
    gap: 0.25,
    play(s, o, t) {
      s.noise(o, t, { dur: 0.02, gain: 0.25, type: 'highpass', f0: 3000 });
      notes(s, o, t + 0.02, [[79, 0, 0.08], [84, 0.07, 0.08], [91, 0.14, 0.35]], { type: 'triangle', gain: 0.15 });
      notes(s, o, t + 0.16, [[96, 0, 0.4]], { type: 'sine', gain: 0.06 });
    }
  },
  lag: {
    gap: 0.4,
    play(s, o, t) {
      // 끊기며 늘어지는 소리
      for (let i = 0; i < 5; i++) {
        s.tone(o, t + i * i * 0.022, { type: 'square', f0: 330 - i * 45, dur: 0.05 + i * 0.012, gain: 0.11, filter: { f0: 1800 - i * 250 } });
      }
      s.tone(o, t, { type: 'sine', f0: 200, f1: 45, dur: 0.6, gain: 0.2 });
    }
  },
  overheat: {
    gap: 0.8,
    play(s, o, t) {
      // 달아오른 금속이 걸리고 김이 빠진다
      s.tone(o, t, { type: 'square', f0: 1180, f1: 880, dur: 0.12, gain: 0.13, filter: { f0: 3500 } });
      s.tone(o, t + 0.13, { type: 'square', f0: 880, f1: 520, dur: 0.14, gain: 0.12, filter: { f0: 2800 } });
      s.noise(o, t + 0.08, { dur: 0.9, gain: 0.26, attack: 0.05, type: 'highpass', f0: 5200, f1: 1800 });
      s.tone(o, t, { type: 'sine', f0: 130, f1: 60, dur: 0.25, gain: 0.24 });
    }
  },
  fan: {
    gap: 0.6,
    play(s, o, t) {
      // 모터가 돌기 시작하며 바람이 분다
      s.noise(o, t, { dur: 1.1, gain: 0.3, attack: 0.55, type: 'bandpass', f0: 220, f1: 1500, q: 1.2 });
      s.tone(o, t, { type: 'sawtooth', f0: 55, f1: 175, dur: 1.0, gain: 0.09, attack: 0.4, filter: { f0: 700 }, vibrato: { rate: 23, depth: 60 } });
    }
  },
  zap: {
    gap: 0.09,
    play(s, o, t) {
      for (let i = 0; i < 5; i++) {
        const at = t + i * 0.022 + Math.random() * 0.012;
        s.noise(o, at, { dur: 0.018, gain: 0.24, type: 'highpass', f0: 2500 + Math.random() * 3500 });
      }
      s.tone(o, t, { type: 'sawtooth', f0: 1700, f1: 140, dur: 0.16, gain: 0.12, filter: { f0: 5000, f1: 900 }, vibrato: { rate: 70, depth: 300 } });
    }
  },
  usb: {
    gap: 0.18,
    play(s, o, t) {
      // 덜컥, 걸렸다가 올라가는 두 음
      s.noise(o, t, { dur: 0.03, gain: 0.32, type: 'bandpass', f0: 1800, q: 2 });
      s.tone(o, t, { type: 'square', f0: 220, f1: 120, dur: 0.05, gain: 0.14 });
      notes(s, o, t + 0.07, [[69, 0, 0.07], [76, 0.08, 0.12]], { type: 'triangle', gain: 0.14 });
    }
  },
  powerdown: {
    gap: 1,
    play(s, o, t) {
      s.noise(o, t, { dur: 0.05, gain: 0.35, type: 'lowpass', f0: 1800 });
      for (const [f, d] of [[440, 0], [221, 8]]) {
        s.tone(o, t + 0.03, { type: 'sawtooth', f0: f, f1: 26, dur: 1.2, gain: 0.15, detune: d, filter: { f0: 3000, f1: 90 } });
      }
      s.tone(o, t + 0.03, { type: 'sine', f0: 120, f1: 24, dur: 1.3, gain: 0.35 });
    }
  },
  reboot: {
    gap: 1,
    play(s, o, t) {
      // 전원이 차오른 뒤 직접 만든 짧은 시동음
      s.tone(o, t, { type: 'sine', f0: 40, f1: 320, dur: 0.6, gain: 0.22, attack: 0.35 });
      s.noise(o, t, { dur: 0.6, gain: 0.12, attack: 0.5, type: 'bandpass', f0: 300, f1: 4000, q: 2 });
      notes(s, o, t + 0.55, [[84, 0, 0.09]], { type: 'square', gain: 0.1, filter: { f0: 4000 } });
      notes(s, o, t + 0.72, [[62, 0, 0.8], [69, 0.09, 0.75], [76, 0.18, 0.75], [81, 0.3, 0.9]], { type: 'triangle', gain: 0.12 });
    }
  },
  query: {
    gap: 0.5,
    play(s, o, t) {
      // 단말에 문장이 찍히는 소리와 확인음
      for (let i = 0; i < 6; i++) s.noise(o, t + i * 0.034, { dur: 0.016, gain: 0.14, type: 'bandpass', f0: 2400 + (i % 3) * 600, q: 3 });
      notes(s, o, t + 0.24, [[76, 0, 0.09], [83, 0.1, 0.2]], { type: 'square', gain: 0.11, filter: { f0: 3600 } });
    }
  },
  delete: {
    gap: 0.2,
    play(s, o, t) {
      // 쓸려 내려가며 지워진다
      s.noise(o, t, { dur: 0.42, gain: 0.3, type: 'bandpass', f0: 5200, f1: 160, q: 1.4 });
      s.tone(o, t, { type: 'sawtooth', f0: 620, f1: 55, dur: 0.38, gain: 0.14, filter: { f0: 2600, f1: 200 } });
      s.tone(o, t + 0.3, { type: 'sine', f0: 90, f1: 36, dur: 0.22, gain: 0.3 });
    }
  },
  inject: {
    gap: 0.25,
    play(s, o, t) {
      // 따끔, 그리고 음이 뒤틀린다
      s.noise(o, t, { dur: 0.05, gain: 0.26, type: 'highpass', f0: 5000 });
      s.tone(o, t + 0.03, { type: 'triangle', f0: 300, f1: 900, dur: 0.2, gain: 0.16, vibrato: { rate: 14, depth: 220 } });
      s.tone(o, t + 0.2, { type: 'triangle', f0: 900, f1: 220, dur: 0.34, gain: 0.14, vibrato: { rate: 9, depth: 320 } });
    }
  },
  restore: {
    gap: 0.6,
    play(s, o, t) {
      // 테이프를 되감고 제자리를 찾는 화음
      s.noise(o, t, { dur: 0.5, gain: 0.16, attack: 0.4, type: 'bandpass', f0: 400, f1: 3600, q: 3 });
      s.tone(o, t, { type: 'sawtooth', f0: 90, f1: 720, dur: 0.5, gain: 0.09, attack: 0.3, filter: { f0: 2200 }, vibrato: { rate: 18, depth: 90 } });
      notes(s, o, t + 0.48, [[67, 0, 0.4], [71, 0.06, 0.38], [74, 0.12, 0.45]], { type: 'triangle', gain: 0.13 });
    }
  },
  shatter: {
    gap: 0.1,
    play(s, o, t) {
      s.noise(o, t, { dur: 0.3, gain: 0.34, type: 'highpass', f0: 2800 });
      for (let i = 0; i < 9; i++) {
        const at = t + Math.random() * 0.28;
        s.tone(o, at, { type: 'triangle', f0: 1800 + Math.random() * 4200, dur: 0.05 + Math.random() * 0.14, gain: 0.07 });
      }
      s.tone(o, t, { f0: 200, f1: 60, dur: 0.18, gain: 0.24 });
    }
  },
  // 스테이지 6: 빗나감(휙), 동전(딸랑), 중력(아래로 끌려가는 낮은 소리)
  miss: {
    gap: 0.08, low: true,
    play(s, o, t) {
      s.noise(o, t, { dur: 0.07, gain: 0.07, type: 'highpass', f0: 4200 });
      s.tone(o, t, { type: 'triangle', f0: 1500, f1: 700, dur: 0.1, gain: 0.05 });
    }
  },
  coin: {
    gap: 0.1,
    play(s, o, t) {
      notes(s, o, t, [[88, 0, 0.07], [95, 0.07, 0.26]], { type: 'square', gain: 0.06 });
    }
  },
  gravity: {
    gap: 0.4,
    play(s, o, t) {
      s.tone(o, t, { type: 'sawtooth', f0: 420, f1: 50, dur: 0.8, gain: 0.16, filter: { f0: 1000, f1: 160 } });
      s.noise(o, t + 0.6, { dur: 0.18, gain: 0.14, type: 'lowpass', f0: 600 });
    }
  }
};
