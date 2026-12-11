// WebAudio 합성 오디오 (외부 에셋 없음)
import { createSynth } from './synth.js';
import { SFX } from './sfx.js';
import { createSong, TRACKS } from './music.js';

const LOOKAHEAD = 0.15;
const TICK_MS = 25;
const MAX_VOICES = 110;
const DUCK = { bomb: 0.45, bigExplode: 0.6, playerHit: 0.45, bossIntro: 0.35, bossDie: 0.3, powerdown: 0.2, reboot: 0.4 };

const clamp01 = (v, def) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : def);

export function createAudio() {
  const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  const doc = globalThis.document;

  let ctx = null;
  let synth = null;
  let sfxBus = null;
  let musicBus = null;
  let duck = null;
  let sfxVolume = 0.7;
  let musicVolume = 0.5;
  let trackName = null;
  let current = null; // {song, gain}
  let timer = null;
  let offs = [];
  const lastPlayed = {};

  const hidden = () => doc?.visibilityState === 'hidden';

  function ensure() {
    if (ctx || !Context) return ctx;
    try {
      ctx = new Context({ latencyHint: 'interactive' });
    } catch {
      return null;
    }
    synth = createSynth(ctx);
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -16;
    compressor.knee.value = 10;
    compressor.ratio.value = 8;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.18;
    const master = ctx.createGain();
    master.gain.value = 0.8;
    compressor.connect(master).connect(ctx.destination);
    sfxBus = ctx.createGain();
    musicBus = ctx.createGain();
    duck = ctx.createGain();
    sfxBus.gain.value = sfxVolume;
    musicBus.gain.value = musicVolume;
    sfxBus.connect(compressor);
    duck.connect(musicBus).connect(compressor);
    return ctx;
  }

  function pump() {
    if (current && ctx.state === 'running') current.song.scheduleUntil(ctx.currentTime + LOOKAHEAD);
  }

  function stopTimer() {
    clearInterval(timer);
    timer = null;
  }

  function startTimer() {
    if (timer || !current || hidden()) return;
    timer = setInterval(pump, TICK_MS);
    pump();
  }

  function resume() {
    if (!ensure() || hidden()) return;
    if (ctx.state === 'suspended') ctx.resume().then(startTimer, () => {});
    startTimer();
  }

  function play(name) {
    const def = SFX[name];
    if (!def || hidden() || sfxVolume <= 0 || !ensure()) return;
    const wall = performance.now() / 1000;
    if (wall - (lastPlayed[name] ?? -Infinity) < def.gap) return;
    if (synth.voices > MAX_VOICES && def.low) return;
    lastPlayed[name] = wall;
    const t = ctx.currentTime + 0.005;
    def.play(synth, sfxBus, t);
    if (DUCK[name] !== undefined) {
      duck.gain.cancelScheduledValues(t);
      duck.gain.setTargetAtTime(DUCK[name], t, 0.03);
      duck.gain.setTargetAtTime(1, t + 0.45, 0.4);
    }
  }

  function fadeOut(entry) {
    const t = ctx.currentTime;
    entry.gain.gain.cancelScheduledValues(t);
    entry.gain.gain.setTargetAtTime(0, t, 0.18);
    setTimeout(() => entry.song.dispose(), 1500);
  }

  function music(name) {
    const next = Object.hasOwn(TRACKS, name) ? name : null;
    if (next === trackName || !ensure()) return;
    trackName = next;
    if (current) fadeOut(current);
    current = null;
    if (!next) {
      stopTimer();
      return;
    }
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(1, ctx.currentTime + 0.5);
    gain.connect(duck);
    current = { song: createSong(synth, gain, next), gain };
    resume();
  }

  // 최소화 등으로 창이 숨으면 소리를 멈춘다 (숨은 창의 타이머는 느려져 박자가 깨진다)
  doc?.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (hidden()) {
      stopTimer();
      ctx.suspend().catch(() => {});
    } else {
      resume();
    }
  });

  return {
    attach(world) {
      offs.forEach((off) => off?.());
      offs = [
        world.on('sfx', ({ name }) => play(name)),
        world.on('music', ({ track }) => music(track))
      ];
    },
    play,
    music,
    setVolume(sfx, mus) {
      sfxVolume = clamp01(sfx, sfxVolume);
      musicVolume = clamp01(mus, musicVolume);
      if (ctx) {
        sfxBus.gain.setTargetAtTime(sfxVolume, ctx.currentTime, 0.02);
        musicBus.gain.setTargetAtTime(musicVolume, ctx.currentTime, 0.02);
      }
    },
    resume
  };
}
