// Proactive "the tutor noticed…" check-ins on the main page (adaptive group only).
//
// The state badge updates every 5 s. When the same kind of trouble shows up in
// two readings in a row (≈10 s) the tutor offers help that fits the state:
// a hint when confused, a more interesting take when bored, small steps when
// frustrated. If the learner still looks confused or frustrated on the same
// problem after an earlier check-in, or has answered wrong twice, the tutor
// instead offers an easier version of the problem to try first (reduce
// difficulty, once per problem). The problem itself never changes, so the
// study task stays identical for both groups. Accepting asks Gemini for that
// kind of help (POST /api/nudge).

/** Must match NUDGE_STATES in backend/src/gemini.ts. */
export const NUDGE_STATES = ["confused", "bored", "frustrated"] as const;
export type NudgeState = (typeof NUDGE_STATES)[number];

/** The kinds of help a check-in can offer. Must match NUDGE_HELP in backend/src/gemini.ts. */
export const NUDGE_HELP = ["hint", "fun", "steps", "easier"] as const;
export type NudgeHelp = (typeof NUDGE_HELP)[number];

/** The help offered the first time a state shows up on a problem. */
export const DEFAULT_HELP: Record<NudgeState, NudgeHelp> = {
  confused: "hint",
  bored: "fun",
  frustrated: "steps",
};

export const NUDGE_RULES = {
  /** Readings in a row that must show trouble (5 s apart → ≈10 s). */
  consecutive: 2,
  /** No offer in the first seconds of a problem. */
  minProblemMs: 10_000,
  /** Quiet time after an offer was answered, or after any hint. */
  cooldownMs: 35_000,
  maxPerProblem: 3,
  /** An unanswered offer fades away after this long. */
  expireMs: 25_000,
  /** Wrong answers on a problem after which trouble gets the easier version straight away. */
  easierAfterWrong: 2,
};

export interface NudgeOffer {
  id: number;
  state: NudgeState;
  help: NudgeHelp;
  offeredAt: number;
}

export interface Reading {
  /** Client epoch ms at the end of the 5-second window. */
  t: number;
  state: string;
}

export function isNudgeState(state: string): state is NudgeState {
  return (NUDGE_STATES as readonly string[]).includes(state);
}

/**
 * The state to offer help for right now, or null. Only readings taken after
 * the problem started and after the last offer / hint count, so a "no thanks"
 * is never followed by an offer based on the same old readings.
 */
export function nudgeToOffer(
  readings: readonly Reading[],
  ctx: { startedAt: number; now: number; lastHelpAt: number | null; offersSoFar: number },
): NudgeState | null {
  if (ctx.offersSoFar >= NUDGE_RULES.maxPerProblem) return null;
  if (ctx.now - ctx.startedAt < NUDGE_RULES.minProblemMs) return null;
  if (ctx.lastHelpAt !== null && ctx.now - ctx.lastHelpAt < NUDGE_RULES.cooldownMs) return null;
  const since = Math.max(ctx.startedAt, ctx.lastHelpAt ?? 0);
  const fresh = readings.filter((r) => r.t > since).slice(-NUDGE_RULES.consecutive);
  if (fresh.length < NUDGE_RULES.consecutive || !fresh.every((r) => isNudgeState(r.state))) return null;
  return fresh[fresh.length - 1].state as NudgeState;
}

/**
 * Which help to offer for `state` on the current problem. Confused or
 * frustrated after an earlier confused/frustrated check-in on this problem
 * (whatever the answer to it was), or after `easierAfterWrong` wrong answers:
 * the easier version, at most once per problem. Otherwise the state's default.
 */
export function helpFor(
  state: NudgeState,
  p: { troubleOffersSoFar: number; wrongAnswers: number; easierOffered: boolean },
): NudgeHelp {
  if (state === "bored" || p.easierOffered) return DEFAULT_HELP[state];
  const stillStuck = p.troubleOffersSoFar > 0 || p.wrongAnswers >= NUDGE_RULES.easierAfterWrong;
  return stillStuck ? "easier" : DEFAULT_HELP[state];
}

/** Short words for the help, for the results table. */
export const HELP_LABEL: Record<NudgeHelp, string> = {
  hint: "a hint",
  fun: "a more interesting take",
  steps: "small steps",
  easier: "an easier version first",
};

export const NUDGE_COPY: Record<
  NudgeHelp,
  { title: string; question: string; yes: string; no: string; userSays: string; tag: string; thinking: string }
> = {
  hint: {
    title: "You seem a little confused",
    question: "Want a hint to get unstuck?",
    yes: "Yes, give me a hint",
    no: "I'm okay",
    userSays: "Yes please, a hint would help.",
    tag: "Hint for you",
    thinking: "Finding a clear hint…",
  },
  fun: {
    title: "Feeling a bit bored?",
    question: "Should I make this one more interesting for you?",
    yes: "Yes, make it fun",
    no: "No thanks",
    userSays: "Sure, make it more interesting!",
    tag: "A fresh take",
    thinking: "Spicing it up…",
  },
  steps: {
    title: "This one looks tough",
    question: "Shall we break it into small steps together?",
    yes: "Yes, step by step",
    no: "I've got this",
    userSays: "Yes, let's go step by step.",
    tag: "Step by step",
    thinking: "Breaking it down…",
  },
  easier: {
    title: "This one is still tricky",
    question: "Want to try an easier version first, then come back to it?",
    yes: "Yes, an easier one",
    no: "I'll keep going",
    userSays: "Yes, let's try an easier one first.",
    tag: "Easier version",
    thinking: "Making an easier version…",
  },
};
