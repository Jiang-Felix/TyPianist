/**
 * Warm acoustic woodblock metronome for count-in & optional practice pulse.
 */
export class AcousticMetronome {
  public playClick(ctx: AudioContext, isDownbeat: boolean, volume = 0.35): void {
    if (ctx.state !== 'running') return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    const baseFreq = isDownbeat ? 1180 : 840;
    osc.frequency.setValueAtTime(baseFreq * 1.15, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq, now + 0.012);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = isDownbeat ? 1400 : 1020;
    filter.Q.value = 2.6;

    const gain = ctx.createGain();
    const peak = Math.max(0.01, Math.min(0.5, volume * (isDownbeat ? 0.55 : 0.34)));
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.052);

    osc.connect(filter).connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  }
}
