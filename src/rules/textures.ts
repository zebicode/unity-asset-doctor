import type { AuditConfig, AuditIssue, ScannedAsset } from '../types.js';
import { formatBytes, nearestPowerOfTwo } from '../utils/format.js';

const UNCOMPRESSED_IMAGE_EXTS = new Set(['.bmp', '.tga', '.tiff', '.tif', '.psd']);

export function checkTextures(assets: ScannedAsset[], config: AuditConfig): AuditIssue[] {
  const issues: AuditIssue[] = [];

  for (const asset of assets) {
    if (asset.category !== 'image') continue;

    // 1. Source/uncompressed image formats in game assets
    if (UNCOMPRESSED_IMAGE_EXTS.has(asset.ext)) {
      const estSavings = Math.round(asset.sizeBytes * 0.65);
      issues.push({
        ruleId: 'texture-uncompressed-format',
        severity: asset.ext === '.psd' ? 'error' : 'warning',
        category: 'textures',
        title: `Heavy/source image format (${asset.ext.toUpperCase()})`,
        message: `${asset.relativePath} is a ${formatBytes(asset.sizeBytes)} ${asset.ext} file.`,
        suggestion:
          asset.ext === '.psd'
            ? 'Keep .psd source files outside the runtime assets folder and export flattened PNG/WebP.'
            : 'Convert to compressed PNG, WebP, or GPU-ready KTX2/DDS format.',
        files: [asset.relativePath],
        estimatedSavingsBytes: estSavings,
      });
    }

    const meta = asset.image;
    if (!meta) continue;

    // 2. Oversized textures
    if (meta.width > config.maxTextureSize || meta.height > config.maxTextureSize) {
      const scale = Math.min(
        config.maxTextureSize / meta.width,
        config.maxTextureSize / meta.height
      );
      const estSavings = Math.round(asset.sizeBytes * (1 - scale * scale));

      issues.push({
        ruleId: 'texture-oversized',
        severity: 'error',
        category: 'textures',
        title: `Oversized texture (${meta.width}x${meta.height})`,
        message: `${asset.relativePath} exceeds max dimension ${config.maxTextureSize}px (${formatBytes(asset.sizeBytes)}).`,
        suggestion: `Resize to <= ${config.maxTextureSize}px unless this is a dedicated hero/skybox texture.`,
        files: [asset.relativePath],
        estimatedSavingsBytes: Math.max(0, estSavings),
      });
    }

    // 3. Non-Power-of-Two (NPOT) dimensions (skip very small UI icons <= 64px or SVGs)
    if (
      config.checkPowerOfTwo &&
      !meta.isPowerOfTwo &&
      asset.ext !== '.svg' &&
      (meta.width > 64 || meta.height > 64)
    ) {
      const targetW = nearestPowerOfTwo(meta.width);
      const targetH = nearestPowerOfTwo(meta.height);

      issues.push({
        ruleId: 'texture-non-pot',
        severity: 'warning',
        category: 'textures',
        title: `Non-Power-of-Two texture (${meta.width}x${meta.height})`,
        message: `${asset.relativePath} has non-POT dimensions (${meta.width}x${meta.height}), which prevents optimal GPU mipmapping & block compression (ETC2/ASTC/BC).`,
        suggestion: `Resize or pack into a power-of-two sprite atlas (nearest POT: ${targetW}x${targetH}).`,
        files: [asset.relativePath],
        estimatedSavingsBytes: 0,
      });
    }

    // 4. Unused alpha channel (RGBA where every pixel has alpha === 255)
    if (config.checkUnusedAlpha && meta.hasAlpha && meta.isOpaqueAlpha) {
      const estSavings = Math.round(asset.sizeBytes * 0.25);
      issues.push({
        ruleId: 'texture-unused-alpha',
        severity: 'info',
        category: 'textures',
        title: 'Unused opaque alpha channel',
        message: `${asset.relativePath} (${meta.width}x${meta.height}) stores an alpha channel, but 100% of its pixels are fully opaque.`,
        suggestion:
          'Strip the alpha channel (convert to RGB / JPG / WebP) to save ~25% VRAM and disk space.',
        files: [asset.relativePath],
        estimatedSavingsBytes: estSavings,
      });
    }
  }

  return issues;
}
