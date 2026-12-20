import React from 'react';
import { Grave } from '../../types';
import { Scroll } from '../../pages/Scroll';

interface CemeteryReelsProps {
  graves?: Grave[];
  onOpenGrave?: (grave: Grave) => void;
  onGraveUpdate?: (updatedGrave: Grave) => void;
}

/**
 * Deprecated wrapper kept for backwards compatibility.
 * The SCROLL experience now lives at /scroll (src/pages/Scroll.tsx).
 */
export const CemeteryReels: React.FC<CemeteryReelsProps> = () => {
  return <Scroll />;
};
