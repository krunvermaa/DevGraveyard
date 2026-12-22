import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Clock,
  ExternalLink,
  Flame,
  Loader2,
  MessageSquare,
  Send,
  Share2,
  Skull,
  Sparkles,
  X,
} from 'lucide-react';
import { Eulogy, Grave } from '../types';
import { dropEulogy, getGraves, pressF, unpressF } from '../services/graveService';
import { trackRespectPaid } from '../services/analyticsService';
import { useAuth } from '../contexts/AuthContext';
import { AuthPromptModal } from '../components/modals/AuthPromptModal';
import { ShareCardModal } from '../components/modals/ShareCardModal';
import { DispatchGraveModal } from '../components/modals/DispatchGraveModal';

interface FeedItem {
  grave: Grave;
  feedKey: string;
}

export const Scroll: React.FC = () => {
  const { user, userProfile } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const currentUserDisplayName = userProfile?.username || '';

  const containerRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);
  const cycleCountRef = useRef(0);
  const hasRestoredReturnRef = useRef(false);

  const [baseGraves, setBaseGraves] = useState<Grave[]>([]);
  const [feedItems, setFeedItems] = useState<FeedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeIndex, setActiveIndex] = useState(0);

  // Modals & Drawers
  const [showAuthPrompt, setShowAuthPrompt] = useState(false);
  const [authPromptAction, setAuthPromptAction] = useState('pay respects');
  const [eulogiesGrave, setEulogiesGrave] = useState<Grave | null>(null);
  const [eulogyInput, setEulogyInput] = useState('');
  const [submittingEulogy, setSubmittingEulogy] = useState(false);
  const [eulogyError, setEulogyError] = useState<string | null>(null);

  const [shareSheetGrave, setShareSheetGrave] = useState<Grave | null>(null);
  const [shareCardGrave, setShareCardGrave] = useState<Grave | null>(null);
  const [dispatchGrave, setDispatchGrave] = useState<Grave | null>(null);

  const [pendingRespectIds, setPendingRespectIds] = useState<Record<string, boolean>>({});

  const buildCycle = useCallback((graves: Grave[], cycleIndex: number): FeedItem[] => {
    return graves.map((grave) => ({
      grave,
      feedKey: `${grave.id}-cycle-${cycleIndex}`,
    }));
  }, []);

  useEffect(() => {
    let mounted = true;
    const fetchInitial = async () => {
      try {
        const data = await getGraves();
        if (!mounted) return;
        setBaseGraves(data);
        if (data.length > 0) {
          cycleCountRef.current = 1;
          setFeedItems(buildCycle(data, 0));
        }
      } catch (err) {
        console.error('Failed to load graves for SCROLL:', err);
      } finally {
        if (mounted) setLoading(false);
      }
    };
    fetchInitial();
    return () => {
      mounted = false;
    };
  }, [buildCycle]);

  // Restore exact grave scroll position when returning from GraveView
  useEffect(() => {
    if (hasRestoredReturnRef.current || feedItems.length === 0) return;

    const returnGraveId =
      (location.state as { returnToGraveId?: string } | null)?.returnToGraveId ||
      sessionStorage.getItem('scroll_return_grave_id');

    if (!returnGraveId) return;

    const idx = feedItems.findIndex((item) => item.grave.id === returnGraveId);
    hasRestoredReturnRef.current = true;
    sessionStorage.removeItem('scroll_return_grave_id');
    navigate('/scroll', { replace: true, state: {} });

    if (idx !== -1) {
      const target = cardRefs.current[idx];
      if (target) {
        target.scrollIntoView({ behavior: 'auto', block: 'start' });
      }
      setActiveIndex(idx);
    }
  }, [feedItems, location.state, navigate]);

  // Append next cycle smoothly when approaching the end of the current feed
  useEffect(() => {
    if (baseGraves.length === 0 || feedItems.length === 0) return;
    if (activeIndex >= feedItems.length - 3) {
      const nextCycle = cycleCountRef.current;
      cycleCountRef.current += 1;
      setFeedItems((prev) => [...prev, ...buildCycle(baseGraves, nextCycle)]);
    }
  }, [activeIndex, baseGraves, feedItems.length, buildCycle]);

  // Track active card via IntersectionObserver
  useEffect(() => {
    const root = containerRef.current;
    if (!root || feedItems.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
            const idx = Number((entry.target as HTMLElement).dataset.scrollIndex);
            if (!Number.isNaN(idx)) {
              setActiveIndex(idx);
            }
          }
        }
      },
      {
        root,
        threshold: [0.6],
      }
    );

    cardRefs.current.forEach((el) => {
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, [feedItems]);

  const scrollToIndex = useCallback(
    (index: number) => {
      const clamped = Math.max(0, Math.min(index, feedItems.length - 1));
      const target = cardRefs.current[clamped];
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        setActiveIndex(clamped);
      }
    },
    [feedItems.length]
  );

  // Keyboard ArrowUp / ArrowDown navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (eulogiesGrave || shareSheetGrave || shareCardGrave || dispatchGrave || showAuthPrompt) {
        return;
      }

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
  }, [
    activeIndex,
    scrollToIndex,
    eulogiesGrave,
    shareSheetGrave,
    shareCardGrave,
    dispatchGrave,
    showAuthPrompt,
  ]);

  const syncGraveUpdate = useCallback((updatedGrave: Grave) => {
    setBaseGraves((prev) => prev.map((g) => (g.id === updatedGrave.id ? updatedGrave : g)));
    setFeedItems((prev) =>
      prev.map((item) =>
        item.grave.id === updatedGrave.id ? { ...item, grave: updatedGrave } : item
      )
    );
    setEulogiesGrave((prev) => (prev && prev.id === updatedGrave.id ? updatedGrave : prev));
  }, []);

  const handleBack = () => {
    sessionStorage.removeItem('scroll_return_grave_id');
    navigate('/cemetery');
  };

  const handleToggleRespect = async (grave: Grave) => {
    if (!user || !currentUserDisplayName) {
      setAuthPromptAction('pay respects');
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

    syncGraveUpdate(optimisticGrave);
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
      syncGraveUpdate(grave);
    } finally {
      setPendingRespectIds((prev) => ({ ...prev, [grave.id]: false }));
    }
  };

  const handleOpenEulogies = (grave: Grave) => {
    setEulogyError(null);
    setEulogyInput('');
    setEulogiesGrave(grave);
  };

  const handleSubmitEulogy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eulogiesGrave) return;

    if (!user || !currentUserDisplayName) {
      setAuthPromptAction('leave a eulogy');
      setShowAuthPrompt(true);
      return;
    }

    const trimmed = eulogyInput.trim();
    if (!trimmed || submittingEulogy) return;

    setSubmittingEulogy(true);
    setEulogyError(null);

    try {
      const created: Eulogy = await dropEulogy(
        eulogiesGrave.id,
        trimmed,
        currentUserDisplayName,
        user.uid
      );
      const updatedGrave: Grave = {
        ...eulogiesGrave,
        eulogies: [...(eulogiesGrave.eulogies || []), created],
      };
      syncGraveUpdate(updatedGrave);
      setEulogyInput('');
    } catch (err) {
      console.error('Failed to post eulogy:', err);
      setEulogyError('Could not post eulogy. Please try again.');
    } finally {
      setSubmittingEulogy(false);
    }
  };

  const handleOpenChatShare = () => {
    const target = shareSheetGrave;
    setShareSheetGrave(null);
    if (!user) {
      setAuthPromptAction('share a grave in chat');
      setShowAuthPrompt(true);
      return;
    }
    if (target) {
      setDispatchGrave(target);
    }
  };

  const handleOpenCardShare = () => {
    if (!shareSheetGrave) return;
    const target = shareSheetGrave;
    setShareSheetGrave(null);
    setShareCardGrave(target);
  };

  if (loading) {
    return (
      <div className="relative h-[100dvh] w-full bg-[#060608] flex items-center justify-center">
        <button
          type="button"
          onClick={handleBack}
          aria-label="Go back"
          className="fixed top-4 left-4 z-40 w-10 h-10 rounded-xl bg-zinc-950/85 border border-zinc-800 text-zinc-200 hover:text-white hover:border-[#c53030]/60 flex items-center justify-center backdrop-blur-md transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <Loader2 className="w-10 h-10 text-[#c53030] animate-spin opacity-70" />
      </div>
    );
  }

  if (feedItems.length === 0) {
    return (
      <div className="relative h-[100dvh] w-full bg-[#060608] flex flex-col items-center justify-center px-6 text-center">
        <button
          type="button"
          onClick={handleBack}
          aria-label="Go back"
          className="fixed top-4 left-4 z-40 w-10 h-10 rounded-xl bg-zinc-950/85 border border-zinc-800 text-zinc-200 hover:text-white hover:border-[#c53030]/60 flex items-center justify-center backdrop-blur-md transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <Skull className="w-10 h-10 text-zinc-600 mb-3" />
        <p className="text-sm font-mono text-zinc-400">The cemetery is quiet.</p>
      </div>
    );
  }

  return (
    <div className="relative h-[100dvh] w-full bg-[#060608] overflow-hidden">
      <AuthPromptModal
        isOpen={showAuthPrompt}
        onClose={() => setShowAuthPrompt(false)}
        actionText={authPromptAction}
      />

      {shareCardGrave && (
        <ShareCardModal
          grave={shareCardGrave}
          respects={shareCardGrave.respects || 0}
          eulogiesCount={shareCardGrave.eulogies?.length || 0}
          graveOwnerUsername={
            shareCardGrave.is_anonymous ? null : shareCardGrave.user_name || null
          }
          onClose={() => setShareCardGrave(null)}
        />
      )}

      <DispatchGraveModal
        isOpen={Boolean(dispatchGrave)}
        grave={dispatchGrave}
        onClose={() => setDispatchGrave(null)}
      />

      {/* Top-left Back Button */}
      <button
        type="button"
        onClick={handleBack}
        aria-label="Back to previous page"
        className="fixed top-4 left-4 z-40 w-10 h-10 rounded-xl bg-zinc-950/85 border border-zinc-800 text-zinc-200 hover:text-white hover:border-[#c53030]/60 flex items-center justify-center backdrop-blur-md shadow-lg transition-colors cursor-pointer"
      >
        <ArrowLeft className="w-5 h-5" />
      </button>

      {/* Full-Screen Vertical Snap Scroll Container */}
      <div
        ref={containerRef}
        className="h-[100dvh] w-full snap-y snap-mandatory overflow-y-scroll [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
      >
        {feedItems.map(({ grave, feedKey }, index) => {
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
            <section
              key={feedKey}
              ref={(el) => {
                cardRefs.current[index] = el as HTMLDivElement | null;
              }}
              data-scroll-index={index}
              className="snap-start snap-always relative h-[100dvh] w-full shrink-0 flex items-center justify-center overflow-hidden select-none"
            >
              {/* Subtle ambient memorial backdrop */}
              <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_25%_20%,rgba(197,48,48,0.12),transparent_50%),radial-gradient(circle_at_80%_80%,rgba(197,48,48,0.06),transparent_48%)]" />

              {/* Centered Memorial Frame */}
              <div className="relative z-10 w-full max-w-2xl h-full flex flex-col justify-between px-5 sm:px-8 pt-16 pb-8 pr-20 sm:pr-24">
                {/* Faint tombstone cross watermark */}
                <div className="pointer-events-none absolute right-14 top-10 text-[120px] sm:text-[150px] font-serif text-white/[0.02] leading-none">
                  ✟
                </div>

                {/* Author & Status Row */}
                <div className="flex items-center justify-between gap-2 min-h-[32px] shrink-0">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {!grave.is_anonymous && grave.user_name ? (
                      <Link
                        to={`/user/${grave.user_name}`}
                        className="flex items-center gap-2 px-3 py-1 rounded-full bg-zinc-900/90 border border-zinc-800 hover:border-[#c53030]/60 transition-colors min-w-0"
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
                      <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-zinc-900/85 border border-zinc-800/90">
                        <span className="text-xs">👻</span>
                        <span className="text-xs font-mono text-zinc-400">
                          Anonymous Builder
                        </span>
                      </div>
                    )}

                    <span className="text-xs font-mono text-zinc-500 shrink-0">
                      • {year}
                    </span>
                  </div>

                  {grave.is_resurrected && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 text-[10px] font-mono uppercase tracking-wider shrink-0">
                      <Sparkles className="w-3 h-3" />
                      Resurrected
                    </span>
                  )}
                </div>

                {/* Main Memorial Content */}
                <div className="flex-1 flex flex-col justify-start pt-3 sm:pt-4 gap-3.5 my-3 min-w-0 overflow-y-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#c53030]/15 border border-[#c53030]/40 text-[#f87171] text-[11px] font-mono uppercase tracking-widest max-w-full truncate">
                      <Skull className="w-3 h-3 shrink-0" />
                      <span className="truncate">{grave.cause_of_death}</span>
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-zinc-900/90 border border-zinc-800 text-zinc-400 text-[11px] font-mono max-w-full truncate">
                      <Clock className="w-3 h-3 text-zinc-500 shrink-0" />
                      <span className="truncate">Lived: {grave.lived_for}</span>
                    </span>
                  </div>

                  <h2 className="text-2xl sm:text-3xl font-bold font-sans text-white tracking-tight leading-tight line-clamp-2 break-words">
                    {grave.project_name}
                  </h2>

                  <div className="border-l-2 border-[#c53030]/60 pl-4 py-2 bg-zinc-950/60 rounded-r-lg min-w-0">
                    <span className="block text-[10px] font-mono uppercase tracking-widest text-zinc-500 mb-1">
                      Post-Mortem &amp; Lesson Learned
                    </span>
                    <p className="font-serif italic text-zinc-200 text-sm sm:text-base leading-relaxed line-clamp-4 sm:line-clamp-5 break-words">
                      {grave.lesson_learned?.trim()
                        ? `\u201C${grave.lesson_learned}\u201D`
                        : 'No post-mortem recorded.'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 min-w-0 min-h-[26px]">
                    {techItems.length > 0 ? (
                      <>
                        {techItems.slice(0, 5).map((tech, idx) => (
                          <span
                            key={idx}
                            className="px-2.5 py-0.5 bg-zinc-900/90 border border-zinc-800 rounded-md text-[11px] font-mono text-zinc-300 max-w-full truncate"
                          >
                            {tech}
                          </span>
                        ))}
                        {techItems.length > 5 && (
                          <span className="px-2 py-0.5 text-[11px] font-mono text-zinc-500">
                            +{techItems.length - 5} more
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="px-2.5 py-0.5 bg-zinc-900/60 border border-zinc-800/70 rounded-md text-[11px] font-mono text-zinc-500">
                        No tech stack listed
                      </span>
                    )}
                  </div>
                </div>

                {/* Bottom Repository Link (no View Grave button, no counts) */}
                <div className="pt-3 border-t border-zinc-800/60 min-h-[32px] flex items-center shrink-0">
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
                      Scroll to continue
                    </span>
                  )}
                </div>
              </div>

              {/* Right-Side Action Rail (ONLY 4 buttons: RIP, EULOGIES, SHARE, OPEN) */}
              <div className="absolute right-3 sm:right-6 top-[57%] sm:top-[55%] -translate-y-1/2 z-20 flex flex-col items-center gap-2.5 sm:gap-3">
                {/* 1. RIP */}
                <button
                  type="button"
                  onClick={() => handleToggleRespect(grave)}
                  className="group/btn flex flex-col items-center gap-1 cursor-pointer focus:outline-none"
                  title={hasPressedF ? 'Undo RIP' : 'Pay Respects (RIP)'}
                >
                  <div
                    className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center border transition-colors ${
                      hasPressedF
                        ? 'bg-[#c53030]/25 border-[#c53030] text-red-400 shadow-[0_0_16px_rgba(197,48,48,0.4)]'
                        : 'bg-zinc-900/90 border-zinc-800 text-zinc-300 group-hover/btn:border-[#c53030]/60 group-hover/btn:text-white'
                    }`}
                  >
                    <Flame className={`w-4 h-4 sm:w-[18px] sm:h-[18px] ${hasPressedF ? 'fill-current' : ''}`} />
                  </div>
                  <span className="text-[9px] sm:text-[10px] font-mono text-zinc-300 uppercase tracking-wider whitespace-nowrap text-center">
                    RIP · {respectsCount}
                  </span>
                </button>

                {/* 2. EULOGIES */}
                <button
                  type="button"
                  onClick={() => handleOpenEulogies(grave)}
                  className="group/btn flex flex-col items-center gap-1 cursor-pointer focus:outline-none"
                  title="View & Post Eulogies"
                >
                  <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center border bg-zinc-900/90 border-zinc-800 text-zinc-300 group-hover/btn:border-[#c53030]/60 group-hover/btn:text-white transition-colors">
                    <MessageSquare className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                  </div>
                  <span className="text-[9px] sm:text-[10px] font-mono text-zinc-300 uppercase tracking-wider whitespace-nowrap text-center">
                    Eulogies · {eulogiesCount}
                  </span>
                </button>

                {/* 3. SHARE */}
                <button
                  type="button"
                  onClick={() => setShareSheetGrave(grave)}
                  className="group/btn flex flex-col items-center gap-1 cursor-pointer focus:outline-none"
                  title="Share Grave"
                >
                  <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center border bg-zinc-900/90 border-zinc-800 text-zinc-300 group-hover/btn:border-[#c53030]/60 group-hover/btn:text-white transition-colors">
                    <Share2 className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                  </div>
                  <span className="text-[9px] sm:text-[10px] font-mono text-zinc-400 uppercase tracking-wider whitespace-nowrap text-center">
                    Share
                  </span>
                </button>

                {/* 4. OPEN */}
                <button
                  type="button"
                  onClick={() => {
                    sessionStorage.setItem('scroll_return_grave_id', grave.id);
                    navigate(`/grave/${grave.id}`, {
                      state: { from: '/scroll', graveId: grave.id },
                    });
                  }}
                  className="group/btn flex flex-col items-center gap-1 cursor-pointer focus:outline-none"
                  title="Open Full Grave"
                >
                  <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center border bg-zinc-900/90 border-zinc-800 text-zinc-300 group-hover/btn:border-zinc-600 group-hover/btn:text-white transition-colors">
                    <ExternalLink className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                  </div>
                  <span className="text-[9px] sm:text-[10px] font-mono text-zinc-400 uppercase tracking-wider whitespace-nowrap text-center">
                    Open
                  </span>
                </button>
              </div>
            </section>
          );
        })}
      </div>

      {/* Eulogies Drawer / Modal */}
      {eulogiesGrave && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setEulogiesGrave(null)}
        >
          <div
            className="w-full sm:max-w-lg max-h-[82dvh] bg-[#0c0c0f] border-t sm:border border-zinc-800 rounded-t-2xl sm:rounded-2xl flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800/80">
              <div className="min-w-0">
                <h3 className="text-sm font-mono font-bold uppercase tracking-wider text-white truncate">
                  Eulogies · {eulogiesGrave.project_name}
                </h3>
                <p className="text-[11px] font-mono text-zinc-500">
                  Leave a respectful parting note
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEulogiesGrave(null)}
                aria-label="Close eulogies"
                className="p-1.5 rounded-xl text-zinc-400 hover:text-white hover:bg-zinc-900 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
              {!eulogiesGrave.eulogies || eulogiesGrave.eulogies.length === 0 ? (
                <p className="text-xs font-mono text-zinc-500 text-center py-8">
                  No eulogies have been left yet.
                </p>
              ) : (
                eulogiesGrave.eulogies.map((eulogy) => (
                  <div
                    key={eulogy.id}
                    className="p-3.5 rounded-xl bg-zinc-950/80 border border-zinc-800/80 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-[11px] font-mono">
                      <span className="text-zinc-300">@{eulogy.user_name}</span>
                      <span className="text-zinc-600">
                        {new Date(eulogy.created_at).toLocaleDateString()}
                      </span>
                    </div>
                    <p className="text-sm text-zinc-200 leading-relaxed whitespace-pre-wrap">
                      {eulogy.text}
                    </p>
                  </div>
                ))
              )}
            </div>

            <form
              onSubmit={handleSubmitEulogy}
              className="p-4 border-t border-zinc-800/80 bg-zinc-950/90 space-y-2"
            >
              {eulogyError && (
                <p className="text-xs font-mono text-red-400">{eulogyError}</p>
              )}
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={eulogyInput}
                  onChange={(e) => setEulogyInput(e.target.value)}
                  placeholder={user ? 'Write a eulogy...' : 'Sign in to leave a eulogy...'}
                  maxLength={400}
                  className="flex-1 px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-sm text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-[#c53030]/60"
                />
                <button
                  type="submit"
                  disabled={submittingEulogy || !eulogyInput.trim()}
                  className="px-4 py-2.5 rounded-xl bg-[#c53030] hover:bg-[#b02727] disabled:opacity-40 text-white text-xs font-mono uppercase tracking-wider flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  {submittingEulogy ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  <span>Post</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Internal Share Sheet (Chat Share + Grave Card Share) */}
      {shareSheetGrave && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShareSheetGrave(null)}
        >
          <div
            className="w-full sm:max-w-sm bg-[#0c0c0f] border-t sm:border border-zinc-800 rounded-t-2xl sm:rounded-2xl p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="min-w-0">
                <h3 className="text-sm font-mono font-bold uppercase tracking-wider text-white truncate">
                  Share Grave
                </h3>
                <p className="text-xs font-mono text-zinc-500 truncate">
                  {shareSheetGrave.project_name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShareSheetGrave(null)}
                aria-label="Close share sheet"
                className="p-1.5 rounded-xl text-zinc-400 hover:text-white hover:bg-zinc-900 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={handleOpenChatShare}
                className="w-full flex items-center justify-between p-3.5 rounded-xl bg-zinc-900/90 border border-zinc-800 hover:border-[#c53030]/60 text-left transition-colors cursor-pointer"
              >
                <div>
                  <div className="text-xs font-mono font-semibold text-white uppercase tracking-wider">
                    Share in Chat
                  </div>
                  <div className="text-[11px] font-mono text-zinc-400 mt-0.5">
                    Send this grave directly to a friend
                  </div>
                </div>
                <Send className="w-4 h-4 text-[#c53030] shrink-0" />
              </button>

              <button
                type="button"
                onClick={handleOpenCardShare}
                className="w-full flex items-center justify-between p-3.5 rounded-xl bg-zinc-900/90 border border-zinc-800 hover:border-[#c53030]/60 text-left transition-colors cursor-pointer"
              >
                <div>
                  <div className="text-xs font-mono font-semibold text-white uppercase tracking-wider">
                    Share Grave Card
                  </div>
                  <div className="text-[11px] font-mono text-zinc-400 mt-0.5">
                    Export memorial card image or copy link
                  </div>
                </div>
                <Share2 className="w-4 h-4 text-[#c53030] shrink-0" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
