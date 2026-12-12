import { REVIEW_LIMITS, ReviewAttachmentInput } from './review';

const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read image'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read image'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Invalid image file'));
    img.src = src;
  });
}

export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return 0;
  const b64 = dataUrl.slice(commaIdx + 1);
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
}

/**
 * Compresses/resizes user-selected screenshots cleanly in the browser so phone
 * screenshots stay crisp and always fit safely within email attachment limits.
 */
export async function prepareScreenshotAttachment(file: File): Promise<ReviewAttachmentInput> {
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    throw new Error('UNSUPPORTED_IMAGE_FORMAT');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const maxChars = REVIEW_LIMITS.FIRESTORE_MAX_DATA_URL_CHARS - 20_000; // 360,000 chars

  // If already a small valid PNG/JPEG/WebP fitting safely inside Firestore & email limits, keep original
  if (rawDataUrl.length > 0 && rawDataUrl.length <= maxChars) {
    return {
      filename: (file.name || 'screenshot.png').slice(0, 60),
      dataUrl: rawDataUrl,
    };
  }

  const img = await loadImageElement(rawDataUrl);
  const dimensions = [1080, 840];
  const qualities = [0.78, 0.62, 0.46, 0.34];

  for (const maxDim of dimensions) {
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round((img.width || 1) * scale));
    const height = Math.max(1, Math.round((img.height || 1) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('CANVAS_UNAVAILABLE');
    }
    ctx.drawImage(img, 0, 0, width, height);

    for (const q of qualities) {
      const compressed = canvas.toDataURL('image/jpeg', q);
      if (
        compressed.length <= maxChars &&
        estimateDataUrlBytes(compressed) <= REVIEW_LIMITS.MAX_IMAGE_BYTES
      ) {
        const baseName =
          (file.name || 'screenshot').replace(/\.[^.]+$/, '').slice(0, 48) || 'screenshot';
        return {
          filename: `${baseName}.jpg`,
          dataUrl: compressed,
        };
      }
    }
  }

  throw new Error('ATTACHMENT_TOO_LARGE');
}
