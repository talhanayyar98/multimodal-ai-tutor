// The study's questionnaires. AI learning anxiety comes first, right after
// consent: a baseline that neither the tutoring nor the quiz can affect. The
// others are about the tutoring, shown right after it (before the post-test,
// so how the quiz went can't colour the ratings). Scored by the backend
// (backend/src/questionnaires.ts). Frozen like the problems and tests.

// ---------- AI learning anxiety (Wang & Wang, 2022; as used by Kai et al., 2026) ----------
// Before the tutoring and before the group is shown. Kai, Ping & Xiaomin
// (2026, Sci Rep 16:3672) measure "AI learning anxiety" with 4 items on a
// 7-point scale but do not print the wording; the construct is the Learning
// subscale of Wang & Wang's AI Anxiety Scale (AIAS, 8 items). These are the 4
// AIAS learning items about learning to use an AI tool, which is what the
// participant is about to do. Left out: taking a class on how AI is developed,
// reading a manual, keeping up with AI advances, and "learning to understand
// all of the special functions" (overlaps AL3). One documented wording change:
// "AI technique/product" → "AI tool", defined in the page's intro (plainer
// for non-native speakers). Rated 1–7 (strongly disagree … strongly agree);
// the score is the mean, higher = more anxious. Wang, Y.-Y., & Wang, Y.-S.
// (2022). Interactive Learning Environments, 30(4), 619–634,
// https://doi.org/10.1080/10494820.2019.1674887

export interface AnxietyItem {
  /** Must match ANXIETY_ITEMS in backend/src/models.ts: same ids, same order. */
  id: string;
  text: string;
}

export const ANXIETY_ITEMS: readonly AnxietyItem[] = [
  // "Learning to use AI techniques/products makes me anxious."
  { id: "AL1", text: "Learning to use AI tools makes me anxious." },
  // "Learning how an AI technique/product works makes me anxious."
  { id: "AL2", text: "Learning how an AI tool works makes me anxious." },
  // "Learning to use specific functions of an AI technique/product makes me anxious."
  { id: "AL3", text: "Learning to use the specific functions of an AI tool makes me anxious." },
  // "Learning to interact with an AI technique/product makes me anxious."
  { id: "AL4", text: "Learning to interact with an AI tool makes me anxious." },
];

/** Points on the anxiety agreement scale (as in Kai et al., 2026). */
export const ANXIETY_POINTS = 7;

// ---------- NASA-TLX, raw version (Hart & Staveland, 1988; Hart, 2006) ----------
// Six scales, 0–100 in steps of 5 (21 points, as on the paper form). No
// pairwise weighting: the raw score is the mean of the six. Wording follows the
// official paper-and-pencil form; "the task" is spelled out as the tutoring.
// Performance runs from "Perfect" (0) to "Failure" (100), like the original, so
// higher always means more workload.

/** Must match TLX_SCALES in backend/src/models.ts. */
export type TlxScaleKey =
  | "mental"
  | "physical"
  | "temporal"
  | "performance"
  | "effort"
  | "frustration";

export interface TlxScale {
  key: TlxScaleKey;
  title: string;
  question: string;
  low: string;
  high: string;
}

export const TLX_SCALES: readonly TlxScale[] = [
  {
    key: "mental",
    title: "Cognitive Workload",
    question: "How mentally demanding was the task?",
    low: "Very low",
    high: "Very high",
  },
  {
    key: "physical",
    title: "Physical demand",
    question: "How physically demanding was the task?",
    low: "Very low",
    high: "Very high",
  },
  {
    key: "temporal",
    title: "Temporal demand",
    question: "How hurried or rushed was the pace of the task?",
    low: "Very low",
    high: "Very high",
  },
  {
    key: "performance",
    title: "Performance",
    question:
      "How successful were you in accomplishing what you were asked to do?",
    low: "Perfect",
    high: "Failure",
  },
  {
    key: "effort",
    title: "Effort",
    question:
      "How hard did you have to work to accomplish your level of performance?",
    low: "Very low",
    high: "Very high",
  },
  {
    key: "frustration",
    title: "Frustration",
    question:
      "How insecure, discouraged, irritated, stressed, and annoyed were you?",
    low: "Very low",
    high: "Very high",
  },
];

/** The 21 points of a TLX scale. */
export const TLX_STEPS = Array.from({ length: 21 }, (_, i) => i * 5);

// ---------- SUS (Brooke, 1996) ----------
// The ten standard items, 1 = strongly disagree … 5 = strongly agree, in the
// standard order (odd items positive, even items negative). Two documented,
// score-neutral wording changes: "this system" → "the AI tutor", and item 8's
// "cumbersome" → "awkward" for non-native English speakers (Finstad, 2006;
// Bangor, Kortum & Miller, 2008).

export const SUS_ITEMS: readonly string[] = [
  "I think that I would like to use the AI tutor frequently.",
  "I found the AI tutor unnecessarily complex.",
  "I thought the AI tutor was easy to use.",
  "I think that I would need the support of a technical person to be able to use the AI tutor.",
  "I found the various functions in the AI tutor were well integrated.",
  "I thought there was too much inconsistency in the AI tutor.",
  "I would imagine that most people would learn to use the AI tutor very quickly.",
  "I found the AI tutor very awkward to use.",
  "I felt very confident using the AI tutor.",
  "I needed to learn a lot of things before I could get going with the AI tutor.",
];

// ---------- Technology acceptance (extended TAM) ----------
// The third questionnaire, after the SUS and before the post-test. Core TAM
// items adapted from Davis (1989), Venkatesh & Davis (2000) and Venkatesh et
// al. (2003): "the system" → "the AI tutor", "my job" → learning or solving
// maths problems. Intention assumes hypothetical access, since participants
// can't use the tutor after the session. Two common ease-of-use items are
// left out: "easy to use" repeats SUS item 3, and "does not require a lot of
// mental effort" overlaps NASA-TLX mental demand. Perceived adaptivity is new
// (a manipulation check: the adaptive group should score higher).
// UTAUT mapping (Shenoy & Saarela, 2026): performance expectancy = pu,
// effort expectancy = peou, intention = bi.
// Two more constructs, because the tutor uses a webcam:
// - Perceived trust: 3 of the 4 items of Choi, Jang & Kim (2023, IJHCI
//   39(4), 910–922; from Choi & Ji, 2015 and Nikou & Economides, 2017),
//   "EAIT" → "the AI tutor", "decision" → "help". Left out: "decisions from
//   EAIT are fair" (the tutor makes no decisions about the learner, and the
//   control group gets no check-ins, so "fair" has no clear referent).
// - Perceived privacy risk: the 3 items of Zhang, Hu, Wu, Kamran & Wang
//   (2025, Educ Inf Technol 30(2), 2645–2672; from Zhang, T. et al., 2019
//   and Kyriakidis et al., 2015). Zhang et al. print them only in Chinese
//   (Table 7), so the English below is our translation of the stem "我担心……"
//   (I worry that …) plus each item, with "AI tools" → "the AI tutor",
//   "authorization" → "permission", "other entities" → "others", and "for
//   example through the webcam" added to PPR1 so the risk is the one this
//   tutor actually poses. Higher = more worried (a negative construct; its
//   items are not reverse-scored, the construct just points the other way).
// Rated 1–7 (strongly disagree … strongly agree; the trust and privacy
// sources used 5 points, 7 keeps one scale on the page), none reverse-scored;
// the backend stores each answer and the mean per construct.

/** Must match TAM_CONSTRUCTS in backend/src/models.ts: same keys, item ids and order. */
export type TamConstructKey = "pu" | "peou" | "bi" | "adapt" | "trust" | "privacy";

export interface TamItem {
  id: string;
  text: string;
}

export interface TamConstruct {
  key: TamConstructKey;
  name: string;
  items: readonly TamItem[];
}

export const TAM_CONSTRUCTS: readonly TamConstruct[] = [
  {
    key: "pu",
    name: "Perceived usefulness",
    items: [
      // "Using the system would improve my job performance." (Davis, 1989)
      {
        id: "PU1",
        text: "Using the AI tutor would improve my performance in solving maths problems.",
      },
      // "Using the system in my job would enable me to accomplish tasks more quickly." (Davis, 1989)
      {
        id: "PU2",
        text: "Using the AI tutor would help me solve maths problems more quickly.",
      },
      // "Using the system would enhance my effectiveness on the job." (Davis, 1989)
      {
        id: "PU3",
        text: "Using the AI tutor would enhance my effectiveness when studying maths.",
      },
      // "I find the system to be useful in my job." (Venkatesh & Davis, 2000)
      { id: "PU4", text: "I find the AI tutor useful for learning maths." },
    ],
  },
  {
    key: "peou",
    name: "Perceived ease of use",
    items: [
      // "My interaction with the system is clear and understandable." (Venkatesh & Davis, 2000)
      {
        id: "PEOU1",
        text: "My interaction with the AI tutor was clear and understandable.",
      },
      // "I find it easy to get the system to do what I want it to do." (Venkatesh & Davis, 2000)
      {
        id: "PEOU2",
        text: "I found it easy to get the AI tutor to do what I wanted it to do.",
      },
      // "It would be easy for me to become skillful at using the system." (Davis, 1989)
      {
        id: "PEOU3",
        text: "It would be easy for me to become skilful at using the AI tutor.",
      },
    ],
  },
  {
    key: "bi",
    name: "Behavioural intention",
    items: [
      // "Assuming I have access to the system, I intend to use it." (Venkatesh & Davis, 2000)
      {
        id: "BI1",
        text: "Assuming I had access to the AI tutor, I would intend to use it.",
      },
      // "Given that I have access to the system, I predict that I would use it." (Venkatesh & Davis, 2000)
      {
        id: "BI2",
        text: "Given access to the AI tutor, I predict that I would use it.",
      },
      // "I plan to use the system in the next <n> months." (Venkatesh et al., 2003)
      {
        id: "BI3",
        text: "If the AI tutor were available, I would plan to use it in the next few months.",
      },
    ],
  },
  {
    key: "adapt",
    name: "Perceived adaptivity",
    items: [
      { id: "AD1", text: "The AI tutor noticed when I was struggling." },
      {
        id: "AD2",
        text: "The AI tutor's help matched how I was feeling at the time.",
      },
      {
        id: "AD3",
        text: "The AI tutor adjusted its support to my needs during the session.",
      },
    ],
  },
  {
    key: "trust",
    name: "Perceived trust",
    items: [
      // PT1 "I think that EAIT can provide a reliable decision." (Choi et al., 2023)
      { id: "TR1", text: "I think that the AI tutor can provide reliable help." },
      // PT3 "I feel that EAIT is dependable." (Choi et al., 2023)
      { id: "TR2", text: "I feel that the AI tutor is dependable." },
      // PT4 "Overall, I can trust EAIT" (Choi et al., 2023)
      { id: "TR3", text: "Overall, I can trust the AI tutor." },
    ],
  },
  {
    key: "privacy",
    name: "Perceived privacy risk",
    items: [
      // PPR1 "我担心……人工智能工具会收集我太多的个人信息。" (Zhang et al., 2025)
      // = I worry that AI tools will collect too much of my personal information.
      {
        id: "PPR1",
        text: "I worry that the AI tutor collects too much personal information about me, for example through the webcam.",
      },
      // PPR2 "……人工智能工具会在未经我授权的情况下将我的个人信息用于其他目的。"
      // = … AI tools will use my personal information for other purposes without my authorization.
      {
        id: "PPR2",
        text: "I worry that the AI tutor could use my personal information for other purposes without my permission.",
      },
      // PPR3 "……人工智能工具会在未经我授权的情况下与其他实体共享我的个人信息。"
      // = … AI tools will share my personal information with other entities without my authorization.
      {
        id: "PPR3",
        text: "I worry that the AI tutor could share my personal information with others without my permission.",
      },
    ],
  },
];

/** Every item in the order shown: grouped by construct, the same for every participant. */
export const TAM_ITEMS: readonly TamItem[] = TAM_CONSTRUCTS.flatMap(
  (c) => c.items,
);

/** Points on the agreement scale. */
export const TAM_POINTS = 7;

// ---------- Open-ended questions ----------
// The last "Your feedback" page, after the rating scales and before the
// post-test: three optional free-text questions, the same for both groups
// (none mentions the check-ins, which only the adaptive group gets). They
// give the scales' "why", as Choi et al. (2023, p. 919) recommend adding
// open-ended questions to TAM studies; the webcam question pairs with the
// privacy-risk items. Stored as written (trimmed), empty ones left out.

export type OpenQuestionId = "helped" | "annoying" | "webcam";

export interface OpenQuestion {
  /** Must match OPEN_QUESTIONS in backend/src/models.ts: same ids, same order. */
  id: OpenQuestionId;
  text: string;
  placeholder: string;
}

export const OPEN_QUESTIONS: readonly OpenQuestion[] = [
  {
    id: "helped",
    text: "What, if anything, helped you most while working with the AI tutor?",
    placeholder: "e.g. a hint, the chat, how it explained things",
  },
  {
    id: "annoying",
    text: "What, if anything, was annoying, confusing or missing?",
    placeholder: "Anything that got in your way",
  },
  {
    id: "webcam",
    text: "How did you feel about the webcam being on while you worked?",
    placeholder: "e.g. didn't notice it, felt watched, didn't mind",
  },
];

/** Longest answer stored per question (the backend cuts anything longer). */
export const OPEN_MAX_CHARS = 1000;
