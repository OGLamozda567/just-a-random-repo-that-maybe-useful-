import fs from 'node:fs';
import path from 'node:path';
import type { PhotoMeta } from './schema.js';

/**
 * Pure TypeScript PNG / JPEG dimension parser so photo aspect-ratio QA works
 * offline with zero native C++ image dependencies.
 */
export function inspectImageFile(filePath: string): PhotoMeta {
  const abs = path.resolve(filePath);
  const buf = fs.readFileSync(abs);
  const ext = path.extname(abs).toLowerCase();

  // PNG signature: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf.length >= 24 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    return {
      path: abs,
      mimeType: 'image/png',
      width,
      height,
      aspectRatio: height > 0 ? Number((width / height).toFixed(4)) : undefined,
    };
  }

  // JPEG signature: FF D8
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let offset = 2;
    while (offset + 4 < buf.length) {
      if (buf[offset] !== 0xff) break;
      const marker = buf[offset + 1];
      // SOF0..SOF3, SOF5..SOF7, SOF9..SOF11, SOF13..SOF15
      const isSof =
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf);
      if (isSof && offset + 9 <= buf.length) {
        const height = buf.readUInt16BE(offset + 5);
        const width = buf.readUInt16BE(offset + 7);
        return {
          path: abs,
          mimeType: 'image/jpeg',
          width,
          height,
          aspectRatio: height > 0 ? Number((width / height).toFixed(4)) : undefined,
        };
      }
      if (marker === 0xd9 || marker === 0xda) break;
      const segmentLen = buf.readUInt16BE(offset + 2);
      if (segmentLen < 2) break;
      offset += 2 + segmentLen;
    }
  }

  return {
    path: abs,
    mimeType: ext === '.png' ? 'image/png' : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : undefined,
  };
}

export function checkPhotoAspectRatio(
  meta: PhotoMeta | undefined,
  expectedRatio: number, // e.g. 0.75 for 30x40mm or 3x4cm
  tolerance = 0.12
): { ok: boolean; reason: string } {
  if (!meta || !meta.path || !fs.existsSync(meta.path)) {
    return { ok: false, reason: 'Photo file missing or path does not exist.' };
  }
  if (!meta.width || !meta.height || !meta.aspectRatio) {
    return { ok: false, reason: 'Could not read image dimensions (expected PNG or JPEG).' };
  }
  if (meta.width < 200 || meta.height < 250) {
    return {
      ok: false,
      reason: `Photo resolution too low (${meta.width}x${meta.height}px); expected at least 200x250px for print quality.`,
    };
  }
  const diff = Math.abs(meta.aspectRatio - expectedRatio);
  if (diff > tolerance) {
    return {
      ok: false,
      reason: `Photo aspect ratio ${meta.aspectRatio.toFixed(2)} (${meta.width}x${meta.height}) deviates from standard ${expectedRatio.toFixed(2)} (3:4 portrait).`,
    };
  }
  return {
    ok: true,
    reason: `Photo ${meta.width}x${meta.height}px (ratio ${meta.aspectRatio.toFixed(2)}) matches portrait spec.`,
  };
}
