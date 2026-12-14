import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import {
  DEFAULT_CONFIG,
  runAudit,
  renderTerminalReport,
  renderHtmlReport,
  renderJsonReport,
} from '../src/index.js';

function createWavBuffer(sampleRate: number, durationSec: number, channels = 1, bitDepth = 16): Buffer {
  const bytesPerSample = bitDepth / 8;
  const numSamples = Math.floor(sampleRate * durationSec);
  const dataSize = numSamples * channels * bytesPerSample;
  const buf = Buffer.alloc(44 + dataSize);

  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16); // PCM fmt chunk size
  buf.writeUInt16LE(1, 20); // PCM format
  buf.writeUInt16LE(channels, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * channels * bytesPerSample, 28); // byte rate
  buf.writeUInt16LE(channels * bytesPerSample, 32); // block align
  buf.writeUInt16LE(bitDepth, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(dataSize, 40);

  return buf;
}

describe('Unity Asset Doctor audit engine', () => {
  let fixtureDir: string;

  beforeAll(async () => {
    fixtureDir = await mkdtemp(join(tmpdir(), 'asset-doctor-test-'));
    await mkdir(join(fixtureDir, 'textures'), { recursive: true });
    await mkdir(join(fixtureDir, 'audio'), { recursive: true });
    await mkdir(join(fixtureDir, 'ui'), { recursive: true });
    await mkdir(join(fixtureDir, 'Library'), { recursive: true });

    // 1. Clean 256x256 POT texture with real transparency (alpha = 0.5)
    const cleanPng = await sharp({
      create: {
        width: 256,
        height: 256,
        channels: 4,
        background: { r: 40, g: 120, b: 220, alpha: 0.5 },
      },
    })
      .png()
      .toBuffer();
    await writeFile(join(fixtureDir, 'textures', 'hero_clean.png'), cleanPng);

    // 2. Duplicate of hero_clean.png
    await writeFile(join(fixtureDir, 'ui', 'hero_copy.png'), cleanPng);

    // 3. Non-POT (300x200) RGBA PNG where alpha is completely opaque (255)
    const npotOpaquePng = await sharp({
      create: {
        width: 300,
        height: 200,
        channels: 4,
        background: { r: 200, g: 80, b: 60, alpha: 1 },
      },
    })
      .png()
      .toBuffer();
    await writeFile(join(fixtureDir, 'textures', 'Enemy Sprite.png'), npotOpaquePng);

    // 4. Oversized 4096x2048 texture (RGB)
    const oversizedPng = await sharp({
      create: {
        width: 4096,
        height: 2048,
        channels: 3,
        background: { r: 15, g: 25, b: 35 },
      },
    })
      .png({ compressionLevel: 9 })
      .toBuffer();
    await writeFile(join(fixtureDir, 'textures', 'skybox_4k.png'), oversizedPng);

    // 5. Long high-sample-rate WAV (8s @ 96kHz)
    const longWav = createWavBuffer(96000, 8, 1, 16);
    await writeFile(join(fixtureDir, 'audio', 'boss_theme.wav'), longWav);

    // 6. Short clean SFX WAV (0.5s @ 44.1kHz)
    const shortSfx = createWavBuffer(44100, 0.5, 1, 16);
    await writeFile(join(fixtureDir, 'audio', 'click_sfx.wav'), shortSfx);

    // 7. Empty 0-byte file
    await writeFile(join(fixtureDir, 'textures', 'corrupted_empty.png'), Buffer.alloc(0));

    // 8. Ignored engine files (.meta and Library/ cache)
    await writeFile(join(fixtureDir, 'textures', 'hero_clean.png.meta'), 'guid: 12345');
    await writeFile(join(fixtureDir, 'Library', 'cached_texture.png'), cleanPng);
  });

  afterAll(async () => {
    await rm(fixtureDir, { recursive: true, force: true });
  });

  it('detects duplicates, texture issues, audio issues, and ignores engine metadata', async () => {
    const report = await runAudit(fixtureDir, DEFAULT_CONFIG);

    // Should scan exactly 7 real assets (ignoring .meta and Library/)
    expect(report.totalFiles).toBe(7);

    const ruleIds = new Set(report.issues.map((i) => i.ruleId));
    expect(ruleIds.has('duplicate-asset')).toBe(true);
    expect(ruleIds.has('texture-oversized')).toBe(true);
    expect(ruleIds.has('texture-non-pot')).toBe(true);
    expect(ruleIds.has('texture-unused-alpha')).toBe(true);
    expect(ruleIds.has('audio-uncompressed-wav')).toBe(true);
    expect(ruleIds.has('audio-high-sample-rate')).toBe(true);
    expect(ruleIds.has('general-empty-file')).toBe(true);
    expect(ruleIds.has('general-unsafe-filename')).toBe(true);

    // Short clean SFX should not trigger audio issues
    const sfxIssues = report.issues.filter((i) => i.files.includes('audio/click_sfx.wav'));
    expect(sfxIssues).toHaveLength(0);

    // Savings and health score sanity checks
    expect(report.summary.estimatedSavingsBytes).toBeGreaterThan(0);
    expect(report.summary.healthScore).toBeGreaterThanOrEqual(0);
    expect(report.summary.healthScore).toBeLessThan(100);

    // Reporters produce valid output
    const term = renderTerminalReport(report);
    expect(term).toContain('ASSET DOCTOR');
    expect(term).toContain('Health Score');

    const html = renderHtmlReport(report);
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('Asset Doctor');
    expect(html).toContain('boss_theme.wav');

    const json = JSON.parse(renderJsonReport(report));
    expect(json.totalFiles).toBe(7);
  });
});
