import type { AuditConfig, AuditIssue, ScannedAsset, UnityTextureImport } from '../types.js';
import { formatBytes, nearestPowerOfTwo } from '../utils/format.js';
import { importedSize, UNITY_TEXTURE_COMPRESSION_NONE } from '../analyzers/unity.js';
import { isPlatformIcon } from './icons.js';

const UNCOMPRESSED_IMAGE_EXTS = new Set(['.bmp', '.tga', '.tiff', '.tif', '.psd']);

function roundUpToMultipleOf4(n: number): number {
  return Math.ceil(n / 4) * 4;
}

export function checkTextures(assets: ScannedAsset[], config: AuditConfig): AuditIssue[] {
  const issues: AuditIssue[] = [];

  for (const asset of assets) {
    if (asset.category !== 'image') continue;
    const unity = asset.unity?.kind === 'texture' ? asset.unity : undefined;

    // 1. Source/uncompressed image formats in game assets
    if (UNCOMPRESSED_IMAGE_EXTS.has(asset.ext)) {
      if (unity) {
        // Unity imports these into its own compressed format; the build is not affected.
        issues.push({
          ruleId: 'texture-uncompressed-format',
          severity: 'info',
          category: 'textures',
          title: `Source image format (${asset.ext.toUpperCase()})`,
          message: `${asset.relativePath} is a ${formatBytes(asset.sizeBytes)} ${asset.ext} file. Unity converts it on import, so builds are unaffected, but it makes the repository and imports heavier.`,
          suggestion: 'If nobody edits it inside the project, export a PNG and keep the source file outside Assets/.',
          files: [asset.relativePath],
          estimatedSavingsBytes: 0,
        });
      } else {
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
          estimatedSavingsBytes: Math.round(asset.sizeBytes * 0.65),
        });
      }
    }

    const meta = asset.image;
    if (!meta) continue;

    if (unity) {
      issues.push(...checkUnityTexture(asset, meta.width, meta.height, meta.hasAlpha, unity, config));
    } else {
      issues.push(...checkPlainTexture(asset, meta.width, meta.height, meta.isPowerOfTwo, config));
    }

    // Unused alpha channel (RGBA where every pixel has alpha === 255)
    if (config.checkUnusedAlpha && meta.hasAlpha && meta.isOpaqueAlpha) {
      issues.push({
        ruleId: 'texture-unused-alpha',
        severity: 'info',
        category: 'textures',
        title: 'Unused opaque alpha channel',
        message: `${asset.relativePath} (${meta.width}x${meta.height}) stores an alpha channel, but 100% of its pixels are fully opaque.`,
        suggestion:
          'Strip the alpha channel (convert to RGB / JPG / WebP) to save ~25% VRAM and disk space.',
        files: [asset.relativePath],
        estimatedSavingsBytes: Math.round(asset.sizeBytes * 0.25),
      });
    }
  }

  return issues;
}

/** Engine-agnostic checks on the file itself. */
function checkPlainTexture(
  asset: ScannedAsset,
  width: number,
  height: number,
  isPot: boolean,
  config: AuditConfig
): AuditIssue[] {
  const issues: AuditIssue[] = [];

  if (width > config.maxTextureSize || height > config.maxTextureSize) {
    const scale = Math.min(config.maxTextureSize / width, config.maxTextureSize / height);
    issues.push({
      ruleId: 'texture-oversized',
      severity: 'error',
      category: 'textures',
      title: `Oversized texture (${width}x${height})`,
      message: `${asset.relativePath} exceeds max dimension ${config.maxTextureSize}px (${formatBytes(asset.sizeBytes)}).`,
      suggestion: `Resize to <= ${config.maxTextureSize}px unless this is a dedicated hero/skybox texture.`,
      files: [asset.relativePath],
      estimatedSavingsBytes: Math.max(0, Math.round(asset.sizeBytes * (1 - scale * scale))),
    });
  }

  // App icons must have exact sizes (72x72, 87x87, ...); small UI images are fine as NPOT.
  if (
    config.checkPowerOfTwo &&
    !isPot &&
    asset.ext !== '.svg' &&
    !isPlatformIcon(asset.relativePath) &&
    (width > 64 || height > 64)
  ) {
    issues.push({
      ruleId: 'texture-non-pot',
      severity: 'warning',
      category: 'textures',
      title: `Non-Power-of-Two texture (${width}x${height})`,
      message: `${asset.relativePath} has non-POT dimensions (${width}x${height}), which prevents optimal GPU mipmapping & block compression (ETC2/ASTC/BC).`,
      suggestion: `Resize or pack into a power-of-two sprite atlas (nearest POT: ${nearestPowerOfTwo(width)}x${nearestPowerOfTwo(height)}).`,
      files: [asset.relativePath],
      estimatedSavingsBytes: 0,
    });
  }

  return issues;
}

/**
 * Unity resizes textures on import (Max Size, Non-Power of 2), so judge the size
 * the build will actually contain, on every platform that has its own settings.
 */
function checkUnityTexture(
  asset: ScannedAsset,
  width: number,
  height: number,
  hasAlpha: boolean,
  unity: UnityTextureImport,
  config: AuditConfig
): AuditIssue[] {
  const issues: AuditIssue[] = [];

  const results = unity.platforms.map((p) => ({
    ...p,
    size: importedSize(width, height, unity, p.maxTextureSize),
  }));

  // Oversized: only if Unity actually ships it above the limit somewhere.
  const oversized = results.filter((r) => Math.max(r.size.width, r.size.height) > config.maxTextureSize);
  if (oversized.length > 0) {
    const worst = oversized.reduce((a, b) =>
      a.size.width * a.size.height >= b.size.width * b.size.height ? a : b
    );
    const scale = config.maxTextureSize / Math.max(worst.size.width, worst.size.height);
    const platforms = oversized.map((r) => r.platform).join(', ');
    issues.push({
      ruleId: 'texture-oversized',
      severity: 'error',
      category: 'textures',
      title: `Oversized texture (${worst.size.width}x${worst.size.height} in build)`,
      message: `${asset.relativePath} is imported at ${worst.size.width}x${worst.size.height} for ${platforms} (Max Size ${worst.maxTextureSize}), above the ${config.maxTextureSize}px limit.`,
      suggestion: `Lower Max Size to ${config.maxTextureSize} in the import settings for ${platforms}, unless this texture really needs the detail.`,
      files: [asset.relativePath],
      estimatedSavingsBytes: Math.max(0, Math.round(asset.sizeBytes * (1 - scale * scale))),
    });
  }

  // Block compression (DXT/BC, ETC2, ASTC) works on 4x4 blocks. Verified in
  // Unity 6: a 302x122 sprite stays RGBA32, a 300x120 sprite becomes DXT5.
  if (config.checkPowerOfTwo) {
    const stuck = results.filter(
      (r) =>
        r.compression !== UNITY_TEXTURE_COMPRESSION_NONE &&
        (r.size.width % 4 !== 0 || r.size.height % 4 !== 0)
    );
    if (stuck.length > 0) {
      const { width: w, height: h } = stuck[0].size;
      const bytesPerPixelSaved = hasAlpha ? 3 : 2.5; // RGBA32 → DXT5 (1 B/px), RGB24 → DXT1 (0.5 B/px)
      const platforms = stuck.map((r) => r.platform).join(', ');
      issues.push({
        ruleId: 'texture-not-block-compressible',
        severity: 'warning',
        category: 'textures',
        title: `Texture can't be compressed (${w}x${h})`,
        message: `${asset.relativePath} is imported at ${w}x${h} for ${platforms}. That is not a multiple of 4, so Unity can't block-compress it and keeps it uncompressed (${hasAlpha ? 'RGBA32' : 'RGB24'}) in memory and in the build.`,
        suggestion: `Resize or pad the image to ${roundUpToMultipleOf4(w)}x${roundUpToMultipleOf4(h)}, or pack it into a Sprite Atlas.`,
        files: [asset.relativePath],
        estimatedSavingsBytes: Math.round(w * h * bytesPerPixelSaved),
      });
    }
  }

  return issues;
}
