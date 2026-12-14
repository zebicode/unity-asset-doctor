import type { AuditConfig, AuditIssue, ScannedAsset } from '../types.js';
import { formatBytes } from '../utils/format.js';
import { UNITY_AUDIO_PCM, UNITY_TEXTURE_COMPRESSION_NONE } from '../analyzers/unity.js';
import { isPlatformIcon } from './icons.js';

const UNSAFE_NAME_REGEX = /[^a-zA-Z0-9._-]/;
// Apple's resolution suffix (@2x, @3x, @1.5x) is a naming convention, not a problem.
const SCALE_SUFFIX_REGEX = /@\d+(\.\d+)?x(?=[._-]|$)/g;

function isUnsafeName(name: string): boolean {
  return UNSAFE_NAME_REGEX.test(name.replace(SCALE_SUFFIX_REGEX, ''));
}

/** True when Unity re-encodes the asset on import, so the source size is not the build size. */
function unityCompressesOnImport(asset: ScannedAsset): boolean {
  const unity = asset.unity;
  if (!unity) return false;
  if (unity.kind === 'audio') return unity.platforms.every((p) => p.compressionFormat !== UNITY_AUDIO_PCM);
  return unity.platforms.every((p) => p.compression !== UNITY_TEXTURE_COMPRESSION_NONE);
}

export function checkGeneral(assets: ScannedAsset[], config: AuditConfig): AuditIssue[] {
  const issues: AuditIssue[] = [];
  const maxBytes = config.maxFileSizeMB * 1024 * 1024;
  // Folder name → files inside it, so a folder with a space is reported once, not per file.
  const unsafeFolders = new Map<string, string[]>();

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
      const compressedByUnity = unityCompressesOnImport(asset);
      issues.push({
        ruleId: 'general-large-file',
        severity: compressedByUnity ? 'info' : 'warning',
        category: 'general',
        title: `Large source file (${formatBytes(asset.sizeBytes)})`,
        message: compressedByUnity
          ? `${asset.relativePath} is ${formatBytes(asset.sizeBytes)}. Unity compresses it on import, so this mostly affects repository size and import time, not the build.`
          : `${asset.relativePath} exceeds the ${config.maxFileSizeMB} MB threshold.`,
        suggestion: compressedByUnity
          ? 'Consider Git LFS for large source files.'
          : 'Inspect whether this file can be compressed, split, or streamed on demand.',
        files: [asset.relativePath],
        estimatedSavingsBytes: 0,
      });
    }

    // 3. Cross-platform filename safety (spaces, non-ASCII characters)
    if (config.checkNaming && !isPlatformIcon(asset.relativePath)) {
      const parts = asset.relativePath.split('/');
      const fileName = parts.pop() ?? asset.relativePath;

      let folder = '';
      for (const part of parts) {
        folder = folder ? `${folder}/${part}` : part;
        if (isUnsafeName(part)) {
          const files = unsafeFolders.get(folder) ?? [];
          files.push(asset.relativePath);
          unsafeFolders.set(folder, files);
          break; // report only the outermost problem folder
        }
      }

      if (isUnsafeName(fileName)) {
        issues.push(namingIssue(asset.relativePath, fileName, [asset.relativePath]));
      }
    }
  }

  for (const [folder, files] of unsafeFolders) {
    const name = folder.split('/').pop() ?? folder;
    const issue = namingIssue(folder + '/', name, files);
    issue.message = `Folder ${folder}/ (${files.length} asset${files.length === 1 ? '' : 's'}) contains characters that can cause path or build issues across Linux, Android, iOS, and Web builds.`;
    issues.push(issue);
  }

  return issues;
}

function namingIssue(path: string, name: string, files: string[]): AuditIssue {
  const hasSpaces = name.includes(' ');
  return {
    ruleId: 'general-unsafe-filename',
    severity: 'info',
    category: 'general',
    title: hasSpaces ? 'Name contains spaces' : 'Name contains non-ASCII / special characters',
    message: `${path} contains characters that can cause path or build issues across Linux, Android, iOS, and Web builds.`,
    suggestion: 'Use lowercase snake_case or kebab-case with ASCII letters, digits, underscores, or hyphens.',
    files,
    estimatedSavingsBytes: 0,
  };
}
