import { readdir, stat } from 'node:fs/promises';
import { extname, join, relative } from 'node:path';
import type { AssetCategory, AuditConfig, ScannedAsset } from './types.js';

const EXTENSION_MAP: Record<string, AssetCategory> = {
  // Images / Textures
  '.png': 'image',
  '.jpg': 'image',
  '.jpeg': 'image',
  '.webp': 'image',
  '.bmp': 'image',
  '.tga': 'image',
  '.tiff': 'image',
  '.tif': 'image',
  '.psd': 'image',
  '.gif': 'image',
  '.avif': 'image',
  '.exr': 'image',
  '.hdr': 'image',
  '.dds': 'image',
  '.ktx': 'image',
  '.ktx2': 'image',
  '.svg': 'image',

  // Audio
  '.wav': 'audio',
  '.mp3': 'audio',
  '.ogg': 'audio',
  '.flac': 'audio',
  '.aiff': 'audio',
  '.aif': 'audio',
  '.m4a': 'audio',
  '.opus': 'audio',

  // 3D Models
  '.fbx': 'model',
  '.obj': 'model',
  '.glb': 'model',
  '.gltf': 'model',
  '.dae': 'model',
  '.blend': 'model',
  '.3ds': 'model',
  '.stl': 'model',

  // Fonts
  '.ttf': 'font',
  '.otf': 'font',
  '.woff': 'font',
  '.woff2': 'font',
  '.fnt': 'font',

  // Video
  '.mp4': 'video',
  '.webm': 'video',
  '.mov': 'video',
  '.avi': 'video',
  '.mkv': 'video',
  '.ogv': 'video',

  // Data / Config
  '.json': 'data',
  '.yaml': 'data',
  '.yml': 'data',
  '.xml': 'data',
  '.csv': 'data',
  '.tmx': 'data',
  '.tsx': 'data',
  '.ldtk': 'data',

  // Shaders
  '.glsl': 'shader',
  '.hlsl': 'shader',
  '.shader': 'shader',
  '.gdshader': 'shader',
  '.vert': 'shader',
  '.frag': 'shader',
  '.wgsl': 'shader',
};

export function classifyExtension(ext: string): AssetCategory {
  return EXTENSION_MAP[ext.toLowerCase()] ?? 'other';
}

export async function scanDirectory(
  rootDir: string,
  config: AuditConfig
): Promise<ScannedAsset[]> {
  const ignoreDirsSet = new Set(config.ignoreDirs.map((d) => d.toLowerCase()));
  const ignoreExtSet = new Set(config.ignoreExtensions.map((e) => e.toLowerCase()));
  const results: ScannedAsset[] = [];

  async function walk(currentDir: string): Promise<void> {
    let entries;
    try {
      entries = await readdir(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      const fullPath = join(currentDir, entry.name);

      if (entry.isDirectory()) {
        if (ignoreDirsSet.has(entry.name.toLowerCase())) {
          continue;
        }
        await walk(fullPath);
      } else if (entry.isFile()) {
        const lowerName = entry.name.toLowerCase();
        if (lowerName === '.ds_store' || lowerName === 'thumbs.db') {
          continue;
        }
        const ext = extname(entry.name).toLowerCase();
        if (ignoreExtSet.has(ext)) {
          continue;
        }

        const category = classifyExtension(ext);
        // Focus on game asset files (skip source code files like .cs, .ts, .gd, .cpp)
        if (category === 'other') {
          continue;
        }

        try {
          const info = await stat(fullPath);
          results.push({
            absolutePath: fullPath,
            relativePath: relative(rootDir, fullPath).replace(/\\/g, '/'),
            name: entry.name,
            ext,
            sizeBytes: info.size,
            category,
          });
        } catch {
          // Skip unreadable files
        }
      }
    }
  }

  await walk(rootDir);
  results.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
  return results;
}
