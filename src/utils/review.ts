export type ReviewCategory = 'praise' | 'suggestion' | 'bug' | 'question';

export interface ReviewAttachmentInput {
  filename: string;
  dataUrl: string;
}

export interface ReviewSubmissionInput {
  rating: number;
  category: ReviewCategory;
  message: string;
  senderName?: string;
  replyEmail?: string;
  lang?: 'si' | 'en';
  workspaceMode?: 'personal' | 'business';
  appVersion?: string;
  attachments?: ReviewAttachmentInput[];
}

export interface ValidatedAttachment {
  filename: string;
  contentType: 'image/png' | 'image/jpeg' | 'image/webp';
  base64Content: string;
  byteLength: number;
}

export interface ValidatedReview {
  rating: number;
  category: ReviewCategory;
  message: string;
  senderName: string;
  replyEmail: string;
  lang: 'si' | 'en';
  workspaceMode: 'personal' | 'business';
  appVersion: string;
  attachments: ValidatedAttachment[];
}

export interface DirectReviewRecord {
  id: string;
  rating: number;
  category: ReviewCategory;
  message: string;
  senderName: string;
  replyEmail: string;
  lang: 'si' | 'en';
  workspaceMode: 'personal' | 'business';
  appVersion: string;
  attachmentCount: number;
  attachments: ReviewAttachmentInput[];
  status: 'new' | 'read';
  createdAtIso: string;
}

export const REVIEW_LIMITS = {
  MESSAGE_MIN: 3,
  MESSAGE_MAX: 2000,
  NAME_MAX: 60,
  EMAIL_MAX: 100,
  VERSION_MAX: 32,
  MAX_ATTACHMENTS: 2,
  MAX_IMAGE_BYTES: 900 * 1024, // 900 KB per screenshot for email
  FIRESTORE_MAX_DATA_URL_CHARS: 380_000, // Keeps 2 screenshots safely under Firestore's 1MB doc limit
} as const;

export const VALID_REVIEW_CATEGORIES: readonly ReviewCategory[] = [
  'praise',
  'suggestion',
  'bug',
  'question',
] as const;

const SAFE_EMAIL_REGEX = /^[^\s@<>()[\]\\,;:"'\r\n]+@[^\s@<>()[\]\\,;:"'\r\n]+\.[^\s@<>()[\]\\,;:"'\r\n]{2,}$/;
const DATA_URL_REGEX = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/;

function stripHeaderBreaks(val: string): string {
  return val.replace(/[\r\n\t]+/g, ' ').trim();
}

export function sanitizeAttachmentFilename(rawName: unknown, contentType: string, index: number): string {
  const extMap: Record<string, string> = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/webp': 'webp',
  };
  const fallbackExt = extMap[contentType] || 'png';
  if (typeof rawName !== 'string' || !rawName.trim()) {
    return `screenshot-${index + 1}.${fallbackExt}`;
  }
  const base = rawName
    .trim()
    .replace(/^.*[\\/]/, '')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 60);
  if (!base || base === '.' || base === '..') {
    return `screenshot-${index + 1}.${fallbackExt}`;
  }
  return base;
}

function hasValidImageMagicBytes(
  base64: string,
  contentType: 'image/png' | 'image/jpeg' | 'image/webp',
): boolean {
  try {
    const headerSlice = base64.slice(0, 24);
    const bytes = Uint8Array.from(atob(headerSlice), (ch) => ch.charCodeAt(0));
    if (contentType === 'image/png') {
      return bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
    }
    if (contentType === 'image/jpeg') {
      return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    }
    if (contentType === 'image/webp') {
      return (
        bytes.length >= 12 &&
        bytes[0] === 0x52 && // R
        bytes[1] === 0x49 && // I
        bytes[2] === 0x46 && // F
        bytes[3] === 0x46 && // F
        bytes[8] === 0x57 && // W
        bytes[9] === 0x45 && // E
        bytes[10] === 0x42 && // B
        bytes[11] === 0x50 // P
      );
    }
    return false;
  } catch {
    return false;
  }
}

function computeDecodedBase64Bytes(base64: string): number {
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

export function validateReviewPayload(
  raw: unknown,
): { ok: true; data: ValidatedReview } | { ok: false; errorCode: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, errorCode: 'INVALID_PAYLOAD' };
  }

  const obj = raw as Record<string, unknown>;
  const ratingNum = Number(obj.rating);
  if (!Number.isInteger(ratingNum) || ratingNum < 1 || ratingNum > 5) {
    return { ok: false, errorCode: 'INVALID_RATING' };
  }

  const category = obj.category;
  if (typeof category !== 'string' || !VALID_REVIEW_CATEGORIES.includes(category as ReviewCategory)) {
    return { ok: false, errorCode: 'INVALID_CATEGORY' };
  }

  if (typeof obj.message !== 'string') {
    return { ok: false, errorCode: 'INVALID_MESSAGE' };
  }
  const message = obj.message.trim().slice(0, REVIEW_LIMITS.MESSAGE_MAX);
  if (message.length < REVIEW_LIMITS.MESSAGE_MIN) {
    return { ok: false, errorCode: 'MESSAGE_TOO_SHORT' };
  }

  const senderName =
    typeof obj.senderName === 'string'
      ? stripHeaderBreaks(obj.senderName).slice(0, REVIEW_LIMITS.NAME_MAX)
      : '';

  const replyEmailRaw =
    typeof obj.replyEmail === 'string'
      ? stripHeaderBreaks(obj.replyEmail).slice(0, REVIEW_LIMITS.EMAIL_MAX)
      : '';
  if (replyEmailRaw && !SAFE_EMAIL_REGEX.test(replyEmailRaw)) {
    return { ok: false, errorCode: 'INVALID_REPLY_EMAIL' };
  }

  const lang = obj.lang === 'en' ? 'en' : 'si';
  const workspaceMode = obj.workspaceMode === 'business' ? 'business' : 'personal';
  const appVersion =
    typeof obj.appVersion === 'string'
      ? stripHeaderBreaks(obj.appVersion).slice(0, REVIEW_LIMITS.VERSION_MAX)
      : '2.0';

  const rawAttachments = Array.isArray(obj.attachments) ? obj.attachments : [];
  if (rawAttachments.length > REVIEW_LIMITS.MAX_ATTACHMENTS) {
    return { ok: false, errorCode: 'TOO_MANY_ATTACHMENTS' };
  }

  const attachments: ValidatedAttachment[] = [];
  for (let i = 0; i < rawAttachments.length; i += 1) {
    const item = rawAttachments[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { ok: false, errorCode: 'INVALID_ATTACHMENT' };
    }
    const rec = item as Record<string, unknown>;
    if (typeof rec.dataUrl !== 'string') {
      return { ok: false, errorCode: 'INVALID_ATTACHMENT' };
    }
    const match = DATA_URL_REGEX.exec(rec.dataUrl.trim());
    if (!match) {
      return { ok: false, errorCode: 'UNSUPPORTED_IMAGE_FORMAT' };
    }
    const contentType = match[1] as 'image/png' | 'image/jpeg' | 'image/webp';
    const base64Content = match[2];
    const byteLength = computeDecodedBase64Bytes(base64Content);
    if (byteLength <= 0 || byteLength > REVIEW_LIMITS.MAX_IMAGE_BYTES) {
      return { ok: false, errorCode: 'ATTACHMENT_TOO_LARGE' };
    }
    if (!hasValidImageMagicBytes(base64Content, contentType)) {
      return { ok: false, errorCode: 'INVALID_IMAGE_BYTES' };
    }
    attachments.push({
      filename: sanitizeAttachmentFilename(rec.filename, contentType, i),
      contentType,
      base64Content,
      byteLength,
    });
  }

  return {
    ok: true,
    data: {
      rating: ratingNum,
      category: category as ReviewCategory,
      message,
      senderName,
      replyEmail: replyEmailRaw,
      lang,
      workspaceMode,
      appVersion: appVersion || '2.0',
      attachments,
    },
  };
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const CATEGORY_TITLES: Record<ReviewCategory, string> = {
  praise: 'App Review',
  suggestion: 'Feature Idea / Suggestion',
  bug: 'Bug Report',
  question: 'Question / Help',
};

export function buildReviewEmailContent(review: ValidatedReview): {
  subject: string;
  text: string;
  html: string;
} {
  const stars = `${'★'.repeat(review.rating)}${'☆'.repeat(5 - review.rating)}`;
  const catLabel = CATEGORY_TITLES[review.category];
  const subject = stripHeaderBreaks(
    `[Wiyadam Guide] ${stars} (${review.rating}/5) · ${catLabel}`,
  );

  const lines = [
    `New Direct Review — Wiyadam Guide`,
    `Rating: ${review.rating}/5 (${stars})`,
    `Category: ${catLabel}`,
    `Mode: ${review.workspaceMode} · Language: ${review.lang} · Version: ${review.appVersion}`,
    `Sender: ${review.senderName || 'Anonymous User'}`,
    `Reply Email: ${review.replyEmail || 'Not provided'}`,
    `Screenshots Attached: ${review.attachments.length}`,
    '',
    'Message:',
    review.message,
  ];
  const text = lines.join('\n');

  const safeMsgHtml = escapeHtml(review.message).replace(/\n/g, '<br />');
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; color: #0f172a;">
      <div style="background: #0B7A75; color: #ffffff; padding: 16px 20px; border-radius: 12px 12px 0 0;">
        <h2 style="margin: 0; font-size: 18px;">Wiyadam Guide · Direct Review</h2>
        <p style="margin: 4px 0 0; font-size: 13px; opacity: 0.9;">${escapeHtml(catLabel)} · ${escapeHtml(stars)} (${review.rating}/5)</p>
      </div>
      <div style="border: 1px solid #e2e8f0; border-top: none; padding: 20px; border-radius: 0 0 12px 12px; background: #ffffff;">
        <p style="margin: 0 0 12px; font-size: 14px; line-height: 1.6; white-space: normal;">${safeMsgHtml}</p>
        <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 16px 0;" />
        <table style="width: 100%; font-size: 12px; color: #475569; border-collapse: collapse;">
          <tr><td style="padding: 4px 0;"><strong>Sender:</strong></td><td>${escapeHtml(review.senderName || 'Anonymous User')}</td></tr>
          <tr><td style="padding: 4px 0;"><strong>Reply To:</strong></td><td>${escapeHtml(review.replyEmail || 'Not provided')}</td></tr>
          <tr><td style="padding: 4px 0;"><strong>Workspace / Lang:</strong></td><td>${escapeHtml(review.workspaceMode)} · ${escapeHtml(review.lang)}</td></tr>
          <tr><td style="padding: 4px 0;"><strong>App Version:</strong></td><td>${escapeHtml(review.appVersion)}</td></tr>
          <tr><td style="padding: 4px 0;"><strong>Attachments:</strong></td><td>${review.attachments.length} screenshot(s)</td></tr>
        </table>
      </div>
    </div>
  `.trim();

  return { subject, text, html };
}
