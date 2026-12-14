export type AssetCategory =
  | 'image'
  | 'audio'
  | 'model'
  | 'font'
  | 'video'
  | 'data'
  | 'shader'
  | 'other';

export type Severity = 'error' | 'warning' | 'info';

export interface ImageMetadata {
  width: number;
  height: number;
  format: string;
  channels: number;
  hasAlpha: boolean;
  isOpaqueAlpha: boolean;
  isPowerOfTwo: boolean;
}

export interface AudioMetadata {
  format: string;
  sampleRate?: number;
  channels?: number;
  bitDepth?: number;
  durationSeconds?: number;
}

export interface UnityAudioImport {
  kind: 'audio';
  /** 'Default' plus every platform whose override is enabled. */
  platforms: {
    platform: string;
    /** 0 = PCM, 1 = Vorbis, 2 = ADPCM, ... (AudioCompressionFormat) */
    compressionFormat: number;
    /** 0 = Preserve, 1 = Optimize, 2 = Override */
    sampleRateSetting: number;
    sampleRateOverride: number;
  }[];
}

export interface UnityTextureImport {
  kind: 'texture';
  /** 0 = Default, 8 = Sprite, ... (TextureImporterType) */
  textureType: number;
  /** 0 = None, 1 = ToNearest, 2 = ToLarger, 3 = ToSmaller */
  npotScale: number;
  /** 'Default' plus every platform whose override is enabled. */
  platforms: {
    platform: string;
    maxTextureSize: number;
    /** 0 = None (uncompressed), 1+ = compressed */
    compression: number;
  }[];
}

export type UnityImport = UnityAudioImport | UnityTextureImport;

export interface ScannedAsset {
  absolutePath: string;
  relativePath: string;
  name: string;
  ext: string;
  sizeBytes: number;
  category: AssetCategory;
  hash?: string;
  image?: ImageMetadata;
  audio?: AudioMetadata;
  /** Import settings from the sibling Unity .meta file, when there is one. */
  unity?: UnityImport;
}

export interface AuditIssue {
  ruleId: string;
  severity: Severity;
  category: 'duplicates' | 'textures' | 'audio' | 'general';
  title: string;
  message: string;
  suggestion: string;
  files: string[];
  estimatedSavingsBytes: number;
}

export interface CategoryStats {
  count: number;
  sizeBytes: number;
}

export interface AuditSummary {
  errors: number;
  warnings: number;
  infos: number;
  estimatedSavingsBytes: number;
  healthScore: number;
}

export interface AuditReport {
  toolVersion: string;
  rootDir: string;
  timestamp: string;
  durationMs: number;
  totalFiles: number;
  totalSizeBytes: number;
  categoryBreakdown: Record<AssetCategory, CategoryStats>;
  issues: AuditIssue[];
  summary: AuditSummary;
  assets: ScannedAsset[];
}

export interface AuditConfig {
  maxTextureSize: number;
  maxFileSizeMB: number;
  maxWavDurationSec: number;
  maxAudioSampleRate: number;
  checkPowerOfTwo: boolean;
  checkUnusedAlpha: boolean;
  checkNaming: boolean;
  ignoreDirs: string[];
  ignoreExtensions: string[];
}
