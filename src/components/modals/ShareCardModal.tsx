import React, { useRef, useState, useEffect } from 'react';
import { Grave } from '../../types';
import { motion } from 'motion/react';
import html2canvas from 'html2canvas';
import { QRCodeCanvas } from 'qrcode.react';
import { calculateGraveScore } from '../../services/graveScoreService';
import { trackCardShared } from '../../services/analyticsService';
import { useAuth } from '../../contexts/AuthContext';
import { Copy, Check, Download, X, Loader2, Sparkles, Image as ImageIcon, Link2, Share2 } from 'lucide-react';

interface ShareCardModalProps {
  grave: Grave;
  respects: number;
  eulogiesCount: number;
  graveOwnerUsername: string | null;
  onClose: () => void;
}

type ThemeKey = 'minimal-noir' | 'moonlit' | 'cyberpunk';
type FormatKey = 'portrait' | 'landscape';

interface ThemeConfig {
  name: string;
  bgHex: string;
  cardBgHex: string;
  borderHex: string;
  accentHex: string;
  textMainHex: string;
  textSubHex: string;
  badgeBgHex: string;
}

const THEMES: Record<ThemeKey, ThemeConfig> = {
  'minimal-noir': {
    name: 'Minimal Noir',
    bgHex: '#050505',
    cardBgHex: '#0c0c0e',
    borderHex: '#27272a',
    accentHex: '#ef4444',
    textMainHex: '#ffffff',
    textSubHex: '#a1a1aa',
    badgeBgHex: 'rgba(239, 68, 68, 0.12)',
  },
  'moonlit': {
    name: 'Moonlit',
    bgHex: '#060a14',
    cardBgHex: '#0b1325',
    borderHex: '#1e3a8a',
    accentHex: '#60a5fa',
    textMainHex: '#f8fafc',
    textSubHex: '#94a3b8',
    badgeBgHex: 'rgba(96, 165, 250, 0.14)',
  },
  'cyberpunk': {
    name: 'Cyberpunk',
    bgHex: '#05080f',
    cardBgHex: '#081220',
    borderHex: '#00ffcc',
    accentHex: '#00ffcc',
    textMainHex: '#ffffff',
    textSubHex: '#67e8f9',
    badgeBgHex: 'rgba(0, 255, 204, 0.15)',
  },
};

export const ShareCardModal: React.FC<ShareCardModalProps> = ({
  grave,
  respects,
  eulogiesCount,
  graveOwnerUsername,
  onClose,
}) => {
  const [theme, setTheme] = useState<ThemeKey>('minimal-noir');
  const [format, setFormat] = useState<FormatKey>('portrait');
  const [isExporting, setIsExporting] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const [copiedImage, setCopiedImage] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<{
    message: string;
    fallbackUrl?: string;
    fallbackLabel?: string;
    tone?: 'success' | 'info' | 'error';
  } | null>(null);
  const [canNativeShare, setCanNativeShare] = useState(false);
  const statusTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      setCanNativeShare(true);
    }
    return () => {
      if (statusTimeoutRef.current !== null) {
        window.clearTimeout(statusTimeoutRef.current);
      }
    };
  }, []);

  const exportCardRef = useRef<HTMLDivElement>(null);
  const { user } = useAuth();
  const currentTheme = THEMES[theme];
  const score = calculateGraveScore(grave);

  const isAnonymous = Boolean(grave.is_anonymous);
  const isOwner = Boolean(!isAnonymous && user?.uid && grave.user_id && user.uid === grave.user_id);

  const qrUrl = typeof window !== 'undefined'
    ? `${window.location.origin}/#/grave/${grave.id}`
    : `https://dev-graveyard.vercel.app/#/grave/${grave.id}`;

  const ownerDisplay = isAnonymous
    ? 'Anonymous Builder'
    : `@${graveOwnerUsername || grave.user_name || 'Unknown Developer'}`;
  const techStackList = grave.tech_stack 
    ? grave.tech_stack.split(',').map(s => s.trim()).filter(Boolean)
    : [];

  const baseShareLead = isOwner
    ? `I have buried "${grave.project_name}" in the DevGraveyard Cemetery. Cause of death: ${grave.cause_of_death}.`
    : `I found "${grave.project_name}" in the DevGraveyard Cemetery. Cause of death: ${grave.cause_of_death}.`;

  const copyTextToClipboard = async (text: string): Promise<boolean> => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      return true;
    } catch {
      return false;
    }
  };

  // Adaptive font sizing for title so it NEVER clips or cuts off
  const titleLength = grave.project_name.length;
  const getSquareTitleFontSize = () => {
    if (titleLength <= 14) return '52px';
    if (titleLength <= 24) return '42px';
    if (titleLength <= 36) return '34px';
    return '28px';
  };

  const getLandscapeTitleFontSize = () => {
    if (titleLength <= 16) return '46px';
    if (titleLength <= 28) return '36px';
    return '28px';
  };

  // Generate high-resolution PNG blob using html2canvas
  const generateBlob = async (): Promise<Blob | null> => {
    if (!exportCardRef.current) return null;
    try {
      // Ensure fonts are fully loaded without letting a font error abort rendering
      if (document.fonts && document.fonts.ready) {
        try {
          await document.fonts.ready;
        } catch {
          // Proceed with fallback fonts
        }
      }

      const canvas = await html2canvas(exportCardRef.current, {
        scale: 2, // 2x retina crisp rendering
        backgroundColor: currentTheme.bgHex,
        useCORS: true,
        allowTaint: false,
        logging: false,
        scrollX: 0,
        scrollY: 0,
      });

      return await new Promise<Blob | null>((resolve) => {
        try {
          canvas.toBlob((blob) => resolve(blob), 'image/png', 1.0);
        } catch (blobErr) {
          console.error('Canvas toBlob failed (possible CORS taint)', blobErr);
          resolve(null);
        }
      });
    } catch (err) {
      console.error('Failed to render memorial card', err);
      return null;
    }
  };

  const showTemporaryStatus = (
    message: string,
    options?: { fallbackUrl?: string; fallbackLabel?: string; tone?: 'success' | 'info' | 'error'; durationMs?: number }
  ) => {
    if (statusTimeoutRef.current !== null) {
      window.clearTimeout(statusTimeoutRef.current);
    }
    setShareFeedback({
      message,
      fallbackUrl: options?.fallbackUrl,
      fallbackLabel: options?.fallbackLabel,
      tone: options?.tone ?? 'success',
    });
    statusTimeoutRef.current = window.setTimeout(() => {
      setShareFeedback(null);
      statusTimeoutRef.current = null;
    }, options?.durationMs ?? 8000);
  };

  const handleDownload = async () => {
    setIsExporting(true);
    try {
      const blob = await generateBlob();
      if (!blob) throw new Error('Could not generate image');

      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const safeProjectName = grave.project_name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'project';
      link.download = `${safeProjectName}-memorial.png`;
      link.href = url;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      // Delay revoking so Safari/iOS finishes reading the blob URL
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      showTemporaryStatus('Memorial card PNG downloaded!', { tone: 'success', durationMs: 4000 });
      trackCardShared('download_png', { grave_id: grave.id, format, theme });
    } catch (err) {
      console.error('Download error:', err);
      showTemporaryStatus(
        'Could not render card image in this browser. Try "Copy Snippet" or "Copy Link" instead.',
        { tone: 'error', durationMs: 6000 }
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleCopyLink = async () => {
    const ok = await copyTextToClipboard(qrUrl);
    if (ok) {
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2500);
      showTemporaryStatus('Direct memorial link copied to clipboard.', { tone: 'success', durationMs: 3500 });
      trackCardShared('copy_link', { grave_id: grave.id, format, theme });
    } else {
      showTemporaryStatus('Could not copy link automatically. Please copy it from your browser address bar.', {
        tone: 'error',
        durationMs: 5000,
      });
    }
  };

  const generateMemorialImageFile = async (): Promise<{ blob: Blob; file: File; filename: string } | null> => {
    const blob = await generateBlob();
    if (!blob) return null;
    const safeProjectName = grave.project_name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'project';
    const filename = `${safeProjectName}-memorial.png`;
    const file = new File([blob], filename, { type: 'image/png' });
    return { blob, file, filename };
  };

  const buildTwitterShareText = (): string => {
    // Reserve space for X's 23-char t.co URL + separator so total stays safely within 280 chars
    const MAX_TEXT_LEN = 250;
    const lead = isOwner
      ? `I buried "${grave.project_name}" in @devgraveyard_og 🪦`
      : `Found "${grave.project_name}" in @devgraveyard_og 🪦`;
    const causeLine = `Cause: ${grave.cause_of_death}`;
    const suffix = '\n\nPay respects:';
    const prefix = `${lead}\n\n${causeLine}\n`;
    const remaining = MAX_TEXT_LEN - prefix.length - suffix.length - 2; // 2 for quotes
    const lesson = (grave.lesson_learned || '').trim().replace(/\s+/g, ' ');

    if (remaining >= 20 && lesson.length > 0) {
      const excerpt = lesson.length > remaining
        ? `${lesson.slice(0, Math.max(1, remaining - 1)).trimEnd()}…`
        : lesson;
      return `${prefix}"${excerpt}"${suffix}`;
    }

    const compact = `${lead}\n\n${causeLine}${suffix}`;
    return compact.length <= MAX_TEXT_LEN
      ? compact
      : `${compact.slice(0, MAX_TEXT_LEN - 1).trimEnd()}…`;
  };

  const handleShareTwitter = () => {
    const xText = buildTwitterShareText();
    const shareUrl = `https://x.com/intent/tweet?text=${encodeURIComponent(xText)}&url=${encodeURIComponent(qrUrl)}`;

    // MUST stay synchronous inside the click handler (no await before window.open) so popup blockers don't kill it
    window.open(shareUrl, '_blank', 'noopener,noreferrer,width=600,height=550');
    trackCardShared('x', { grave_id: grave.id, format, theme });

    showTemporaryStatus(
      'X composer opened! Tip: use "Download Card" or "Copy Image" below to attach the memorial PNG.',
      {
        fallbackUrl: shareUrl,
        fallbackLabel: "Didn't open? Open X directly →",
        tone: 'info',
        durationMs: 10000,
      }
    );
  };

  const handleShareLinkedIn = () => {
    const linkedInShareText = `${baseShareLead}\n\nLesson Learned: "${grave.lesson_learned}"`;
    const fullLinkedInText = `${linkedInShareText}\n\n${qrUrl}`;
    const shareUrl = `https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(fullLinkedInText)}`;

    // Open synchronously first (no await before window.open) to preserve user gesture activation
    window.open(shareUrl, '_blank', 'noopener,noreferrer,width=600,height=650');
    trackCardShared('linkedin', { grave_id: grave.id, format, theme });

    // Non-blocking clipboard copy so users can paste if LinkedIn doesn't pre-fill the text
    void copyTextToClipboard(fullLinkedInText).then((copiedText) => {
      showTemporaryStatus(
        copiedText
          ? 'LinkedIn composer opened & post text copied to clipboard (paste if needed). Attach the PNG via "Download Card" or "Copy Image".'
          : 'LinkedIn composer opened! Tip: use "Copy Snippet" if text is not pre-filled, or "Download Card" to attach the PNG.',
        {
          fallbackUrl: shareUrl,
          fallbackLabel: "Didn't open? Open LinkedIn directly →",
          tone: 'info',
          durationMs: 10000,
        }
      );
    });
  };

  const handleNativeShare = async () => {
    const shareText = baseShareLead;
    if (typeof navigator !== 'undefined' && navigator.share) {
      setIsExporting(true);
      try {
        const imageAsset = await generateMemorialImageFile();
        if (
          imageAsset &&
          typeof navigator.canShare === 'function' &&
          navigator.canShare({ files: [imageAsset.file] })
        ) {
          await navigator.share({
            files: [imageAsset.file],
            title: `${grave.project_name} | DevGraveyard Memorial`,
            text: shareText,
            url: qrUrl,
          });
        } else {
          await navigator.share({
            title: `${grave.project_name} | DevGraveyard Memorial`,
            text: shareText,
            url: qrUrl,
          });
        }
        trackCardShared('native', { grave_id: grave.id, format, theme });
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          console.error('Native share failed, falling back to copy link', err);
          handleCopyLink();
        }
      } finally {
        setIsExporting(false);
      }
    } else {
      handleCopyLink();
    }
  };

  const handleCopyImage = async () => {
    setIsExporting(true);
    try {
      const blob = await generateBlob();
      if (!blob) throw new Error('Could not generate image');

      if (navigator.clipboard && 'write' in navigator.clipboard && typeof ClipboardItem !== 'undefined') {
        await navigator.clipboard.write([
          new ClipboardItem({ 'image/png': blob })
        ]);
        setCopiedImage(true);
        window.setTimeout(() => setCopiedImage(false), 2500);
        showTemporaryStatus('Memorial card PNG copied to clipboard!', { tone: 'success', durationMs: 3500 });
        trackCardShared('copy_image', { grave_id: grave.id, format, theme });
      } else {
        await handleCopySnippet();
        showTemporaryStatus('Image clipboard is not supported here — copied the text snippet instead.', {
          tone: 'info',
          durationMs: 5000,
        });
      }
    } catch (err) {
      console.warn('Clipboard write image failed, falling back to snippet', err);
      await handleCopySnippet();
      showTemporaryStatus('Could not copy image to clipboard — copied the text snippet instead.', {
        tone: 'info',
        durationMs: 5000,
      });
    } finally {
      setIsExporting(false);
    }
  };

  const handleCopySnippet = async () => {
    const snippet = `🪦 ${baseShareLead}\n` +
      `⏳ Lived For: ${grave.lived_for || 'Unknown'}\n` +
      `🛠️ Tech Stack: ${grave.tech_stack || 'Code'}\n\n` +
      `"${grave.lesson_learned}"\n\n` +
      `Laid to rest by ${ownerDisplay}\n` +
      `Pay your respects: ${qrUrl}`;

    const ok = await copyTextToClipboard(snippet);
    if (ok) {
      setCopiedSnippet(true);
      window.setTimeout(() => setCopiedSnippet(false), 2000);
      showTemporaryStatus('Memorial snippet copied to clipboard.', { tone: 'success', durationMs: 3500 });
      trackCardShared('copy_snippet', { grave_id: grave.id, format, theme });
    } else {
      showTemporaryStatus('Could not copy snippet automatically.', { tone: 'error', durationMs: 4000 });
    }
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-2 sm:p-5" role="dialog" aria-modal="true">
      {/* Backdrop */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 bg-black/90 backdrop-blur-md"
      />

      {/* Modal Card */}
      <motion.div
        initial={{ scale: 0.96, opacity: 0, y: 15 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        exit={{ scale: 0.96, opacity: 0, y: 15 }}
        className="relative w-full max-w-2xl bg-zinc-950 border border-zinc-800 rounded-2xl shadow-2xl p-3 sm:p-6 flex flex-col gap-3 sm:gap-5 z-10 max-h-[92dvh] sm:max-h-[88dvh] overflow-y-auto custom-scrollbar overscroll-contain min-w-0"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-2 pb-2.5 sm:pb-3 border-b border-zinc-800 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-xl sm:text-2xl shrink-0" role="img" aria-label="Tombstone">🪦</span>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-lg font-bold font-serif text-white tracking-wider uppercase truncate">
                Memorial Share Card
              </h2>
              <p className="text-[11px] font-mono text-zinc-400 truncate">
                Export memorial card or share to social
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] p-2 flex items-center justify-center text-zinc-400 hover:text-white hover:bg-zinc-800 rounded-xl transition-colors cursor-pointer shrink-0"
            aria-label="Close share dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Controls: Format & Theme */}
        <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 text-xs font-mono">
          {/* Format selector */}
          <div className="flex items-center gap-1 bg-zinc-900 p-1 rounded-xl border border-zinc-800">
            <button
              onClick={() => setFormat('portrait')}
              className={`px-2.5 sm:px-3 py-1.5 rounded-xl transition-colors cursor-pointer ${
                format === 'portrait' ? 'bg-[#c53030] text-white font-bold' : 'text-zinc-400 hover:text-white'
              }`}
            >
              Memorial (4:5)
            </button>
            <button
              onClick={() => setFormat('landscape')}
              className={`px-2.5 sm:px-3 py-1.5 rounded-xl transition-colors cursor-pointer ${
                format === 'landscape' ? 'bg-[#c53030] text-white font-bold' : 'text-zinc-400 hover:text-white'
              }`}
            >
              Banner (16:9)
            </button>
          </div>

          {/* Theme selector */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(Object.keys(THEMES) as ThemeKey[]).map((tKey) => {
              const th = THEMES[tKey];
              const isSelected = theme === tKey;
              return (
                <button
                  key={tKey}
                  onClick={() => setTheme(tKey)}
                  className={`px-2.5 py-1.5 rounded-xl border text-[11px] transition-all cursor-pointer ${
                    isSelected
                      ? 'border-white text-white font-bold shadow-md bg-zinc-800'
                      : 'border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700 bg-zinc-900/60'
                  }`}
                >
                  <span className="inline-block w-2 h-2 rounded-full mr-1.5" style={{ backgroundColor: th.accentHex }} />
                  {th.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* Live Responsive Card Preview */}
        <div className="w-full flex items-center justify-center p-2 sm:p-4 bg-black/60 rounded-xl border border-zinc-900 min-w-0">
          <div
            className={`w-full transition-all duration-300 rounded-2xl border p-3.5 sm:p-6 flex flex-col justify-between shadow-2xl relative min-w-0 overflow-hidden ${
              format === 'portrait' ? 'max-w-md min-h-[300px] sm:min-h-[420px]' : 'max-w-xl min-h-[220px] sm:min-h-[290px]'
            }`}
            style={{
              backgroundColor: currentTheme.cardBgHex,
              borderColor: currentTheme.borderHex,
              color: currentTheme.textMainHex,
            }}
          >
            {/* Ambient subtle glow */}
            <div
              className="absolute top-0 right-0 w-32 h-32 rounded-full pointer-events-none opacity-20 blur-2xl"
              style={{ backgroundColor: currentTheme.accentHex }}
            />

            {/* Top Bar: Cause of Death & Brand */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2.5 min-w-0" style={{ borderColor: currentTheme.borderHex }}>
              <span
                className="px-2.5 py-0.5 rounded-full font-mono text-[10px] uppercase tracking-widest font-semibold border max-w-full break-words"
                style={{
                  backgroundColor: currentTheme.badgeBgHex,
                  color: currentTheme.accentHex,
                  borderColor: currentTheme.accentHex,
                }}
              >
                {grave.cause_of_death}
              </span>
              <span className="font-mono text-[9px] uppercase tracking-[0.2em] opacity-70 shrink-0" style={{ color: currentTheme.textSubHex }}>
                Dev Graveyard Archive
              </span>
            </div>

            {/* Main Center Content */}
            <div className="my-auto py-2 space-y-2 min-w-0">
              <h3
                className="font-bold font-sans tracking-tight leading-tight break-words min-w-0"
                style={{
                  fontSize: format === 'portrait' ? 'clamp(1.25rem, 4.5vw, 2.2rem)' : 'clamp(1.1rem, 3.8vw, 1.8rem)',
                  color: currentTheme.textMainHex,
                }}
              >
                {grave.project_name}
              </h3>

              <p className="font-mono text-xs opacity-75 break-words min-w-0" style={{ color: currentTheme.textSubHex }}>
                Laid to rest by <span style={{ color: currentTheme.accentHex }}>{ownerDisplay}</span>
                {grave.lived_for && ` • Lived: ${grave.lived_for}`}
              </p>

              {/* Lesson Learned Block */}
              <div
                className="p-2.5 sm:p-3 rounded-xl border-l-4 mt-2 min-w-0"
                style={{
                  backgroundColor: 'rgba(0,0,0,0.3)',
                  borderColor: currentTheme.accentHex,
                }}
              >
                <p className="font-serif italic text-xs sm:text-sm leading-relaxed break-words" style={{ color: currentTheme.textMainHex }}>
                  "{grave.lesson_learned}"
                </p>
              </div>

              {/* Tech Stack Pills */}
              {techStackList.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-1 min-w-0">
                  {techStackList.slice(0, 4).map((tech, idx) => (
                    <span
                      key={idx}
                      className="px-2 py-0.5 rounded text-[10px] font-mono border break-words max-w-full"
                      style={{
                        backgroundColor: 'rgba(255,255,255,0.04)',
                        borderColor: currentTheme.borderHex,
                        color: currentTheme.textSubHex,
                      }}
                    >
                      {tech}
                    </span>
                  ))}
                  {techStackList.length > 4 && (
                    <span className="px-1.5 py-0.5 text-[9px] font-mono opacity-60" style={{ color: currentTheme.textSubHex }}>
                      +{techStackList.length - 4} more
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Bottom Bar: Stats & QR */}
            <div className="flex items-center justify-between pt-2.5 border-t gap-2" style={{ borderColor: currentTheme.borderHex }}>
              <div className="flex items-center gap-3 font-mono text-[11px]">
                <div className="flex items-center gap-1">
                  <span>🌹</span>
                  <span className="font-bold">{respects}</span>
                </div>
                <div className="flex items-center gap-1">
                  <span>📜</span>
                  <span className="font-bold">{eulogiesCount}</span>
                </div>
                <div className="flex items-center gap-1" style={{ color: currentTheme.accentHex }}>
                  <Sparkles className="w-3 h-3" />
                  <span className="font-bold">{score}</span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div className="p-1 bg-white rounded shadow">
                  <QRCodeCanvas value={qrUrl} size={36} bgColor="#ffffff" fgColor="#000000" level="M" />
                </div>
                <span className="text-[9px] font-mono hidden sm:inline opacity-70" style={{ color: currentTheme.textSubHex }}>
                  Scan to mourn
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Social Share & Direct Dispatch Bar */}
        <div className="space-y-3 pt-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-mono uppercase tracking-widest text-zinc-400 flex items-center gap-1.5">
              <span>📢</span> Share Memorial
            </span>
            {copiedLink && (
              <span className="text-[11px] font-mono text-emerald-400 bg-emerald-950/60 border border-emerald-800/80 px-2 py-0.5 rounded-md animate-fade-in flex items-center gap-1">
                <Check className="w-3 h-3" /> Copied to Clipboard!
              </span>
            )}
          </div>

          {shareFeedback && (
            <div
              role="status"
              className={`text-[11px] font-mono px-3 py-2 rounded-xl border flex flex-wrap items-center justify-between gap-2 ${
                shareFeedback.tone === 'error'
                  ? 'text-red-300 bg-red-950/50 border-red-800/70'
                  : shareFeedback.tone === 'info'
                    ? 'text-zinc-200 bg-zinc-900/80 border-zinc-700'
                    : 'text-emerald-300 bg-emerald-950/50 border-emerald-800/70'
              }`}
            >
              <span>{shareFeedback.message}</span>
              {shareFeedback.fallbackUrl && (
                <a
                  href={shareFeedback.fallbackUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-red-300 hover:text-white underline underline-offset-2 shrink-0 font-semibold"
                >
                  {shareFeedback.fallbackLabel || 'Open directly →'}
                </a>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {/* Share to X (Twitter) */}
            <button
              onClick={handleShareTwitter}
              className="min-h-[44px] px-3 py-2.5 rounded-xl border border-zinc-800 bg-zinc-900/90 hover:bg-black hover:border-zinc-600 text-zinc-200 hover:text-white text-xs font-mono flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm active:scale-95"
              title="Share to X (Twitter)"
            >
              <svg className="w-3.5 h-3.5 fill-current shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
              </svg>
              <span>Share to X</span>
            </button>

            {/* Share to LinkedIn */}
            <button
              onClick={handleShareLinkedIn}
              className="min-h-[44px] px-3 py-2.5 rounded-xl border border-zinc-800 bg-zinc-900/90 hover:bg-[#0a66c2]/20 hover:border-[#0a66c2]/60 text-zinc-200 hover:text-white text-xs font-mono flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm active:scale-95"
              title="Share to LinkedIn"
            >
              <svg className="w-3.5 h-3.5 fill-current text-[#0a66c2] shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.46 8.76a1.64 1.64 0 1 0-.02-3.28 1.64 1.64 0 0 0 .02 3.28m1.4 9.74v-8.37H5.06v8.37h2.8z" />
              </svg>
              <span>LinkedIn</span>
            </button>

            {/* Native Share (Web Share API) or Fallback */}
            {canNativeShare ? (
              <button
                onClick={handleNativeShare}
                className="min-h-[44px] px-3 py-2.5 rounded-xl border border-zinc-800 bg-zinc-900/90 hover:bg-zinc-800 hover:border-zinc-600 text-zinc-200 hover:text-white text-xs font-mono flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm active:scale-95"
                title="Open native mobile/system share sheet"
              >
                <Share2 className="w-3.5 h-3.5 text-red-400 shrink-0" />
                <span>Share...</span>
              </button>
            ) : null}

            {/* Copy Link with Clear Tooltip/Toast */}
            <button
              onClick={handleCopyLink}
              className={`min-h-[44px] px-3 py-2.5 rounded-xl border text-xs font-mono flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm active:scale-95 ${
                !canNativeShare ? 'col-span-2' : ''
              } ${
                copiedLink 
                  ? 'border-emerald-600 bg-emerald-950/70 text-emerald-300 font-bold' 
                  : 'border-zinc-800 bg-zinc-900/90 hover:bg-zinc-800 hover:border-zinc-600 text-zinc-200 hover:text-white'
              }`}
              title="Copy direct link to this memorial"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" /> : <Link2 className="w-3.5 h-3.5 shrink-0" />}
              <span>{copiedLink ? 'Copied Link!' : 'Copy Link'}</span>
            </button>
          </div>
        </div>

        {/* Media Generation & Download Buttons */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-3 border-t border-zinc-800/80">
          <div className="flex items-center gap-2">
            <button
              onClick={handleCopySnippet}
              className="flex-1 sm:flex-none min-h-[44px] px-3.5 py-2.5 rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-300 hover:text-white hover:border-zinc-700 text-xs font-mono flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {copiedSnippet ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
              <span>{copiedSnippet ? 'Snippet Copied!' : 'Copy Snippet'}</span>
            </button>

            <button
              onClick={handleCopyImage}
              disabled={isExporting}
              className="flex-1 sm:flex-none min-h-[44px] px-3.5 py-2.5 rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-300 hover:text-white hover:border-zinc-700 text-xs font-mono flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
            >
              {copiedImage ? <Check className="w-4 h-4 text-emerald-400" /> : <ImageIcon className="w-4 h-4" />}
              <span>{copiedImage ? 'Image Copied!' : 'Copy Image'}</span>
            </button>
          </div>

          <button
            onClick={handleDownload}
            disabled={isExporting}
            className="min-h-[44px] px-5 py-2.5 bg-[#c53030] hover:bg-[#b91c1c] text-white rounded-xl text-xs font-mono uppercase tracking-wider font-bold flex items-center justify-center gap-2 shadow-lg shadow-red-950/40 transition-all cursor-pointer disabled:opacity-50"
          >
            {isExporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            <span>{isExporting ? 'Generating (2x)...' : 'Download Card'}</span>
          </button>
        </div>
      </motion.div>

      {/* Offscreen Pure Pixel Export Target (Always fully rendered with fixed pixel dimensions so html2canvas never cuts off or offsets) */}
      <div
        style={{
          position: 'fixed',
          top: 0,
          left: '-99999px',
          pointerEvents: 'none',
        }}
      >
        {format === 'portrait' ? (
          // Portrait Memorial Export Node: 1080 x 1350 px (4:5, no clipping)
          <div
            ref={exportCardRef}
            style={{
              width: '1080px',
              minHeight: '1350px',
              backgroundColor: currentTheme.bgHex,
              padding: '64px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              boxSizing: 'border-box',
              fontFamily: 'Inter, system-ui, sans-serif',
              position: 'relative',
            }}
          >
            {/* Card Shell */}
            <div
              style={{
                width: '100%',
                flex: 1,
                backgroundColor: currentTheme.cardBgHex,
                border: `3px solid ${currentTheme.borderHex}`,
                borderRadius: '32px',
                padding: '56px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                boxSizing: 'border-box',
                position: 'relative',
              }}
            >
              {/* Header */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  borderBottom: `2px solid ${currentTheme.borderHex}`,
                  paddingBottom: '28px',
                  gap: '20px',
                }}
              >
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: currentTheme.badgeBgHex,
                    color: currentTheme.accentHex,
                    border: `2px solid ${currentTheme.accentHex}`,
                    borderRadius: '9999px',
                    padding: '10px 24px',
                    fontFamily: 'Space Mono, monospace',
                    fontSize: '18px',
                    lineHeight: '1.2',
                    fontWeight: 'bold',
                    textTransform: 'uppercase',
                    letterSpacing: '0.15em',
                  }}
                >
                  {grave.cause_of_death}
                </div>

                <div
                  style={{
                    fontFamily: 'Space Mono, monospace',
                    fontSize: '16px',
                    lineHeight: '1.2',
                    letterSpacing: '0.25em',
                    textTransform: 'uppercase',
                    color: currentTheme.textSubHex,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                  }}
                >
                  <span style={{ lineHeight: '1.2' }}>🪦</span>
                  <span style={{ lineHeight: '1.2' }}>DEV GRAVEYARD ARCHIVE</span>
                </div>
              </div>

              {/* Center Content */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', margin: 'auto 0' }}>
                <h1
                  style={{
                    fontFamily: 'Inter, system-ui, sans-serif',
                    fontSize: getSquareTitleFontSize(),
                    fontWeight: 800,
                    color: currentTheme.textMainHex,
                    lineHeight: '1.15',
                    margin: 0,
                    wordBreak: 'break-word',
                  }}
                >
                  {grave.project_name}
                </h1>

                <div
                  style={{
                    fontFamily: 'Space Mono, monospace',
                    fontSize: '20px',
                    lineHeight: '1.4',
                    color: currentTheme.textSubHex,
                  }}
                >
                  Laid to rest by <span style={{ color: currentTheme.accentHex, fontWeight: 'bold' }}>{ownerDisplay}</span>
                  {grave.lived_for && ` • Lived for: ${grave.lived_for}`}
                </div>

                {/* Lesson learned block */}
                <div
                  style={{
                    backgroundColor: 'rgba(0, 0, 0, 0.4)',
                    borderLeft: `6px solid ${currentTheme.accentHex}`,
                    borderRadius: '16px',
                    padding: '28px 32px',
                    marginTop: '8px',
                  }}
                >
                  <div
                    style={{
                      fontFamily: 'Space Mono, monospace',
                      fontSize: '14px',
                      lineHeight: '1.3',
                      textTransform: 'uppercase',
                      letterSpacing: '0.2em',
                      color: currentTheme.textSubHex,
                      marginBottom: '10px',
                    }}
                  >
                    Epitaph & Lesson Learned
                  </div>
                  <p
                    style={{
                      fontFamily: 'Crimson Pro, Times New Roman, serif',
                      fontStyle: 'italic',
                      fontSize: '28px',
                      lineHeight: '1.45',
                      color: currentTheme.textMainHex,
                      margin: 0,
                      wordBreak: 'break-word',
                    }}
                  >
                    "{grave.lesson_learned}"
                  </p>
                </div>

                {/* Tech Stack */}
                {techStackList.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', marginTop: '4px' }}>
                    {techStackList.slice(0, 6).map((tech, i) => (
                      <span
                        key={i}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          backgroundColor: 'rgba(255, 255, 255, 0.05)',
                          border: `1.5px solid ${currentTheme.borderHex}`,
                          borderRadius: '8px',
                          padding: '8px 16px',
                          fontFamily: 'Space Mono, monospace',
                          fontSize: '16px',
                          lineHeight: '1.2',
                          color: currentTheme.textSubHex,
                        }}
                      >
                        {tech}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Bottom Footer */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  borderTop: `2px solid ${currentTheme.borderHex}`,
                  paddingTop: '28px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '32px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <span style={{ fontSize: '24px', lineHeight: '1.2' }}>🌹</span>
                    <span style={{ fontFamily: 'Space Mono, monospace', fontSize: '22px', lineHeight: '1.2', fontWeight: 'bold', color: currentTheme.textMainHex }}>
                      {respects} RIPs
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <span style={{ fontSize: '24px', lineHeight: '1.2' }}>📜</span>
                    <span style={{ fontFamily: 'Space Mono, monospace', fontSize: '22px', lineHeight: '1.2', fontWeight: 'bold', color: currentTheme.textMainHex }}>
                      {eulogiesCount} Eulogies
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: currentTheme.accentHex }}>
                    <span style={{ fontSize: '20px', lineHeight: '1.2' }}>⚡</span>
                    <span style={{ fontFamily: 'Space Mono, monospace', fontSize: '22px', lineHeight: '1.2', fontWeight: 'bold' }}>
                      {score} GraveScore
                    </span>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '18px' }}>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontFamily: 'Space Mono, monospace', fontSize: '13px', lineHeight: '1.3', color: currentTheme.textSubHex, textTransform: 'uppercase', letterSpacing: '0.1em' }}>
                      Scan to Pay Respects
                    </div>
                    <div style={{ fontFamily: 'Space Mono, monospace', fontSize: '11px', lineHeight: '1.3', color: currentTheme.accentHex }}>
                      devgraveyard.vercel.app
                    </div>
                  </div>
                  <div style={{ padding: '8px', backgroundColor: '#ffffff', borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <QRCodeCanvas value={qrUrl} size={90} bgColor="#ffffff" fgColor="#000000" level="H" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : (
          // Landscape Banner Export Node: 1200 x 630 px (no clipping)
          <div
            ref={exportCardRef}
            style={{
              width: '1200px',
              minHeight: '630px',
              backgroundColor: currentTheme.bgHex,
              padding: '40px',
              display: 'flex',
              boxSizing: 'border-box',
              fontFamily: 'Inter, system-ui, sans-serif',
              position: 'relative',
            }}
          >
            {/* Card Shell */}
            <div
              style={{
                width: '100%',
                flex: 1,
                backgroundColor: currentTheme.cardBgHex,
                border: `3px solid ${currentTheme.borderHex}`,
                borderRadius: '28px',
                padding: '40px 48px',
                display: 'flex',
                gap: '40px',
                boxSizing: 'border-box',
                position: 'relative',
              }}
            >
              {/* Left Column (Content) */}
              <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                {/* Header */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: currentTheme.badgeBgHex,
                      color: currentTheme.accentHex,
                      border: `1.5px solid ${currentTheme.accentHex}`,
                      borderRadius: '9999px',
                      padding: '8px 18px',
                      fontFamily: 'Space Mono, monospace',
                      fontSize: '14px',
                      lineHeight: '1.2',
                      fontWeight: 'bold',
                      textTransform: 'uppercase',
                      letterSpacing: '0.15em',
                    }}
                  >
                    {grave.cause_of_death}
                  </div>
                  <span style={{ fontFamily: 'Space Mono, monospace', fontSize: '13px', lineHeight: '1.2', color: currentTheme.textSubHex, letterSpacing: '0.2em' }}>
                    DEV GRAVEYARD ARCHIVE
                  </span>
                </div>

                {/* Title & Metadata */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', margin: '12px 0' }}>
                  <h1
                    style={{
                      fontFamily: 'Inter, system-ui, sans-serif',
                      fontSize: getLandscapeTitleFontSize(),
                      fontWeight: 800,
                      color: currentTheme.textMainHex,
                      lineHeight: '1.15',
                      margin: 0,
                      wordBreak: 'break-word',
                    }}
                  >
                    {grave.project_name}
                  </h1>

                  <div style={{ fontFamily: 'Space Mono, monospace', fontSize: '16px', lineHeight: '1.4', color: currentTheme.textSubHex }}>
                    Laid to rest by <span style={{ color: currentTheme.accentHex, fontWeight: 'bold' }}>{ownerDisplay}</span>
                    {grave.lived_for && ` • Lived: ${grave.lived_for}`}
                  </div>

                  {/* Lesson learned */}
                  <div
                    style={{
                      backgroundColor: 'rgba(0,0,0,0.4)',
                      borderLeft: `4px solid ${currentTheme.accentHex}`,
                      borderRadius: '12px',
                      padding: '14px 20px',
                      marginTop: '6px',
                    }}
                  >
                    <p
                      style={{
                        fontFamily: 'Crimson Pro, Times New Roman, serif',
                        fontStyle: 'italic',
                        fontSize: '20px',
                        lineHeight: '1.4',
                        color: currentTheme.textMainHex,
                        margin: 0,
                        wordBreak: 'break-word',
                      }}
                    >
                      "{grave.lesson_learned}"
                    </p>
                  </div>
                </div>

                {/* Footer Left */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '24px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '18px', lineHeight: '1.2' }}>🌹</span>
                    <span style={{ fontFamily: 'Space Mono, monospace', fontSize: '16px', lineHeight: '1.2', fontWeight: 'bold', color: currentTheme.textMainHex }}>
                      {respects} RIPs
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '18px', lineHeight: '1.2' }}>📜</span>
                    <span style={{ fontFamily: 'Space Mono, monospace', fontSize: '16px', lineHeight: '1.2', fontWeight: 'bold', color: currentTheme.textMainHex }}>
                      {eulogiesCount} Eulogies
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: currentTheme.accentHex }}>
                    <span style={{ fontSize: '16px', lineHeight: '1.2' }}>⚡</span>
                    <span style={{ fontFamily: 'Space Mono, monospace', fontSize: '16px', lineHeight: '1.2', fontWeight: 'bold' }}>
                      {score} GraveScore
                    </span>
                  </div>
                </div>
              </div>

              {/* Right Column (QR & Branding) */}
              <div
                style={{
                  width: '220px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderLeft: `2px solid ${currentTheme.borderHex}`,
                  paddingLeft: '32px',
                  textAlign: 'center',
                  gap: '16px',
                }}
              >
                <div style={{ padding: '12px', backgroundColor: '#ffffff', borderRadius: '16px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <QRCodeCanvas value={qrUrl} size={140} bgColor="#ffffff" fgColor="#000000" level="H" />
                </div>
                <div>
                  <div style={{ fontFamily: 'Space Mono, monospace', fontSize: '13px', lineHeight: '1.3', fontWeight: 'bold', color: currentTheme.textMainHex, textTransform: 'uppercase', letterSpacing: '0.1em' }}>
                    🪦 Dev Graveyard
                  </div>
                  <div style={{ fontFamily: 'Space Mono, monospace', fontSize: '10px', lineHeight: '1.3', color: currentTheme.textSubHex, marginTop: '4px' }}>
                    Scan to pay respects
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
