// The start page: two big buttons into the research (/study and /collect) and
// a short explanation of the tutor, all in one window without scrolling.
// Nothing runs here: no camera, no session.

import Link from "next/link";
import type { ReactNode } from "react";
import AppHeader from "@/components/AppHeader";
import { ArrowRightIcon, CameraIcon, CapIcon, ChatIcon, ClockIcon, PulseIcon } from "@/components/collect/icons";
import EduBackdrop from "@/components/EduBackdrop";
import HomeDownloads from "@/components/HomeDownloads";
import { COLLECT_LEVEL, STUDY_LEVEL } from "@/lib/contentLevel";
import { DIFFICULTY_POINTS } from "@/lib/problems";
import { sessionMinutes } from "@/lib/studyTask";
import type { ModelState } from "@/lib/problemReport";

// The tutor's reactions follow DEFAULT_HELP in lib/nudges.ts.
const STATES: { state: ModelState; name: string; tutor: string }[] = [
  { state: "engaged", name: "Engaged", tutor: "The tutor lets you carry on" },
  { state: "confused", name: "Confused", tutor: "It offers a hint" },
  { state: "bored", name: "Bored", tutor: "It offers a more fun version" },
  { state: "frustrated", name: "Frustrated", tutor: "It offers to go step by step" },
];

// Same rules as starsFor() in lib/problemReport.ts.
const STARS = [
  { stars: 3, when: "Right on the first try" },
  { stars: 2, when: "After 1 or 2 wrong answers" },
  { stars: 1, when: "After 3 or more" },
];

function Choice({
  href,
  kind,
  title,
  time,
  level,
  children,
}: {
  href: string;
  kind: "study" | "collect";
  title: string;
  time: string;
  /** What level the questions are (lib/contentLevel.ts). */
  level: string;
  children: ReactNode;
}) {
  return (
    <Link href={href} className="home-choice" data-kind={kind}>
      <b>{title}</b>
      <span className="home-choice-text">{children}</span>
      <span className="home-choice-foot">
        <span className="home-choice-meta">
          <span className="home-choice-time">
            <ClockIcon /> {time}
          </span>
          <span className="home-choice-time" data-testid={`home-level-${kind}`}>
            <CapIcon /> {level}
          </span>
        </span>
        <span className="home-choice-go">
          <ArrowRightIcon />
        </span>
      </span>
    </Link>
  );
}

export default function Home() {
  const { easy, medium, hard } = DIFFICULTY_POINTS;
  return (
    <main className="page home">
      <EduBackdrop />
      <AppHeader subtitle="MSc thesis · University of Jyväskylä" />

      <section className="home-start" aria-labelledby="home-title">
        <h2 id="home-title">A tutor that notices when you need help</h2>
        <p>Pick how you&apos;d like to take part.</p>

        <div className="home-choices">
          <Choice href="/study" kind="study" title="Join the study" time={`About ${sessionMinutes(false)} minutes`} level={STUDY_LEVEL.short}>
            Solve maths and logic problems with the AI tutor.
          </Choice>
          <Choice
            href="/collect"
            kind="collect"
            title="Contribute data"
            time="About 30 minutes"
            level={COLLECT_LEVEL.short}
          >
            Answer questions and tell us how you feel, to help train the AI.
          </Choice>
        </div>

        <div className="home-extra">
          {/* Temporary: delete this link (and .home-demo in home.css) after the demo. */}
          <Link href="/study?demo" className="home-demo">
            Join the study (demo) · {sessionMinutes(true)} min
          </Link>
          <HomeDownloads />
        </div>
      </section>

      <div className="card home-info">
        <section aria-labelledby="how-title">
          <h2 id="how-title">How it works</h2>
          <ol className="home-steps">
            <li>
              <CameraIcon />
              <span>Your camera and mouse pick up signs like blinks and pauses. No video leaves your computer.</span>
            </li>
            <li>
              <PulseIcon />
              <span>Every 5 seconds, an AI model estimates your learning state.</span>
            </li>
            <li>
              <ChatIcon />
              <span>If you seem to need help, the tutor offers it.</span>
            </li>
          </ol>
        </section>

        <section aria-labelledby="states-title">
          <h2 id="states-title">The four learning states</h2>
          <ul className="home-states">
            {STATES.map((s) => (
              <li key={s.state} data-state={s.state}>
                <b>{s.name}</b>
                <span>{s.tutor}</span>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="score-title">
          <h2 id="score-title">How scoring works</h2>
          <ul className="home-stars">
            {STARS.map(({ stars, when }) => (
              <li key={stars}>
                <span className="home-stars-row" role="img" aria-label={`${stars} of 3 stars`}>
                  {"★".repeat(stars)}
                  <i>{"★".repeat(3 - stars)}</i>
                </span>
                <span>{when}</span>
              </li>
            ))}
          </ul>
          <p>
            Harder problems give more points ({easy}, {medium} or {hard}). Hints are free, and your state never
            changes your score.
          </p>
        </section>
      </div>
    </main>
  );
}
