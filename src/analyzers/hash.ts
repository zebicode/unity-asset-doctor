import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import type { ScannedAsset } from '../types.js';

export function computeFileHash(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    const stream = createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

/**
 * Only hashes files that share an identical byte size with at least one other file,
 * avoiding unnecessary disk I/O on large unique assets.
 */
export async function populateDuplicateHashes(assets: ScannedAsset[]): Promise<void> {
  const bySize = new Map<number, ScannedAsset[]>();

  for (const asset of assets) {
    if (asset.sizeBytes === 0) continue;
    const list = bySize.get(asset.sizeBytes);
    if (list) {
      list.push(asset);
    } else {
      bySize.set(asset.sizeBytes, [asset]);
    }
  }

  const candidates: ScannedAsset[] = [];
  for (const group of bySize.values()) {
    if (group.length > 1) {
      candidates.push(...group);
    }
  }

  await Promise.all(
    candidates.map(async (asset) => {
      try {
        asset.hash = await computeFileHash(asset.absolutePath);
      } catch {
        // Ignore unreadable files
      }
    })
  );
}
