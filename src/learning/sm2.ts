/**
 * SM-2 Spaced Repetition Algorithm Module for Oukeyji Board.
 * 
 * Adapted SuperMemo2 algorithm for implicit quality signals from keyboard shortcut usage.
 */

/**
 * Represents a spaced repetition record for a shortcut.
 * Includes SM-2 fields and usage tracking.
*/
export interface SpacedRepetitionRecord {
  id: string;
  
  // SM-2 core fields
  easinessFactor: number;  // 1.3 - 2.5+, how "easy" this item is for user
  interval: number;        // Days until next review
  repetitions: number;     // Consecutive successful recalls
  nextReviewDue: number;   // Timestamp (ms)
  
  // Tracking
  lastUsed: number;        // Timestamp of last use
  totalUses: number;       // Lifetime usage count
  
  // History for analytics (capped at 20)
  reviews: Array<{
    timestamp: number;
    quality: number;       // 0-5 rating
    interval: number;      // Interval at time of review
  }>;
}

/**
 * Quality ratings for SM-2.
 * 
 * uses explicit 0-5 ratings from user.
 * We infer quality from usage patterns:
 * - How was the command executed?
 * - Was the hint visible?
 * - How long since last use?
 */
export const Quality = {
  /** Complete failure, manual demote, or reset to zero - (＃°Д°) why are you like this? */
  COMPLETE_BLACKOUT: 0,
  
  /** Used palette after long time, struggled - por que tu haces esto? */
  INCORRECT: 1,
  
  /** Used palette, took time to find it - c'mon, you had it before! */
  HARD_RECALL: 2,
  
  /** Used palette quickly or clicked hint - honestly this is likely having one hand busy or something */
  CORRECT_DIFFICULT: 3,
  
  /** Used keybinding but hint was showing - slow on the draw */
  CORRECT_HESITATION: 4,
  
  /** Used keybinding without hint - never didn't have it, baby ヾ(⌐■_■)ノ♪ */
  PERFECT: 5,
} as const;

export type QualityRating = typeof Quality[keyof typeof Quality];

/**
 * Creates a new record with default SM-2 values.
 * 
 * @param id - Shortcut identifier
 * @returns New spaced repetition record
 */
export function createRecord(id: string): SpacedRepetitionRecord {
  return {
    id,
    easinessFactor: 2.5,  // Default EF
    interval: 0,
    repetitions: 0,
    nextReviewDue: 0,
    lastUsed: 0,
    totalUses: 0,
    reviews: []
  };
}

/**
 * SM-2 algorithm implementation, adapted for implicit quality signals.
 * 
 * Given a record and quality rating, computes the next interval and updates EF.
 * 
 * @param record - Current spaced repetition state
 * @param quality - Rating 0-5 (0-2 = failure, 3-5 = success)
 * @returns Updated record (new object, does not mutate input)
 * 
 */
export function sm2(record: SpacedRepetitionRecord, quality: QualityRating): SpacedRepetitionRecord {
  const updated: SpacedRepetitionRecord = {
    ...record,
    reviews: [...record.reviews]
  };

  if (quality < 3) {
    // `One marklar at-a marklar` - CityWok Fortune Cookie Wisdom.
    // Unfortunately, you have 0 marklars.
    // Reset progress on failure
    updated.repetitions = 0;
    updated.interval = 1;
  } else {
    // You did the thing, increase repetitions and compute interval
    if (updated.repetitions === 0) {
      updated.interval = 1;
    } else if (updated.repetitions === 1) {
      updated.interval = 2;
    } else if (updated.repetitions === 2) {
      updated.interval = 4;
    } else if (updated.repetitions === 3) {
      updated.interval = 7;
    } else {
      // After initial ramp, use EF-based growth
      updated.interval = Math.round(updated.interval * updated.easinessFactor);
    }
    updated.repetitions++;
  }

  /**
   * Update easiness factor (EF)
   * EF' = EF + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))
   * where q is the quality of the response (0-5)
   * Minimum EF is 1.3
  */
  const delta = 0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02);
  const newEF = updated.easinessFactor + delta;
  updated.easinessFactor = Math.max(1.3, newEF); // Minimum 1.3

  // Set next review date
  updated.nextReviewDue = Date.now() + (updated.interval * 24 * 60 * 60 * 1000);

  // Track history
  updated.reviews.push({
    timestamp: Date.now(),
    quality,
    interval: updated.interval
  });

  // Cap history at 20 entries
  if (updated.reviews.length > 20) {
    updated.reviews = updated.reviews.slice(-20);
  }

  return updated;
}

/**
 * Infers quality rating from usage context.
 * 
 * We don't ask "how well did you remember this?", because i am caveman - i dont remember this. *or* that. hence this app. lol.
 * Instead - we observe:
 * - keybinding vs palette use
 * - Was a hint showing?
 * - How long since last invocation of the shortcut?
 * 
 * @param source - How the command was executed
 * @param hintWasVisible - Was an Oukeyji hint showing for this shortcut?
 * @param timeSinceLastUse - Milliseconds since last use (0 if first use)
 * @returns Quality rating 0-5
 */
export function inferQuality(
  source: 'keybinding' | 'palette' | 'codelens' | 'hint',
  hintWasVisible: boolean,
  timeSinceLastUse: number
): QualityRating {
  const daysSinceUse = timeSinceLastUse / (24 * 60 * 60 * 1000);

  // Perfect: Used keybinding without any hint visible - nailed it.
  if (source === 'keybinding' && !hintWasVisible) {
    return Quality.PERFECT;
  }

  // Good: Used keybinding but hint was showing 
  // (remembered but hesitated: potentially slower recall, 
  // but maybe off homerow and missed the key, or there was a cat or something...
  // i code in many environments, either way, it's still better than palette)
  if (source === 'keybinding' && hintWasVisible) {
    return Quality.CORRECT_HESITATION;
  }

  // OK: Clicked the hint/codelens
  // (knew the shortcut exists, used helper to execute because blackout? partial recall? reasons?)
  // Treated as difficult correct recall for SM-2 purposes
  if (source === 'codelens' || source === 'hint') {
    return Quality.CORRECT_DIFFICULT;
  }

  // Struggled: Used command palette for something with a keybinding
  // Infer based on time since last use, longer = worse
  if (source === 'palette') {
    // If it's been like, a *while* - cut some slack
    if (daysSinceUse > 30) {
      return Quality.INCORRECT; // Expected to forget after a month (..day or 2 really, but lets be optimistic ¯\(°_o)/¯)
    }
    return Quality.HARD_RECALL; // Bruh, come on, you had this before!
  }

  // Default fallback
  // Should not reach here. 
  return Quality.CORRECT_DIFFICULT;
}

/**
 * Maps SM-2 interval to a display-friendly level.
 * 
 * @param record - Spaced repetition record
 * @returns Learning level
 */
export type LearningLevel = 'new' | 'learning' | 'familiar' | 'known' | 'mastered';

export function intervalToLevel(record: SpacedRepetitionRecord): LearningLevel {
  if (record.totalUses === 0) return 'new';
  if (record.interval >= 30) return 'mastered';
  if (record.interval >= 14) return 'known';
  if (record.interval >= 7) return 'familiar';
  if (record.interval >= 1) return 'learning';
  return 'new';
}

/**
 * Checks if a shortcut is due for review.
 * 
 * @param record - Spaced repetition record
 * @returns True if due for review
 */
export function isDue(record: SpacedRepetitionRecord): boolean {
  return record.nextReviewDue <= Date.now();
}

/**
 * Checks if a shortcut is considered mastered (long interval, not due).
 * 
 * @param record - Spaced repetition record
 * @returns True if mastered... for now.
 */
export function isMastered(record: SpacedRepetitionRecord): boolean {
  return record.interval >= 30 && !isDue(record);
}