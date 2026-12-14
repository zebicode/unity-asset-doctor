export { runAudit, TOOL_VERSION } from './rules/engine.js';
export { loadConfig, DEFAULT_CONFIG, CONFIG_FILENAME } from './config.js';
export { scanDirectory, classifyExtension } from './scanner.js';
export { renderTerminalReport } from './reporters/terminal.js';
export { renderHtmlReport } from './reporters/html.js';
export { renderJsonReport } from './reporters/json.js';
export type {
  AssetCategory,
  Severity,
  ImageMetadata,
  AudioMetadata,
  ScannedAsset,
  AuditIssue,
  CategoryStats,
  AuditSummary,
  AuditReport,
  AuditConfig,
} from './types.js';
