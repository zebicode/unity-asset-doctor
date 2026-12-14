import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { AuditConfig } from './types.js';

export const DEFAULT_CONFIG: AuditConfig = {
  maxTextureSize: 2048,
  maxFileSizeMB: 10,
  maxWavDurationSec: 5,
  maxAudioSampleRate: 48000,
  checkPowerOfTwo: true,
  checkUnusedAlpha: true,
  checkNaming: true,
  ignoreDirs: [
    '.git',
    '.svn',
    'node_modules',
    'dist',
    'build',
    'Library',
    'Temp',
    'Obj',
    'Logs',
    '.godot',
    '.import',
    'Intermediate',
    'Saved',
    'DerivedDataCache',
    'Binaries',
    '.vscode',
    '.idea',
  ],
  ignoreExtensions: [
    '.meta',
    '.import',
    '.uid',
    '.ds_store',
    '.csproj',
    '.sln',
    '.user',
    '.log',
    '.tmp',
  ],
};

export const CONFIG_FILENAME = '.assetdoctorrc.json';

export async function loadConfig(
  rootDir: string,
  overrides?: Partial<AuditConfig>
): Promise<AuditConfig> {
  let fileConfig: Partial<AuditConfig> = {};

  try {
    const raw = await readFile(join(rootDir, CONFIG_FILENAME), 'utf-8');
    fileConfig = JSON.parse(raw) as Partial<AuditConfig>;
  } catch {
    // No config file found; fall back to defaults
  }

  return {
    ...DEFAULT_CONFIG,
    ...fileConfig,
    ...overrides,
    ignoreDirs: [
      ...new Set([
        ...DEFAULT_CONFIG.ignoreDirs,
        ...(fileConfig.ignoreDirs ?? []),
        ...(overrides?.ignoreDirs ?? []),
      ]),
    ],
    ignoreExtensions: [
      ...new Set([
        ...DEFAULT_CONFIG.ignoreExtensions,
        ...(fileConfig.ignoreExtensions ?? []),
        ...(overrides?.ignoreExtensions ?? []),
      ]),
    ],
  };
}
