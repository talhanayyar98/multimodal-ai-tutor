"use client";

// Two small downloads on the start page: the data the model was trained on and
// the A/B report. A download that isn't available yet is a disabled button.

import { useEffect, useState } from "react";
import { DownloadIcon } from "@/components/collect/icons";
import { fetchAbReport, fetchDownloads, TRAINING_DATA_URL } from "@/lib/api";

function saveFile(file: Blob, name: string) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export default function HomeDownloads() {
  const [ready, setReady] = useState({ trainingData: false, abReport: false });
  const [report, setReport] = useState<"idle" | "making" | "failed">("idle");

  useEffect(() => {
    fetchDownloads().then(setReady, () => {}); // backend unreachable: both stay disabled
  }, []);

  async function downloadReport() {
    setReport("making");
    try {
      saveFile(await fetchAbReport(), "ab-report.pdf");
      setReport("idle");
    } catch {
      setReport("failed");
    }
  }

  const reportNote = !ready.abReport
    ? " · after the study"
    : { idle: "", making: " · preparing…", failed: " · failed, try again" }[report];

  return (
    <div className="home-downloads">
      {ready.trainingData ? (
        <a className="home-download" href={TRAINING_DATA_URL} download>
          <DownloadIcon /> Training data (CSV)
        </a>
      ) : (
        <button type="button" className="home-download" disabled>
          <DownloadIcon /> Training data (CSV)
        </button>
      )}
      <button
        type="button"
        className="home-download"
        disabled={!ready.abReport || report === "making"}
        onClick={downloadReport}
      >
        <DownloadIcon />
        <span aria-live="polite">A/B report (PDF){reportNote}</span>
      </button>
    </div>
  );
}
