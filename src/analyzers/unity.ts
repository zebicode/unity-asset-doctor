import { readFile, stat } from 'node:fs/promises';
import type { UnityAudioImport, UnityImport, UnityTextureImport } from '../types.js';

/**
 * Unity stores each asset's import settings in a sibling `<file>.meta` file.
 * Those settings decide what actually ends up in a build: a 30 MB WAV imported
 * as Vorbis is ~3 MB in the build, and a 8192px PNG with Max Size 2048 ships at
 * 2048px. Rules use this to avoid reporting problems Unity already solves.
 */

const MAX_META_BYTES = 4 * 1024 * 1024;

type YamlValue = string | YamlMap | YamlValue[];
interface YamlMap {
  [key: string]: YamlValue;
}

interface Line {
  indent: number;
  text: string;
}

const KEY_RE = /^([^:]+?):(?:\s+(.*))?$/;

/**
 * Parses the small YAML subset Unity writes in .meta files: nested maps,
 * block lists (written at the same indent as their key), and scalar values.
 * Flow values such as `{x: 0, y: 0}` are kept as raw strings.
 */
export function parseUnityYaml(text: string): YamlMap {
  const lines: Line[] = [];
  for (const raw of text.split(/\r?\n/)) {
    if (raw.trim() === '' || raw.startsWith('%') || raw.startsWith('---')) continue;
    const indent = raw.length - raw.trimStart().length;
    lines.push({ indent, text: raw.trim() });
  }

  let i = 0;

  function parseMap(indent: number): YamlMap {
    const map: YamlMap = {};
    while (i < lines.length) {
      const line = lines[i];
      if (line.indent < indent) break;
      if (line.indent > indent || line.text.startsWith('- ')) {
        // Continuation of a wrapped scalar, or a list we did not expect here: skip.
        if (line.indent === indent && line.text.startsWith('- ')) break;
        i++;
        continue;
      }

      const match = KEY_RE.exec(line.text);
      i++;
      if (!match) continue;

      const key = match[1].trim();
      const value = match[2];
      if (value !== undefined && value !== '') {
        map[key] = value.trim();
        continue;
      }

      const next = lines[i];
      if (next && next.indent > indent) {
        map[key] = next.text.startsWith('- ') ? parseList(next.indent) : parseMap(next.indent);
      } else if (next && next.indent === indent && next.text.startsWith('- ')) {
        map[key] = parseList(indent);
      } else {
        map[key] = '';
      }
    }
    return map;
  }

  function parseList(indent: number): YamlValue[] {
    const list: YamlValue[] = [];
    while (i < lines.length) {
      const line = lines[i];
      if (line.indent !== indent || !line.text.startsWith('- ')) break;
      // "- key: value" starts a map whose keys sit two columns further in.
      lines[i] = { indent: indent + 2, text: line.text.slice(2) };
      list.push(parseMap(indent + 2));
    }
    return list;
  }

  return parseMap(0);
}

function asMap(value: YamlValue | undefined): YamlMap | undefined {
  return value !== undefined && typeof value === 'object' && !Array.isArray(value) ? value : undefined;
}

function asNumber(value: YamlValue | undefined, fallback: number): number {
  if (typeof value !== 'string') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function readAudioSettings(platform: string, settings: YamlMap) {
  return {
    platform,
    compressionFormat: asNumber(settings.compressionFormat, 1),
    sampleRateSetting: asNumber(settings.sampleRateSetting, 0),
    sampleRateOverride: asNumber(settings.sampleRateOverride, 0),
  };
}

export function interpretUnityMeta(doc: YamlMap): UnityImport | undefined {
  const audio = asMap(doc.AudioImporter);
  if (audio) {
    const result: UnityAudioImport = { kind: 'audio', platforms: [] };
    const defaults = asMap(audio.defaultSettings);
    if (defaults) result.platforms.push(readAudioSettings('Default', defaults));

    // Unity only writes platforms whose override checkbox is ticked.
    const overrides = asMap(audio.platformSettingOverrides);
    if (overrides) {
      for (const [platform, value] of Object.entries(overrides)) {
        const settings = asMap(value);
        if (settings) result.platforms.push(readAudioSettings(platform, settings));
      }
    }
    return result.platforms.length > 0 ? result : undefined;
  }

  const texture = asMap(doc.TextureImporter);
  if (texture) {
    const result: UnityTextureImport = {
      kind: 'texture',
      textureType: asNumber(texture.textureType, 0),
      npotScale: asNumber(texture.nPOTScale, 1),
      platforms: [],
    };

    const platformSettings = texture.platformSettings;
    if (Array.isArray(platformSettings)) {
      for (const item of platformSettings) {
        const settings = asMap(item);
        if (!settings) continue;
        const target = typeof settings.buildTarget === 'string' ? settings.buildTarget : 'Unknown';
        const isDefault = target === 'DefaultTexturePlatform';
        // Non-default platforms only matter when their override is enabled.
        if (!isDefault && asNumber(settings.overridden, 0) !== 1) continue;
        result.platforms.push({
          platform: isDefault ? 'Default' : target,
          maxTextureSize: asNumber(settings.maxTextureSize, 2048),
          compression: asNumber(settings.textureCompression, 1),
        });
      }
    }

    // Very old .meta files have no platformSettings list.
    if (!result.platforms.some((p) => p.platform === 'Default')) {
      result.platforms.unshift({
        platform: 'Default',
        maxTextureSize: asNumber(texture.maxTextureSize, 2048),
        compression: 1,
      });
    }
    return result;
  }

  return undefined;
}

/** Reads `<assetPath>.meta` if it exists. Returns undefined outside Unity projects. */
export async function readUnityImport(assetPath: string): Promise<UnityImport | undefined> {
  const metaPath = `${assetPath}.meta`;
  try {
    const info = await stat(metaPath);
    if (!info.isFile() || info.size > MAX_META_BYTES) return undefined;
    const text = await readFile(metaPath, 'utf-8');
    return interpretUnityMeta(parseUnityYaml(text));
  } catch {
    return undefined;
  }
}

// ---------------------------------------------------------------------------
// Helpers the rules use to predict what Unity does with a texture.

const NPOT_NONE = 0;
const NPOT_TO_NEAREST = 1;
const NPOT_TO_LARGER = 2;
const NPOT_TO_SMALLER = 3;

function isPowerOfTwo(n: number): boolean {
  return n > 0 && (n & (n - 1)) === 0;
}

function scalePot(n: number, mode: number): number {
  if (isPowerOfTwo(n)) return n;
  const lower = 2 ** Math.floor(Math.log2(n));
  const upper = lower * 2;
  if (mode === NPOT_TO_LARGER) return upper;
  if (mode === NPOT_TO_SMALLER) return lower;
  return n - lower < upper - n ? lower : upper;
}

/**
 * Size Unity imports the texture at on one platform: first the Non-Power-of-2
 * rescale (ignored for sprites, which Unity keeps at their size), then Max Size.
 * Verified against Unity 6: 4096x8192 @ Max 2048 → 1024x2048; 300x120 default
 * texture → 256x128; 300x120 sprite → 300x120.
 */
export function importedSize(
  width: number,
  height: number,
  importSettings: UnityTextureImport,
  maxTextureSize: number
): { width: number; height: number } {
  let w = width;
  let h = height;

  const keepsNpot = importSettings.textureType === UNITY_TEXTURE_TYPE_SPRITE || importSettings.npotScale === NPOT_NONE;
  if (!keepsNpot && (importSettings.npotScale === NPOT_TO_NEAREST || importSettings.npotScale === NPOT_TO_LARGER || importSettings.npotScale === NPOT_TO_SMALLER)) {
    w = scalePot(w, importSettings.npotScale);
    h = scalePot(h, importSettings.npotScale);
  }

  const largest = Math.max(w, h);
  if (largest > maxTextureSize) {
    const scale = maxTextureSize / largest;
    w = Math.max(1, Math.round(w * scale));
    h = Math.max(1, Math.round(h * scale));
  }

  return { width: w, height: h };
}

export const UNITY_TEXTURE_TYPE_SPRITE = 8;
export const UNITY_AUDIO_PCM = 0;
export const UNITY_TEXTURE_COMPRESSION_NONE = 0;
export const UNITY_SAMPLE_RATE_OPTIMIZE = 1;
export const UNITY_SAMPLE_RATE_OVERRIDE = 2;
