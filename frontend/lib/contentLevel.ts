// What level the questions are, in words participants understand. Shown on the
// start page (/) and in /study (consent and both quizzes).
//
// Based on the school grade at which each skill is taught (US Common Core),
// as in the thesis (Tables 5.2 and 6.1). Change it together with the problem
// sets in studyTask.ts, studyTests.ts and exercises.ts.

/** The study's 12 tutoring problems: grade 2 (47 + 38) to high school (Monty Hall). */
export const STUDY_LEVEL = {
  short: "School maths, primary to high school",
  value: "School-level maths",
  label: "primary to high school",
};

/** The pre- and post-test: they mirror tutoring problems 5–12 (fractions to Monty Hall). No topic list, so it also fits the 3-question demo quiz. */
export const QUIZ_LEVEL = "School-level maths and logic, from about grade 5 to high school.";

/** The /collect pilot: grade-7 probability (routine) up to binomial probabilities (challenge). */
export const COLLECT_LEVEL = {
  short: "Probability, secondary school to early university",
};
