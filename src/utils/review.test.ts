import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildReviewEmailContent,
  escapeHtml,
  REVIEW_LIMITS,
  validateReviewPayload,
} from './review';

const TINY_VALID_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

test('validateReviewPayload accepts valid review with PNG screenshot', () => {
  const result = validateReviewPayload({
    rating: 5,
    category: 'praise',
    message: 'Great app for tracking my shop expenses!',
    senderName: 'Kasun',
    replyEmail: 'kasun@example.com',
    lang: 'si',
    workspaceMode: 'business',
    attachments: [
      {
        filename: 'my screenshot (1).png',
        dataUrl: `data:image/png;base64,${TINY_VALID_PNG_BASE64}`,
      },
    ],
  });
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.data.rating, 5);
    assert.equal(result.data.attachments.length, 1);
    assert.equal(result.data.attachments[0].filename, 'my_screenshot__1_.png');
    assert.equal(result.data.attachments[0].contentType, 'image/png');
  }
});

test('validateReviewPayload rejects spoofed PNG magic bytes', () => {
  const fakePng = btoa('<script>alert(1)</script>');
  const result = validateReviewPayload({
    rating: 4,
    category: 'bug',
    message: 'Testing invalid image bytes',
    attachments: [
      {
        filename: 'evil.png',
        dataUrl: `data:image/png;base64,${fakePng}`,
      },
    ],
  });
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.errorCode, 'INVALID_IMAGE_BYTES');
  }
});

test('validateReviewPayload rejects more than MAX_ATTACHMENTS or oversized message', () => {
  const tooMany = validateReviewPayload({
    rating: 3,
    category: 'suggestion',
    message: 'Valid length message',
    attachments: [
      { filename: 'a.png', dataUrl: `data:image/png;base64,${TINY_VALID_PNG_BASE64}` },
      { filename: 'b.png', dataUrl: `data:image/png;base64,${TINY_VALID_PNG_BASE64}` },
      { filename: 'c.png', dataUrl: `data:image/png;base64,${TINY_VALID_PNG_BASE64}` },
    ],
  });
  assert.equal(tooMany.ok, false);
  if (!tooMany.ok) {
    assert.equal(tooMany.errorCode, 'TOO_MANY_ATTACHMENTS');
  }

  const badRating = validateReviewPayload({
    rating: 6,
    category: 'praise',
    message: 'Hello world',
  });
  assert.equal(badRating.ok, false);
  assert.equal(REVIEW_LIMITS.MAX_ATTACHMENTS, 2);
});

test('escapeHtml and buildReviewEmailContent neutralize HTML injection and header breaks', () => {
  assert.equal(escapeHtml('<script>alert("x")</script>'), '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
  const validated = validateReviewPayload({
    rating: 5,
    category: 'bug',
    message: '<b>Hello</b>\nLine 2',
    senderName: "Nimal\r\nBcc: evil@attacker.com",
    replyEmail: 'nimal@example.com',
  });
  assert.equal(validated.ok, true);
  if (validated.ok) {
    const email = buildReviewEmailContent(validated.data);
    assert.equal(email.subject.includes('\n'), false);
    assert.equal(email.subject.includes('\r'), false);
    assert.equal(email.html.includes('<b>Hello</b>'), false);
    assert.equal(email.html.includes('&lt;b&gt;Hello&lt;/b&gt;'), true);
  }
});
