import { X } from 'lucide-react';
import React from 'react';
import { COPY, tr } from '../i18n';
import { Language, ReceiptRecord } from '../types';

interface Props {
  receipt: ReceiptRecord | null;
  lang: Language;
  onClose: () => void;
}

export const ReceiptModal: React.FC<Props> = ({ receipt, lang, onClose }) => {
  if (!receipt) return null;
  const isImage = receipt.mimeType.startsWith('image/');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#131C29] border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              {receipt.fileName}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {new Date(receipt.savedAt).toLocaleDateString()}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label={tr(COPY.common.close, lang)}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 max-h-[70vh] overflow-auto flex items-center justify-center bg-slate-50 dark:bg-[#0B111A]">
          {isImage ? (
            <img
              src={receipt.dataUrl}
              alt={receipt.fileName}
              referrerPolicy="no-referrer"
              className="max-h-[60vh] w-auto rounded-lg object-contain"
            />
          ) : (
            <div className="text-center space-y-3 py-6">
              <p className="text-sm text-slate-600 dark:text-slate-300">
                {receipt.fileName}
              </p>
              <a
                href={receipt.dataUrl}
                download={receipt.fileName}
                className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-[#0B7A75] text-white text-sm font-semibold hover:bg-[#096662] transition-colors"
              >
                Download File
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
