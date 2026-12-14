import type { AuditConfig, AuditIssue, ScannedAsset } from '../types.js';
import { formatBytes, formatDuration } from '../utils/format.js';

export function checkAudio(assets: ScannedAsset[], config: AuditConfig): AuditIssue[] {
  const issues: AuditIssue[] = [];

  for (const asset of assets) {
    if (asset.category !== 'audio') continue;
    const meta = asset.audio;

    // 1. Long or large uncompressed WAV / AIFF files
    if (asset.ext === '.wav' || asset.ext === '.aiff' || asset.ext === '.aif') {
      const duration = meta?.durationSeconds;
      const isLong = duration !== undefined && duration > config.maxWavDurationSec;
      const isLarge = asset.sizeBytes > 1024 * 1024; // > 1 MB

      if (isLong || isLarge) {
        // OGG Vorbis / Opus typically achieves ~85% compression over PCM WAV
        const estSavings = Math.round(asset.sizeBytes * 0.85);
        const durationLabel = duration !== undefined ? ` (${formatDuration(duration)})` : '';

        issues.push({
          ruleId: 'audio-uncompressed-wav',
          severity: asset.sizeBytes > 3 * 1024 * 1024 || (duration ?? 0) > 15 ? 'error' : 'warning',
          category: 'audio',
          title: `Uncompressed ${asset.ext.slice(1).toUpperCase()} audio${durationLabel}`,
          message: `${asset.relativePath} is an uncompressed ${formatBytes(asset.sizeBytes)} audio file${durationLabel}.`,
          suggestion:
            'Convert music/ambient/long clips to OGG Vorbis or Opus (typically 80-90% smaller with transparent quality). Keep WAV only for very short SFX if needed.',
          files: [asset.relativePath],
          estimatedSavingsBytes: estSavings,
        });
      }
    }

    // 2. Excessive sample rate (> 48 kHz)
    if (meta?.sampleRate && meta.sampleRate > config.maxAudioSampleRate) {
      const ratio = 1 - config.maxAudioSampleRate / meta.sampleRate;
      const estSavings = Math.round(asset.sizeBytes * ratio);

      issues.push({
        ruleId: 'audio-high-sample-rate',
        severity: 'warning',
        category: 'audio',
        title: `Excessive audio sample rate (${(meta.sampleRate / 1000).toFixed(1)} kHz)`,
        message: `${asset.relativePath} is sampled at ${meta.sampleRate} Hz (limit: ${config.maxAudioSampleRate} Hz).`,
        suggestion: `Resample to 44.1 kHz or 48 kHz — higher sample rates waste memory with no audible benefit in games.`,
        files: [asset.relativePath],
        estimatedSavingsBytes: Math.max(0, estSavings),
      });
    }
  }

  return issues;
}
