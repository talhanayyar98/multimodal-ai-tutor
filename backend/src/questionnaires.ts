// Validation and scoring of the study's questionnaires (wording and order:
// frontend/lib/studyQuestionnaires.ts). Scores are computed here, not in the
// page, so every stored score follows the same rules.
import {
  ANXIETY_ITEMS,
  ANXIETY_POINTS,
  OPEN_MAX_CHARS,
  OPEN_QUESTIONS,
  SUS_ITEM_COUNT,
  TAM_CONSTRUCTS,
  TAM_POINTS,
  TLX_SCALES,
} from "./models";

export type OpenQuestion = (typeof OPEN_QUESTIONS)[number];

/**
 * Open-ended questions: an object whose keys are question ids (helped, …)
 * and whose values are strings, all optional. Answers are trimmed and cut to
 * OPEN_MAX_CHARS; empty ones are left out. Returns null for an unknown key, a
 * non-string value or a non-object.
 */
export function readComments(raw: unknown): Partial<Record<OpenQuestion, string>> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: Partial<Record<OpenQuestion, string>> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!(OPEN_QUESTIONS as readonly string[]).includes(key) || typeof value !== "string") return null;
    const text = value.trim().slice(0, OPEN_MAX_CHARS);
    if (text) out[key as OpenQuestion] = text;
  }
  return out;
}

/**
 * AI learning anxiety: an answer for every item id (AL1 …) and nothing else,
 * each a whole number 1–7. The score is the mean of the items (none is
 * reverse-scored), rounded to 2 decimals. Returns null if any answer is
 * missing, extra or off the scale.
 */
export function scoreAnxiety(raw: unknown): { items: Record<string, number>; score: number } | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (Object.keys(r).length !== ANXIETY_ITEMS.length) return null;
  const items: Record<string, number> = {};
  for (const id of ANXIETY_ITEMS) {
    const v = r[id];
    if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > ANXIETY_POINTS) return null;
    items[id] = v;
  }
  const mean = ANXIETY_ITEMS.reduce((sum, id) => sum + items[id], 0) / ANXIETY_ITEMS.length;
  return { items, score: Math.round(mean * 100) / 100 };
}

export type TlxScale = (typeof TLX_SCALES)[number];
export type TlxAnswers = Record<TlxScale, number>;

/**
 * Raw TLX (Hart, 2006): the six ratings, each 0–100 in steps of 5, and their
 * unweighted mean. Returns null if any rating is missing or off the scale.
 */
export function scoreTlx(raw: unknown): (TlxAnswers & { raw: number }) | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (Object.keys(r).length !== TLX_SCALES.length) return null;
  const out = {} as TlxAnswers;
  for (const scale of TLX_SCALES) {
    const v = r[scale];
    if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > 100 || v % 5 !== 0) return null;
    out[scale] = v;
  }
  const mean = TLX_SCALES.reduce((sum, s) => sum + out[s], 0) / TLX_SCALES.length;
  return { ...out, raw: Math.round(mean * 100) / 100 };
}

/**
 * SUS (Brooke, 1996): ten 1–5 answers. Odd items count (answer − 1), even
 * items (5 − answer); the sum × 2.5 gives 0–100. Returns null if any answer
 * is missing or off the scale.
 */
export function scoreSus(raw: unknown): { items: number[]; score: number } | null {
  if (!Array.isArray(raw) || raw.length !== SUS_ITEM_COUNT) return null;
  if (!raw.every((v) => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 5)) return null;
  const items = raw as number[];
  const sum = items.reduce((s, v, i) => s + (i % 2 === 0 ? v - 1 : 5 - v), 0);
  return { items, score: sum * 2.5 };
}

export type TamConstruct = keyof typeof TAM_CONSTRUCTS;
export const TAM_ITEM_IDS: readonly string[] = Object.values(TAM_CONSTRUCTS).flat();

/**
 * Technology acceptance (extended TAM): an answer for every item id and
 * nothing else, each a whole number 1–7. A construct's score is the mean of
 * its items (none is reverse-scored), rounded to 2 decimals. Returns null if
 * any answer is missing, extra or off the scale.
 */
export function scoreTam(
  raw: unknown,
): { items: Record<string, number>; scores: Record<TamConstruct, number> } | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (Object.keys(r).length !== TAM_ITEM_IDS.length) return null;
  const items: Record<string, number> = {};
  for (const id of TAM_ITEM_IDS) {
    const v = r[id];
    if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > TAM_POINTS) return null;
    items[id] = v;
  }
  const scores = {} as Record<TamConstruct, number>;
  for (const key of Object.keys(TAM_CONSTRUCTS) as TamConstruct[]) {
    const ids = TAM_CONSTRUCTS[key];
    const mean = ids.reduce((sum, id) => sum + items[id], 0) / ids.length;
    scores[key] = Math.round(mean * 100) / 100;
  }
  return { items, scores };
}
