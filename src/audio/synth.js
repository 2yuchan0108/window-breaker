// 효과음과 음악이 함께 쓰는 WebAudio 합성 도구

export const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

export function createSynth(ctx) {
  const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = noiseBuffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

  const synth = { ctx, voices: 0 };

  function envelope(t, gain, attack, dur) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(dur, attack + 0.01));
    return g;
  }

  function filterNode(spec, t, dur) {
    const f = ctx.createBiquadFilter();
    f.type = spec.type ?? 'lowpass';
    f.Q.value = spec.q ?? 0.8;
    f.frequency.setValueAtTime(spec.f0, t);
    if (spec.f1) f.frequency.exponentialRampToValueAtTime(spec.f1, t + dur);
    return f;
  }

  function run(source, chain, t, dur, offset) {
    let node = source;
    for (const next of chain) {
      node.connect(next);
      node = next;
    }
    synth.voices++;
    source.onended = () => {
      synth.voices--;
      source.disconnect();
      chain.slice(0, -1).forEach((n) => n.disconnect());
    };
    if (offset === undefined) source.start(t);
    else source.start(t, offset);
    source.stop(t + dur + 0.03);
  }

  /** 발진기 한 음. f1 을 주면 음높이가 미끄러진다. */
  synth.tone = (out, t, { type = 'sine', f0, f1, dur = 0.1, gain = 0.2, attack = 0.004, detune = 0, filter, vibrato }) => {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.detune.value = detune;
    osc.frequency.setValueAtTime(f0, t);
    if (f1) osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    if (vibrato) {
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.frequency.value = vibrato.rate;
      depth.gain.value = vibrato.depth;
      lfo.connect(depth).connect(osc.detune);
      lfo.start(t);
      lfo.stop(t + dur + 0.03);
    }
    const env = envelope(t, gain, attack, dur);
    run(osc, [...(filter ? [filterNode(filter, t, dur)] : []), env, out], t, dur);
  };

  /** 필터를 거친 잡음 (폭발, 타격, 드럼) */
  synth.noise = (out, t, { dur = 0.2, gain = 0.2, attack = 0.002, type = 'lowpass', f0 = 2000, f1, q = 0.8 }) => {
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer;
    source.loop = true;
    const filter = filterNode({ type, f0, f1, q }, t, dur);
    run(source, [filter, envelope(t, gain, attack, dur), out], t, dur, Math.random() * 1.5);
  };

  return synth;
}
