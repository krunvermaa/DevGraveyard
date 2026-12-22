import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  Search,
  Loader2,
  Send,
  Check,
  AlertCircle,
  Users,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { shareGraveWithFriend } from '../../services/userService';
import { Grave, Friend } from '../../types';
import { collection, onSnapshot, getDocs, query, where, limit } from 'firebase/firestore';
import { db } from '../../config/firebase';

interface DispatchGraveModalProps {
  isOpen: boolean;
  onClose: () => void;
  grave?: Grave | null;
  onSuccess?: (dispatch: { graveName: string; toUsername: string }) => void;
}

export const DispatchGraveModal: React.FC<DispatchGraveModalProps> = ({
  isOpen,
  onClose,
  grave = null,
  onSuccess,
}) => {
  const { user, userProfile } = useAuth();

  // Recipient data states
  const [friends, setFriends] = useState<Friend[]>([]);
  const [loadingFriends, setLoadingFriends] = useState(true);
  const [selectedFriend, setSelectedFriend] = useState<Friend | null>(null);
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
      setSelectedFriend(null);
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

  // Load friends / comrades
  useEffect(() => {
    if (!isOpen || !user) return;
    setLoadingFriends(true);

    const friendsRef = collection(db, 'users', user.uid, 'friends');
    const unsubscribe = onSnapshot(
      friendsRef,
      (snapshot) => {
        const friendsList = snapshot.docs.map(
          (docSnap) =>
            ({
              uid: docSnap.id,
              ...docSnap.data(),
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

  // Search any username across `users` collection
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

  const filteredFriends = useMemo(() => {
    if (!friendSearch.trim()) return friends;
    const q = friendSearch.toLowerCase().trim().replace(/^@/, '');
    return friends.filter((f) => (f.username || '').toLowerCase().includes(q));
  }, [friends, friendSearch]);

  const recipients = useMemo(
    () => [...filteredFriends, ...searchedUsers],
    [filteredFriends, searchedUsers]
  );

  const handleSend = async () => {
    if (!user || !grave || !selectedFriend || isSubmitting) return;

    setIsSubmitting(true);
    setStatusMessage(null);

    try {
      const fromUsername = userProfile?.username || user.displayName || 'Cryptkeeper';
      await shareGraveWithFriend(
        grave.id,
        grave.project_name,
        user.uid,
        fromUsername,
        selectedFriend.uid,
        selectedFriend.username
      );

      setStatusMessage({
        type: 'success',
        text: `Sent "${grave.project_name}" to @${selectedFriend.username}.`,
      });

      if (onSuccess) {
        onSuccess({
          graveName: grave.project_name,
          toUsername: selectedFriend.username,
        });
      }

      closeTimerRef.current = setTimeout(() => {
        setIsSubmitting(false);
        onClose();
      }, 900);
    } catch (err) {
      console.error('Failed to share grave in chat:', err);
      setStatusMessage({
        type: 'error',
        text: 'Failed to send in chat. Please try again.',
      });
      setIsSubmitting(false);
    }
  };

  if (typeof document === 'undefined' || !document.body) return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="dispatch-modal-title"
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => !isSubmitting && onClose()}
            className="fixed inset-0 bg-black/80 backdrop-blur-sm"
          />

          {/* Modal Dialog */}
          <motion.div
            initial={{ scale: 0.96, opacity: 0, y: 12 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.96, opacity: 0, y: 10 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-md bg-zinc-950 border border-zinc-800 rounded-2xl shadow-2xl p-5 sm:p-6 flex flex-col gap-4 text-left max-h-[90vh] overflow-y-auto overscroll-contain custom-scrollbar"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 pb-3.5 border-b border-zinc-800">
              <div className="min-w-0">
                <h3
                  id="dispatch-modal-title"
                  className="text-xl font-serif font-normal text-zinc-100 tracking-tight leading-snug"
                >
                  Share in Chat
                </h3>
                <p className="mt-1 text-xs font-mono text-zinc-400 truncate">
                  {grave
                    ? `Send "${grave.project_name}" in chat`
                    : 'No tombstone selected.'}
                </p>
              </div>

              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900 rounded-xl transition-colors cursor-pointer border border-transparent hover:border-zinc-800 disabled:opacity-40 shrink-0"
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
                      ? 'bg-emerald-950/60 border-emerald-800 text-emerald-200'
                      : 'bg-red-950/60 border-[#c53030]/60 text-red-200'
                  }`}
                >
                  <div className="p-3 flex items-center gap-2.5">
                    {statusMessage.type === 'success' ? (
                      <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                    )}
                    <span>{statusMessage.text}</span>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Search Input */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={friendSearch}
                onChange={(e) => setFriendSearch(e.target.value)}
                placeholder="Search by @username…"
                className="w-full min-h-[40px] bg-zinc-900 border border-zinc-800 rounded-xl pl-9 pr-8 py-2 text-xs font-mono text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-[#c53030] transition-colors"
              />
              {friendSearch && (
                <button
                  type="button"
                  onClick={() => setFriendSearch('')}
                  aria-label="Clear username search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-lg text-zinc-500 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Comrades / Searched Users List */}
            <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1 custom-scrollbar">
              {loadingFriends ? (
                <div className="py-8 flex flex-col items-center justify-center gap-2 text-zinc-500">
                  <Loader2 className="w-4 h-4 animate-spin text-[#c53030]" />
                  <span className="text-xs font-mono">Loading comrades…</span>
                </div>
              ) : recipients.length === 0 && !searchingUsers ? (
                <div className="py-8 px-4 rounded-xl bg-zinc-900/50 border border-zinc-800 text-center space-y-2">
                  <Users className="w-5 h-5 text-zinc-600 mx-auto" />
                  <p className="text-xs font-mono text-zinc-400">
                    {friendSearch.trim()
                      ? `No user matches "${friendSearch.trim()}".`
                      : 'No comrades yet. Search any @username above.'}
                  </p>
                </div>
              ) : (
                <>
                  {recipients.map((recipient) => {
                    const isSelected = selectedFriend?.uid === recipient.uid;
                    return (
                      <button
                        key={recipient.uid}
                        type="button"
                        onClick={() => setSelectedFriend(recipient)}
                        className={`w-full px-3.5 py-2.5 rounded-xl border text-left transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                          isSelected
                            ? 'border-[#c53030] bg-[#c53030]/10'
                            : 'border-zinc-800 bg-zinc-900/50 hover:border-[#c53030]/60 hover:bg-zinc-900'
                        }`}
                      >
                        <span className="font-mono text-sm text-zinc-100 truncate">
                          @{recipient.username}
                        </span>

                        <span className="shrink-0">
                          {isSelected ? (
                            <span className="w-5 h-5 rounded-full bg-[#c53030] flex items-center justify-center text-white">
                              <Check className="w-3 h-3 stroke-[3]" />
                            </span>
                          ) : (
                            <span className="block w-5 h-5 rounded-full border border-zinc-700 bg-zinc-950" />
                          )}
                        </span>
                      </button>
                    );
                  })}

                  {searchingUsers && (
                    <div className="py-2.5 flex items-center justify-center gap-2 text-zinc-500 text-xs font-mono">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#c53030]" />
                      <span>Searching…</span>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Footer Actions */}
            <div className="pt-3.5 border-t border-zinc-800 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-300 hover:text-white hover:border-zinc-700 text-xs font-mono uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-40"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleSend}
                disabled={!grave || !selectedFriend || isSubmitting}
                className={`min-h-[40px] px-5 py-2 rounded-xl text-xs font-mono font-semibold uppercase tracking-wider flex items-center gap-2 transition-colors ${
                  grave && selectedFriend && !isSubmitting
                    ? 'bg-[#c53030] hover:bg-[#b02727] border border-[#c53030] text-white cursor-pointer'
                    : 'bg-zinc-900 text-zinc-600 border border-zinc-800 cursor-not-allowed'
                }`}
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />
                    <span>Sending</span>
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    <span>Send</span>
                  </>
                )}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
};
