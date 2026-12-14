import type { AuditConfig, AuditIssue, ScannedAsset } from '../types.js';
import { formatBytes } from '../utils/format.js';

const UNSAFE_FILENAME_REGEX = /[^a-zA-Z0-9._\-/]/;

export function checkGeneral(assets: ScannedAsset[], config: AuditConfig): AuditIssue[] {
  const issues: AuditIssue[] = [];
  const maxBytes = config.maxFileSizeMB * 1024 * 1024;

  for (const asset of assets) {
    // 1. Empty (0-byte) files
    if (asset.sizeBytes === 0) {
      issues.push({
        ruleId: 'general-empty-file',
        severity: 'warning',
        category: 'general',
        title: 'Empty 0-byte asset file',
        message: `${asset.relativePath} is 0 bytes and may be corrupted or left over from a failed export.`,
        suggestion: 'Remove the file or re-export it from the source tool.',
        files: [asset.relativePath],
        estimatedSavingsBytes: 0,
      });
      continue;
    }

    // 2. Very large single files
    if (asset.sizeBytes > maxBytes) {
      issues.push({
        ruleId: 'general-large-file',
        severity: 'warning',
        category: 'general',
        title: `Large asset file (${formatBytes(asset.sizeBytes)})`,
        message: `${asset.relativePath} exceeds the ${config.maxFileSizeMB} MB threshold.`,
        suggestion:
          'Inspect whether this file can be compressed, split, or streamed on demand.',
        files: [asset.relativePath],
        estimatedSavingsBytes: 0,
      });
    }

    // 3. Cross-platform filename safety (spaces, non-ASCII characters)
    if (config.checkNaming && UNSAFE_FILENAME_REGEX.test(asset.relativePath)) {
      const hasSpaces = asset.relativePath.includes(' ');
      issues.push({
        ruleId: 'general-unsafe-filename',
        severity: 'info',
        category: 'general',
        title: hasSpaces ? 'Filename contains spaces' : 'Filename contains non-ASCII / special characters',
        message: `${asset.relativePath} contains characters that can cause path or build issues across Linux, Android, iOS, and Web builds.`,
        suggestion:
          'Use lowercase snake_case or kebab-case with ASCII letters, digits, underscores, or hyphens.',
        files: [asset.relativePath],
        estimatedSavingsBytes: 0,
      });
    }
  }

  return issues;
}
