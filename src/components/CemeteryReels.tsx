import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Flame,
  MessageSquare,
  Share2,
  Skull,
  Sparkles,
} from 'lucide-react';
import { Grave } from '../types';
import { pressF, unpressF } from '../services/graveService';
import { trackRespectPaid } from '../services/analyticsService';
import { useAuth } from '../contexts/AuthContext';
import { AuthPromptModal } from './AuthPromptModal';
import { ShareCardModal } from './ShareCardModal';

interface CemeteryReelsProps {
  graves: Grave[];
  onOpenGrave: (grave: Grave) => void;
  onGraveUpdate?: (updatedGrave: Grave) => void;
}

export const CemeteryReels: React.FC<CemeteryReelsProps> = ({
  graves,
  onOpenGrave,
  onGraveUpdate,
}) => {
  const { user, userProfile } = useAuth();
  const navigate = useNavigate();
  const currentUserDisplayName = userProfile?.username || '';

  const containerRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [showAuthPrompt, setShowAuthPrompt] = useState(false);
  const [authPromptAction, setAuthPromptAction] = useState('pay respects');
  const [shareModalGrave, setShareModalGrave] = useState<Grave | null>(null);
  const [mournersOpenId, setMournersOpenId] = useState<string | null>(null);
  const [pendingRespectIds, setPendingRespectIds] = useState<Record<string, boolean>>({});

  // Reset active index when filtered list shrinks
  useEffect(() => {
    if (activeIndex >= graves.length && graves.length > 0) {
      setActiveIndex(0);
      containerRef.current?.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [graves.length, activeIndex]);

  // Track currently visible reel card using IntersectionObserver
  useEffect(() => {
    const root = containerRef.current;
    if (!root || graves.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.55) {
            const idx = Number((entry.target as HTMLElement).dataset.reelIndex);
            if (!Number.isNaN(idx)) {
              setActiveIndex(idx);
              setMournersOpenId(null);
            }
          }
        }
      },
      {
        root,
        threshold: [0.55, 0.75],
      }
    );

    cardRefs.current.forEach((el) => {
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, [graves]);

  const scrollToIndex = useCallback(
    (index: number) => {
      const clamped = Math.max(0, Math.min(index, graves.length - 1));
      const target = cardRefs.current[clamped];
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        setActiveIndex(clamped);
      }
    },
    [graves.length]
  );

  // Keyboard ArrowUp / ArrowDown navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (shareModalGrave || showAuthPrompt) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        scrollToIndex(activeIndex + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        scrollToIndex(activeIndex - 1);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeIndex, scrollToIndex, shareModalGrave, showAuthPrompt]);

  const handleToggleRespect = async (grave: Grave) => {
    if (!user || !currentUserDisplayName) {
      setAuthPromptAction('pay respects (Press F)');
      setShowAuthPrompt(true);
      return;
    }

    if (pendingRespectIds[grave.id]) return;

    const currentRips = grave.rips || [];
    const hasPressed = currentRips.includes(currentUserDisplayName);
    const currentRespects = grave.respects || 0;

    const optimisticGrave: Grave = {
      ...grave,
      respects: hasPressed ? Math.max(0, currentRespects - 1) : currentRespects + 1,
      rips: hasPressed
        ? currentRips.filter((r) => r !== currentUserDisplayName)
        : [...currentRips, currentUserDisplayName],
    };

    onGraveUpdate?.(optimisticGrave);
    setPendingRespectIds((prev) => ({ ...prev, [grave.id]: true }));

    try {
      if (hasPressed) {
        await unpressF(grave.id, currentUserDisplayName);
      } else {
        await pressF(grave.id, currentUserDisplayName);
        trackRespectPaid(grave.id);
      }
    } catch (err) {
      console.error('Failed to toggle respect:', err);
      onGraveUpdate?.(grave);
    } finally {
      setPendingRespectIds((prev) => ({ ...prev, [grave.id]: false }));
    }
  };

  if (graves.length === 0) return null;

  return (
    <>
      <AuthPromptModal
        isOpen={showAuthPrompt}
        onClose={() => setShowAuthPrompt(false)}
        actionText={authPromptAction}
      />

      {shareModalGrave && (
        <ShareCardModal
          grave={shareModalGrave}
          respects={shareModalGrave.respects || 0}
          eulogiesCount={shareModalGrave.eulogies?.length || 0}
          graveOwnerUsername={
            shareModalGrave.is_anonymous ? null : shareModalGrave.user_name || null
          }
          onClose={() => setShareModalGrave(null)}
        />
      )}

      <div className="relative flex items-center justify-center w-full">
        {/* Reel Frame */}
        <div className="relative w-full max-w-[460px] mx-auto">
          {/* Top-right Counter & Progress Pill */}
          <div className="absolute top-3 right-3 z-30 flex items-center gap-2 pointer-events-none">
            <span className="px-2.5 py-1 rounded-full bg-black/75 backdrop-blur-md border border-zinc-800/90 text-[11px] font-mono text-zinc-300 shadow-lg">
              {activeIndex + 1} <span className="text-zinc-600">/</span> {graves.length}
            </span>
          </div>

          {/* Vertical Snap Scroll Container */}
          <div
            ref={containerRef}
            className="h-[calc(100dvh-13.5rem)] sm:h-[calc(100dvh-12rem)] min-h-[520px] max-h-[780px] w-full snap-y snap-mandatory overflow-y-scroll rounded-2xl border border-zinc-800/90 bg-[#0a0a0c] shadow-[0_0_50px_rgba(0,0,0,0.85)] [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
          >
            {graves.map((grave, index) => {
              const year = new Date(grave.created_at).getFullYear();
              const respectsCount = grave.respects || 0;
              const ripsList = grave.rips || [];
              const eulogiesCount = grave.eulogies?.length || 0;
              const hasPressedF = Boolean(
                currentUserDisplayName && ripsList.includes(currentUserDisplayName)
              );
              const techItems = grave.tech_stack
                ? grave.tech_stack
                    .split(',')
                    .map((t) => t.trim())
                    .filter(Boolean)
                : [];

              return (
                <div
                  key={grave.id}
                  ref={(el) => {
                    cardRefs.current[index] = el;
                  }}
                  data-reel-index={index}
                  className="snap-start snap-always relative h-full w-full shrink-0 flex flex-col justify-between p-5 sm:p-6 overflow-hidden select-none"
                >
                  {/* Subtle gothic ambient background */}
                  <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_15%,rgba(197,48,48,0.14),transparent_48%),radial-gradient(circle_at_85%_85%,rgba(197,48,48,0.08),transparent_45%)]" />
                  <div className="pointer-events-none absolute top-0 inset-x-0 h-px bg-gradient-to-r from-transparent via-[#c53030]/50 to-transparent" />

                  {/* Faint tombstone cross watermark */}
                  <div className="pointer-events-none absolute -right-6 -top-6 text-[130px] font-serif text-white/[0.025] leading-none">
                    ✟
                  </div>

                  {/* Top Author & Status Row */}
                  <div className="relative z-10 flex items-center justify-between gap-2 pr-14">
                    <div className="flex items-center gap-2 min-w-0">
                      {!grave.is_anonymous && grave.user_name ? (
                        <Link
                          to={`/user/${grave.user_name}`}
                          className="flex items-center gap-2 px-2.5 py-1 rounded-full bg-zinc-900/90 border border-zinc-800 hover:border-[#c53030]/60 transition-colors min-w-0"
                        >
                          {grave.user_avatar ? (
                            <img
                              src={grave.user_avatar}
                              alt={grave.user_name}
                              className="w-5 h-5 rounded-full object-cover border border-zinc-700 shrink-0"
                            />
                          ) : (
                            <span className="text-xs shrink-0">👤</span>
                          )}
                          <span className="text-xs font-mono text-zinc-200 truncate">
                            @{grave.user_name}
                          </span>
                        </Link>
                      ) : (
                        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-zinc-900/80 border border-zinc-800/80">
                          <span className="text-xs">👻</span>
                          <span className="text-[11px] font-mono text-zinc-400 uppercase tracking-wider">
                            Anonymous
                          </span>
                        </div>
                      )}

                      <span className="text-[11px] font-mono text-zinc-500 shrink-0">
                        • {year}
                      </span>
                    </div>

                    {grave.is_resurrected && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 text-[10px] font-mono uppercase tracking-wider shrink-0">
                        <Sparkles className="w-3 h-3" />
                        Resurrected
                      </span>
                    )}
                  </div>

                  {/* Center Main Content (padded right for vertical action rail) */}
                  <div className="relative z-10 flex-1 flex flex-col justify-center gap-4 pr-14 sm:pr-16 my-3 overflow-y-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
                    {/* Cause of death & Lifespan */}
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#c53030]/15 border border-[#c53030]/40 text-[#f87171] text-[11px] font-mono uppercase tracking-widest">
                        <Skull className="w-3 h-3" />
                        {grave.cause_of_death}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-zinc-900/90 border border-zinc-800 text-zinc-400 text-[11px] font-mono">
                        <Clock className="w-3 h-3 text-zinc-500" />
                        Lived: {grave.lived_for}
                      </span>
                    </div>

                    {/* Project Name */}
                    <h2
                      onClick={() => onOpenGrave(grave)}
                      className="text-2xl sm:text-3xl font-bold font-sans text-white tracking-tight leading-tight cursor-pointer hover:text-red-200 transition-colors break-words"
                    >
                      {grave.project_name}
                    </h2>

                    {/* Lesson Learned / Post-Mortem */}
                    <div className="border-l-2 border-[#c53030]/60 pl-3.5 py-1 bg-zinc-950/40 rounded-r-lg">
                      <span className="block text-[10px] font-mono uppercase tracking-widest text-zinc-500 mb-1">
                        Post-Mortem & Lesson Learned
                      </span>
                      <p className="font-serif italic text-zinc-200 text-sm sm:text-base leading-relaxed line-clamp-6">
                        "{grave.lesson_learned}"
                      </p>
                      {grave.lesson_learned.length > 180 && (
                        <button
                          onClick={() => onOpenGrave(grave)}
                          className="mt-1.5 text-[11px] font-mono text-[#c53030] hover:text-red-400 underline underline-offset-2 cursor-pointer"
                        >
                          Read full epitaph →
                        </button>
                      )}
                    </div>

                    {/* Tech Stack Pills */}
                    {techItems.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {techItems.slice(0, 6).map((tech, idx) => (
                          <span
                            key={idx}
                            className="px-2 py-0.5 bg-zinc-900/90 border border-zinc-800 rounded-md text-[11px] font-mono text-zinc-300"
                          >
                            {tech}
                          </span>
                        ))}
                        {techItems.length > 6 && (
                          <span className="px-2 py-0.5 text-[11px] font-mono text-zinc-500">
                            +{techItems.length - 6} more
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Bottom Hint / Repo Link */}
                  <div className="relative z-10 flex items-center justify-between gap-3 pr-14 pt-2 border-t border-zinc-800/60">
                    {grave.github_link ? (
                      <a
                        href={grave.github_link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-mono text-zinc-400 hover:text-white transition-colors truncate"
                      >
                        <svg className="w-3.5 h-3.5 shrink-0" fill="currentColor" viewBox="0 0 24 24">
                          <path
                            fillRule="evenodd"
                            d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.531 1.032 1.531 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
                            clipRule="evenodd"
                          />
                        </svg>
                        <span className="truncate">Source Repository</span>
                      </a>
                    ) : (
                      <span className="text-[11px] font-mono text-zinc-600">
                        Swipe or use ↑ ↓ keys
                      </span>
                    )}

                    <button
                      onClick={() => navigate(`/grave/${grave.id}`)}
                      className="text-[11px] font-mono text-zinc-400 hover:text-[#c53030] transition-colors cursor-pointer shrink-0"
                    >
                      View Grave →
                    </button>
                  </div>

                  {/* IG Reels-style Right-Side Vertical Action Rail */}
                  <div className="absolute right-3 bottom-5 z-20 flex flex-col items-center gap-3.5">
                    {/* Pay Respect (F) */}
                    <button
                      onClick={() => handleToggleRespect(grave)}
                      className="group/btn flex flex-col items-center gap-1 cursor-pointer focus:outline-none"
                      title={hasPressedF ? 'Respected (Click to undo)' : 'Press F to Pay Respects'}
                    >
                      <div
                        className={`w-11 h-11 rounded-full flex items-center justify-center border transition-all ${
                          hasPressedF
                            ? 'bg-[#c53030]/25 border-[#c53030] text-red-400 shadow-[0_0_18px_rgba(197,48,48,0.45)] scale-105'
                            : 'bg-zinc-900/90 border-zinc-800 text-zinc-300 group-hover/btn:border-[#c53030]/60 group-hover/btn:text-white'
                        }`}
                      >
                        <Flame className={`w-5 h-5 ${hasPressedF ? 'fill-current' : ''}`} />
                      </div>
                      <span className="text-[11px] font-mono text-zinc-300">
                        {respectsCount}
                      </span>
                    </button>

                    {/* RIP Mourners */}
                    <div className="relative flex flex-col items-center">
                      <button
                        onClick={() =>
                          setMournersOpenId((prev) => (prev === grave.id ? null : grave.id))
                        }
                        className="group/btn flex flex-col items-center gap-1 cursor-pointer focus:outline-none"
                        title="View Mourners (RIP)"
                      >
                        <div className="w-11 h-11 rounded-full flex items-center justify-center border bg-zinc-900/90 border-zinc-800 text-zinc-300 group-hover/btn:border-zinc-600 group-hover/btn:text-white transition-all">
                          <Skull className="w-5 h-5" />
                        </div>
                        <span className="text-[10px] font-mono text-zinc-400">
                          {ripsList.length} RIP
                        </span>
                      </button>

                      {mournersOpenId === grave.id && (
                        <div className="absolute right-14 bottom-0 w-44 bg-zinc-950/95 border border-zinc-800 rounded-xl p-2.5 shadow-2xl z-30 text-left backdrop-blur-md">
                          <div className="text-[10px] font-mono text-zinc-500 uppercase tracking-wider mb-1">
                            Mourners ({ripsList.length})
                          </div>
                          <div className="max-h-24 overflow-y-auto text-xs font-mono text-zinc-300 space-y-1">
                            {ripsList.length === 0 ? (
                              <span className="text-zinc-600 italic">No respects yet</span>
                            ) : (
                              ripsList.map((r, i) => (
                                <div key={i} className="truncate">
                                  @{r}
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Discussions / Eulogies */}
                    <button
                      onClick={() => onOpenGrave(grave)}
                      className="group/btn flex flex-col items-center gap-1 cursor-pointer focus:outline-none"
                      title="Open Discussions & Eulogies"
                    >
                      <div className="w-11 h-11 rounded-full flex items-center justify-center border bg-zinc-900/90 border-zinc-800 text-zinc-300 group-hover/btn:border-[#c53030]/60 group-hover/btn:text-white transition-all">
                        <MessageSquare className="w-5 h-5" />
                      </div>
                      <span className="text-[11px] font-mono text-zinc-300">
                        {eulogiesCount}
                      </span>
                    </button>

                    {/* Open Full Grave */}
                    <button
                      onClick={() => navigate(`/grave/${grave.id}`)}
                      className="group/btn flex flex-col items-center gap-1 cursor-pointer focus:outline-none"
                      title="Open Full Grave Page"
                    >
                      <div className="w-11 h-11 rounded-full flex items-center justify-center border bg-zinc-900/90 border-zinc-800 text-zinc-300 group-hover/btn:border-zinc-600 group-hover/btn:text-white transition-all">
                        <ExternalLink className="w-4 h-4" />
                      </div>
                      <span className="text-[10px] font-mono text-zinc-400">Open</span>
                    </button>

                    {/* Share */}
                    <button
                      onClick={() => setShareModalGrave(grave)}
                      className="group/btn flex flex-col items-center gap-1 cursor-pointer focus:outline-none"
                      title="Share Memorial Card"
                    >
                      <div className="w-11 h-11 rounded-full flex items-center justify-center border bg-zinc-900/90 border-zinc-800 text-zinc-300 group-hover/btn:border-[#c53030]/60 group-hover/btn:text-white transition-all">
                        <Share2 className="w-4 h-4" />
                      </div>
                      <span className="text-[10px] font-mono text-zinc-400">Share</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Desktop Up / Down Navigation Controls */}
        <div className="hidden md:flex flex-col items-center gap-3 ml-6">
          <button
            onClick={() => scrollToIndex(activeIndex - 1)}
            disabled={activeIndex === 0}
            aria-label="Previous grave"
            className="w-11 h-11 rounded-full flex items-center justify-center border border-zinc-800 bg-zinc-900/90 text-zinc-300 hover:text-white hover:border-[#c53030]/60 disabled:opacity-30 disabled:pointer-events-none transition-all cursor-pointer shadow-lg"
          >
            <ChevronUp className="w-5 h-5" />
          </button>

          {/* Subtle progress bar */}
          <div className="w-1 h-24 rounded-full bg-zinc-900 overflow-hidden">
            <div
              className="w-full bg-[#c53030] rounded-full transition-all duration-300"
              style={{
                height: `${((activeIndex + 1) / graves.length) * 100}%`,
              }}
            />
          </div>

          <button
            onClick={() => scrollToIndex(activeIndex + 1)}
            disabled={activeIndex >= graves.length - 1}
            aria-label="Next grave"
            className="w-11 h-11 rounded-full flex items-center justify-center border border-zinc-800 bg-zinc-900/90 text-zinc-300 hover:text-white hover:border-[#c53030]/60 disabled:opacity-30 disabled:pointer-events-none transition-all cursor-pointer shadow-lg"
          >
            <ChevronDown className="w-5 h-5" />
          </button>
        </div>
      </div>
    </>
  );
};
