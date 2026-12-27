import { AudioSettingsRecord } from '../studio/studioService';
import { dbToGain, duckGain } from './dsp';

export type MixerChannel = {
  clipId: string;
  trackId: string;
  settings: AudioSettingsRecord;
  trackMuted: boolean;
};

export function channelAudible(channel: MixerChannel, channels: MixerChannel[]): boolean {
  if (channel.trackMuted || channel.settings.muted === 1) {
    return false;
  }
  const anySolo = channels.some((item) => item.settings.solo === 1);
  return !anySolo || channel.settings.solo === 1;
}

export function mixerGain(channel: MixerChannel, channels: MixerChannel[], clipVolume: number): number {
  if (!channelAudible(channel, channels)) {
    return 0;
  }
  return dbToGain(channel.settings.gain_db) * clipVolume;
}

export function duckingGainForClip(params: {
  settings: AudioSettingsRecord;
  playheadUs: number;
  triggerActive: boolean;
  triggerChangedAtUs: number;
  releasing: boolean;
}): number {
  const duck = JSON.parse(params.settings.duck_json ?? '{}') as {
    enabled?: boolean;
    targetDb?: number;
    attackMs?: number;
    releaseMs?: number;
  };
  return duckGain({
    enabled: Boolean(duck.enabled),
    triggerActive: params.triggerActive,
    targetDb: duck.targetDb ?? -12,
    elapsedUs: Math.max(0, params.playheadUs - params.triggerChangedAtUs),
    attackMs: duck.attackMs ?? 80,
    releaseMs: duck.releaseMs ?? 240,
    releasing: params.releasing,
  });
}

export function previewAudioPayload(settings: AudioSettingsRecord, clipVolume: number, durationUs: number): string {
  const eq = JSON.parse(settings.eq_json ?? '[0,0,0,0,0]') as number[];
  const compressor = JSON.parse(settings.compressor_json ?? '{}') as { thresholdDb?: number; ratio?: number };
  const limiter = JSON.parse(settings.limiter_json ?? '{}') as { ceilingDb?: number };
  const noise = JSON.parse(settings.noise_json ?? '{}') as { gateDb?: number; reduction?: number };
  return JSON.stringify({
    gainDb: settings.gain_db,
    volume: clipVolume,
    pan: settings.pan,
    mono: settings.mono === 1,
    eq,
    thresholdDb: compressor.thresholdDb ?? -18,
    ratio: compressor.ratio ?? 3,
    ceilingDb: limiter.ceilingDb ?? -1,
    gateDb: noise.gateDb ?? -48,
    noiseReduction: noise.reduction ?? 0,
    fadeInUs: settings.fade_in_us,
    fadeOutUs: settings.fade_out_us,
    durationUs,
  });
}
