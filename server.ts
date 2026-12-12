import 'dotenv/config';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import nodemailer from 'nodemailer';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildReviewEmailContent, validateReviewPayload } from './src/utils/review.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.resolve(__dirname, 'dist');
const distIndexHtml = path.join(distDir, 'index.html');

const PORT = Number(process.env.PORT) || 3000;
const isProd =
  process.env.NODE_ENV === 'production' ||
  process.env.npm_lifecycle_event === 'start';

const REVIEW_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const REVIEW_RATE_LIMIT_MAX = 5;
const reviewRateHits = new Map<string, number[]>();

function getAllowedReviewOrigins(): Set<string> {
  const allowed = new Set<string>([
    'https://finalalpha1org-lab.github.io',
    'capacitor://localhost',
    'http://localhost',
    'https://localhost',
  ]);
  const appUrl = (process.env.APP_URL || '').trim();
  if (appUrl) {
    try {
      const parsed = new URL(appUrl);
      allowed.add(parsed.origin);
      if (parsed.hostname.startsWith('ais-dev-')) {
        allowed.add(`${parsed.protocol}//${parsed.host.replace(/^ais-dev-/, 'ais-pre-')}`);
      } else if (parsed.hostname.startsWith('ais-pre-')) {
        allowed.add(`${parsed.protocol}//${parsed.host.replace(/^ais-pre-/, 'ais-dev-')}`);
      }
    } catch {
      // Ignore malformed APP_URL
    }
  }
  return allowed;
}

function isReviewOriginAllowed(req: Request, origin: string | undefined): boolean {
  if (!origin || origin === 'null') return true;
  const hostCandidates = new Set<string>();
  const rawHost = req.get('host');
  if (rawHost) hostCandidates.add(rawHost.trim().toLowerCase());
  const fwdHost = req.get('x-forwarded-host');
  if (fwdHost) {
    for (const part of fwdHost.split(',')) {
      const trimmed = part.trim().toLowerCase();
      if (trimmed) hostCandidates.add(trimmed);
    }
  }
  if (req.hostname) hostCandidates.add(req.hostname.toLowerCase());

  try {
    const parsed = new URL(origin);
    if (
      hostCandidates.has(parsed.host.toLowerCase()) ||
      hostCandidates.has(parsed.hostname.toLowerCase())
    ) {
      return true;
    }
    if (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
  } catch {
    // Allow exact custom scheme match below (e.g., capacitor://localhost)
  }
  return getAllowedReviewOrigins().has(origin);
}

function applyReviewCors(req: Request, res: Response, next: NextFunction): void {
  const origin = req.get('origin');
  res.setHeader('Vary', 'Origin');
  if (origin) {
    if (!isReviewOriginAllowed(req, origin)) {
      res.status(403).json({ ok: false, errorCode: 'ORIGIN_NOT_ALLOWED' });
      return;
    }
    if (origin !== 'null') {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    }
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
}

function checkReviewRateLimit(ipKey: string): boolean {
  const now = Date.now();
  const windowStart = now - REVIEW_RATE_LIMIT_WINDOW_MS;
  for (const [key, stamps] of reviewRateHits.entries()) {
    const fresh = stamps.filter((ts) => ts > windowStart);
    if (fresh.length === 0) {
      reviewRateHits.delete(key);
    } else {
      reviewRateHits.set(key, fresh);
    }
  }
  const existing = reviewRateHits.get(ipKey) ?? [];
  if (existing.length >= REVIEW_RATE_LIMIT_MAX) {
    return false;
  }
  reviewRateHits.set(ipKey, [...existing, now]);
  return true;
}

function getMailConfig() {
  const recipientEmail = (process.env.REVIEW_RECIPIENT_EMAIL || '').trim();
  const smtpHost = (process.env.SMTP_HOST || 'smtp.gmail.com').trim();
  const smtpPort = Number(process.env.SMTP_PORT || '587') || 587;
  const smtpUser = (process.env.SMTP_USER || '').trim();
  const rawSmtpPass = (process.env.SMTP_PASS || '').trim();
  const smtpPass = smtpHost.toLowerCase().includes('gmail')
    ? rawSmtpPass.replace(/\s+/g, '')
    : rawSmtpPass;
  const smtpFrom = (process.env.SMTP_FROM || smtpUser).trim();
  const resendApiKey = (process.env.RESEND_API_KEY || '').trim();
  const resendFrom = (
    process.env.RESEND_FROM_EMAIL || 'Wiyadam Guide Reviews <onboarding@resend.dev>'
  ).trim();

  const hasSmtp = Boolean(recipientEmail && smtpUser && smtpPass);
  const hasResend = Boolean(recipientEmail && resendApiKey);

  return {
    recipientEmail,
    smtpHost,
    smtpPort,
    smtpUser,
    smtpPass,
    smtpFrom,
    resendApiKey,
    resendFrom,
    hasSmtp,
    hasResend,
    emailConfigured: hasSmtp || hasResend,
  };
}

async function startServer(): Promise<void> {
  const app = express();
  const httpServer = http.createServer(app);
  const defaultJsonParser = express.json({ limit: '1mb' });

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.path === '/api/reviews') {
      next();
      return;
    }
    defaultJsonParser(req, res, next);
  });

  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      app: 'wiyadam-guide',
      mode: isProd ? 'production' : 'development',
      timestamp: new Date().toISOString(),
    });
  });

  app.options('/api/reviews*', applyReviewCors);

  app.get('/api/reviews/status', applyReviewCors, (_req: Request, res: Response) => {
    const cfg = getMailConfig();
    res.json({
      ok: true,
      emailConfigured: cfg.emailConfigured,
    });
  });

  app.post(
    '/api/reviews',
    applyReviewCors,
    express.json({ limit: '4mb' }),
    (err: unknown, _req: Request, res: Response, next: NextFunction) => {
      if (err && typeof err === 'object' && 'type' in err && (err as { type?: string }).type === 'entity.too.large') {
        res.status(413).json({ ok: false, errorCode: 'PAYLOAD_TOO_LARGE' });
        return;
      }
      if (err instanceof SyntaxError) {
        res.status(400).json({ ok: false, errorCode: 'INVALID_JSON' });
        return;
      }
      next(err);
    },
    async (req: Request, res: Response) => {
      const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
      if (!checkReviewRateLimit(clientIp)) {
        res.status(429).json({ ok: false, errorCode: 'RATE_LIMITED' });
        return;
      }

      const validation = validateReviewPayload(req.body);
      if (validation.ok === false) {
        res.status(400).json({ ok: false, errorCode: validation.errorCode });
        return;
      }

      const cfg = getMailConfig();
      if (!cfg.emailConfigured) {
        res.status(503).json({ ok: false, errorCode: 'EMAIL_NOT_CONFIGURED' });
        return;
      }

      const review = validation.data;
      const { subject, text, html } = buildReviewEmailContent(review);

      try {
        if (cfg.hasSmtp) {
          const transporter = nodemailer.createTransport({
            host: cfg.smtpHost,
            port: cfg.smtpPort,
            secure: cfg.smtpPort === 465,
            auth: {
              user: cfg.smtpUser,
              pass: cfg.smtpPass,
            },
          });

          await transporter.sendMail({
            from: cfg.smtpFrom ? `"Wiyadam Guide Reviews" <${cfg.smtpFrom}>` : cfg.smtpUser,
            to: cfg.recipientEmail,
            replyTo: review.replyEmail || undefined,
            subject,
            text,
            html,
            attachments: review.attachments.map((att) => ({
              filename: att.filename,
              content: Buffer.from(att.base64Content, 'base64'),
              contentType: att.contentType,
            })),
          });

          res.json({ ok: true, deliveredVia: 'smtp' });
          return;
        }

        const resendResponse = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${cfg.resendApiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: cfg.resendFrom,
            to: [cfg.recipientEmail],
            reply_to: review.replyEmail || undefined,
            subject,
            text,
            html,
            attachments: review.attachments.map((att) => ({
              filename: att.filename,
              content: att.base64Content,
            })),
          }),
        });

        if (!resendResponse.ok) {
          console.error(`Resend email delivery failed with status ${resendResponse.status}`);
          const isAuthErr = resendResponse.status === 401 || resendResponse.status === 403;
          res.status(502).json({
            ok: false,
            errorCode: isAuthErr ? 'MAIL_AUTH_FAILED' : 'MAIL_DELIVERY_FAILED',
          });
          return;
        }

        res.json({ ok: true, deliveredVia: 'resend' });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Unknown transport error';
        const code = err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : '';
        console.error('Review email dispatch error:', code || message);
        const isAuthErr =
          code === 'EAUTH' ||
          /535|Username and Password not accepted|Invalid login|authentication failed/i.test(message);
        res.status(502).json({
          ok: false,
          errorCode: isAuthErr ? 'MAIL_AUTH_FAILED' : 'MAIL_DELIVERY_FAILED',
        });
      }
    },
  );

  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: { server: httpServer },
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    if (!fs.existsSync(distIndexHtml)) {
      throw new Error(
        'Production build not found in dist/. Run "npm run build" before starting the server.',
      );
    }

    const noCacheFiles = new Set([
      '/index.html',
      '/sw.js',
      '/registerSW.js',
      '/manifest.webmanifest',
    ]);

    app.use(
      express.static(distDir, {
        index: false,
        maxAge: '1y',
        setHeaders(res, filePath) {
          const rel = '/' + path.relative(distDir, filePath).replace(/\\/g, '/');
          if (noCacheFiles.has(rel)) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else if (rel.startsWith('/assets/')) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      }),
    );

    app.use((req: Request, res: Response, next: NextFunction) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        next();
        return;
      }
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(distIndexHtml);
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(
      `Wiyadam Guide web server listening on http://0.0.0.0:${PORT} (${isProd ? 'production' : 'development'})`,
    );
  });
}

startServer().catch((err: unknown) => {
  console.error('Failed to start Wiyadam Guide server:', err);
  process.exit(1);
});
