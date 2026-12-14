import type { AuditIssue, ScannedAsset } from '../types.js';
import { formatBytes } from '../utils/format.js';

export function checkDuplicates(assets: ScannedAsset[]): AuditIssue[] {
  const byHash = new Map<string, ScannedAsset[]>();

  for (const asset of assets) {
    if (!asset.hash) continue;
    const list = byHash.get(asset.hash);
    if (list) {
      list.push(asset);
    } else {
      byHash.set(asset.hash, [asset]);
    }
  }

  const issues: AuditIssue[] = [];

  for (const group of byHash.values()) {
    if (group.length < 2) continue;
    const wastedBytes = group[0].sizeBytes * (group.length - 1);

    issues.push({
      ruleId: 'duplicate-asset',
      severity: wastedBytes >= 512 * 1024 ? 'error' : 'warning',
      category: 'duplicates',
      title: `Duplicate asset (${group.length} identical copies)`,
      message: `${group.length} identical files (${formatBytes(group[0].sizeBytes)} each) share the exact same content hash.`,
      suggestion: 'Keep a single canonical asset and update references to point to it.',
      files: group.map((a) => a.relativePath),
      estimatedSavingsBytes: wastedBytes,
    });
  }

  return issues;
}
