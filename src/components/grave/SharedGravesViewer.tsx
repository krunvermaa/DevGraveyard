import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { db } from '../../config/firebase';
import { collection, onSnapshot } from 'firebase/firestore';
import { SharedGrave } from '../../types';
import { Link } from 'react-router-dom';
import {
  ChevronDown,
  Search,
  X,
  Loader2,
  Clock,
  Users,
  List,
  ArrowUpRight,
  ArrowDownLeft,
  Ghost,
  Mail,
  ArrowRight,
  Flame,
  Inbox,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { syncPastSentGraves } from '../../services/userService';

interface NormalizedDispatch extends SharedGrave {
  direction: 'sent' | 'received';
  friendUsername: string;
  friendUid: string;
}

interface SharedGravesViewerProps {
  onSelectGrave: (graveId: string) => void;
  loadingGraveId?: string | null;
}

function formatDispatchDate(dateStr: string): string {
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;

    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    const diffMinutes = Math.floor(diffMs / (1000 * 60));
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

    if (diffMinutes < 1) return 'Just now';
    if (diffMinutes < 60) return `${diffMinutes}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays === 1) return 'Yesterday';
    if (diffDays < 7) return `${diffDays}d ago`;

    return d.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: d.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
    });
  } catch {
    return dateStr;
  }
}

function getInitials(username: string): string {
  if (!username) return '??';
  const clean = username.replace(/^@/, '').trim();
  if (!clean) return '??';
  if (clean.length === 1) return clean.toUpperCase();
  return clean.substring(0, 2).toUpperCase();
}

export const SharedGravesViewer: React.FC<SharedGravesViewerProps> = ({
  onSelectGrave,
  loadingGraveId,
}) => {
  const { user, userProfile } = useAuth();
  const [dispatches, setDispatches] = useState<NormalizedDispatch[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters & display state
  const [activeTab, setActiveTab] = useState<'all' | 'received' | 'sent'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'list' | 'grouped'>('list');
  const [collapsedUsers, setCollapsedUsers] = useState<Record<string, boolean>>({});

  // Backward compatibility: sync past sent graves from friends' shared_graves
  useEffect(() => {
    if (!user) return;
    const currentUsername = userProfile?.username || user.displayName || 'Cryptkeeper';
    syncPastSentGraves(user.uid, currentUsername).catch((err) => {
      console.warn('Sent graves background sync notice:', err);
    });
  }, [user, userProfile]);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }

    const sharedRef = collection(db, 'users', user.uid, 'shared_graves');

    const unsubscribe = onSnapshot(
      sharedRef,
      (snapshot) => {
        const rawItems: NormalizedDispatch[] = snapshot.docs.map((doc) => {
          const data = doc.data() as Omit<SharedGrave, 'id'>;

          // Gracefully handle existing records where direction might not be set
          const isSent = data.direction
            ? data.direction === 'sent'
            : data.fromUserId === user.uid;

          const direction: 'sent' | 'received' = isSent ? 'sent' : 'received';
          const friendUsername = isSent
            ? data.toUsername || 'Friend'
            : data.fromUsername || 'Friend';
          const friendUid = isSent ? data.toUserId || '' : data.fromUserId || '';

          return {
            id: doc.id,
            ...data,
            direction,
            friendUsername,
            friendUid,
          };
        });

        // Deduplicate in case sync created a new doc that overlaps an older record
        const seen = new Set<string>();
        const items = rawItems.filter((item) => {
          const dedupKey = `${item.direction}_${item.graveId}_${item.friendUid}_${item.createdAt?.slice(0, 16) || ''}`;
          if (seen.has(dedupKey)) return false;
          seen.add(dedupKey);
          return true;
        });

        // Sort descending by createdAt
        items.sort((a, b) => {
          const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
          const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
          return timeB - timeA;
        });

        setDispatches(items);
        setLoading(false);
      },
      (error) => {
        console.error('Error fetching shared graves:', error);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [user]);

  // Global counts for tabs and header stats counter
  const stats = useMemo(() => {
    const total = dispatches.length;
    const received = dispatches.filter((d) => d.direction === 'received').length;
    const sent = dispatches.filter((d) => d.direction === 'sent').length;
    return { total, received, sent };
  }, [dispatches]);

  // Filtered dispatches based on activeTab and searchQuery
  const filteredDispatches = useMemo(() => {
    return dispatches.filter((dispatch) => {
      if (activeTab === 'received' && dispatch.direction !== 'received') return false;
      if (activeTab === 'sent' && dispatch.direction !== 'sent') return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchGrave = (dispatch.graveName || '').toLowerCase().includes(q);
        const matchFriend = (dispatch.friendUsername || '').toLowerCase().includes(q);
        return matchGrave || matchFriend;
      }
      return true;
    });
  }, [dispatches, activeTab, searchQuery]);

  // Grouped by friend
  const groupedByFriend = useMemo(() => {
    const groups: Record<string, NormalizedDispatch[]> = {};
    for (const item of filteredDispatches) {
      if (!groups[item.friendUsername]) {
        groups[item.friendUsername] = [];
      }
      groups[item.friendUsername].push(item);
    }
    return groups;
  }, [filteredDispatches]);

  const toggleUserCollapse = (username: string) => {
    setCollapsedUsers((prev) => ({
      ...prev,
      [username]: !prev[username],
    }));
  };

  const handleCardKeyDown = (e: React.KeyboardEvent, graveId: string) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelectGrave(graveId);
    }
  };

  if (!user) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        className="py-20 px-6 rounded-2xl bg-zinc-950 border border-zinc-800 text-center flex flex-col items-center justify-center gap-5"
      >
        <div className="w-16 h-16 rounded-2xl bg-zinc-900/60 border border-zinc-800 flex items-center justify-center">
          <Flame className="w-7 h-7 text-red-400" />
        </div>
        <div className="space-y-2 max-w-sm">
          <p className="text-[10px] font-mono uppercase tracking-[0.26em] text-red-400">
            Sealed Archive
          </p>
          <h3 className="text-2xl sm:text-3xl font-serif font-normal text-zinc-100 tracking-tight">
            Communion Required
          </h3>
          <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed font-sans">
            Sign in to unseal your crypt dispatches and exchange tombstones with fellow keepers.
          </p>
        </div>
        <Link
          to="/login"
          className="mt-1 min-h-[44px] px-6 py-2.5 inline-flex items-center justify-center gap-2 rounded-xl bg-[#c53030] hover:bg-[#b02727] text-white border border-[#c53030] text-xs font-mono uppercase tracking-[0.16em] transition-colors"
        >
          <span>Enter the Crypt</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </motion.div>
    );
  }

  if (loading) {
    return (
      <div className="py-24 flex flex-col items-center justify-center gap-5 text-center">
        <div className="w-12 h-12 rounded-2xl bg-zinc-900/60 border border-zinc-800 flex items-center justify-center">
          <Loader2 className="w-5 h-5 text-[#c53030] animate-spin" />
        </div>
        <div className="space-y-1">
          <p className="font-serif text-xl text-zinc-200">Unsealing dispatches…</p>
          <p className="text-[10px] font-mono text-zinc-500 tracking-[0.22em] uppercase">
            Listening across the veil
          </p>
        </div>
      </div>
    );
  }

  const tabs: Array<{ id: 'all' | 'received' | 'sent'; label: string; count: number; icon?: React.ReactNode }> = [
    { id: 'all', label: 'All', count: stats.total },
    {
      id: 'received',
      label: 'Received',
      count: stats.received,
      icon: <ArrowDownLeft className="w-3.5 h-3.5" />,
    },
    {
      id: 'sent',
      label: 'Sent',
      count: stats.sent,
      icon: <ArrowUpRight className="w-3.5 h-3.5" />,
    },
  ];

  return (
    <div className="space-y-7">
      {/* Header */}
      <header className="pb-6 border-b border-zinc-800">
        <div className="space-y-3 min-w-0">
          <div className="flex items-center gap-3.5">
            <div className="hidden sm:flex w-11 h-11 rounded-2xl bg-zinc-900/60 border border-zinc-800 items-center justify-center shrink-0">
              <Mail className="w-5 h-5 text-red-400" />
            </div>
            <div className="min-w-0">
              <h1 className="text-3xl sm:text-4xl font-serif font-normal text-zinc-100 tracking-tight leading-none">
                Crypt Dispatches
              </h1>
              <p className="mt-1.5 text-xs sm:text-sm text-zinc-400 max-w-lg leading-relaxed font-sans">
                Private tombstone correspondence exchanged between keepers of abandoned code.
              </p>
            </div>
          </div>

          {/* Compact Stats Pills */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-900/60 border border-zinc-800 text-[11px] font-mono text-zinc-400">
              <span className="text-zinc-500">Total</span>
              <span className="text-zinc-100 tabular-nums font-bold">{stats.total}</span>
            </div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-900/60 border border-zinc-800 text-[11px] font-mono text-zinc-400">
              <span className="text-zinc-500">Received</span>
              <span className="text-zinc-100 tabular-nums font-bold">{stats.received}</span>
            </div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-900/60 border border-zinc-800 text-[11px] font-mono text-zinc-400">
              <span className="text-zinc-500">Sent</span>
              <span className="text-zinc-100 tabular-nums font-bold">{stats.sent}</span>
            </div>
          </div>
        </div>
      </header>

      {/* Control Dock */}
      <div className="sticky top-2 z-20 p-2 rounded-2xl bg-zinc-950 border border-zinc-800 flex flex-col lg:flex-row gap-2.5 items-stretch lg:items-center justify-between">
        {/* Animated Filter Tabs */}
        <div
          role="tablist"
          aria-label="Filter dispatches"
          className="flex items-center gap-1 p-1 rounded-xl bg-zinc-900/60 border border-zinc-800 overflow-x-auto max-w-full"
        >
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`relative min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-mono transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap select-none touch-manipulation flex-1 sm:flex-initial justify-center ${
                  isActive ? 'text-white font-bold' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="dispatchActiveTab"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-[#c53030] border border-[#c53030]"
                  />
                )}
                <span className="relative z-10 flex items-center gap-1.5">
                  {tab.icon}
                  <span>{tab.label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[10px] tabular-nums leading-none ${
                      isActive
                        ? 'bg-black/30 text-white'
                        : 'bg-zinc-800 text-zinc-400'
                    }`}
                  >
                    {tab.count}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        {/* Search Input & View Mode Toggle */}
        <div className="flex items-center gap-2 flex-1 lg:max-w-md">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search grave or @keeper…"
              aria-label="Search dispatches"
              className="w-full min-h-[40px] bg-zinc-900/60 border border-zinc-800 rounded-xl pl-9 pr-9 py-2 text-xs font-mono text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-[#c53030] transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[30px] min-w-[30px] flex items-center justify-center rounded-lg text-zinc-500 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Timeline / Keepers Toggle */}
          <div
            className="flex items-center bg-zinc-900/60 border border-zinc-800 rounded-xl p-1 shrink-0"
            role="group"
            aria-label="View mode"
          >
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-label="Timeline view"
              aria-pressed={viewMode === 'list'}
              title="Timeline View"
              className={`relative min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                viewMode === 'list' ? 'text-white' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              {viewMode === 'list' && (
                <motion.span
                  layoutId="dispatchViewMode"
                  transition={{ type: 'spring', stiffness: 440, damping: 34 }}
                  className="absolute inset-0 rounded-lg bg-zinc-800 border border-zinc-700"
                />
              )}
              <List className="relative z-10 w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grouped')}
              aria-label="Grouped by keeper view"
              aria-pressed={viewMode === 'grouped'}
              title="Grouped by Keeper"
              className={`relative min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                viewMode === 'grouped' ? 'text-white' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              {viewMode === 'grouped' && (
                <motion.span
                  layoutId="dispatchViewMode"
                  transition={{ type: 'spring', stiffness: 440, damping: 34 }}
                  className="absolute inset-0 rounded-lg bg-zinc-800 border border-zinc-700"
                />
              )}
              <Users className="relative z-10 w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      {dispatches.length === 0 ? (
        /* Empty State: No dispatches yet */
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="py-20 px-6 rounded-2xl bg-zinc-950 border border-zinc-800 text-center flex flex-col items-center justify-center gap-5"
        >
          <div className="w-16 h-16 rounded-2xl bg-zinc-900/60 border border-zinc-800 flex items-center justify-center">
            <Inbox className="w-7 h-7 text-zinc-400" />
          </div>
          <div className="space-y-1.5 max-w-md">
            <h3 className="text-2xl font-serif font-normal text-zinc-100 tracking-tight">
              The Crypt Is Silent
            </h3>
            <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed font-sans">
              No dispatches have traversed the veil yet. Wander the cemetery to discover fellow keepers' tombstones.
            </p>
          </div>
          <div className="flex items-center gap-3 flex-wrap justify-center pt-1">
            <Link
              to="/cemetery"
              className="min-h-[44px] px-5 py-2.5 inline-flex items-center justify-center rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-200 hover:text-white border border-zinc-800 hover:border-[#c53030]/60 text-xs font-mono uppercase tracking-[0.14em] transition-colors"
            >
              Explore Cemetery
            </Link>
          </div>
        </motion.div>
      ) : filteredDispatches.length === 0 ? (
        /* Filtered Empty State */
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="py-16 px-6 rounded-2xl bg-zinc-950 border border-zinc-800 text-center flex flex-col items-center justify-center gap-4"
        >
          <div className="w-12 h-12 rounded-2xl bg-zinc-900/60 border border-zinc-800 flex items-center justify-center text-zinc-500">
            <Ghost className="w-5 h-5" />
          </div>
          <div className="space-y-1.5 max-w-sm">
            <h3 className="text-xl font-serif text-zinc-100">
              {searchQuery
                ? 'No Matching Dispatches'
                : `No ${activeTab === 'received' ? 'Received' : 'Sent'} Dispatches`}
            </h3>
            <p className="text-xs text-zinc-400 leading-relaxed font-sans">
              {searchQuery
                ? `Nothing matches "${searchQuery}". Try another grave title or keeper handle.`
                : activeTab === 'received'
                  ? 'No fellow cryptkeepers have dispatched a tombstone to you yet.'
                  : 'You have not dispatched any tombstones to comrades yet.'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setActiveTab('all');
            }}
            className="mt-1 min-h-[40px] px-4 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 hover:border-[#c53030]/60 text-xs font-mono text-zinc-200 hover:text-white transition-colors cursor-pointer"
          >
            {activeTab === 'sent' && !searchQuery ? 'View all dispatches' : 'Reset filters'}
          </button>
        </motion.div>
      ) : viewMode === 'list' ? (
        /* Timeline View */
        <div className="space-y-3">
          <AnimatePresence mode="popLayout">
            {filteredDispatches.map((dispatch, index) => {
              const isLoadingThis = loadingGraveId === dispatch.graveId;
              const isReceived = dispatch.direction === 'received';

              return (
                <motion.div
                  key={dispatch.id}
                  layout
                  role="button"
                  tabIndex={0}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.98 }}
                  transition={{
                    duration: 0.28,
                    delay: Math.min(index * 0.03, 0.18),
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  onClick={() => onSelectGrave(dispatch.graveId)}
                  onKeyDown={(e) => handleCardKeyDown(e, dispatch.graveId)}
                  className={`group relative rounded-2xl bg-zinc-900/60 border ${
                    isLoadingThis
                      ? 'border-[#c53030]'
                      : 'border-zinc-800 hover:border-[#c53030]/50'
                  } transition-colors duration-200 cursor-pointer overflow-hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c53030]`}
                >
                  <div className="p-4 sm:p-5 flex flex-col gap-3.5">
                    {/* Envelope Header */}
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {/* Avatar Badge */}
                        <div className="w-8 h-8 rounded-xl flex items-center justify-center font-mono font-bold text-[11px] shrink-0 border bg-zinc-900 border-zinc-800 text-zinc-300">
                          {getInitials(dispatch.friendUsername)}
                        </div>

                        {/* Sender/Recipient Pill */}
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono border min-w-0 bg-zinc-900 border-zinc-800 text-zinc-300">
                          {isReceived ? (
                            <ArrowDownLeft className="w-3 h-3 text-zinc-400 shrink-0" />
                          ) : (
                            <ArrowUpRight className="w-3 h-3 text-zinc-400 shrink-0" />
                          )}
                          <span className="text-zinc-400 shrink-0">
                            {isReceived ? 'From' : 'To'}
                          </span>
                          <Link
                            to={`/user/${dispatch.friendUsername}`}
                            onClick={(e) => e.stopPropagation()}
                            className="font-bold truncate transition-colors text-zinc-200 hover:text-white underline decoration-zinc-600 underline-offset-2"
                          >
                            @{dispatch.friendUsername}
                          </Link>
                        </div>
                      </div>

                      <time
                        dateTime={dispatch.createdAt}
                        title={
                          dispatch.createdAt ? new Date(dispatch.createdAt).toLocaleString() : ''
                        }
                        className="flex items-center gap-1.5 text-[11px] font-mono text-zinc-500 shrink-0 tabular-nums"
                      >
                        <Clock className="w-3 h-3 text-zinc-600" />
                        <span>{formatDispatchDate(dispatch.createdAt)}</span>
                      </time>
                    </div>

                    {/* Grave Title & Inspect Action */}
                    <div className="flex items-center justify-between gap-4">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-center text-lg shrink-0">
                          <span aria-hidden="true">🪦</span>
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-xl sm:text-2xl font-serif font-normal text-zinc-100 group-hover:text-red-400 transition-colors truncate leading-tight">
                            {dispatch.graveName}
                          </h3>
                        </div>
                      </div>

                      <div
                        className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[11px] font-mono transition-colors ${
                          isLoadingThis
                            ? 'bg-[#c53030]/15 border-[#c53030]/60 text-red-400'
                            : 'bg-zinc-950 border-zinc-800 text-zinc-400 group-hover:border-[#c53030]/50 group-hover:text-zinc-100'
                        }`}
                      >
                        {isLoadingThis ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-red-400" />
                            <span>Summoning</span>
                          </>
                        ) : (
                          <>
                            <span>Inspect</span>
                            <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      ) : (
        /* Grouped Threads View */
        <div className="space-y-3.5">
          {Object.entries(groupedByFriend).map(
            ([username, friendDispatches]: [string, NormalizedDispatch[]]) => {
              const isCollapsed = collapsedUsers[username] || false;
              const receivedCount = friendDispatches.filter(
                (d) => d.direction === 'received'
              ).length;
              const sentCount = friendDispatches.filter((d) => d.direction === 'sent').length;
              const latestTimestamp = friendDispatches[0]?.createdAt;

              return (
                <section
                  key={username}
                  className="rounded-2xl bg-zinc-900/60 border border-zinc-800 overflow-hidden"
                >
                  {/* Thread Header */}
                  <button
                    type="button"
                    onClick={() => toggleUserCollapse(username)}
                    aria-expanded={!isCollapsed}
                    className="w-full min-h-[68px] p-4 sm:px-5 flex items-center justify-between gap-3 hover:bg-zinc-900 transition-colors text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-center font-mono font-bold text-xs text-zinc-200 shrink-0">
                        {getInitials(username)}
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Link
                            to={`/user/${username}`}
                            onClick={(e) => e.stopPropagation()}
                            className="font-serif text-xl text-zinc-100 hover:text-red-400 transition-colors truncate leading-none"
                          >
                            @{username}
                          </Link>
                          <span className="px-2 py-0.5 rounded-full bg-zinc-950 border border-zinc-800 text-[10px] font-mono text-zinc-300 tabular-nums">
                            {friendDispatches.length}
                          </span>
                        </div>

                        <div className="flex items-center gap-2.5 text-[11px] font-mono text-zinc-500 mt-1.5 flex-wrap">
                          {receivedCount > 0 && (
                            <span className="inline-flex items-center gap-1 text-zinc-400">
                              <ArrowDownLeft className="w-3 h-3" />
                              <span className="tabular-nums">{receivedCount} received</span>
                            </span>
                          )}
                          {sentCount > 0 && (
                            <span className="inline-flex items-center gap-1 text-zinc-400">
                              <ArrowUpRight className="w-3 h-3" />
                              <span className="tabular-nums">{sentCount} sent</span>
                            </span>
                          )}
                          {latestTimestamp && (
                            <span className="text-zinc-600 hidden sm:inline">
                              · {formatDispatchDate(latestTimestamp)}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="w-8 h-8 rounded-lg bg-zinc-950 border border-zinc-800 flex items-center justify-center text-zinc-400 shrink-0">
                      <ChevronDown
                        size={16}
                        className={`transition-transform duration-200 ${
                          isCollapsed ? '-rotate-90' : 'rotate-0'
                        }`}
                      />
                    </div>
                  </button>

                  {/* Expandable Thread Items with Left Rail */}
                  <AnimatePresence initial={false}>
                    {!isCollapsed && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                        className="overflow-hidden"
                      >
                        <div className="px-4 sm:px-5 pb-4 pt-2 border-t border-zinc-800 bg-zinc-950/60">
                          <div className="relative pl-5 ml-3 border-l border-zinc-800 space-y-2">
                            {friendDispatches.map((dispatch) => {
                              const isLoadingThis = loadingGraveId === dispatch.graveId;
                              const isReceived = dispatch.direction === 'received';

                              return (
                                <div
                                  key={dispatch.id}
                                  role="button"
                                  tabIndex={0}
                                  onClick={() => onSelectGrave(dispatch.graveId)}
                                  onKeyDown={(e) => handleCardKeyDown(e, dispatch.graveId)}
                                  className={`group/item relative p-3.5 rounded-xl border ${
                                    isLoadingThis
                                      ? 'border-[#c53030] bg-[#c53030]/10'
                                      : 'border-zinc-800 bg-zinc-900/60 hover:border-[#c53030]/50'
                                  } flex items-center justify-between gap-3 cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c53030]`}
                                >
                                  {/* Timeline rail node dot */}
                                  <span
                                    aria-hidden="true"
                                    className="absolute -left-[25px] top-1/2 -translate-y-1/2 w-2 h-2 rounded-full ring-4 ring-zinc-950 bg-zinc-600"
                                  />

                                  <div className="flex items-center gap-3 min-w-0">
                                    <span className="text-lg shrink-0" aria-hidden="true">
                                      🪦
                                    </span>
                                    <div className="min-w-0">
                                      <h4 className="font-serif text-lg text-zinc-100 group-hover/item:text-red-400 transition-colors truncate leading-snug">
                                        {dispatch.graveName}
                                      </h4>
                                      <div className="flex items-center gap-2 mt-0.5 text-[10px] font-mono">
                                        <span className="inline-flex items-center gap-1 text-zinc-400">
                                          {isReceived ? (
                                            <ArrowDownLeft className="w-3 h-3" />
                                          ) : (
                                            <ArrowUpRight className="w-3 h-3" />
                                          )}
                                          <span>{isReceived ? 'Received' : 'Sent'}</span>
                                        </span>
                                        <span className="text-zinc-700">·</span>
                                        <span className="text-zinc-500 tabular-nums">
                                          {formatDispatchDate(dispatch.createdAt)}
                                        </span>
                                      </div>
                                    </div>
                                  </div>

                                  <div className="shrink-0 flex items-center gap-1 text-[11px] font-mono text-zinc-500 group-hover/item:text-zinc-100 transition-colors">
                                    {isLoadingThis ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin text-red-400" />
                                    ) : (
                                      <>
                                        <span className="hidden sm:inline">Inspect</span>
                                        <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover/item:translate-x-0.5" />
                                      </>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </section>
              );
            }
          )}
        </div>
      )}
    </div>
  );
};
