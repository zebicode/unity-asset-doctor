#!/usr/bin/env node
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Command } from 'commander';
import pc from 'picocolors';
import { CONFIG_FILENAME, DEFAULT_CONFIG, loadConfig } from './config.js';
import { runAudit, TOOL_VERSION } from './rules/engine.js';
import { renderTerminalReport } from './reporters/terminal.js';
import { renderHtmlReport } from './reporters/html.js';
import { renderJsonReport } from './reporters/json.js';
import type { AuditConfig } from './types.js';

const program = new Command();

program
  .name('unity-asset-doctor')
  .description(
    'Game asset auditor that reads Unity import settings (also works on any asset folder)'
  )
  .version(TOOL_VERSION);

program
  .command('audit', { isDefault: true })
  .description('Scan a game project directory and audit its assets')
  .argument('[dir]', 'Target directory to scan', '.')
  .option('--html [file]', 'Generate an interactive HTML report')
  .option('--json [file]', 'Output JSON report (to stdout if no file path is given)')
  .option('--max-texture <px>', 'Maximum texture width/height in pixels', (v) =>
    parseInt(v, 10)
  )
  .option('--max-file-mb <mb>', 'Maximum single asset file size in MB', (v) =>
    parseFloat(v)
  )
  .option('--no-pot', 'Disable Non-Power-of-Two texture checks')
  .option('--no-alpha', 'Disable unused opaque alpha channel checks')
  .option('--no-naming', 'Disable cross-platform filename safety checks')
  .option('--fail-on-error', 'Exit with code 1 if any error-level issues are found')
  .action(async (dir: string, opts) => {
    const targetDir = resolve(dir);
    const overrides: Partial<AuditConfig> = {};

    if (typeof opts.maxTexture === 'number' && !Number.isNaN(opts.maxTexture)) {
      overrides.maxTextureSize = opts.maxTexture;
    }
    if (typeof opts.maxFileMb === 'number' && !Number.isNaN(opts.maxFileMb)) {
      overrides.maxFileSizeMB = opts.maxFileMb;
    }
    if (opts.pot === false) overrides.checkPowerOfTwo = false;
    if (opts.alpha === false) overrides.checkUnusedAlpha = false;
    if (opts.naming === false) overrides.checkNaming = false;

    const config = await loadConfig(targetDir, overrides);
    const report = await runAudit(targetDir, config);

    if (opts.json === true) {
      process.stdout.write(renderJsonReport(report) + '\n');
    } else {
      process.stdout.write(renderTerminalReport(report));
      if (typeof opts.json === 'string') {
        const jsonPath = resolve(opts.json);
        await writeFile(jsonPath, renderJsonReport(report), 'utf-8');
        console.log(pc.dim(`  JSON report saved to: ${jsonPath}`));
      }
    }

    if (opts.html) {
      const htmlPath = resolve(
        typeof opts.html === 'string' ? opts.html : 'unity-asset-doctor-report.html'
      );
      await writeFile(htmlPath, renderHtmlReport(report), 'utf-8');
      if (opts.json !== true) {
        console.log(pc.green(`  HTML report saved to: ${htmlPath}\n`));
      }
    }

    if (opts.failOnError && report.summary.errors > 0) {
      process.exitCode = 1;
    }
  });

program
  .command('init')
  .description(`Create a ${CONFIG_FILENAME} configuration file`)
  .argument('[dir]', 'Target directory', '.')
  .action(async (dir: string) => {
    const outPath = resolve(dir, CONFIG_FILENAME);
    await writeFile(outPath, JSON.stringify(DEFAULT_CONFIG, null, 2) + '\n', 'utf-8');
    console.log(pc.green(`Created ${outPath}`));
  });

program.parseAsync(process.argv).catch((err: unknown) => {
  console.error(pc.red(`Error: ${err instanceof Error ? err.message : String(err)}`));
  process.exit(1);
});
