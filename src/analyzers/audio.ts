import { open } from 'node:fs/promises';
import type { AudioMetadata } from '../types.js';

async function readHeaderBytes(filePath: string, length: number): Promise<Buffer> {
  const handle = await open(filePath, 'r');
  try {
    const buffer = Buffer.alloc(length);
    const { bytesRead } = await handle.read(buffer, 0, length, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

function parseWavHeader(buf: Buffer): AudioMetadata | undefined {
  if (buf.length < 44) return undefined;
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    return undefined;
  }

  let offset = 12;
  let channels: number | undefined;
  let sampleRate: number | undefined;
  let byteRate: number | undefined;
  let bitDepth: number | undefined;
  let dataSize: number | undefined;

  while (offset + 8 <= buf.length) {
    const chunkId = buf.toString('ascii', offset, offset + 4);
    const chunkSize = buf.readUInt32LE(offset + 4);

    if (chunkId === 'fmt ' && offset + 24 <= buf.length) {
      channels = buf.readUInt16LE(offset + 10);
      sampleRate = buf.readUInt32LE(offset + 12);
      byteRate = buf.readUInt32LE(offset + 16);
      bitDepth = buf.readUInt16LE(offset + 22);
    } else if (chunkId === 'data') {
      dataSize = chunkSize;
      break;
    }

    // Chunks are word-aligned (even byte boundaries)
    const nextOffset = offset + 8 + chunkSize + (chunkSize % 2);
    if (nextOffset <= offset) break;
    offset = nextOffset;
  }

  const durationSeconds =
    dataSize !== undefined && byteRate && byteRate > 0 ? dataSize / byteRate : undefined;

  return {
    format: 'wav',
    channels,
    sampleRate,
    bitDepth,
    durationSeconds,
  };
}

function parseOggHeader(buf: Buffer): AudioMetadata | undefined {
  if (buf.length < 58) return undefined;
  if (buf.toString('ascii', 0, 4) !== 'OggS') return undefined;

  // Locate "\x01vorbis" identification header
  const vorbisIdx = buf.indexOf(Buffer.from('\x01vorbis', 'latin1'));
  if (vorbisIdx !== -1 && vorbisIdx + 16 <= buf.length) {
    const channels = buf.readUInt8(vorbisIdx + 11);
    const sampleRate = buf.readUInt32LE(vorbisIdx + 12);
    return {
      format: 'ogg',
      channels,
      sampleRate,
    };
  }

  // Check for OpusHead
  const opusIdx = buf.indexOf(Buffer.from('OpusHead', 'ascii'));
  if (opusIdx !== -1 && opusIdx + 16 <= buf.length) {
    const channels = buf.readUInt8(opusIdx + 9);
    const sampleRate = buf.readUInt32LE(opusIdx + 12);
    return {
      format: 'opus',
      channels,
      sampleRate,
    };
  }

  return { format: 'ogg' };
}

export async function analyzeAudio(
  filePath: string,
  ext: string
): Promise<AudioMetadata | undefined> {
  const lower = ext.toLowerCase();

  try {
    if (lower === '.wav') {
      const buf = await readHeaderBytes(filePath, 4096);
      return parseWavHeader(buf) ?? { format: 'wav' };
    }
    if (lower === '.ogg' || lower === '.opus') {
      const buf = await readHeaderBytes(filePath, 256);
      return parseOggHeader(buf) ?? { format: lower.slice(1) };
    }
    return { format: lower.slice(1) };
  } catch {
    return { format: lower.slice(1) };
  }
}
