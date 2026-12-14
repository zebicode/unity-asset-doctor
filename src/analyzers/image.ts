import sharp from 'sharp';
import type { ImageMetadata } from '../types.js';
import { isPowerOfTwo } from '../utils/format.js';

const SHARP_SUPPORTED_EXTS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.tiff',
  '.tif',
  '.gif',
  '.avif',
  '.svg',
]);

export async function analyzeImage(
  filePath: string,
  ext: string,
  checkUnusedAlpha: boolean
): Promise<ImageMetadata | undefined> {
  if (!SHARP_SUPPORTED_EXTS.has(ext.toLowerCase())) {
    return undefined;
  }

  try {
    const instance = sharp(filePath, { failOn: 'none' });
    const meta = await instance.metadata();

    if (!meta.width || !meta.height) {
      return undefined;
    }

    const channels = meta.channels ?? 3;
    const hasAlpha = Boolean(meta.hasAlpha);
    let isOpaqueAlpha = false;

    // Check if an alpha channel exists but every single pixel is fully opaque (255)
    if (checkUnusedAlpha && hasAlpha && ext.toLowerCase() !== '.svg') {
      try {
        const stats = await instance.stats();
        const alphaChannel = stats.channels[stats.channels.length - 1];
        if (alphaChannel && alphaChannel.min === 255) {
          isOpaqueAlpha = true;
        }
      } catch {
        // Fallback silently if stats cannot be computed
      }
    }

    return {
      width: meta.width,
      height: meta.height,
      format: meta.format ?? ext.slice(1),
      channels,
      hasAlpha,
      isOpaqueAlpha,
      isPowerOfTwo: isPowerOfTwo(meta.width) && isPowerOfTwo(meta.height),
    };
  } catch {
    return undefined;
  }
}
