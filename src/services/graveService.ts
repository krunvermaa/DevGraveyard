import { Grave, GraveFormData, Eulogy } from '../types';
import { auth, db } from '../firebase';
import { collection, getDoc, getDocs, addDoc, query, orderBy, where, doc, updateDoc, increment, arrayUnion, deleteDoc, arrayRemove } from 'firebase/firestore';
import { isValidGithubRepoUrl } from './graveScoreService';
import { sanitizeText, sanitizeSafeUrl, checkClientRateLimit } from '../utils/security';

const GRAVES_COLLECTION = 'graves';

/**
 * Normalizes a Firestore grave document and strips author display metadata
 * whenever the grave is marked anonymous.
 */
const normalizeGrave = (id: string, data: Record<string, unknown>): Grave => {
  const grave = { id, ...data } as Grave;
  if (grave.is_anonymous === true) {
    delete grave.user_name;
    delete grave.user_avatar;
  }
  return grave;
};

export const getGrave = async (graveId: string): Promise<Grave | null> => {
  try {
    const docRef = doc(db, GRAVES_COLLECTION, graveId);
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
      return normalizeGrave(docSnap.id, docSnap.data());
    }
    return null;
  } catch (error) {
    console.error("Error fetching grave:", error);
    return null;
  }
};

export const getGraves = async (): Promise<Grave[]> => {
  try {
    const q = query(collection(db, GRAVES_COLLECTION), orderBy('created_at', 'desc'));
    const snapshot = await getDocs(q);
    return snapshot.docs.map(docSnap => normalizeGrave(docSnap.id, docSnap.data()));
  } catch (error) {
    console.error("Error fetching graves:", error);
    return [];
  }
};

export const getUserGraves = async (userId: string): Promise<Grave[]> => {
  try {
    const q = query(
      collection(db, GRAVES_COLLECTION),
      where('user_id', '==', userId)
    );
    const snapshot = await getDocs(q);
    // Sort in memory since we might need a composite index for where + orderBy
    const graves = snapshot.docs.map(docSnap => normalizeGrave(docSnap.id, docSnap.data()));
    return graves.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  } catch (error) {
    console.error("Error fetching user graves:", error);
    return [];
  }
};

export const submitGrave = async (data: GraveFormData, _userId?: string, userName?: string, userAvatar?: string): Promise<Grave> => {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error("You must be signed in to bury a project in the cemetery.");
  }

  const rateLimit = checkClientRateLimit(`submit_grave:${currentUser.uid}`, 5, 60_000);
  if (!rateLimit.allowed) {
    const waitSec = Math.ceil(rateLimit.retryAfterMs / 1000);
    throw new Error(`Too many burials in a short time. Please wait ${waitSec}s before burying another project.`);
  }

  const projectName = sanitizeText(data.project_name, 100);
  const causeOfDeath = sanitizeText(data.cause_of_death, 100);
  const lessonLearned = sanitizeText(data.lesson_learned, 5000);
  const livedFor = sanitizeText(data.lived_for || '', 100);
  const techStack = sanitizeText(data.tech_stack || '', 300);

  if (!projectName) {
    throw new Error("Project name is required for the tombstone inscription.");
  }
  if (!causeOfDeath) {
    throw new Error("Cause of death is required.");
  }
  if (!lessonLearned) {
    throw new Error("Lesson learned is required.");
  }

  const rawGithubLink = (data.github_link || '').trim();
  let safeGithubLink = '';
  if (rawGithubLink) {
    const validatedUrl = sanitizeSafeUrl(rawGithubLink);
    if (!validatedUrl || !isValidGithubRepoUrl(validatedUrl)) {
      throw new Error("Only valid GitHub repository links (e.g. https://github.com/username/repository) are permitted in the cemetery.");
    }
    safeGithubLink = validatedUrl;
  }

  const isAnonymous = Boolean(data.is_anonymous);
  const cleanUserName = !isAnonymous && userName ? sanitizeText(userName, 50) : '';
  const cleanUserAvatar =
    !isAnonymous && userAvatar
      ? (userAvatar.startsWith('/avatars/') ? userAvatar : sanitizeSafeUrl(userAvatar))
      : null;

  const newGraveData = {
    project_name: projectName,
    cause_of_death: causeOfDeath,
    lived_for: livedFor,
    lesson_learned: lessonLearned,
    tech_stack: techStack,
    is_anonymous: isAnonymous,
    github_link: safeGithubLink,
    created_at: new Date().toISOString(),
    // Always store user_id for owner actions and GraveScore crediting;
    // omit public author metadata when buried anonymously.
    user_id: currentUser.uid,
    ...(cleanUserName ? { user_name: cleanUserName } : {}),
    ...(cleanUserAvatar ? { user_avatar: cleanUserAvatar } : {}),
  };

  const docRef = await addDoc(collection(db, GRAVES_COLLECTION), newGraveData);

  return normalizeGrave(docRef.id, newGraveData);
};

export const pressF = async (graveId: string, userName?: string): Promise<void> => {
  const actorKey = auth.currentUser?.uid || 'anon';
  const rateLimit = checkClientRateLimit(`toggle_rip:${actorKey}:${graveId}`, 15, 30_000);
  if (!rateLimit.allowed) {
    throw new Error("Please slow down before toggling respects again.");
  }

  const cleanUserName = userName ? sanitizeText(userName, 50) : '';
  const graveRef = doc(db, GRAVES_COLLECTION, graveId);
  await updateDoc(graveRef, {
    respects: increment(1),
    ...(cleanUserName ? { rips: arrayUnion(cleanUserName) } : {})
  });
};

export const unpressF = async (graveId: string, userName: string): Promise<void> => {
  const actorKey = auth.currentUser?.uid || 'anon';
  const rateLimit = checkClientRateLimit(`toggle_rip:${actorKey}:${graveId}`, 15, 30_000);
  if (!rateLimit.allowed) {
    throw new Error("Please slow down before toggling respects again.");
  }

  const cleanUserName = sanitizeText(userName, 50);
  const graveRef = doc(db, GRAVES_COLLECTION, graveId);
  await updateDoc(graveRef, {
    respects: increment(-1),
    ...(cleanUserName ? { rips: arrayRemove(cleanUserName) } : {})
  });
};

export const dropEulogy = async (graveId: string, text: string, userName: string, userId?: string): Promise<Eulogy> => {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error("You must be signed in to leave a eulogy.");
  }

  const rateLimit = checkClientRateLimit(`drop_eulogy:${currentUser.uid}`, 10, 60_000);
  if (!rateLimit.allowed) {
    const waitSec = Math.ceil(rateLimit.retryAfterMs / 1000);
    throw new Error(`You are leaving eulogies too quickly. Please wait ${waitSec}s.`);
  }

  const cleanText = sanitizeText(text, 1000);
  if (!cleanText) {
    throw new Error("Eulogy text cannot be empty.");
  }

  const cleanUserName = sanitizeText(userName, 50) || 'Mourner';
  const graveRef = doc(db, GRAVES_COLLECTION, graveId);
  const newEulogy: Eulogy = {
    id: crypto.randomUUID(),
    text: cleanText,
    user_name: cleanUserName,
    user_id: userId || currentUser.uid,
    created_at: new Date().toISOString()
  };

  await updateDoc(graveRef, {
    eulogies: arrayUnion(newEulogy)
  });

  return newEulogy;
};

export const deleteEulogy = async (graveId: string, eulogy: Eulogy): Promise<void> => {
  const graveRef = doc(db, GRAVES_COLLECTION, graveId);
  const graveSnap = await getDoc(graveRef);
  if (graveSnap.exists()) {
    const data = graveSnap.data();
    const currentEulogies = data.eulogies || [];
    const updatedEulogies = currentEulogies.filter((e: any) => {
      if (e.id && eulogy.id) return e.id !== eulogy.id;
      return e.created_at !== eulogy.created_at || e.text !== eulogy.text;
    });
    await updateDoc(graveRef, {
      eulogies: updatedEulogies
    });
  }
};

export const deleteGrave = async (graveId: string): Promise<void> => {
  const graveRef = doc(db, GRAVES_COLLECTION, graveId);
  await deleteDoc(graveRef);
};

export const updateResurrectionStatus = async (
  graveId: string,
  isResurrected: boolean,
  resurrectionNote?: string
): Promise<void> => {
  const graveRef = doc(db, GRAVES_COLLECTION, graveId);
  await updateDoc(graveRef, {
    is_resurrected: isResurrected,
    resurrection_note: sanitizeText(resurrectionNote || '', 1000)
  });
};
