import {
  collection,
  addDoc,
  deleteDoc,
  updateDoc,
  doc,
  onSnapshot,
  arrayUnion,
  arrayRemove,
} from 'firebase/firestore';
import { auth, db, isFirebaseConfigured } from '../config/firebase';
import { DiscussionComment } from '../types';
import { checkClientRateLimit, sanitizeSafeUrl, sanitizeText } from '../utils/security';

const MAX_COMMENT_LENGTH = 1000;
const MAX_USERNAME_LENGTH = 50;
const MAX_PARENT_ID_LENGTH = 128;
const LOCAL_STORAGE_PREFIX = 'devgraveyard_discussions_';

type DiscussionListener = (comments: DiscussionComment[]) => void;
const localListeners = new Map<string, Set<DiscussionListener>>();

function getLocalStorageKey(graveId: string): string {
  return `${LOCAL_STORAGE_PREFIX}${graveId}`;
}

function normalizeTimestamp(value: unknown): string {
  if (typeof value === 'string' && value.trim()) {
    return value;
  }
  if (typeof value === 'number' && !Number.isNaN(value)) {
    return new Date(value).toISOString();
  }
  if (
    value &&
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as { toDate: () => Date }).toDate === 'function'
  ) {
    try {
      return (value as { toDate: () => Date }).toDate().toISOString();
    } catch {
      return new Date().toISOString();
    }
  }
  return new Date().toISOString();
}

function sortCommentsNewestFirst(items: DiscussionComment[]): DiscussionComment[] {
  return [...items].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

function readLocalComments(graveId: string): DiscussionComment[] {
  try {
    const raw = localStorage.getItem(getLocalStorageKey(graveId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return sortCommentsNewestFirst(parsed);
  } catch {
    return [];
  }
}

function writeLocalComments(graveId: string, comments: DiscussionComment[]): void {
  const sorted = sortCommentsNewestFirst(comments);
  try {
    localStorage.setItem(getLocalStorageKey(graveId), JSON.stringify(sorted));
  } catch (err) {
    console.error('Failed to persist discussions to localStorage:', err);
  }
  const listeners = localListeners.get(graveId);
  if (listeners) {
    listeners.forEach((cb) => cb(sorted));
  }
}

function requireAuthenticatedUid(expectedUid?: string): string {
  if (!isFirebaseConfigured) {
    if (!expectedUid) {
      throw new Error('You must be signed in to perform this action.');
    }
    return expectedUid;
  }

  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('You must be signed in to perform this action.');
  }
  if (expectedUid && currentUser.uid !== expectedUid) {
    throw new Error('Authentication mismatch. Please sign in again.');
  }
  return currentUser.uid;
}

/**
 * Subscribe to real-time community discussions for a specific grave.
 * Sorts client-side to avoid composite index dependencies or missing-field exclusions.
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

  const unsubscribe = onSnapshot(
    discussionsRef,
    (snapshot) => {
      const items: DiscussionComment[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        const rawUsername =
          typeof data.authorUsername === 'string'
            ? sanitizeText(data.authorUsername, MAX_USERNAME_LENGTH)
            : '';
        const safeAvatar =
          typeof data.authorAvatar === 'string'
            ? sanitizeSafeUrl(data.authorAvatar) ?? ''
            : '';
        const safeText =
          typeof data.text === 'string'
            ? sanitizeText(data.text, MAX_COMMENT_LENGTH)
            : '';
        return {
          id: docSnap.id,
          graveId,
          parentId: typeof data.parentId === 'string' && data.parentId ? data.parentId : null,
          authorId: typeof data.authorId === 'string' ? data.authorId : '',
          authorUsername: rawUsername || 'Anonymous',
          authorAvatar: safeAvatar,
          text: safeText,
          createdAt: normalizeTimestamp(data.createdAt),
          helpfulBy: Array.isArray(data.helpfulBy) ? data.helpfulBy : [],
        };
      });
      onUpdate(sortCommentsNewestFirst(items));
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
 * Masks identity when the grave is marked anonymous and the grave author participates.
 */
export async function addDiscussionComment(params: {
  graveId: string;
  authorId: string;
  authorUsername: string;
  authorAvatar?: string;
  text: string;
  parentId?: string | null;
  isGraveAnonymous?: boolean;
  graveAuthorId?: string;
}): Promise<DiscussionComment> {
  if (!params.graveId) {
    throw new Error('Grave ID is required.');
  }

  const verifiedUid = requireAuthenticatedUid(params.authorId);

  const rateLimit = checkClientRateLimit(`discussion_comment:${verifiedUid}`, 5, 60_000);
  if (!rateLimit.allowed) {
    throw new Error('You are posting comments too quickly. Please wait a moment before trying again.');
  }

  const trimmedText = params.text.trim();
  if (!trimmedText) {
    throw new Error('Comment cannot be empty.');
  }
  if (trimmedText.length > MAX_COMMENT_LENGTH) {
    throw new Error(`Comment cannot exceed ${MAX_COMMENT_LENGTH} characters.`);
  }
  const cleanText = sanitizeText(trimmedText, MAX_COMMENT_LENGTH);
  if (!cleanText) {
    throw new Error('Comment cannot be empty.');
  }

  const cleanParentId =
    typeof params.parentId === 'string' && params.parentId.trim()
      ? sanitizeText(params.parentId, MAX_PARENT_ID_LENGTH) || null
      : null;

  if (cleanParentId && cleanParentId.length > MAX_PARENT_ID_LENGTH) {
    throw new Error('Invalid parent comment reference.');
  }

  const isAnonymousGraveAuthor = Boolean(
    params.isGraveAnonymous && params.graveAuthorId && params.graveAuthorId === verifiedUid
  );

  const safeUsername = isAnonymousGraveAuthor
    ? 'Anonymous Author'
    : sanitizeText(params.authorUsername || 'Anonymous', MAX_USERNAME_LENGTH) || 'Anonymous';

  const safeAvatar = isAnonymousGraveAuthor
    ? ''
    : params.authorAvatar
      ? sanitizeSafeUrl(params.authorAvatar) ?? ''
      : '';

  const now = new Date().toISOString();
  const payload = {
    graveId: params.graveId,
    parentId: cleanParentId,
    authorId: verifiedUid,
    authorUsername: safeUsername,
    authorAvatar: safeAvatar,
    text: cleanText,
    createdAt: now,
    helpfulBy: [] as string[],
  };

  if (!isFirebaseConfigured) {
    const newComment: DiscussionComment = {
      id:
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random()}`,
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
  if (!graveId || !commentId) {
    throw new Error('Missing grave or comment identifier.');
  }

  const verifiedUid = requireAuthenticatedUid();
  const rateLimit = checkClientRateLimit(`discussion_delete:${verifiedUid}`, 10, 60_000);
  if (!rateLimit.allowed) {
    throw new Error('Too many delete requests. Please wait a moment.');
  }

  if (!isFirebaseConfigured) {
    const existing = readLocalComments(graveId);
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
  if (!graveId || !commentId) {
    throw new Error('Missing grave or comment identifier.');
  }

  const verifiedUid = requireAuthenticatedUid(userId);
  const rateLimit = checkClientRateLimit(`discussion_helpful:${verifiedUid}`, 15, 30_000);
  if (!rateLimit.allowed) {
    throw new Error('Too many reactions in a short time. Please slow down.');
  }

  if (!isFirebaseConfigured) {
    const existing = readLocalComments(graveId);
    const updated = existing.map((c) => {
      if (c.id !== commentId) return c;
      const currentList = c.helpfulBy || [];
      const nextList = currentlyHelpful
        ? currentList.filter((uid) => uid !== verifiedUid)
        : Array.from(new Set([...currentList, verifiedUid]));
      return { ...c, helpfulBy: nextList };
    });
    writeLocalComments(graveId, updated);
    return;
  }

  const commentRef = doc(db, 'graves', graveId, 'discussions', commentId);
  await updateDoc(commentRef, {
    helpfulBy: currentlyHelpful ? arrayRemove(verifiedUid) : arrayUnion(verifiedUid),
  });
}
