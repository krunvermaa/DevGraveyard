import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  Search,
  Loader2,
  Send,
  Check,
  Ghost,
  Sparkles,
  AlertCircle,
  Users,
  ArrowRight,
  Mail,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { getUserGraves, getGraves } from '../../services/graveService';
import { shareGraveWithFriend } from '../../services/userService';
import { Grave, Friend } from '../../types';
import { collection, onSnapshot, getDocs, query, where, limit } from 'firebase/firestore';
import { db } from '../../config/firebase';
import { Link } from 'react-router-dom';

interface DispatchGraveModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (dispatch: { graveName: string; toUsername: string }) => void;
}

export const DispatchGraveModal: React.FC<DispatchGraveModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const { user, userProfile } = useAuth();

  // Data states
  const [myGraves, setMyGraves] = useState<Grave[]>([]);
  const [allGraves, setAllGraves] = useState<Grave[]>([]);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [loadingGraves, setLoadingGraves] = useState(true);
  const [loadingFriends, setLoadingFriends] = useState(true);

  // Selection states
  const [graveSourceTab, setGraveSourceTab] = useState<'my' | 'all'>('my');
  const [selectedGrave, setSelectedGrave] = useState<Grave | null>(null);
  const [selectedFriend, setSelectedFriend] = useState<Friend | null>(null);
  const [graveSearch, setGraveSearch] = useState('');
  const [friendSearch, setFriendSearch] = useState('');
  const [searchedUsers, setSearchedUsers] = useState<Friend[]>([]);
  const [searchingUsers, setSearchingUsers] = useState(false);

  // Submission states
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Reset transient selection state when modal opens
  useEffect(() => {
    if (isOpen) {
      setSelectedGrave(null);
      setSelectedFriend(null);
      setGraveSearch('');
      setFriendSearch('');
      setSearchedUsers([]);
      setStatusMessage(null);
      setIsSubmitting(false);
    }
    return () => {
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, [isOpen]);

  // Load graves
  useEffect(() => {
    if (!isOpen || !user) return;
    let isMounted = true;
    setLoadingGraves(true);

    const fetchGraveData = async () => {
      try {
        const [userG, publicG] = await Promise.all([
          getUserGraves(user.uid),
          getGraves(),
        ]);
        if (isMounted) {
          const publicUserGraves = userG.filter((g) => !g.is_anonymous);
          const sanitizedPublicGraves = publicG.map((g) => {
            if (g.is_anonymous) {
              const {
                user_id: _uid,
                user_name: _uname,
                user_avatar: _uavatar,
                ...rest
              } = g;
              return rest as Grave;
            }
            return g;
          });
          setMyGraves(publicUserGraves);
          setAllGraves(sanitizedPublicGraves);
          if (publicUserGraves.length === 0 && sanitizedPublicGraves.length > 0) {
            setGraveSourceTab('all');
          } else {
            setGraveSourceTab('my');
          }
        }
      } catch (err) {
        console.error('Error loading graves for dispatch modal:', err);
      } finally {
        if (isMounted) {
          setLoadingGraves(false);
        }
      }
    };

    fetchGraveData();
    return () => {
      isMounted = false;
    };
  }, [isOpen, user]);

  // Load friends
  useEffect(() => {
    if (!isOpen || !user) return;
    setLoadingFriends(true);

    const friendsRef = collection(db, 'users', user.uid, 'friends');
    const unsubscribe = onSnapshot(
      friendsRef,
      (snapshot) => {
        const friendsList = snapshot.docs.map(
          (doc) =>
            ({
              uid: doc.id,
              ...doc.data(),
            }) as Friend
        );
        setFriends(friendsList);
        setLoadingFriends(false);
      },
      (error) => {
        console.error('Error fetching friends for dispatch modal:', error);
        setLoadingFriends(false);
      }
    );

    return () => unsubscribe();
  }, [isOpen, user]);

  // Search any username across `users` collection (non-friends included)
  useEffect(() => {
    if (!isOpen || !user) return;
    const raw = friendSearch.trim().toLowerCase().replace(/^@/, '');
    if (!raw) {
      setSearchedUsers([]);
      setSearchingUsers(false);
      return;
    }

    let isCancelled = false;
    setSearchingUsers(true);
    const timer = setTimeout(async () => {
      try {
        const usersRef = collection(db, 'users');
        const q = query(
          usersRef,
          where('username', '>=', raw),
          where('username', '<=', `${raw}\uf8ff`),
          limit(10)
        );
        const snap = await getDocs(q);
        if (isCancelled) return;

        const friendIds = new Set(friends.map((f) => f.uid));
        const results: Friend[] = [];
        snap.forEach((docSnap) => {
          if (docSnap.id === user.uid || friendIds.has(docSnap.id)) return;
          const data = docSnap.data();
          if (data?.username) {
            results.push({
              uid: docSnap.id,
              username: String(data.username),
              addedAt: '',
            });
          }
        });
        setSearchedUsers(results);
      } catch (err) {
        console.error('Error searching users by username:', err);
        if (!isCancelled) setSearchedUsers([]);
      } finally {
        if (!isCancelled) setSearchingUsers(false);
      }
    }, 250);

    return () => {
      isCancelled = true;
      clearTimeout(timer);
    };
  }, [isOpen, user, friendSearch, friends]);

  // Handle ESC key to close
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  const filteredGraves = useMemo(() => {
    const list = graveSourceTab === 'my' ? myGraves : allGraves;
    if (!graveSearch.trim()) return list;
    const q = graveSearch.toLowerCase().trim();
    return list.filter(
      (g) =>
        (g.project_name || '').toLowerCase().includes(q) ||
        (g.cause_of_death || '').toLowerCase().includes(q) ||
        (g.tech_stack || '').toLowerCase().includes(q)
    );
  }, [graveSourceTab, myGraves, allGraves, graveSearch]);

  const filteredFriends = useMemo(() => {
    if (!friendSearch.trim()) return friends;
    const q = friendSearch.toLowerCase().trim().replace(/^@/, '');
    return friends.filter((f) => (f.username || '').toLowerCase().includes(q));
  }, [friends, friendSearch]);

  const handleDispatch = async () => {
    if (!user || !selectedGrave || !selectedFriend || isSubmitting) return;

    setIsSubmitting(true);
    setStatusMessage(null);

    try {
      const fromUsername = userProfile?.username || user.displayName || 'Cryptkeeper';
      await shareGraveWithFriend(
        selectedGrave.id,
        selectedGrave.project_name,
        user.uid,
        fromUsername,
        selectedFriend.uid,
        selectedFriend.username
      );

      setStatusMessage({
        type: 'success',
        text: `Tombstone "${selectedGrave.project_name}" dispatched to @${selectedFriend.username}.`,
      });

      if (onSuccess) {
        onSuccess({
          graveName: selectedGrave.project_name,
          toUsername: selectedFriend.username,
        });
      }

      closeTimerRef.current = setTimeout(() => {
        setIsSubmitting(false);
        onClose();
      }, 1100);
    } catch (err) {
      console.error('Failed to dispatch grave:', err);
      setStatusMessage({
        type: 'error',
        text: 'Failed to transmit dispatch across the catacombs. Please try again.',
      });
      setIsSubmitting(false);
    }
  };

  if (typeof document === 'undefined' || !document.body) return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-labelledby="dispatch-modal-title"
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
            onClick={() => !isSubmitting && onClose()}
            className="fixed inset-0 bg-black/82 backdrop-blur-md"
          />

          {/* Modal Dialog */}
          <motion.div
            initial={{ scale: 0.96, opacity: 0, y: 18 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.96, opacity: 0, y: 14 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-xl bg-gradient-to-b from-[#0f0f13]/98 to-[#09090c]/98 border border-white/[0.09] rounded-3xl shadow-[0_28px_90px_rgba(0,0,0,0.9)] p-5 sm:p-6 flex flex-col gap-5 text-left ring-1 ring-white/[0.03] max-h-[92vh] sm:max-h-[88vh] overflow-y-auto overscroll-contain custom-scrollbar"
          >
            {/* Subtle top crimson light beam */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-0 inset-x-0 h-px bg-gradient-to-r from-transparent via-[#c53030]/80 to-transparent"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-64 h-24 rounded-full bg-[#c53030]/10 blur-3xl"
            />

            {/* Header */}
            <div className="relative flex items-start justify-between gap-3 pb-4 border-b border-white/[0.07]">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-b from-[#1d0e10] to-[#0c0809] border border-[#c53030]/35 flex items-center justify-center shadow-[0_0_24px_rgba(197,48,48,0.2)] shrink-0">
                  <Mail className="w-5 h-5 text-rose-300" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3
                      id="dispatch-modal-title"
                      className="text-2xl font-serif font-normal text-zinc-50 tracking-tight leading-none"
                    >
                      Dispatch a Grave
                    </h3>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#c53030]/15 text-rose-300 border border-[#c53030]/30 font-mono uppercase tracking-[0.16em]">
                      Crypt Mail
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-zinc-400">
                    Transmit a tombstone to a fellow keeper's dispatch archive.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.06] rounded-xl transition-colors cursor-pointer border border-transparent hover:border-white/[0.08] disabled:opacity-40 shrink-0"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Inline Status Message */}
            <AnimatePresence>
              {statusMessage && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className={`overflow-hidden rounded-xl border text-xs font-mono ${
                    statusMessage.type === 'success'
                      ? 'bg-emerald-950/35 border-emerald-500/30 text-emerald-200'
                      : 'bg-red-950/35 border-red-500/30 text-red-200'
                  }`}
                >
                  <div className="p-3 flex items-center gap-2.5">
                    {statusMessage.type === 'success' ? (
                      <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                    )}
                    <span>{statusMessage.text}</span>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* STEP 01: Select Tombstone */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <label className="text-[11px] font-mono uppercase tracking-[0.18em] text-zinc-300 flex items-center gap-2">
                  <span className="text-rose-400 font-bold">01</span>
                  <span>Select Tombstone</span>
                </label>

                {/* Animated Source Switcher */}
                <div className="flex items-center gap-0.5 bg-black/45 p-0.5 rounded-xl border border-white/[0.06] text-[11px] font-mono">
                  {(
                    [
                      { id: 'my', label: 'My Graves', count: myGraves.length },
                      { id: 'all', label: 'Archives', count: allGraves.length },
                    ] as const
                  ).map((tab) => {
                    const active = graveSourceTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setGraveSourceTab(tab.id)}
                        className={`relative px-2.5 py-1 rounded-[10px] transition-colors cursor-pointer flex items-center gap-1.5 ${
                          active ? 'text-white font-bold' : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="dispatchSourceTab"
                            transition={{ type: 'spring', stiffness: 440, damping: 34 }}
                            className="absolute inset-0 rounded-[10px] bg-[#c53030]/25 border border-[#c53030]/50"
                          />
                        )}
                        <span className="relative z-10">{tab.label}</span>
                        <span className="relative z-10 text-[10px] opacity-75 tabular-nums">
                          {tab.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={graveSearch}
                  onChange={(e) => setGraveSearch(e.target.value)}
                  placeholder="Filter by name, cause of death, or stack…"
                  className="w-full min-h-[40px] bg-black/45 border border-white/[0.07] rounded-xl pl-9 pr-8 py-2 text-xs font-mono text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-[#c53030]/60 focus:ring-2 focus:ring-[#c53030]/15 transition-all"
                />
                {graveSearch && (
                  <button
                    type="button"
                    onClick={() => setGraveSearch('')}
                    aria-label="Clear grave search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-lg text-zinc-500 hover:text-zinc-100 hover:bg-white/[0.08] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1 custom-scrollbar">
                {loadingGraves ? (
                  <div className="py-7 flex flex-col items-center justify-center gap-2 text-zinc-500">
                    <Loader2 className="w-4 h-4 animate-spin text-rose-400" />
                    <span className="text-[11px] font-mono">Loading tombstones…</span>
                  </div>
                ) : filteredGraves.length === 0 ? (
                  <div className="py-7 px-4 rounded-2xl bg-black/30 border border-white/[0.05] text-center space-y-2.5">
                    <Ghost className="w-5 h-5 text-zinc-600 mx-auto" />
                    <p className="text-xs text-zinc-400">
                      {graveSourceTab === 'my'
                        ? "You haven't buried any public projects yet."
                        : 'No matching tombstones found in the archives.'}
                    </p>
                    {graveSourceTab === 'my' && (
                      <div className="flex items-center justify-center gap-2 pt-0.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setGraveSourceTab('all')}
                          className="px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] text-zinc-200 text-[11px] font-mono cursor-pointer transition-colors"
                        >
                          Browse Archives
                        </button>
                        <Link
                          to="/submit"
                          onClick={onClose}
                          className="px-3 py-1.5 rounded-lg bg-[#c53030]/18 text-rose-200 border border-[#c53030]/35 text-[11px] font-mono hover:bg-[#c53030]/28 transition-colors"
                        >
                          Bury a Project
                        </Link>
                      </div>
                    )}
                  </div>
                ) : (
                  filteredGraves.map((grave) => {
                    const isSelected = selectedGrave?.id === grave.id;
                    return (
                      <button
                        key={grave.id}
                        type="button"
                        onClick={() => setSelectedGrave(grave)}
                        className={`w-full p-2.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${
                          isSelected
                            ? 'border-[#c53030]/75 bg-[#c53030]/14 shadow-[0_0_20px_rgba(197,48,48,0.18)] ring-1 ring-[#c53030]/40'
                            : 'border-white/[0.06] bg-white/[0.02] hover:bg-white/[0.05] hover:border-white/[0.12]'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-8 h-8 rounded-lg bg-black/45 border border-white/[0.06] flex items-center justify-center text-base shrink-0">
                            <span aria-hidden="true">🪦</span>
                          </div>
                          <div className="min-w-0">
                            <div className="font-serif text-base text-zinc-100 truncate leading-snug">
                              {grave.project_name}
                            </div>
                            <div className="flex items-center gap-1.5 text-[10px] font-mono text-zinc-500 mt-0.5 truncate">
                              <span className="text-rose-300/85">{grave.cause_of_death}</span>
                              {grave.lived_for && (
                                <>
                                  <span className="text-zinc-700">·</span>
                                  <span>{grave.lived_for}</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="shrink-0">
                          {isSelected ? (
                            <div className="w-5 h-5 rounded-full bg-[#c53030] flex items-center justify-center text-white shadow-[0_0_10px_rgba(197,48,48,0.5)]">
                              <Check className="w-3 h-3 stroke-[3]" />
                            </div>
                          ) : (
                            <div className="w-5 h-5 rounded-full border border-white/[0.15] bg-black/30" />
                          )}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* STEP 02: Select Recipient */}
            <div className="space-y-2.5 pt-4 border-t border-white/[0.07]">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-mono uppercase tracking-[0.18em] text-zinc-300 flex items-center gap-2">
                  <span className="text-rose-400 font-bold">02</span>
                  <span>Select Recipient</span>
                </label>
                <span className="text-[11px] font-mono text-zinc-500 tabular-nums">
                  {friends.length} {friends.length === 1 ? 'friend' : 'friends'}
                </span>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={friendSearch}
                  onChange={(e) => setFriendSearch(e.target.value)}
                  placeholder="Search friends or any @username…"
                  className="w-full min-h-[40px] bg-black/45 border border-white/[0.07] rounded-xl pl-9 pr-8 py-2 text-xs font-mono text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-[#c53030]/60 focus:ring-2 focus:ring-[#c53030]/15 transition-all"
                />
                {friendSearch && (
                  <button
                    type="button"
                    onClick={() => setFriendSearch('')}
                    aria-label="Clear recipient search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-lg text-zinc-500 hover:text-zinc-100 hover:bg-white/[0.08] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1 custom-scrollbar">
                {loadingFriends ? (
                  <div className="py-6 flex flex-col items-center justify-center gap-2 text-zinc-500">
                    <Loader2 className="w-4 h-4 animate-spin text-rose-400" />
                    <span className="text-[11px] font-mono">Summoning keepers…</span>
                  </div>
                ) : filteredFriends.length === 0 &&
                  searchedUsers.length === 0 &&
                  !searchingUsers ? (
                  <div className="py-6 px-4 rounded-2xl bg-black/30 border border-white/[0.05] text-center space-y-2.5">
                    <Users className="w-5 h-5 text-zinc-600 mx-auto" />
                    <p className="text-xs text-zinc-400">
                      {friendSearch.trim()
                        ? `No keeper matches "${friendSearch}".`
                        : 'No friends yet — search any @username above to send a dispatch.'}
                    </p>
                    {friends.length === 0 && !friendSearch.trim() && (
                      <Link
                        to="/profile"
                        onClick={onClose}
                        className="inline-block px-3 py-1.5 rounded-lg bg-[#c53030]/18 text-rose-200 border border-[#c53030]/35 text-[11px] font-mono hover:bg-[#c53030]/28 transition-colors"
                      >
                        Find Friends on Profile
                      </Link>
                    )}
                  </div>
                ) : (
                  <>
                    {filteredFriends.map((friend) => {
                      const isSelected = selectedFriend?.uid === friend.uid;
                      return (
                        <button
                          key={friend.uid}
                          type="button"
                          onClick={() => setSelectedFriend(friend)}
                          className={`w-full p-2.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${
                            isSelected
                              ? 'border-[#c53030]/75 bg-[#c53030]/14 shadow-[0_0_20px_rgba(197,48,48,0.18)] ring-1 ring-[#c53030]/40'
                              : 'border-white/[0.06] bg-white/[0.02] hover:bg-white/[0.05] hover:border-white/[0.12]'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-8 h-8 rounded-lg bg-zinc-900 border border-white/[0.1] flex items-center justify-center font-mono font-bold text-[11px] text-zinc-200 shrink-0">
                              {friend.username.slice(0, 2).toUpperCase()}
                            </div>
                            <div className="min-w-0 flex items-center gap-2">
                              <span className="font-mono font-bold text-xs sm:text-sm text-zinc-100 truncate">
                                @{friend.username}
                              </span>
                              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-white/[0.06] text-zinc-400 shrink-0">
                                Friend
                              </span>
                            </div>
                          </div>

                          <div className="shrink-0">
                            {isSelected ? (
                              <div className="w-5 h-5 rounded-full bg-[#c53030] flex items-center justify-center text-white shadow-[0_0_10px_rgba(197,48,48,0.5)]">
                                <Check className="w-3 h-3 stroke-[3]" />
                              </div>
                            ) : (
                              <div className="w-5 h-5 rounded-full border border-white/[0.15] bg-black/30" />
                            )}
                          </div>
                        </button>
                      );
                    })}

                    {searchingUsers && (
                      <div className="py-2.5 flex items-center justify-center gap-2 text-zinc-500 text-[11px] font-mono">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-rose-400" />
                        <span>Searching keeper directory…</span>
                      </div>
                    )}

                    {searchedUsers.map((u) => {
                      const isSelected = selectedFriend?.uid === u.uid;
                      return (
                        <button
                          key={u.uid}
                          type="button"
                          onClick={() => setSelectedFriend(u)}
                          className={`w-full p-2.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${
                            isSelected
                              ? 'border-[#c53030]/75 bg-[#c53030]/14 shadow-[0_0_20px_rgba(197,48,48,0.18)] ring-1 ring-[#c53030]/40'
                              : 'border-white/[0.06] bg-white/[0.02] hover:bg-white/[0.05] hover:border-white/[0.12]'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-8 h-8 rounded-lg bg-zinc-900 border border-white/[0.08] flex items-center justify-center font-mono font-bold text-[11px] text-zinc-300 shrink-0">
                              {u.username.slice(0, 2).toUpperCase()}
                            </div>
                            <div className="min-w-0 flex items-center gap-2">
                              <span className="font-mono font-bold text-xs sm:text-sm text-zinc-100 truncate">
                                @{u.username}
                              </span>
                              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-white/[0.04] border border-white/[0.08] text-zinc-400 shrink-0">
                                Keeper
                              </span>
                            </div>
                          </div>

                          <div className="shrink-0">
                            {isSelected ? (
                              <div className="w-5 h-5 rounded-full bg-[#c53030] flex items-center justify-center text-white shadow-[0_0_10px_rgba(197,48,48,0.5)]">
                                <Check className="w-3 h-3 stroke-[3]" />
                              </div>
                            ) : (
                              <div className="w-5 h-5 rounded-full border border-white/[0.15] bg-black/30" />
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </>
                )}
              </div>
            </div>

            {/* Footer Summary & Actions */}
            <div className="pt-4 border-t border-white/[0.07] flex flex-col gap-3">
              <AnimatePresence>
                {selectedGrave && selectedFriend && (
                  <motion.div
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 4 }}
                    className="px-3.5 py-2.5 rounded-xl bg-black/45 border border-[#c53030]/25 text-xs flex items-center justify-between gap-3"
                  >
                    <span className="text-[10px] font-mono uppercase tracking-[0.18em] text-zinc-500 shrink-0">
                      Ready
                    </span>
                    <div className="flex items-center gap-2 min-w-0 font-mono">
                      <span className="text-rose-200 font-bold truncate">
                        {selectedGrave.project_name}
                      </span>
                      <ArrowRight className="w-3 h-3 text-zinc-500 shrink-0" />
                      <span className="text-zinc-100 font-bold truncate">
                        @{selectedFriend.username}
                      </span>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isSubmitting}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-white/[0.08] bg-white/[0.02] text-zinc-400 hover:text-white hover:bg-white/[0.06] text-xs font-mono uppercase tracking-[0.14em] transition-colors cursor-pointer disabled:opacity-40"
                >
                  Cancel
                </button>

                <button
                  type="button"
                  onClick={handleDispatch}
                  disabled={!selectedGrave || !selectedFriend || isSubmitting}
                  className={`min-h-[44px] px-5 py-2 rounded-xl text-xs font-mono font-bold uppercase tracking-[0.14em] flex items-center gap-2 transition-all ${
                    selectedGrave && selectedFriend && !isSubmitting
                      ? 'bg-gradient-to-b from-[#c53030] to-[#991f24] hover:from-[#d43939] hover:to-[#a82429] border border-rose-400/35 text-white shadow-[0_8px_26px_rgba(197,48,48,0.32)] cursor-pointer active:scale-[0.98]'
                      : 'bg-zinc-900/90 text-zinc-600 border border-white/[0.06] cursor-not-allowed'
                  }`}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-white" />
                      <span>Transmitting</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      <span>Dispatch Grave</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
};
