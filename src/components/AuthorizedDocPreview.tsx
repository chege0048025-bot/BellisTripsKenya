import React, { useEffect, useState } from 'react';
import { Download, Eye, FileText, Loader2, X } from 'lucide-react';
import { fetchAuthorizedBlobUrl } from '../api/client';

interface AuthorizedDocPreviewProps {
  docUrl: string;
  fileName?: string;
  mimeType?: string;
  variant?: 'avatar' | 'card' | 'thumb';
  alt?: string;
  className?: string;
  verificationStatus?: string;
}

export const AuthorizedDocPreview: React.FC<AuthorizedDocPreviewProps> = ({
  docUrl,
  fileName = 'document',
  mimeType = '',
  variant = 'card',
  alt = 'Rider document',
  className = '',
  verificationStatus,
}) => {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [resolvedMime, setResolvedMime] = useState(mimeType);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewerOpen, setViewerOpen] = useState(false);

  const isLocalStatic = docUrl.startsWith('/images/');

  useEffect(() => {
    if (!docUrl || isLocalStatic) {
      setBlobUrl(null);
      return;
    }

    let revokedUrl: string | null = null;
    let active = true;
    setLoading(true);
    setError(null);

    fetchAuthorizedBlobUrl(docUrl)
      .then((res) => {
        if (!active) {
          URL.revokeObjectURL(res.url);
          return;
        }
        revokedUrl = res.url;
        setBlobUrl(res.url);
        setResolvedMime(res.mimeType);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (revokedUrl) {
        URL.revokeObjectURL(revokedUrl);
      }
    };
  }, [docUrl, isLocalStatic]);

  const effectiveUrl = isLocalStatic ? docUrl : blobUrl;
  const isPdf = resolvedMime === 'application/pdf' || /\.pdf$/i.test(fileName);
  const isImage =
    !isPdf &&
    (resolvedMime.startsWith('image/') ||
      /\.(jpg|jpeg|png|webp)$/i.test(fileName) ||
      isLocalStatic);

  if (variant === 'avatar' || variant === 'thumb') {
    if (loading) {
      return (
        <div
          className={`flex items-center justify-center bg-[#24201C] text-stone-400 ${className}`}
        >
          <Loader2 className="h-4 w-4 animate-spin" />
        </div>
      );
    }
    if (error || !effectiveUrl || !isImage) {
      return (
        <div
          className={`flex items-center justify-center bg-[#24201C] text-xs font-bold text-amber-400 ${className}`}
        >
          {alt.slice(0, 1).toUpperCase()}
        </div>
      );
    }
    return <img src={effectiveUrl} alt={alt} className={`object-cover ${className}`} />;
  }

  return (
    <>
      <div
        className={`flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#12100E] p-3 ${className}`}
      >
        <div className="flex items-center gap-3 min-w-0">
          {loading ? (
            <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-[#201D1A] shrink-0">
              <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
            </div>
          ) : effectiveUrl && isImage ? (
            <button
              type="button"
              onClick={() => setViewerOpen(true)}
              className="h-12 w-12 rounded-lg overflow-hidden bg-[#201D1A] shrink-0 border border-white/10 cursor-pointer"
              title="Tap to inspect full size"
            >
              <img src={effectiveUrl} alt={alt} className="h-full w-full object-cover" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => effectiveUrl && setViewerOpen(true)}
              className="flex h-12 w-12 items-center justify-center rounded-lg bg-[#201D1A] text-amber-400 shrink-0 border border-white/10 cursor-pointer"
              title="Tap to preview PDF document"
            >
              <FileText className="h-5 w-5" />
            </button>
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="truncate text-xs font-semibold text-white">{fileName}</p>
              {verificationStatus && (
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                    verificationStatus === 'VERIFIED'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : verificationStatus === 'REJECTED'
                        ? 'bg-red-500/20 text-red-300'
                        : 'bg-amber-500/15 text-amber-300'
                  }`}
                >
                  {verificationStatus}
                </span>
              )}
            </div>
            <p className="text-[11px] text-stone-400">
              {error ? error : isPdf ? 'PDF Scan (Protected)' : resolvedMime || 'Protected upload'}
            </p>
          </div>
        </div>

        {effectiveUrl && (
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setViewerOpen(true)}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-white/10 bg-[#1B1815] px-2.5 text-[11px] font-semibold text-stone-200 hover:border-amber-500/40 cursor-pointer whitespace-nowrap"
            >
              <Eye className="h-3.5 w-3.5 text-amber-400" />
              View
            </button>
            <a
              href={effectiveUrl}
              download={fileName}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-white/10 bg-[#1B1815] px-2.5 text-[11px] font-semibold text-stone-200 hover:border-amber-500/40 whitespace-nowrap"
              title="Download document"
            >
              <Download className="h-3.5 w-3.5 text-amber-400" />
            </a>
          </div>
        )}
      </div>

      {viewerOpen && effectiveUrl && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${fileName}`}
        >
          <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-white/15 bg-[#161412] shadow-2xl">
            <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-3.5">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-white">{fileName}</p>
                <p className="text-[11px] text-stone-400">
                  {isPdf ? 'Scanned PDF Document' : resolvedMime || 'Verification Image'}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={effectiveUrl}
                  download={fileName}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/15 px-3 text-xs font-bold text-amber-300 whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </a>
                <button
                  type="button"
                  onClick={() => setViewerOpen(false)}
                  aria-label="Close document preview"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 text-stone-300 hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto bg-[#0E0D0C] p-4 flex items-center justify-center">
              {isPdf ? (
                <iframe
                  title={fileName}
                  src={effectiveUrl}
                  className="h-[72vh] w-full rounded-xl border border-white/10 bg-white"
                />
              ) : (
                <img
                  src={effectiveUrl}
                  alt={alt}
                  className="max-h-[72vh] w-auto max-w-full rounded-xl object-contain"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
