/**
 * Synthesizes tactile studio audio cues (countdown tick and mechanical shutter)
 * purely via Web Audio API with zero external audio assets.
 */

let sharedAudioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;

  if (!AudioCtx) return null;

  if (!sharedAudioContext || sharedAudioContext.state === "closed") {
    sharedAudioContext = new AudioCtx();
  }

  if (sharedAudioContext.state === "suspended") {
    void sharedAudioContext.resume().catch(() => {});
  }

  return sharedAudioContext;
}

export function unlockAudio(): void {
  try {
    getAudioContext();
  } catch {
    // Audio playback is optional; fail silently when blocked by browser policy
  }
}

export function playCountdownTick(isLastSecond = false): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(isLastSecond ? 1046.5 : 784, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.06, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.085);
  } catch {
    // Ignore audio errors
  }
}

function triggerCurtainClick(ctx: AudioContext, startTime: number, level: number): void {
  // Crisp filtered noise burst for mechanical shutter curtain
  const sampleCount = Math.floor(ctx.sampleRate * 0.028);
  const noiseBuffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
  const channel = noiseBuffer.getChannelData(0);

  for (let i = 0; i < sampleCount; i++) {
    const envelope = Math.exp(-i / (sampleCount * 0.24));
    channel[i] = (Math.random() * 2 - 1) * envelope;
  }

  const noiseSource = ctx.createBufferSource();
  noiseSource.buffer = noiseBuffer;

  const bandpass = ctx.createBiquadFilter();
  bandpass.type = "bandpass";
  bandpass.frequency.setValueAtTime(2400, startTime);
  bandpass.Q.setValueAtTime(1.1, startTime);

  const noiseGain = ctx.createGain();
  noiseGain.gain.setValueAtTime(level, startTime);
  noiseGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.026);

  noiseSource.connect(bandpass);
  bandpass.connect(noiseGain);
  noiseGain.connect(ctx.destination);
  noiseSource.start(startTime);

  // Subtle mechanical body thump
  const thumpOsc = ctx.createOscillator();
  const thumpGain = ctx.createGain();
  thumpOsc.type = "triangle";
  thumpOsc.frequency.setValueAtTime(210, startTime);
  thumpOsc.frequency.exponentialRampToValueAtTime(68, startTime + 0.032);

  thumpGain.gain.setValueAtTime(level * 0.45, startTime);
  thumpGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.035);

  thumpOsc.connect(thumpGain);
  thumpGain.connect(ctx.destination);
  thumpOsc.start(startTime);
  thumpOsc.stop(startTime + 0.04);
}

export function playShutterClick(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    // Two-stage leaf/curtain click: opening curtain + closing curtain ~48ms later
    triggerCurtainClick(ctx, now, 0.34);
    triggerCurtainClick(ctx, now + 0.048, 0.22);
  } catch {
    // Ignore audio errors
  }
}
