import React, { useEffect, useRef, useState } from 'react';
import { SharedGravesViewer } from '../components/grave/SharedGravesViewer';
import { GraveModal } from '../components/modals/GraveModal';
import { getDoc, doc } from 'firebase/firestore';
import { db } from '../config/firebase';
import { Grave } from '../types';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';

interface ToastNotice {
  id: number;
  type: 'success' | 'error';
  message: string;
  durationMs: number;
}

export const Chats: React.FC = () => {
  const [selectedGrave, setSelectedGrave] = useState<Grave | null>(null);
  const [loadingGraveId, setLoadingGraveId] = useState<string | null>(null);
  const [notice, setNotice] = useState<ToastNotice | null>(null);

  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showNotice = (type: 'success' | 'error', message: string, durationMs = 5000) => {
    if (dismissTimerRef.current) {
      clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
    const id = Date.now();
    setNotice({ id, type, message, durationMs });
    dismissTimerRef.current = setTimeout(() => {
      setNotice((current) => (current?.id === id ? null : current));
      dismissTimerRef.current = null;
    }, durationMs);
  };

  const dismissNotice = () => {
    if (dismissTimerRef.current) {
      clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
    setNotice(null);
  };

  useEffect(() => {
    return () => {
      if (dismissTimerRef.current) {
        clearTimeout(dismissTimerRef.current);
      }
    };
  }, []);

  const handleSelectSharedGrave = async (graveId: string) => {
    setLoadingGraveId(graveId);
    try {
      const docRef = doc(db, 'graves', graveId);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        setSelectedGrave({ id: docSnap.id, ...docSnap.data() } as Grave);
      } else {
        showNotice(
          'error',
          'This grave has dissolved into dust (it may have been deleted by its owner).',
          5000
        );
      }
    } catch (err) {
      console.error('Error opening shared grave:', err);
      showNotice('error', 'Failed to summon grave details from the catacombs.', 5000);
    } finally {
      setLoadingGraveId(null);
    }
  };

  return (
    <div className="relative min-h-[calc(100vh-4rem)] w-full bg-[#050505] overflow-x-clip">
      {/* Floating Toast Notification Dock */}
      <div
        className="fixed top-4 right-4 left-4 sm:left-auto sm:w-[420px] z-[110] pointer-events-none flex flex-col gap-2"
        aria-live="polite"
      >
        <AnimatePresence mode="wait">
          {notice && (
            <motion.div
              key={notice.id}
              initial={{ opacity: 0, y: -16, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.97 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              role="status"
              className={`pointer-events-auto relative overflow-hidden rounded-2xl border shadow-2xl ${
                notice.type === 'success'
                  ? 'bg-zinc-950 border-emerald-800/60 text-emerald-100'
                  : 'bg-zinc-950 border-[#c53030]/60 text-red-100'
              }`}
            >
              <div className="flex items-start gap-3 p-3.5 pr-2.5">
                <div
                  className={`mt-0.5 w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${
                    notice.type === 'success'
                      ? 'bg-emerald-950/60 border-emerald-800/60 text-emerald-400'
                      : 'bg-[#c53030]/15 border-[#c53030]/40 text-red-400'
                  }`}
                >
                  {notice.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <AlertCircle className="w-4 h-4" />
                  )}
                </div>

                <div className="flex-1 min-w-0 pt-0.5">
                  <p
                    className={`text-[10px] font-mono uppercase tracking-[0.2em] mb-0.5 ${
                      notice.type === 'success' ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {notice.type === 'success' ? 'Dispatch Sent' : 'Catacomb Notice'}
                  </p>
                  <p className="text-xs leading-relaxed text-zinc-200 break-words">
                    {notice.message}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={dismissNotice}
                  aria-label="Dismiss notification"
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-zinc-500 hover:text-zinc-100 hover:bg-zinc-900 transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Subtle auto-dismiss progress bar */}
              <motion.div
                initial={{ scaleX: 1 }}
                animate={{ scaleX: 0 }}
                transition={{ duration: notice.durationMs / 1000, ease: 'linear' }}
                style={{ transformOrigin: 'left center' }}
                className={`h-[2px] w-full ${
                  notice.type === 'success' ? 'bg-emerald-500/60' : 'bg-[#c53030]/70'
                }`}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Main Content Shell */}
      <div className="max-w-4xl mx-auto px-4 sm:px-6 md:px-8 pt-6 sm:pt-10 pb-28">
        <SharedGravesViewer
          onSelectGrave={handleSelectSharedGrave}
          loadingGraveId={loadingGraveId}
        />
      </div>

      {/* Grave Detail Modal */}
      <AnimatePresence>
        {selectedGrave && (
          <GraveModal
            grave={selectedGrave}
            onClose={() => setSelectedGrave(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
};
