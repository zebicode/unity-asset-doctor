import type { AuditConfig, AuditIssue, ScannedAsset, UnityAudioImport } from '../types.js';
import { formatBytes, formatDuration } from '../utils/format.js';
import {
  UNITY_AUDIO_PCM,
  UNITY_SAMPLE_RATE_OPTIMIZE,
  UNITY_SAMPLE_RATE_OVERRIDE,
} from '../analyzers/unity.js';

const UNCOMPRESSED_EXTS = new Set(['.wav', '.aiff', '.aif']);

function listPlatforms(platforms: string[]): string {
  return platforms.length === 1 ? platforms[0] : platforms.join(', ');
}

export function checkAudio(assets: ScannedAsset[], config: AuditConfig): AuditIssue[] {
  const issues: AuditIssue[] = [];

  for (const asset of assets) {
    if (asset.category !== 'audio') continue;
    const meta = asset.audio;
    const unity = asset.unity?.kind === 'audio' ? asset.unity : undefined;

    // 1. Long or large uncompressed WAV / AIFF files
    if (UNCOMPRESSED_EXTS.has(asset.ext)) {
      const duration = meta?.durationSeconds;
      const isLong = duration !== undefined && duration > config.maxWavDurationSec;
      const isLarge = asset.sizeBytes > 1024 * 1024; // > 1 MB
      const durationLabel = duration !== undefined ? ` (${formatDuration(duration)})` : '';

      if (isLong || isLarge) {
        if (unity) {
          // Unity converts the source file on import. Only PCM ships uncompressed.
          const pcmPlatforms = unity.platforms
            .filter((p) => p.compressionFormat === UNITY_AUDIO_PCM)
            .map((p) => p.platform);

          if (pcmPlatforms.length > 0) {
            issues.push({
              ruleId: 'audio-uncompressed-wav',
              severity: asset.sizeBytes > 3 * 1024 * 1024 || (duration ?? 0) > 15 ? 'error' : 'warning',
              category: 'audio',
              title: `Audio imported as PCM${durationLabel}`,
              message: `${asset.relativePath} is imported uncompressed (PCM) for ${listPlatforms(pcmPlatforms)}, so its ${formatBytes(asset.sizeBytes)} ship as-is${durationLabel}.`,
              suggestion:
                'In the Unity import settings set Compression Format to Vorbis (or ADPCM for short sound effects). The source file can stay WAV.',
              files: [asset.relativePath],
              estimatedSavingsBytes: Math.round(asset.sizeBytes * 0.85),
            });
          }
        } else {
          issues.push({
            ruleId: 'audio-uncompressed-wav',
            severity: asset.sizeBytes > 3 * 1024 * 1024 || (duration ?? 0) > 15 ? 'error' : 'warning',
            category: 'audio',
            title: `Uncompressed ${asset.ext.slice(1).toUpperCase()} audio${durationLabel}`,
            message: `${asset.relativePath} is an uncompressed ${formatBytes(asset.sizeBytes)} audio file${durationLabel}.`,
            suggestion:
              'Convert music/ambient/long clips to OGG Vorbis or Opus (typically 80-90% smaller with transparent quality). Keep WAV only for very short SFX if needed.',
            files: [asset.relativePath],
            estimatedSavingsBytes: Math.round(asset.sizeBytes * 0.85),
          });
        }
      }
    }

    // 2. Excessive sample rate (> 48 kHz)
    if (meta?.sampleRate && meta.sampleRate > config.maxAudioSampleRate) {
      const highPlatforms = unity
        ? platformsKeepingRate(unity, meta.sampleRate, config.maxAudioSampleRate)
        : undefined;

      if (!highPlatforms || highPlatforms.length > 0) {
        const ratio = 1 - config.maxAudioSampleRate / meta.sampleRate;
        issues.push({
          ruleId: 'audio-high-sample-rate',
          severity: 'warning',
          category: 'audio',
          title: `Excessive audio sample rate (${(meta.sampleRate / 1000).toFixed(1)} kHz)`,
          message: highPlatforms
            ? `${asset.relativePath} is sampled at ${meta.sampleRate} Hz and Unity keeps that rate for ${listPlatforms(highPlatforms)} (limit: ${config.maxAudioSampleRate} Hz).`
            : `${asset.relativePath} is sampled at ${meta.sampleRate} Hz (limit: ${config.maxAudioSampleRate} Hz).`,
          suggestion: highPlatforms
            ? 'In the Unity import settings set Sample Rate Setting to Optimize Sample Rate, or Override Sample Rate at 44100 / 48000 Hz.'
            : 'Resample to 44.1 kHz or 48 kHz — higher sample rates waste memory with no audible benefit in games.',
          files: [asset.relativePath],
          estimatedSavingsBytes: Math.max(0, Math.round(asset.sizeBytes * ratio)),
        });
      }
    }
  }

  return issues;
}

/** Platforms on which Unity ships the clip above the sample rate limit. */
function platformsKeepingRate(unity: UnityAudioImport, sourceRate: number, limit: number): string[] {
  return unity.platforms
    .filter((p) => {
      if (p.sampleRateSetting === UNITY_SAMPLE_RATE_OPTIMIZE) return false;
      const rate = p.sampleRateSetting === UNITY_SAMPLE_RATE_OVERRIDE ? p.sampleRateOverride : sourceRate;
      return rate > limit;
    })
    .map((p) => p.platform);
}
