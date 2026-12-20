import React, { useEffect, useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Grave, Eulogy, Friend } from '../../types';
import { motion, AnimatePresence } from 'motion/react';
import { pressF, dropEulogy, unpressF, deleteEulogy, deleteGrave } from '../../services/graveService';
import { shareGraveWithFriend } from '../../services/userService';
import { useAuth } from '../../contexts/AuthContext';
import { Loader2, Share2, Trash2, Image as ImageIcon, X, MessageSquare } from 'lucide-react';
import { db } from '../../config/firebase';
import { collection, onSnapshot, getDoc, doc } from 'firebase/firestore';
import { Link, useNavigate } from 'react-router-dom';
import { ShareCardModal } from './ShareCardModal';
import { AuthPromptModal } from './AuthPromptModal';
import { trackRespectPaid } from '../../services/analyticsService';

interface GraveModalProps {
  grave: Grave;
  onClose: () => void;
}

export const GraveModal: React.FC<GraveModalProps> = ({ grave, onClose }) => {
  const { user, userProfile } = useAuth();
  const navigate = useNavigate();
  const currentUserDisplayName = userProfile?.username || 'Unknown';
  const [respects, setRespects] = useState(grave.respects || 0);
  const [ripsList, setRipsList] = useState<string[]>(grave.rips || []);
  const [eulogies, setEulogies] = useState<Eulogy[]>(grave.eulogies || []);
  const [hasPressedF, setHasPressedF] = useState(grave.rips?.includes(currentUserDisplayName) || false);

  const [eulogyText, setEulogyText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  
  const [showShare, setShowShare] = useState(false);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [sharingTo, setSharingTo] = useState<string | null>(null);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  
  const [graveOwnerUsername, setGraveOwnerUsername] = useState<string | null>(
    grave.is_anonymous
      ? null
      : (grave.user_id === user?.uid && userProfile?.username)
        ? userProfile.username
        : grave.user_name || null
  );

  const [showShareCard, setShowShareCard] = useState(false);
  const [showAuthPrompt, setShowAuthPrompt] = useState(false);
  const [authPromptAction, setAuthPromptAction] = useState('pay respects');

  useEffect(() => {
    // Preserve initial body styles
    const originalOverflow = document.body.style.overflow;
    const originalPaddingRight = document.body.style.paddingRight;

    // Compensate for scrollbar width to prevent layout shift and footer jumping
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }
    document.body.style.overflow = 'hidden';

    return () => {
      document.body.style.overflow = originalOverflow;
      document.body.style.paddingRight = originalPaddingRight;
    };
  }, []);

  useEffect(() => {
    if (grave.is_anonymous) {
      setGraveOwnerUsername(null);
      return;
    }
    if (grave.user_id) {
      const fetchUsername = async () => {
        try {
          const userDoc = await getDoc(doc(db, 'users', grave.user_id as string));
          if (userDoc.exists() && userDoc.data().username) {
            setGraveOwnerUsername(userDoc.data().username);
          }
        } catch (e) {
          console.error(e);
        }
      };
      
      if (grave.user_id === user?.uid && userProfile?.username) {
         setGraveOwnerUsername(userProfile.username);
      } else {
         fetchUsername();
      }
    }
  }, [grave.is_anonymous, grave.user_id, user?.uid, userProfile?.username]);

  // Close on Escape
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [onClose]);

  useEffect(() => {
    if (!user || !showShare) return;
    const unsubscribe = onSnapshot(collection(db, 'users', user.uid, 'friends'), (snapshot) => {
      const friendsData = snapshot.docs.map(docSnapshot => ({ uid: docSnapshot.id, ...docSnapshot.data() } as Friend));
      setFriends(friendsData);
    });
    return () => unsubscribe();
  }, [user, showShare]);

  const pressTimer = useRef<NodeJS.Timeout | null>(null);
  const isLongPressing = useRef(false);
  const [showRipersList, setShowRipersList] = useState(false);

  const handlePointerDown = () => {
    isLongPressing.current = false;
    pressTimer.current = setTimeout(() => {
      isLongPressing.current = true;
      setShowRipersList(prev => !prev);
    }, 500);
  };

  const handlePointerUp = () => {
    if (pressTimer.current) {
      clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
  };

  const handleClickF = (e: React.MouseEvent) => {
    if (isLongPressing.current) {
      e.preventDefault();
      return;
    }
    if (!user) {
      setAuthPromptAction('pay respects (Press F)');
      setShowAuthPrompt(true);
      return;
    }
    handlePressF();
  };

  const handlePressF = async () => {
    if (!user || !currentUserDisplayName) return;
    
    if (hasPressedF) {
      setHasPressedF(false);
      setRespects(prev => prev - 1);
      setRipsList(prev => prev.filter(r => r !== currentUserDisplayName));
      try {
        await unpressF(grave.id, currentUserDisplayName);
      } catch (err) {
        console.error(err);
      }
    } else {
      setHasPressedF(true);
      setRespects(prev => prev + 1);
      setRipsList(prev => [...prev, currentUserDisplayName]);
      try {
        await pressF(grave.id, currentUserDisplayName);
        trackRespectPaid(grave.id);
      } catch (err) {
        console.error(err);
      }
    }
  };

  const handleDropEulogy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eulogyText.trim() || !user || submitting) return;
    
    setSubmitting(true);
    const textToSubmit = eulogyText.trim();
    setEulogyText('');

    try {
      const createdEulogy = await dropEulogy(grave.id, textToSubmit, currentUserDisplayName, user.uid);
      setEulogies(prev => [createdEulogy, ...prev]);
    } catch (err) {
      console.error(err);
      setEulogyText(textToSubmit);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteEulogy = async (eulogyToDelete: Eulogy, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!user) return;
    if (confirm("Are you sure you want to delete this eulogy?")) {
      setEulogies(prev => prev.filter(item => item.id !== eulogyToDelete.id));
      try {
        await deleteEulogy(grave.id, eulogyToDelete);
      } catch (err) {
        console.error(err);
        setEulogies(prev => [eulogyToDelete, ...prev]);
      }
    }
  };

  const [shareSuccessFriend, setShareSuccessFriend] = useState<string | null>(null);

  const handleShare = async (friend: Friend) => {
    if (!user) return;
    setSharingTo(friend.uid);
    try {
      await shareGraveWithFriend(
        grave.id,
        grave.project_name,
        user.uid,
        currentUserDisplayName,
        friend.uid,
        friend.username
      );
      setShareSuccessFriend(friend.username);
      setTimeout(() => {
        setShareSuccessFriend(null);
        setShowShare(false);
      }, 1000);
    } catch (err) {
      console.error(err);
    } finally {
      setSharingTo(null);
    }
  };

  const handleDeleteGrave = async () => {
    if (!user || user.uid !== grave.user_id) return;
    try {
      await deleteGrave(grave.id);
      onClose();
      window.location.reload();
    } catch (err) {
      console.error("Error deleting grave", err);
    }
  };

  if (typeof document === 'undefined' || !document.body) return null;

  return createPortal(
    <>
      <AnimatePresence>
        {showShareCard && (
          <ShareCardModal 
             grave={grave}
             respects={respects}
             eulogiesCount={eulogies.length}
             graveOwnerUsername={grave.is_anonymous ? null : graveOwnerUsername}
             onClose={() => setShowShareCard(false)}
          />
        )}
        {showAuthPrompt && (
          <AuthPromptModal
            isOpen={showAuthPrompt}
            onClose={() => setShowAuthPrompt(false)}
            actionText={authPromptAction}
          />
        )}
      </AnimatePresence>

    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6" role="dialog" aria-modal="true">
      {/* Backdrop */}
      <motion.div 
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2, ease: "easeOut" }}
        onClick={onClose}
        className="fixed inset-0 bg-black/85 backdrop-blur-md"
      />

      {/* Modal Dialog */}
      <motion.div 
        initial={{ scale: 0.96, opacity: 0, y: 12 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        exit={{ scale: 0.96, opacity: 0, y: 12 }}
        transition={{ duration: 0.2, ease: "easeOut" }}
        style={{ transform: 'translate3d(0, 0, 0)', willChange: 'transform, opacity' }}
        className="relative w-full max-w-2xl bg-zinc-950/95 backdrop-blur-xl border border-zinc-800 rounded-2xl shadow-[0_0_50px_rgba(0,0,0,0.8)] p-4 sm:p-5 flex flex-col items-center text-center gap-2 sm:gap-2.5 selection:bg-[#c53030]/20 selection:text-[#c53030] ring-1 ring-white/5 max-h-[94vh] overflow-y-auto overscroll-contain custom-scrollbar"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Quick Close Button with 44px Touch Target */}
        <button
          onClick={onClose}
          className="min-h-[44px] min-w-[44px] p-2 flex items-center justify-center absolute top-2.5 right-2.5 sm:top-3.5 sm:right-3.5 text-zinc-400 hover:text-white hover:bg-white/10 rounded-xl transition-colors z-20 border border-transparent hover:border-zinc-700/60 cursor-pointer"
          aria-label="Close modal"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Ambient Glow */}
        <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-transparent via-[#c53030]/30 to-transparent opacity-50" />
        
        {/* Cause of Death Badge */}
        <span className="inline-block px-2.5 py-0.5 bg-[#c53030]/10 border border-[#c53030]/30 rounded-full text-[11px] font-mono uppercase tracking-widest text-[#c53030]">
          {grave.cause_of_death}
        </span>

        {/* Project Name */}
        <h2 className="text-2xl sm:text-3xl font-bold font-sans text-zinc-100 tracking-tight line-clamp-2 px-6 w-full break-words">
          {grave.project_name}
        </h2>

        {/* Metadata */}
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs font-mono text-zinc-500">
          <span>Lived: {grave.lived_for}</span>
          {grave.is_anonymous ? (
            <>
              <span>•</span>
              <span className="text-zinc-400">Anonymous Builder</span>
            </>
          ) : graveOwnerUsername ? (
            <>
              <span>•</span>
              <Link 
                to={`/user/${graveOwnerUsername}`} 
                onClick={onClose} 
                className="hover:text-zinc-300 underline decoration-zinc-700 underline-offset-2 transition-colors"
              >
                @{graveOwnerUsername}
              </Link>
            </>
          ) : null}
          {grave.github_link && (
            <>
              <span>•</span>
              <a 
                href={grave.github_link} 
                target="_blank" 
                rel="noopener noreferrer" 
                className="text-red-400 hover:text-red-300 underline decoration-red-900/50 underline-offset-2 flex items-center gap-1"
              >
                GitHub Source
              </a>
            </>
          )}
        </div>

        {/* Tech Stack */}
        {grave.tech_stack && (
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {grave.tech_stack.split(',').slice(0, 6).map((tech, i) => (
              <span key={i} className="px-2 py-0.5 bg-zinc-900 border border-zinc-800 rounded text-[10px] font-mono text-zinc-400">
                {tech.trim()}
              </span>
            ))}
          </div>
        )}

        <div className="w-full h-px bg-zinc-800/80 my-1" />

        {/* The Lesson Learned */}
        <div className="space-y-0.5 max-w-lg w-full min-w-0">
          <span className="text-[10px] font-mono uppercase tracking-widest text-zinc-600 block">
            Epitaph & Lesson Learned
          </span>
          <p className="font-serif italic text-sm sm:text-base text-zinc-300 leading-snug line-clamp-3 break-words">
            "{grave.lesson_learned}"
          </p>
        </div>

        {/* Action Controls */}
        <div className="w-full flex flex-col gap-2.5 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-b border-zinc-800/60 py-2.5 px-1">
            
            {/* Respects Button */}
            <div className="relative">
              <button
                onPointerDown={handlePointerDown}
                onPointerUp={handlePointerUp}
                onClick={handleClickF}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-mono uppercase tracking-wider transition-all cursor-pointer ${
                  hasPressedF 
                    ? 'bg-[#c53030]/20 text-red-300 border border-[#c53030]/50 shadow-[0_0_15px_rgba(197,48,48,0.3)]' 
                    : 'bg-zinc-900 text-zinc-400 border border-zinc-800 hover:text-white hover:border-zinc-700'
                }`}
              >
                <span>🌹</span>
                <span>{hasPressedF ? 'Respected' : 'Press F'}</span>
                <span className="px-1.5 py-0.5 bg-black/40 rounded text-[10px] text-zinc-300">{respects}</span>
              </button>

              {/* Mourners who pressed F tooltip */}
              {showRipersList && (
                <div className="absolute left-0 bottom-full mb-2 w-48 bg-zinc-950 border border-zinc-800 rounded-xl p-3 shadow-2xl z-30 text-left">
                  <div className="text-[10px] font-mono text-zinc-500 uppercase tracking-wider mb-1">Mourners</div>
                  <div className="max-h-24 overflow-y-auto custom-scrollbar text-xs font-mono text-zinc-300 space-y-1">
                    {ripsList.length === 0 ? 'No respects yet' : ripsList.map((r, i) => (
                      <div key={i} className="truncate">@{r}</div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Right side buttons */}
            <div className="flex items-center gap-1.5 sm:gap-2">
              {/* Discussions Page Button */}
              <button
                onClick={() => {
                  onClose();
                  navigate(`/grave/${grave.id}/discussions`);
                }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-zinc-800 bg-zinc-900/80 text-zinc-300 hover:text-white hover:border-[#c53030]/50 hover:bg-[#c53030]/10 transition-colors text-xs font-mono tracking-wider cursor-pointer"
                title="Open Discussions"
              >
                <MessageSquare className="w-3.5 h-3.5 text-[#c53030]" />
                <span>Discussions</span>
              </button>

              {/* Memorial Share Card Button */}
              <button
                onClick={() => setShowShareCard(true)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-zinc-800 bg-zinc-900/80 text-zinc-300 hover:text-white hover:border-[#c53030]/50 hover:bg-[#c53030]/10 transition-colors text-xs font-mono tracking-wider cursor-pointer"
                title="Create Memorial Share Card"
              >
                <ImageIcon className="w-3.5 h-3.5 text-red-400" />
                <span>Memorial Card</span>
              </button>

              {/* Share with Friend */}
              {userProfile && (
                <div className="relative">
                  <button 
                    onClick={() => setShowShare(!showShare)}
                    className="flex items-center gap-1.5 p-2 rounded-xl border border-zinc-800 bg-zinc-900/80 text-zinc-400 hover:text-white hover:border-zinc-700 transition-colors cursor-pointer"
                    title="Share with Friend"
                  >
                    <Share2 className="w-4 h-4" />
                  </button>
                  {showShare && (
                    <div className="absolute right-0 bottom-full mb-2 w-52 bg-zinc-950 border border-[#c53030]/40 rounded-xl shadow-2xl overflow-hidden z-20 flex flex-col backdrop-blur-xl">
                      <div className="p-2 border-b border-[#c53030]/20 text-[10px] font-mono tracking-widest text-[#c53030]/90 text-left flex items-center justify-between">
                        <span>Dispatch to Friend</span>
                        <span className="text-zinc-500 font-mono text-[9px]">{friends.length}</span>
                      </div>
                      {shareSuccessFriend ? (
                        <div className="p-3 text-xs text-red-400 font-mono flex items-center gap-2 justify-center bg-red-950/20">
                          <span>✓ Dispatched to @{shareSuccessFriend}</span>
                        </div>
                      ) : (
                        <div className="max-h-36 overflow-y-auto custom-scrollbar">
                          {friends.length === 0 ? (
                            <div className="p-3 text-xs text-zinc-500 font-mono text-center">No friends yet.</div>
                          ) : (
                            friends.map(friend => (
                              <button
                                key={friend.uid}
                                onClick={() => handleShare(friend)}
                                disabled={sharingTo === friend.uid}
                                className="w-full text-left px-3 py-2 text-xs font-mono text-zinc-300 hover:text-white hover:bg-zinc-900 transition-colors flex items-center justify-between group cursor-pointer"
                              >
                                <span className="truncate group-hover:text-red-300">@{friend.username}</span>
                                {sharingTo === friend.uid ? (
                                  <Loader2 className="w-3 h-3 animate-spin text-red-400" />
                                ) : (
                                  <span className="text-[10px] text-zinc-600 group-hover:text-zinc-400">Send ↗</span>
                                )}
                              </button>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Owner Delete Grave Option */}
              {user && user.uid === grave.user_id && (
                <div className="relative">
                  {isConfirmingDelete ? (
                    <div className="flex items-center gap-1">
                      <button
                        onClick={handleDeleteGrave}
                        className="px-2 py-1 bg-red-600 text-white rounded-xl text-[10px] font-mono uppercase hover:bg-red-700 cursor-pointer"
                      >
                        Confirm
                      </button>
                      <button
                        onClick={() => setIsConfirmingDelete(false)}
                        className="px-2 py-1 bg-zinc-800 text-zinc-300 rounded-xl text-[10px] font-mono uppercase hover:bg-zinc-700 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setIsConfirmingDelete(true)}
                      className="p-2 text-zinc-600 hover:text-red-400 hover:bg-white/5 rounded-xl transition-colors cursor-pointer"
                      title="Delete Grave"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Eulogies Feed */}
          <div className="flex flex-col gap-1.5 text-left w-full max-h-[110px] sm:max-h-[130px] overflow-y-auto custom-scrollbar pr-1">
            <h4 className="text-xs font-mono uppercase tracking-widest text-[#c53030]/80 flex items-center gap-2 sticky top-0 bg-zinc-950/95 py-1 z-10">
              <span>Eulogies</span>
              <span className="px-1.5 py-0.5 bg-[#c53030]/10 rounded-md text-[10px]">{eulogies.length}</span>
            </h4>
            
            <AnimatePresence>
              {eulogies.length === 0 ? (
                <motion.p initial={{opacity: 0}} animate={{opacity: 1}} transition={{ duration: 0.15 }} className="text-zinc-500 text-xs font-mono italic">
                  No eulogies have been dropped yet. The crypt is silent.
                </motion.p>
              ) : (
                eulogies.map(e => (
                  <motion.div 
                    key={e.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.15, ease: "easeOut" }}
                    className="flex flex-col gap-1 p-2.5 rounded-xl bg-zinc-900/60 border border-zinc-800/80 relative group/eulogy"
                  >
                    <div className="flex items-center justify-between">
                      <Link 
                        to={`/user/${e.user_name}`} 
                        onClick={(evt) => evt.stopPropagation()} 
                        className="text-xs font-mono font-bold text-zinc-300 hover:text-white hover:underline"
                      >
                        @{e.user_name}
                      </Link>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-zinc-600 font-mono">{new Date(e.created_at).toLocaleDateString()}</span>
                        {(e.user_id === user?.uid || e.user_name === userProfile?.username || grave.user_id === user?.uid) && (
                          <button
                            onClick={(evt) => handleDeleteEulogy(e, evt)}
                            className="opacity-100 sm:opacity-0 sm:group-hover/eulogy:opacity-100 transition-opacity text-zinc-500 hover:text-red-400 p-1 rounded-xl hover:bg-white/5 cursor-pointer"
                            title="Delete Eulogy"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-zinc-300 leading-relaxed font-sans break-words">{e.text}</p>
                  </motion.div>
                ))
              )}
            </AnimatePresence>
          </div>

          {/* Drop Eulogy Input */}
          {user ? (
            <form onSubmit={handleDropEulogy} className="flex gap-2">
              <input
                type="text"
                placeholder="Drop a eulogy into the crypt..."
                value={eulogyText}
                onChange={e => setEulogyText(e.target.value)}
                maxLength={200}
                className="flex-1 bg-black/60 border border-zinc-800 rounded-xl px-3.5 py-2 text-xs text-zinc-200 placeholder-zinc-600 focus:outline-none focus:border-[#c53030]/60 transition-colors font-sans"
              />
              <button 
                type="submit"
                disabled={!eulogyText.trim() || submitting}
                className="px-4 py-2 bg-[#c53030]/20 text-[#c53030] border border-[#c53030]/30 rounded-xl text-xs font-mono uppercase tracking-widest hover:bg-[#c53030]/30 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center min-w-[80px] cursor-pointer"
              >
                {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Drop It'}
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => {
                setAuthPromptAction('inscribe a eulogy');
                setShowAuthPrompt(true);
              }}
              className="w-full p-2.5 bg-zinc-900/60 hover:bg-zinc-900/90 border border-dashed border-zinc-700/80 hover:border-[#c53030]/60 rounded-xl flex items-center justify-between text-xs font-mono text-zinc-400 hover:text-zinc-200 transition-all cursor-pointer group"
            >
              <span className="flex items-center gap-2">
                <span className="text-[#c53030]">🗝️</span>
                <span>Enter cemetery to inscribe a eulogy...</span>
              </span>
              <span className="text-[10px] uppercase tracking-wider text-[#c53030] group-hover:underline">
                Sign in &rarr;
              </span>
            </button>
          )}

        </div>

        {/* Close Button */}
        <div className="pt-1">
             <button 
                onClick={onClose}
                className="group relative px-4 py-2 text-xs font-mono text-zinc-400 hover:text-[#c53030] transition-colors uppercase tracking-widest cursor-pointer"
             >
                <span className="relative z-10">[ Close Archives ]</span>
                <span className="absolute inset-x-0 bottom-0 h-px bg-[#c53030]/30 group-hover:bg-[#c53030] transition-colors shadow-[0_0_10px_rgba(223,54,54,0.5)] opacity-0 group-hover:opacity-100"></span>
             </button>
        </div>

      </motion.div>
    </div>
    </>,
    document.body
  );
};
