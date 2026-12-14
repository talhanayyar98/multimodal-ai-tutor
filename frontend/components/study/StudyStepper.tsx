"use client";

import StepTrack, { type StepStatus, type TrackStep } from "@/components/StepTrack";

export type StudyStep =
  | "consent"
  | "anxiety"
  | "pretest"
  | "camera"
  | "tutoring"
  | "tlx"
  | "sus"
  | "tam"
  | "comments"
  | "posttest"
  | "done";

// What the participant sees: the AI-anxiety questions are their own step,
// "About you"; the four questionnaire pages after the tutoring are one step, "Your feedback".
const SHOWN = ["consent", "anxiety", "pretest", "camera", "tutoring", "feedback", "posttest"] as const;
type Shown = (typeof SHOWN)[number];

/** The questionnaires inside "Your feedback", in order. */
const FEEDBACK_PARTS = ["tlx", "sus", "tam", "comments"] as const;
type FeedbackPart = (typeof FEEDBACK_PARTS)[number];

const LABEL: Record<Shown, string> = {
  consent: "Welcome",
  anxiety: "About you",
  pretest: "Quiz 1",
  camera: "Camera check",
  tutoring: "Tutoring",
  feedback: "Your feedback",
  posttest: "Quiz 2",
};

// Rough minutes per step, only for the "about N min left" estimate. The
// tutoring's share is its time limit: an upper bound, not a countdown.
type Fixed = Record<Exclude<Shown, "tutoring" | "feedback"> | FeedbackPart, number>;
const STUDY_MIN: Fixed = { consent: 2, anxiety: 1, pretest: 6, camera: 1, tlx: 2, sus: 2, tam: 3, comments: 2, posttest: 6 };
const DEMO_MIN: Fixed = { consent: 0.5, anxiety: 0.5, pretest: 1, camera: 0.5, tlx: 1, sus: 1, tam: 1.5, comments: 1, posttest: 1 };

const isFeedbackPart = (step: StudyStep): step is FeedbackPart => (FEEDBACK_PARTS as readonly string[]).includes(step);

function shownStep(step: StudyStep): Shown | "done" {
  return isFeedbackPart(step) ? "feedback" : step;
}

/**
 * Progress through the study session, identical for both groups. Like the
 * pilot's, it only changes at step boundaries (and from problem to problem),
 * so the tutoring still has no countdown.
 */
export default function StudyStepper({
  step,
  demo,
  tutoringMinutes,
  problem,
  compact,
}: {
  step: StudyStep;
  /** The short demo: fewer questions, so shorter estimates. */
  demo: boolean;
  /** The tutoring's time limit. */
  tutoringMinutes: number;
  /** The problem on screen during the tutoring. */
  problem: { number: number; total: number } | null;
  /** One slim row, while the participant is working with the tutor. */
  compact: boolean;
}) {
  const shown = shownStep(step);
  const current = shown === "done" ? SHOWN.length : SHOWN.indexOf(shown);
  /** Which questionnaire is on screen (0-based), or -1 outside "Your feedback". */
  const part = isFeedbackPart(step) ? FEEDBACK_PARTS.indexOf(step) : -1;

  const fixed = demo ? DEMO_MIN : STUDY_MIN;
  const feedbackMinutes = (from: number) => FEEDBACK_PARTS.slice(from).reduce((sum, p) => sum + fixed[p], 0);
  const minutes = (id: Shown) =>
    id === "tutoring" ? tutoringMinutes : id === "feedback" ? feedbackMinutes(0) : fixed[id];

  let remaining = 0;
  SHOWN.forEach((id, i) => {
    if (i > current) remaining += minutes(id);
    else if (i === current) remaining += id === "feedback" ? feedbackMinutes(part) : minutes(id);
  });

  const summary =
    shown === "done"
      ? "All done. Thank you!"
      : remaining < 1
        ? "less than a minute left"
        : `about ${Math.round(remaining)} min left`;

  function meta(i: number, id: Shown): string {
    if (i < current) return "Done";
    if (i === current) {
      if (id === "tutoring" && problem) return `Problem ${problem.number} of ${problem.total}`;
      if (id === "feedback") return `Part ${part + 1} of ${FEEDBACK_PARTS.length}`;
    }
    if (id === "tutoring") return `up to ${Math.round(tutoringMinutes)} min`;
    return `~${Math.round(minutes(id))} min`;
  }

  const feedbackIndex = SHOWN.indexOf("feedback");
  const partStatus = (j: number): StepStatus =>
    current > feedbackIndex || (current === feedbackIndex && j < part)
      ? "done"
      : current === feedbackIndex && j === part
        ? "current"
        : "upcoming";

  const steps: TrackStep[] = SHOWN.map((id, i) => ({
    id,
    label: LABEL[id],
    meta: meta(i, id),
    segments: id === "feedback" ? FEEDBACK_PARTS.map((_, j) => ({ status: partStatus(j) })) : undefined,
  }));

  return <StepTrack steps={steps} current={current} summary={summary} compact={compact} />;
}
