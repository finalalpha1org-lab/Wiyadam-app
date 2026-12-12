import {
  AlertCircle,
  CheckCircle2,
  Eye,
  ImagePlus,
  Inbox,
  Info,
  MailCheck,
  Send,
  ShieldCheck,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { submitDirectReviewToFirestore } from '../firebase';
import { COPY, tr } from '../i18n';
import { Language, WorkspaceMode } from '../types';
import { estimateDataUrlBytes, prepareScreenshotAttachment } from '../utils/imageCompress';
import {
  DirectReviewRecord,
  REVIEW_LIMITS,
  ReviewAttachmentInput,
  ReviewCategory,
  validateReviewPayload,
} from '../utils/review';

interface Props {
  lang: Language;
  workspaceMode?: WorkspaceMode;
  isOwnerInboxVisible?: boolean;
  ownerReviews?: DirectReviewRecord[];
  onMarkReviewStatus?: (id: string, status: 'new' | 'read') => Promise<void>;
  onDeleteOwnerReview?: (id: string) => Promise<void>;
}

const APP_VERSION = '2.0';

function getReviewApiBase(): string {
  return (import.meta.env.VITE_REVIEW_API_URL || '').trim().replace(/\/$/, '');
}

export const AboutReviewSection: React.FC<Props> = ({
  lang,
  workspaceMode = 'personal',
  isOwnerInboxVisible = false,
  ownerReviews = [],
  onMarkReviewStatus,
  onDeleteOwnerReview,
}) => {
  const [rating, setRating] = useState<number>(5);
  const [category, setCategory] = useState<ReviewCategory>('praise');
  const [message, setMessage] = useState<string>('');
  const [senderName, setSenderName] = useState<string>('');
  const [replyEmail, setReplyEmail] = useState<string>('');
  const [attachments, setAttachments] = useState<ReviewAttachmentInput[]>([]);
  const [processingImages, setProcessingImages] = useState<boolean>(false);
  const [sending, setSending] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [successMsg, setSuccessMsg] = useState<string>('');
  const [serverEmailConfigured, setServerEmailConfigured] = useState<boolean>(false);
  const [previewImg, setPreviewImg] = useState<{ filename: string; dataUrl: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    const base = getReviewApiBase();
    // Skip probing when statically hosted (no backend URL and not same-origin server)
    fetch(`${base}/api/reviews/status`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { emailConfigured?: boolean } | null) => {
        if (active && data?.emailConfigured) {
          setServerEmailConfigured(true);
        }
      })
      .catch(() => {
        // Static build / offline; Firestore inbox handles delivery automatically
      });
    return () => {
      active = false;
    };
  }, []);

  const mapErrorCodeToMessage = (code?: string): string => {
    switch (code) {
      case 'MESSAGE_TOO_SHORT':
      case 'INVALID_MESSAGE':
        return tr(COPY.aboutReview.errTooShort, lang);
      case 'INVALID_REPLY_EMAIL':
        return tr(COPY.aboutReview.errInvalidEmail, lang);
      case 'UNSUPPORTED_IMAGE_FORMAT':
      case 'INVALID_IMAGE_BYTES':
      case 'INVALID_ATTACHMENT':
        return tr(COPY.aboutReview.errImageFormat, lang);
      case 'ATTACHMENT_TOO_LARGE':
      case 'PAYLOAD_TOO_LARGE':
        return tr(COPY.aboutReview.errImageSize, lang);
      case 'TOO_MANY_ATTACHMENTS':
        return tr(COPY.aboutReview.errMaxImages, lang);
      case 'EMAIL_NOT_CONFIGURED':
        return tr(COPY.aboutReview.errUnconfigured, lang);
      case 'MAIL_AUTH_FAILED':
        return tr(COPY.aboutReview.errMailAuth, lang);
      case 'MAIL_DELIVERY_FAILED':
        return tr(COPY.aboutReview.errMailDelivery, lang);
      case 'RATE_LIMITED':
        return tr(COPY.aboutReview.errRateLimit, lang);
      default:
        return tr(COPY.aboutReview.errSendFailed, lang);
    }
  };

  const handleAddFiles = async (files: File[]) => {
    if (files.length === 0) return;
    setErrorMsg('');
    setSuccessMsg('');

    const remainingSlots = REVIEW_LIMITS.MAX_ATTACHMENTS - attachments.length;
    if (remainingSlots <= 0) {
      setErrorMsg(tr(COPY.aboutReview.errMaxImages, lang));
      return;
    }

    const toProcess = files.slice(0, remainingSlots);
    const hitCap = files.length > remainingSlots;
    setProcessingImages(true);

    try {
      const added: ReviewAttachmentInput[] = [];
      for (const file of toProcess) {
        const prepared = await prepareScreenshotAttachment(file);
        added.push(prepared);
      }
      setAttachments((prev) => [...prev, ...added].slice(0, REVIEW_LIMITS.MAX_ATTACHMENTS));
      if (hitCap) {
        setErrorMsg(tr(COPY.aboutReview.errMaxImages, lang));
      }
    } catch (err: unknown) {
      const code = err instanceof Error ? err.message : '';
      setErrorMsg(mapErrorCodeToMessage(code));
    } finally {
      setProcessingImages(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files ? Array.from(e.target.files) : [];
    void handleAddFiles(list);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = Array.from(e.clipboardData?.items || []);
    const imageFiles: File[] = [];
    for (const item of items) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) imageFiles.push(file);
      }
    }
    if (imageFiles.length > 0) {
      e.preventDefault();
      void handleAddFiles(imageFiles);
    }
  };

  const handleRemoveAttachment = (index: number) => {
    setAttachments((prev) => prev.filter((_, idx) => idx !== index));
    setErrorMsg('');
  };

  const resetForm = () => {
    setSuccessMsg(tr(COPY.aboutReview.sentSuccess, lang));
    setRating(5);
    setCategory('praise');
    setMessage('');
    setSenderName('');
    setReplyEmail('');
    setAttachments([]);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    const payload = {
      rating,
      category,
      message,
      senderName,
      replyEmail,
      lang,
      workspaceMode,
      appVersion: APP_VERSION,
      attachments,
    };

    const validated = validateReviewPayload(payload);
    if (validated.ok === false) {
      setErrorMsg(mapErrorCodeToMessage(validated.errorCode));
      return;
    }

    setSending(true);
    let savedToFirestore = false;

    try {
      await submitDirectReviewToFirestore(validated.data);
      savedToFirestore = true;
    } catch {
      savedToFirestore = false;
    }

    if (serverEmailConfigured) {
      try {
        const response = await fetch(`${getReviewApiBase()}/api/reviews`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const body = (await response.json().catch(() => null)) as
          | { ok?: boolean; errorCode?: string }
          | null;

        if (savedToFirestore) {
          resetForm();
          setSending(false);
          return;
        }
        if (!response.ok || !body?.ok) {
          setErrorMsg(mapErrorCodeToMessage(body?.errorCode));
          setSending(false);
          return;
        }
        resetForm();
        setSending(false);
        return;
      } catch {
        if (savedToFirestore) {
          resetForm();
          setSending(false);
          return;
        }
        setErrorMsg(tr(COPY.aboutReview.errSendFailed, lang));
        setSending(false);
        return;
      }
    }

    if (savedToFirestore) {
      resetForm();
    } else {
      setErrorMsg(tr(COPY.aboutReview.errSendFailed, lang));
    }
    setSending(false);
  };

  const categories: { id: ReviewCategory; label: string }[] = [
    { id: 'praise', label: tr(COPY.aboutReview.catPraise, lang) },
    { id: 'suggestion', label: tr(COPY.aboutReview.catSuggestion, lang) },
    { id: 'bug', label: tr(COPY.aboutReview.catBug, lang) },
    { id: 'question', label: tr(COPY.aboutReview.catQuestion, lang) },
  ];

  const categoryLabelMap: Record<ReviewCategory, string> = {
    praise: tr(COPY.aboutReview.catPraise, lang),
    suggestion: tr(COPY.aboutReview.catSuggestion, lang),
    bug: tr(COPY.aboutReview.catBug, lang),
    question: tr(COPY.aboutReview.catQuestion, lang),
  };

  const unreadCount = ownerReviews.filter((r) => r.status === 'new').length;

  return (
    <div id="about-and-review" className="space-y-6">
      {/* Owner-Only Direct Review Inbox (never visible to non-owner users) */}
      {isOwnerInboxVisible && (
        <section className="rounded-2xl bg-white dark:bg-[#131C29] border border-[#0B7A75]/40 dark:border-[#2DD4BF]/40 p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#0B7A75]/10 dark:bg-[#2DD4BF]/15 text-[#0B7A75] dark:text-[#2DD4BF] flex items-center justify-center shrink-0">
                <Inbox className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {tr(COPY.aboutReview.inboxTitle, lang)}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {tr(COPY.aboutReview.inboxSub, lang)}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-1 rounded-md border border-[#0B7A75]/30 dark:border-[#2DD4BF]/30 bg-[#0B7A75]/10 dark:bg-[#2DD4BF]/10 text-xs font-semibold font-mono-num text-[#0B7A75] dark:text-[#2DD4BF]">
                {tr(COPY.aboutReview.inboxUnreadLabel, lang)}: {unreadCount}
              </span>
              <span className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-mono-num text-slate-600 dark:text-slate-300">
                {ownerReviews.length}
              </span>
            </div>
          </div>

          {ownerReviews.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
              {tr(COPY.aboutReview.inboxEmpty, lang)}
            </p>
          ) : (
            <div className="space-y-3">
              {ownerReviews.map((rev) => {
                const isNew = rev.status === 'new';
                const dateLabel = rev.createdAtIso
                  ? rev.createdAtIso.slice(0, 16).replace('T', ' ')
                  : '';
                return (
                  <article
                    key={rev.id}
                    className={`rounded-xl border p-4 space-y-3 ${
                      isNew
                        ? 'bg-[#0B7A75]/[0.04] dark:bg-[#2DD4BF]/[0.05] border-[#0B7A75]/35 dark:border-[#2DD4BF]/35'
                        : 'bg-slate-50 dark:bg-[#0B111A] border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm text-amber-500 tracking-tight" aria-label={`${rev.rating}/5`}>
                          {'★'.repeat(rev.rating)}
                          {'☆'.repeat(5 - rev.rating)}
                        </span>
                        <span className="px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C29] text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                          {categoryLabelMap[rev.category] || rev.category}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                            isNew
                              ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                              : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {isNew
                            ? tr(COPY.aboutReview.inboxUnreadLabel, lang)
                            : tr(COPY.aboutReview.inboxReadLabel, lang)}
                        </span>
                      </div>
                      {dateLabel && (
                        <span className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
                          {dateLabel}
                        </span>
                      )}
                    </div>

                    <p className="text-sm text-slate-800 dark:text-slate-100 whitespace-pre-wrap break-words leading-relaxed">
                      {rev.message}
                    </p>

                    {rev.attachments.length > 0 && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
                        {rev.attachments.map((att, idx) => (
                          <button
                            key={`${rev.id}-att-${idx}`}
                            type="button"
                            onClick={() => setPreviewImg(att)}
                            className="group relative rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-200 dark:bg-slate-900 text-left"
                          >
                            <img
                              src={att.dataUrl}
                              alt={att.filename}
                              className="w-full h-24 object-cover"
                            />
                            <div className="px-2 py-1 bg-white/90 dark:bg-[#131C29]/90 flex items-center justify-between gap-1">
                              <span className="text-[10px] text-slate-700 dark:text-slate-300 truncate">
                                {att.filename}
                              </span>
                              <Eye className="w-3 h-3 text-[#0B7A75] dark:text-[#2DD4BF] shrink-0" />
                            </div>
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                      <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                        <span className="font-medium text-slate-700 dark:text-slate-200">
                          {rev.senderName || tr(COPY.aboutReview.inboxAnonymous, lang)}
                        </span>
                        {rev.replyEmail && (
                          <a
                            href={`mailto:${rev.replyEmail}`}
                            className="text-[#0B7A75] dark:text-[#2DD4BF] underline"
                          >
                            {rev.replyEmail}
                          </a>
                        )}
                        <span className="text-[11px] font-mono-num">
                          · {rev.workspaceMode} · {rev.lang}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        {onMarkReviewStatus && (
                          <button
                            type="button"
                            onClick={() =>
                              void onMarkReviewStatus(rev.id, isNew ? 'read' : 'new')
                            }
                            className="min-h-[34px] px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C29] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                          >
                            {isNew
                              ? tr(COPY.aboutReview.inboxMarkRead, lang)
                              : tr(COPY.aboutReview.inboxMarkNew, lang)}
                          </button>
                        )}
                        {onDeleteOwnerReview && (
                          <button
                            type="button"
                            onClick={() => void onDeleteOwnerReview(rev.id)}
                            aria-label={tr(COPY.common.delete, lang)}
                            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* About Card */}
        <section className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#131C29] border border-slate-200 dark:border-slate-800 p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#0B7A75]/10 dark:bg-[#2DD4BF]/15 text-[#0B7A75] dark:text-[#2DD4BF] flex items-center justify-center shrink-0">
                <Info className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {tr(COPY.aboutReview.aboutTitle, lang)}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {tr(COPY.brand, lang)}
                </p>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B111A] text-[11px] font-semibold font-mono-num text-slate-700 dark:text-slate-300 shrink-0">
              {tr(COPY.aboutReview.aboutVersionLabel, lang)} {APP_VERSION}
            </span>
          </div>

          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {tr(COPY.aboutReview.aboutTagline, lang)}
          </p>

          <div className="space-y-2.5 pt-1">
            <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
              {tr(COPY.aboutReview.aboutHighlightsTitle, lang)}
            </div>
            <ul className="space-y-2">
              {[
                tr(COPY.aboutReview.aboutHighlight1, lang),
                tr(COPY.aboutReview.aboutHighlight2, lang),
                tr(COPY.aboutReview.aboutHighlight3, lang),
              ].map((item, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed"
                >
                  <CheckCircle2 className="w-4 h-4 text-[#0B7A75] dark:text-[#2DD4BF] shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-800 p-3.5 flex items-start gap-3">
            <ShieldCheck className="w-4 h-4 text-[#0B7A75] dark:text-[#2DD4BF] shrink-0 mt-0.5" />
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {tr(COPY.aboutReview.aboutPrivacyNote, lang)}
            </p>
          </div>
        </section>

        {/* Direct Review Form */}
        <section className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#131C29] border border-slate-200 dark:border-slate-800 p-6">
          <form onSubmit={handleSubmit} noValidate className="space-y-5">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {tr(COPY.aboutReview.reviewTitle, lang)}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                {tr(COPY.aboutReview.reviewSub, lang)}
              </p>
            </div>

            {/* Rating & Category */}
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
                  {tr(COPY.aboutReview.ratingLabel, lang)}
                </label>
                <div
                  className="flex items-center gap-1.5"
                  role="group"
                  aria-label={tr(COPY.aboutReview.ratingLabel, lang)}
                >
                  {[1, 2, 3, 4, 5].map((star) => {
                    const active = star <= rating;
                    return (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setRating(star)}
                        aria-label={
                          lang === 'si' ? `තරු ${star}` : `Rate ${star} star${star > 1 ? 's' : ''}`
                        }
                        aria-pressed={rating === star}
                        className={`min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl border transition-colors ${
                          active
                            ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-300 dark:border-amber-700 text-amber-500'
                            : 'bg-slate-50 dark:bg-[#0B111A] border-slate-200 dark:border-slate-700 text-slate-400 hover:text-amber-400'
                        }`}
                      >
                        <Star className={`w-5 h-5 ${active ? 'fill-amber-400 text-amber-500' : ''}`} />
                      </button>
                    );
                  })}
                  <span className="ml-2 text-xs font-semibold font-mono-num text-slate-600 dark:text-slate-300">
                    {rating}/5
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
                  {tr(COPY.aboutReview.categoryLabel, lang)}
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {categories.map((cat) => {
                    const selected = category === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setCategory(cat.id)}
                        aria-pressed={selected}
                        className={`min-h-[40px] px-2.5 py-2 rounded-xl border text-xs font-semibold transition-colors text-center ${
                          selected
                            ? 'bg-[#0B7A75] border-[#0B7A75] text-white'
                            : 'bg-slate-50 dark:bg-[#0B111A] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {cat.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Message */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="direct-review-message"
                  className="text-xs font-medium text-slate-600 dark:text-slate-300"
                >
                  {tr(COPY.aboutReview.messageLabel, lang)}
                </label>
                <span className="text-[11px] font-mono-num text-slate-400">
                  {message.length}/{REVIEW_LIMITS.MESSAGE_MAX}
                </span>
              </div>
              <textarea
                id="direct-review-message"
                rows={4}
                minLength={REVIEW_LIMITS.MESSAGE_MIN}
                maxLength={REVIEW_LIMITS.MESSAGE_MAX}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                onPaste={handlePaste}
                placeholder={tr(COPY.aboutReview.messagePlaceholder, lang)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0B7A75]/40"
              />
            </div>

            {/* Screenshot Attachments */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  {tr(COPY.aboutReview.screenshotLabel, lang)}
                </span>
                <span className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
                  {attachments.length}/{REVIEW_LIMITS.MAX_ATTACHMENTS}
                </span>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                onChange={handleFileInputChange}
                className="hidden"
                aria-label={tr(COPY.aboutReview.screenshotBtn, lang)}
              />

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={processingImages || attachments.length >= REVIEW_LIMITS.MAX_ATTACHMENTS}
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B111A] text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                >
                  <ImagePlus className="w-4 h-4 text-[#0B7A75] dark:text-[#2DD4BF]" />
                  <span>{tr(COPY.aboutReview.screenshotBtn, lang)}</span>
                </button>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {tr(COPY.aboutReview.screenshotHint, lang)}
                </span>
              </div>

              {attachments.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  {attachments.map((att, idx) => {
                    const kb = Math.max(1, Math.round(estimateDataUrlBytes(att.dataUrl) / 1024));
                    return (
                      <div
                        key={`${att.filename}-${idx}`}
                        className="relative rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B111A] p-2 space-y-2"
                      >
                        <img
                          src={att.dataUrl}
                          alt={att.filename}
                          className="w-full h-28 object-cover rounded-lg bg-slate-200 dark:bg-slate-900"
                        />
                        <div className="flex items-center justify-between gap-2 px-1">
                          <div className="min-w-0">
                            <div className="text-[11px] font-medium text-slate-800 dark:text-slate-200 truncate">
                              {att.filename}
                            </div>
                            <div className="text-[10px] font-mono-num text-slate-500 dark:text-slate-400">
                              {kb} KB
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveAttachment(idx)}
                            aria-label={
                              lang === 'si' ? `ඉවත් කරන්න ${att.filename}` : `Remove ${att.filename}`
                            }
                            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors shrink-0"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Optional Sender Name & Reply Email */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <div>
                <label
                  htmlFor="direct-review-name"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                >
                  {tr(COPY.aboutReview.senderNameLabel, lang)}
                </label>
                <input
                  id="direct-review-name"
                  type="text"
                  maxLength={REVIEW_LIMITS.NAME_MAX}
                  value={senderName}
                  onChange={(e) => setSenderName(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label
                  htmlFor="direct-review-reply-email"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                >
                  {tr(COPY.aboutReview.replyEmailLabel, lang)}
                </label>
                <input
                  id="direct-review-reply-email"
                  type="email"
                  maxLength={REVIEW_LIMITS.EMAIL_MAX}
                  value={replyEmail}
                  onChange={(e) => setReplyEmail(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-red-800 dark:text-red-200 leading-relaxed"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {successMsg && (
              <div
                role="status"
                className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-emerald-800 dark:text-emerald-200 leading-relaxed"
              >
                <MailCheck className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{successMsg}</span>
              </div>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={sending || processingImages}
                className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0B7A75] text-white text-sm font-semibold hover:bg-[#096662] disabled:opacity-50 disabled:pointer-events-none transition-colors"
              >
                <Send className="w-4 h-4" />
                <span>
                  {sending
                    ? tr(COPY.aboutReview.sendingBtn, lang)
                    : tr(COPY.aboutReview.submitBtn, lang)}
                </span>
              </button>
            </div>
          </form>
        </section>
      </div>

      {/* Screenshot Full-Size Preview Modal for Owner Inbox */}
      {previewImg && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewImg(null)}
        >
          <div
            className="w-full max-w-2xl rounded-2xl bg-white dark:bg-[#131C29] border border-slate-200 dark:border-slate-800 p-4 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                {previewImg.filename}
              </span>
              <button
                type="button"
                onClick={() => setPreviewImg(null)}
                aria-label={tr(COPY.aboutReview.inboxClosePreview, lang)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={previewImg.dataUrl}
              alt={previewImg.filename}
              className="w-full max-h-[75vh] object-contain rounded-xl bg-slate-100 dark:bg-[#0B111A]"
            />
          </div>
        </div>
      )}
    </div>
  );
};
