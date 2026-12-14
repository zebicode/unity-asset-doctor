import pc from 'picocolors';
import type { AssetCategory, AuditIssue, AuditReport } from '../types.js';
import { formatBytes } from '../utils/format.js';

const CATEGORY_LABELS: Record<AssetCategory, string> = {
  image: 'Images',
  audio: 'Audio',
  model: '3D Models',
  font: 'Fonts',
  video: 'Video',
  data: 'Data',
  shader: 'Shaders',
  other: 'Other',
};

function colorScore(score: number): string {
  const label = `${score}/100`;
  if (score >= 80) return pc.bold(pc.green(label));
  if (score >= 50) return pc.bold(pc.yellow(label));
  return pc.bold(pc.red(label));
}

function severityBadge(severity: AuditIssue['severity']): string {
  switch (severity) {
    case 'error':
      return pc.bgRed(pc.white(pc.bold(' ERR ')));
    case 'warning':
      return pc.bgYellow(pc.black(pc.bold(' WRN ')));
    case 'info':
      return pc.bgCyan(pc.black(pc.bold(' INF ')));
  }
}

function renderBar(ratio: number, width = 20): string {
  const filled = Math.round(Math.max(0, Math.min(1, ratio)) * width);
  return pc.cyan('█'.repeat(filled)) + pc.dim('░'.repeat(width - filled));
}

export function renderTerminalReport(
  report: AuditReport,
  options: { maxIssues?: number } = {}
): string {
  const lines: string[] = [];
  const maxIssues = options.maxIssues ?? 50;

  lines.push('');
  lines.push(
    pc.bold(pc.cyan('  UNITY ASSET DOCTOR')) +
      pc.dim(` v${report.toolVersion}`) +
      pc.dim(`  •  ${report.durationMs}ms`)
  );
  lines.push(pc.dim(`  Target: ${report.rootDir}`));
  lines.push(pc.dim('  ' + '─'.repeat(62)));

  // Overview metrics
  const savingsPct =
    report.totalSizeBytes > 0
      ? ((report.summary.estimatedSavingsBytes / report.totalSizeBytes) * 100).toFixed(1)
      : '0.0';

  lines.push(
    `  Health Score: ${colorScore(report.summary.healthScore)}    ` +
      `Assets: ${pc.bold(String(report.totalFiles))} (${pc.bold(formatBytes(report.totalSizeBytes))})`
  );

  if (report.summary.estimatedSavingsBytes > 0) {
    lines.push(
      `  Est. Savings: ${pc.bold(pc.green(`~${formatBytes(report.summary.estimatedSavingsBytes)}`))} ` +
        pc.green(`(${savingsPct}% of total asset size)`)
    );
  } else {
    lines.push(`  Est. Savings: ${pc.dim('0 B (looking clean!)')}`);
  }

  lines.push(
    `  Issues:       ${pc.red(`${report.summary.errors} errors`)}  ` +
      `${pc.yellow(`${report.summary.warnings} warnings`)}  ` +
      `${pc.cyan(`${report.summary.infos} info`)}`
  );

  // Category breakdown
  const nonEmptyCategories = (Object.entries(report.categoryBreakdown) as [
    AssetCategory,
    { count: number; sizeBytes: number },
  ][])
    .filter(([, stats]) => stats.count > 0)
    .sort((a, b) => b[1].sizeBytes - a[1].sizeBytes);

  if (nonEmptyCategories.length > 0) {
    lines.push('');
    lines.push(pc.bold('  Asset Breakdown'));
    for (const [cat, stats] of nonEmptyCategories) {
      const ratio = report.totalSizeBytes > 0 ? stats.sizeBytes / report.totalSizeBytes : 0;
      const label = CATEGORY_LABELS[cat].padEnd(10);
      const countStr = `${stats.count} files`.padStart(10);
      const sizeStr = formatBytes(stats.sizeBytes).padStart(10);
      lines.push(`  ${pc.dim(label)} ${renderBar(ratio)} ${sizeStr} ${pc.dim(`(${countStr.trim()})`)}`);
    }
  }

  // Issues list
  lines.push('');
  if (report.issues.length === 0) {
    lines.push(pc.green('  ✔ No issues found! Your game assets are in great shape.'));
    lines.push('');
    return lines.join('\n');
  }

  lines.push(pc.bold(`  Findings (${report.issues.length})`));
  lines.push('');

  const displayed = report.issues.slice(0, maxIssues);
  for (const issue of displayed) {
    const savingsTag =
      issue.estimatedSavingsBytes > 0
        ? pc.green(`  [save ~${formatBytes(issue.estimatedSavingsBytes)}]`)
        : '';

    lines.push(
      `  ${severityBadge(issue.severity)} ${pc.bold(issue.title)}${savingsTag} ${pc.dim(`(${issue.ruleId})`)}`
    );
    lines.push(`        ${issue.message}`);

    if (issue.files.length > 1) {
      for (const file of issue.files.slice(0, 5)) {
        lines.push(`        ${pc.dim('•')} ${pc.white(file)}`);
      }
      if (issue.files.length > 5) {
        lines.push(pc.dim(`        ... and ${issue.files.length - 5} more`));
      }
    }

    lines.push(`        ${pc.dim('Tip:')} ${pc.italic(pc.dim(issue.suggestion))}`);
    lines.push('');
  }

  if (report.issues.length > maxIssues) {
    lines.push(
      pc.dim(
        `  ... ${report.issues.length - maxIssues} more issues hidden. Use --html or --json to view all.`
      )
    );
    lines.push('');
  }

  return lines.join('\n');
}
