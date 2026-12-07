import {
  collection,
  addDoc,
  deleteDoc,
  updateDoc,
  doc,
  query,
  orderBy,
  onSnapshot,
  arrayUnion,
  arrayRemove,
} from 'firebase/firestore';
import { db, isFirebaseConfigured } from '../firebase';
import { DiscussionComment } from '../types';

const MAX_COMMENT_LENGTH = 1000;
const LOCAL_STORAGE_PREFIX = 'devgraveyard_discussions_';

type DiscussionListener = (comments: DiscussionComment[]) => void;
const localListeners = new Map<string, Set<DiscussionListener>>();

function getLocalStorageKey(graveId: string): string {
  return `${LOCAL_STORAGE_PREFIX}${graveId}`;
}

function readLocalComments(graveId: string): DiscussionComment[] {
  try {
    const raw = localStorage.getItem(getLocalStorageKey(graveId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalComments(graveId: string, comments: DiscussionComment[]): void {
  try {
    localStorage.setItem(getLocalStorageKey(graveId), JSON.stringify(comments));
  } catch (err) {
    console.error('Failed to persist discussions to localStorage:', err);
  }
  const listeners = localListeners.get(graveId);
  if (listeners) {
    listeners.forEach((cb) => cb(comments));
  }
}

/**
 * Subscribe to real-time community discussions for a specific grave.
 * Falls back to localStorage when Firebase is not configured.
 */
export function subscribeToDiscussions(
  graveId: string,
  onUpdate: (comments: DiscussionComment[]) => void,
  onError?: (error: Error) => void
): () => void {
  if (!graveId) {
    onUpdate([]);
    return () => {};
  }

  if (!isFirebaseConfigured) {
    onUpdate(readLocalComments(graveId));
    let listeners = localListeners.get(graveId);
    if (!listeners) {
      listeners = new Set();
      localListeners.set(graveId, listeners);
    }
    listeners.add(onUpdate);

    const handleStorage = (e: StorageEvent) => {
      if (e.key === getLocalStorageKey(graveId)) {
        onUpdate(readLocalComments(graveId));
      }
    };
    window.addEventListener('storage', handleStorage);

    return () => {
      listeners?.delete(onUpdate);
      if (listeners && listeners.size === 0) {
        localListeners.delete(graveId);
      }
      window.removeEventListener('storage', handleStorage);
    };
  }

  const discussionsRef = collection(db, 'graves', graveId, 'discussions');
  const q = query(discussionsRef, orderBy('createdAt', 'desc'));

  const unsubscribe = onSnapshot(
    q,
    (snapshot) => {
      const items: DiscussionComment[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        return {
          id: docSnap.id,
          graveId,
          parentId: data.parentId ?? null,
          authorId: data.authorId || '',
          authorUsername: data.authorUsername || 'Anonymous',
          authorAvatar: data.authorAvatar || '',
          text: data.text || '',
          createdAt: data.createdAt || new Date().toISOString(),
          helpfulBy: Array.isArray(data.helpfulBy) ? data.helpfulBy : [],
        };
      });
      onUpdate(items);
    },
    (err) => {
      console.error('Error subscribing to discussions:', err);
      onError?.(err);
    }
  );

  return unsubscribe;
}

/**
 * Post a new comment or 1-level reply to a grave's community discussions.
 */
export async function addDiscussionComment(params: {
  graveId: string;
  authorId: string;
  authorUsername: string;
  authorAvatar?: string;
  text: string;
  parentId?: string | null;
}): Promise<DiscussionComment> {
  const trimmedText = params.text.trim();
  if (!trimmedText) {
    throw new Error('Comment cannot be empty.');
  }
  if (trimmedText.length > MAX_COMMENT_LENGTH) {
    throw new Error(`Comment cannot exceed ${MAX_COMMENT_LENGTH} characters.`);
  }

  const now = new Date().toISOString();
  const payload = {
    graveId: params.graveId,
    parentId: params.parentId || null,
    authorId: params.authorId,
    authorUsername: params.authorUsername || 'Anonymous',
    authorAvatar: params.authorAvatar || '',
    text: trimmedText,
    createdAt: now,
    helpfulBy: [] as string[],
  };

  if (!isFirebaseConfigured) {
    const newComment: DiscussionComment = {
      id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
      ...payload,
    };
    const existing = readLocalComments(params.graveId);
    writeLocalComments(params.graveId, [newComment, ...existing]);
    return newComment;
  }

  const discussionsRef = collection(db, 'graves', params.graveId, 'discussions');
  const docRef = await addDoc(discussionsRef, payload);
  return {
    id: docRef.id,
    ...payload,
  };
}

/**
 * Delete a discussion comment (only permitted for the comment author).
 */
export async function deleteDiscussionComment(
  graveId: string,
  commentId: string
): Promise<void> {
  if (!isFirebaseConfigured) {
    const existing = readLocalComments(graveId);
    // Remove the comment and any direct replies to it
    const updated = existing.filter(
      (c) => c.id !== commentId && c.parentId !== commentId
    );
    writeLocalComments(graveId, updated);
    return;
  }

  const commentRef = doc(db, 'graves', graveId, 'discussions', commentId);
  await deleteDoc(commentRef);
}

/**
 * Toggle whether the current user found a comment helpful.
 */
export async function toggleHelpfulComment(
  graveId: string,
  commentId: string,
  userId: string,
  currentlyHelpful: boolean
): Promise<void> {
  if (!isFirebaseConfigured) {
    const existing = readLocalComments(graveId);
    const updated = existing.map((c) => {
      if (c.id !== commentId) return c;
      const currentList = c.helpfulBy || [];
      const nextList = currentlyHelpful
        ? currentList.filter((uid) => uid !== userId)
        : Array.from(new Set([...currentList, userId]));
      return { ...c, helpfulBy: nextList };
    });
    writeLocalComments(graveId, updated);
    return;
  }

  const commentRef = doc(db, 'graves', graveId, 'discussions', commentId);
  await updateDoc(commentRef, {
    helpfulBy: currentlyHelpful ? arrayRemove(userId) : arrayUnion(userId),
  });
}
