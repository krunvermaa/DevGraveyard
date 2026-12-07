import { Grave } from '../types';

export const GITHUB_REPO_REGEX = /^https?:\/\/(www\.)?github\.com\/[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+\/?$/;

/**
 * Validates whether a given string is a valid GitHub repository URL.
 * Matches formats like:
 * - https://github.com/username/repository
 * - https://www.github.com/username/repository/
 * - http://github.com/username/repository
 */
export const isValidGithubRepoUrl = (url?: string | null): boolean => {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  return GITHUB_REPO_REGEX.test(trimmed);
};

export interface GraveScoreBreakdown {
  baseInscription: number;    // Fixed 50 pts for documenting a project in the cemetery
  completenessBonus: number;  // 0 - 100 pts for filling out autopsy & epitaph fields
  openSourceArchive: number;  // +75 pts for valid verified GitHub repo
  techComplexity: number;     // +10 pts per unique technology, up to +50
  lifespanEndurance: number;  // 0 - 120 pts based on project lifespan
  causeWeight: number;        // 0 - 30 pts based on cause of death category
  mourningTributes: number;   // Capped community signals: RIPs (15 pts, max 300) + Eulogies (35 pts, max 350)
  totalScore: number;
}

export type GraveTierName =
  | 'Humble Headstone'
  | 'Venerable Crypt'
  | 'Monument of the Slain'
  | 'Mythic Mausoleum';

export interface GraveTier {
  name: GraveTierName;
  minScore: number;
  maxScore: number | null;
  badgeColor: string;
  borderColor: string;
  textColor: string;
  bgColor: string;
  glowColor: string;
  icon: string;
  description: string;
}

const TIER_DEFINITIONS: Record<GraveTierName, GraveTier> = {
  'Humble Headstone': {
    name: 'Humble Headstone',
    minScore: 0,
    maxScore: 99,
    badgeColor: 'border-zinc-700 bg-zinc-900/80 text-zinc-400',
    borderColor: 'border-zinc-700',
    textColor: 'text-zinc-400',
    bgColor: 'bg-zinc-900/80',
    glowColor: 'rgba(113, 113, 122, 0.2)',
    icon: '🪦',
    description: 'A modest stone marking a creative spark, resting peacefully in quiet repose.'
  },
  'Venerable Crypt': {
    name: 'Venerable Crypt',
    minScore: 100,
    maxScore: 299,
    badgeColor: 'border-emerald-800/80 bg-emerald-950/60 text-emerald-400',
    borderColor: 'border-emerald-700',
    textColor: 'text-emerald-400',
    bgColor: 'bg-emerald-950/60',
    glowColor: 'rgba(16, 185, 129, 0.25)',
    icon: '🏛️',
    description: 'An honorable cemetery plot carrying genuine lessons and community tributes.'
  },
  'Monument of the Slain': {
    name: 'Monument of the Slain',
    minScore: 300,
    maxScore: 699,
    badgeColor: 'border-[#c53030]/70 bg-[#c53030]/15 text-[#f87171]',
    borderColor: 'border-[#c53030]',
    textColor: 'text-[#f87171]',
    bgColor: 'bg-[#c53030]/15',
    glowColor: 'rgba(197, 48, 48, 0.45)',
    icon: '⚔️',
    description: 'A towering stone monolith etched with hard-fought scars, mourned by fellow devs.'
  },
  'Mythic Mausoleum': {
    name: 'Mythic Mausoleum',
    minScore: 700,
    maxScore: null,
    badgeColor: 'border-amber-500/80 bg-amber-950/60 text-amber-300 shadow-[0_0_20px_rgba(245,158,11,0.25)]',
    borderColor: 'border-amber-500',
    textColor: 'text-amber-300',
    bgColor: 'bg-amber-950/60',
    glowColor: 'rgba(245, 158, 11, 0.5)',
    icon: '👑',
    description: 'An immortal resting temple of legendary code and eternal retrospection.'
  }
};

/**
 * GraveScore System (v2)
 * ----------------------
 * Scores are intentionally NOT based on the word count or character length of `lesson_learned`
 * so concise, honest post-mortems are valued equally to long ones.
 *
 * Score composition:
 * 1. Base Inscription (fixed 50 pts): awarded for laying a project to rest.
 * 2. Completeness Bonus (0 - 100 pts): binary quality signals for filling out key autopsy fields:
 *    - Epitaph / lesson_learned provided (>= 10 chars): +30 pts
 *    - Lifespan duration specified: +25 pts
 *    - Tech stack specified (at least 1 technology): +25 pts
 *    - Cause of death specified: +20 pts
 * 3. Open Source Archive (0 or 75 pts): +75 pts for a valid, verified GitHub repository link.
 * 4. Tech Stack Breadth (0 - 50 pts): +10 pts per unique technology listed, capped at 50 pts.
 * 5. Lifespan Endurance (0 - 120 pts): scaled by how long the project was actively worked on.
 * 6. Cause of Death Weight (0 - 30 pts): reflects post-mortem diagnosis category.
 * 7. Community Tributes (0 - 650 pts):
 *    - Respects (RIPs): +15 pts each, capped at 300 pts (20 RIPs)
 *    - Eulogies: +35 pts each, capped at 350 pts (10 Eulogies)
 */

const BASE_INSCRIPTION_POINTS = 50;
const MAX_RESPECTS_POINTS = 300;
const MAX_EULOGIES_POINTS = 350;

/**
 * Calculates Completeness Bonus (0 - 100 pts) from presence of core autopsy fields.
 * Does NOT scale with word count or character length of `lesson_learned`.
 */
export const calculateCompletenessBonus = (grave: Partial<Grave>): number => {
  let bonus = 0;

  if (typeof grave.lesson_learned === 'string' && grave.lesson_learned.trim().length >= 10) {
    bonus += 30;
  }
  if (typeof grave.lived_for === 'string' && grave.lived_for.trim().length > 0) {
    bonus += 25;
  }
  if (typeof grave.tech_stack === 'string' && grave.tech_stack.trim().length > 0) {
    bonus += 25;
  }
  if (typeof grave.cause_of_death === 'string' && grave.cause_of_death.trim().length > 0) {
    bonus += 20;
  }

  return bonus;
};

/**
 * Calculates Cause of Death Weight (0 - 30 pts).
 * Structural/product causes carry 30 pts, execution/resource causes carry 20 pts,
 * and other/custom causes carry 15 pts.
 */
export const calculateCauseWeight = (causeOfDeath?: string): number => {
  if (!causeOfDeath || typeof causeOfDeath !== 'string') return 0;
  const normalized = causeOfDeath.trim().toLowerCase();
  if (!normalized) return 0;

  if (
    normalized === 'market fit missing' ||
    normalized === 'technical roadblocks' ||
    normalized === 'co-founder conflict'
  ) {
    return 30;
  }

  if (
    normalized === 'scope creep' ||
    normalized === 'lack of time' ||
    normalized === 'burnout'
  ) {
    return 20;
  }

  return 15;
};

/**
 * Calculates Mourning Tributes with balanced caps:
 * - 15 pts per Respect (RIP), capped at 300 pts
 * - 35 pts per Eulogy, capped at 350 pts
 */
export const calculateMourningTributes = (grave: Partial<Grave>): { respectsScore: number; eulogiesScore: number; total: number } => {
  let respectsCount = 0;
  if (typeof grave.respects === 'number' && !isNaN(grave.respects)) {
    respectsCount = Math.max(0, grave.respects);
  } else if (Array.isArray(grave.rips)) {
    respectsCount = grave.rips.length;
  }

  let eulogiesCount = 0;
  if (Array.isArray(grave.eulogies)) {
    eulogiesCount = grave.eulogies.length;
  } else if (grave.eulogies && typeof grave.eulogies === 'object') {
    eulogiesCount = Object.keys(grave.eulogies).length;
  }

  const respectsScore = Math.min(MAX_RESPECTS_POINTS, respectsCount * 15);
  const eulogiesScore = Math.min(MAX_EULOGIES_POINTS, eulogiesCount * 35);
  const total = respectsScore + eulogiesScore;

  return { respectsScore, eulogiesScore, total };
};

/**
 * Calculates Lifespan Endurance (0 - 120 pts)
 * Evaluates the duration the project was actively pursued.
 */
export const calculateLifespanEndurance = (livedFor?: string): number => {
  if (!livedFor || typeof livedFor !== 'string') return 0;
  const text = livedFor.trim().toLowerCase();
  if (!text) return 0;

  // Check for common time units
  const yearMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:year|yr)s?/);
  const monthMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:month|mo)s?/);
  const weekMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:week|wk)s?/);
  const dayMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:day)s?/);
  const hourMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:hour|hr)s?/);

  let estimatedDays: number | null = null;

  if (yearMatch) {
    estimatedDays = parseFloat(yearMatch[1]) * 365;
  } else if (text.includes('decade')) {
    estimatedDays = 3650;
  } else if (text.includes('a year') || text.includes('one year')) {
    estimatedDays = 365;
  } else if (monthMatch) {
    estimatedDays = parseFloat(monthMatch[1]) * 30;
  } else if (text.includes('half a year') || text.includes('half year')) {
    estimatedDays = 180;
  } else if (text.includes('a month') || text.includes('one month')) {
    estimatedDays = 30;
  } else if (weekMatch) {
    estimatedDays = parseFloat(weekMatch[1]) * 7;
  } else if (text.includes('a week') || text.includes('one week')) {
    estimatedDays = 7;
  } else if (text.includes('weekend')) {
    const weekendCountMatch = text.match(/(\d+)\s*weekend/);
    estimatedDays = (weekendCountMatch ? parseInt(weekendCountMatch[1], 10) : 1) * 2.5;
  } else if (text.includes('hackathon')) {
    estimatedDays = 2;
  } else if (text.includes('sprint')) {
    estimatedDays = 14;
  } else if (dayMatch) {
    estimatedDays = parseFloat(dayMatch[1]);
  } else if (hourMatch) {
    estimatedDays = parseFloat(hourMatch[1]) / 24;
  }

  if (estimatedDays === null) {
    // Fallback if textual description cannot be numerically parsed
    return text.length > 2 ? 20 : 10;
  }

  // Map estimated days to 10 - 120 points
  if (estimatedDays <= 2) {
    return 10;
  } else if (estimatedDays <= 7) {
    return 20;
  } else if (estimatedDays <= 14) {
    return 35;
  } else if (estimatedDays <= 30) {
    return 50;
  } else if (estimatedDays <= 60) {
    return 65;
  } else if (estimatedDays <= 90) {
    return 75;
  } else if (estimatedDays <= 180) {
    return 90;
  } else if (estimatedDays <= 365) {
    return 105;
  } else if (estimatedDays <= 730) {
    return 115;
  } else {
    return 120;
  }
};

/**
 * Calculates Open Source Archive bonus:
 * +75 pts for a valid verified GitHub repo URL, 0 otherwise.
 */
export const calculateOpenSourceArchive = (githubLink?: string): number => {
  return isValidGithubRepoUrl(githubLink) ? 75 : 0;
};

/**
 * Calculates Tech Complexity (+10 pts per unique technology, up to +50 pts)
 */
export const calculateTechComplexity = (techStack?: string): number => {
  if (!techStack || typeof techStack !== 'string') return 0;
  const trimmed = techStack.trim();
  if (!trimmed) return 0;

  // Split by comma, semicolon, slash, bullet, or newline
  const tokens = trimmed
    .split(/[,;/|•\n+]/)
    .map(t => t.trim().toLowerCase())
    .filter(t => t.length > 0);

  const unique = new Set(tokens);
  return Math.min(50, unique.size * 10);
};

/**
 * Returns a comprehensive, transparent breakdown of the GraveScore for any grave.
 */
export const calculateGraveScoreBreakdown = (grave: Partial<Grave>): GraveScoreBreakdown => {
  const baseInscription = BASE_INSCRIPTION_POINTS;
  const completenessBonus = calculateCompletenessBonus(grave);
  const openSourceArchive = calculateOpenSourceArchive(grave.github_link);
  const techComplexity = calculateTechComplexity(grave.tech_stack);
  const lifespanEndurance = calculateLifespanEndurance(grave.lived_for);
  const causeWeight = calculateCauseWeight(grave.cause_of_death);
  const tributes = calculateMourningTributes(grave);

  const totalScore =
    baseInscription +
    completenessBonus +
    openSourceArchive +
    techComplexity +
    lifespanEndurance +
    causeWeight +
    tributes.total;

  return {
    baseInscription,
    completenessBonus,
    openSourceArchive,
    techComplexity,
    lifespanEndurance,
    causeWeight,
    mourningTributes: tributes.total,
    totalScore
  };
};

/**
 * Main score calculator function.
 * Returns integer total score >= 0.
 */
export const calculateGraveScore = (grave: Partial<Grave>): number => {
  return calculateGraveScoreBreakdown(grave).totalScore;
};

/**
 * Returns the Grave Tier assigned to a given score:
 * - 0 - 99: "Humble Headstone"
 * - 100 - 299: "Venerable Crypt"
 * - 300 - 699: "Monument of the Slain"
 * - 700+: "Mythic Mausoleum"
 */
export const getGraveTier = (score: number): GraveTier => {
  if (score >= 700) {
    return TIER_DEFINITIONS['Mythic Mausoleum'];
  }
  if (score >= 300) {
    return TIER_DEFINITIONS['Monument of the Slain'];
  }
  if (score >= 100) {
    return TIER_DEFINITIONS['Venerable Crypt'];
  }
  return TIER_DEFINITIONS['Humble Headstone'];
};

/**
 * Calculates the total cumulative GraveScore for a user across all their laid to rest projects.
 */
export const calculateUserTotalScore = (graves: Partial<Grave>[]): number => {
  if (!Array.isArray(graves) || graves.length === 0) return 0;
  return graves.reduce((sum, grave) => sum + calculateGraveScore(grave), 0);
};
