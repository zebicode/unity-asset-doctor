import { resolve } from 'node:path';
import type {
  AssetCategory,
  AuditConfig,
  AuditIssue,
  AuditReport,
  CategoryStats,
  ScannedAsset,
} from '../types.js';
import { scanDirectory } from '../scanner.js';
import { populateDuplicateHashes } from '../analyzers/hash.js';
import { analyzeImage } from '../analyzers/image.js';
import { analyzeAudio } from '../analyzers/audio.js';
import { readUnityImport } from '../analyzers/unity.js';
import { checkDuplicates } from './duplicates.js';
import { checkTextures } from './textures.js';
import { checkAudio } from './audio.js';
import { checkGeneral } from './general.js';

export const TOOL_VERSION = '0.1.0';

const SEVERITY_ORDER: Record<AuditIssue['severity'], number> = {
  error: 0,
  warning: 1,
  info: 2,
};

function createEmptyBreakdown(): Record<AssetCategory, CategoryStats> {
  return {
    image: { count: 0, sizeBytes: 0 },
    audio: { count: 0, sizeBytes: 0 },
    model: { count: 0, sizeBytes: 0 },
    font: { count: 0, sizeBytes: 0 },
    video: { count: 0, sizeBytes: 0 },
    data: { count: 0, sizeBytes: 0 },
    shader: { count: 0, sizeBytes: 0 },
    other: { count: 0, sizeBytes: 0 },
  };
}

function computeHealthScore(
  totalFiles: number,
  errors: number,
  warnings: number,
  infos: number
): number {
  if (totalFiles === 0) return 100;
  // Normalize penalty relative to project size so huge projects aren't unfairly 0 for 5 warnings
  const scale = Math.max(1, Math.sqrt(totalFiles / 10));
  const penalty = (errors * 12 + warnings * 4 + infos * 1) / scale;
  return Math.max(0, Math.min(100, Math.round(100 - penalty)));
}

async function analyzeAssetsInBatches(
  assets: ScannedAsset[],
  config: AuditConfig,
  batchSize = 16
): Promise<void> {
  for (let i = 0; i < assets.length; i += batchSize) {
    const batch = assets.slice(i, i + batchSize);
    await Promise.all(
      batch.map(async (asset) => {
        if (asset.sizeBytes === 0) return;
        if (asset.category === 'image' || asset.category === 'audio') {
          asset.unity = await readUnityImport(asset.absolutePath);
        }
        if (asset.category === 'image') {
          asset.image = await analyzeImage(
            asset.absolutePath,
            asset.ext,
            config.checkUnusedAlpha
          );
        } else if (asset.category === 'audio') {
          asset.audio = await analyzeAudio(asset.absolutePath, asset.ext);
        }
      })
    );
  }
}

export async function runAudit(targetDir: string, config: AuditConfig): Promise<AuditReport> {
  const startedAt = performance.now();
  const rootDir = resolve(targetDir);

  // 1. Scan directory
  const assets = await scanDirectory(rootDir, config);

  // 2. Analyze media metadata & duplicate hashes in parallel
  await Promise.all([
    populateDuplicateHashes(assets),
    analyzeAssetsInBatches(assets, config),
  ]);

  // 3. Run all audit rules
  const issues: AuditIssue[] = [
    ...checkDuplicates(assets),
    ...checkTextures(assets, config),
    ...checkAudio(assets, config),
    ...checkGeneral(assets, config),
  ];

  // Sort by severity (error -> warning -> info), then largest savings first
  issues.sort((a, b) => {
    const sevDiff = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
    if (sevDiff !== 0) return sevDiff;
    return b.estimatedSavingsBytes - a.estimatedSavingsBytes;
  });

  // 4. Compute stats & summary
  const categoryBreakdown = createEmptyBreakdown();
  let totalSizeBytes = 0;

  for (const asset of assets) {
    totalSizeBytes += asset.sizeBytes;
    categoryBreakdown[asset.category].count += 1;
    categoryBreakdown[asset.category].sizeBytes += asset.sizeBytes;
  }

  let errors = 0;
  let warnings = 0;
  let infos = 0;
  const maxSavingsPerFile = new Map<string, number>();
  let multiFileSavings = 0;

  for (const issue of issues) {
    if (issue.severity === 'error') errors += 1;
    else if (issue.severity === 'warning') warnings += 1;
    else infos += 1;

    if (issue.estimatedSavingsBytes > 0) {
      if (issue.files.length === 1) {
        const file = issue.files[0];
        const prev = maxSavingsPerFile.get(file) ?? 0;
        if (issue.estimatedSavingsBytes > prev) {
          maxSavingsPerFile.set(file, issue.estimatedSavingsBytes);
        }
      } else {
        multiFileSavings += issue.estimatedSavingsBytes;
      }
    }
  }

  let estimatedSavingsBytes = multiFileSavings;
  for (const s of maxSavingsPerFile.values()) {
    estimatedSavingsBytes += s;
  }

  // Cap estimated savings at 95% of totalSizeBytes as a final safety guard
  estimatedSavingsBytes = Math.min(estimatedSavingsBytes, Math.round(totalSizeBytes * 0.95));

  const healthScore = computeHealthScore(assets.length, errors, warnings, infos);
  const durationMs = Math.round(performance.now() - startedAt);

  return {
    toolVersion: TOOL_VERSION,
    rootDir,
    timestamp: new Date().toISOString(),
    durationMs,
    totalFiles: assets.length,
    totalSizeBytes,
    categoryBreakdown,
    issues,
    summary: {
      errors,
      warnings,
      infos,
      estimatedSavingsBytes,
      healthScore,
    },
    assets,
  };
}
