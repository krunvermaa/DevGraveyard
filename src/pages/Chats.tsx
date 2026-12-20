import React, { useEffect, useRef, useState } from 'react';
import { SharedGravesViewer } from '../components/grave/SharedGravesViewer';
import { GraveModal } from '../components/modals/GraveModal';
import { DispatchGraveModal } from '../components/modals/DispatchGraveModal';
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
  const [isDispatchModalOpen, setIsDispatchModalOpen] = useState(false);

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
    <div className="relative min-h-[calc(100vh-4rem)] w-full overflow-x-clip">
      {/* Ambient obsidian & crimson top light */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-[460px] -z-10"
        style={{
          background:
            'radial-gradient(60% 55% at 50% -10%, rgba(197, 48, 48, 0.14) 0%, rgba(120, 20, 24, 0.05) 42%, rgba(5, 5, 5, 0) 75%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-px -z-10 bg-gradient-to-r from-transparent via-[#c53030]/35 to-transparent"
      />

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
              className={`pointer-events-auto relative overflow-hidden rounded-2xl border backdrop-blur-xl shadow-[0_18px_50px_rgba(0,0,0,0.7)] ${
                notice.type === 'success'
                  ? 'bg-[#0b100e]/92 border-emerald-500/25 text-emerald-100'
                  : 'bg-[#120b0c]/92 border-red-500/30 text-red-100'
              }`}
            >
              {/* Top hairline sheen */}
              <div
                className={`absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent ${
                  notice.type === 'success' ? 'via-emerald-400/50' : 'via-red-400/60'
                } to-transparent`}
              />

              <div className="flex items-start gap-3 p-3.5 pr-2.5">
                <div
                  className={`mt-0.5 w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${
                    notice.type === 'success'
                      ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-400'
                      : 'bg-red-500/10 border-red-500/25 text-red-400'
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
                      notice.type === 'success' ? 'text-emerald-400/80' : 'text-red-400/80'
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
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-zinc-500 hover:text-zinc-100 hover:bg-white/[0.06] transition-colors cursor-pointer shrink-0"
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
                  notice.type === 'success' ? 'bg-emerald-400/45' : 'bg-red-400/50'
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
          onOpenDispatchModal={() => setIsDispatchModalOpen(true)}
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

      {/* Dispatch a Grave Modal */}
      <DispatchGraveModal
        isOpen={isDispatchModalOpen}
        onClose={() => setIsDispatchModalOpen(false)}
        onSuccess={(dispatch) => {
          showNotice(
            'success',
            `Tombstone "${dispatch.graveName}" was dispatched across the veil to @${dispatch.toUsername}.`,
            6000
          );
        }}
      />
    </div>
  );
};
