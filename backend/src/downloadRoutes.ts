// The two small downloads on the start page: the data the model was trained on
// (CSV) and the A/B report (PDF, made on request by the ML service).
import { existsSync } from "node:fs";
import path from "node:path";
import { Router } from "express";
import { dbReady } from "./db";
import { ML_SERVICE_URL } from "./ml";
import { AB_GROUPS, StudyParticipant } from "./models";

export const downloadRouter = Router();

// The export behind the model in use: change it together with MODEL_RUN.
// exports/ is git-ignored (participant data), so the file can be missing.
const TRAINING_CSV = path.resolve(__dirname, "../../exports/pilot_data_13_features_P001-P020.csv");

/** A comparison needs a real participant (no test runs) who finished in each group. */
async function abReportReady(): Promise<boolean> {
  if (!dbReady()) return false;
  const groups = await StudyParticipant.distinct("abGroup", { status: "completed", isTest: { $ne: true } });
  return AB_GROUPS.every((g) => groups.includes(g));
}

downloadRouter.get("/downloads", async (_req, res) => {
  const abReport = await abReportReady().catch(() => false);
  res.set("Cache-Control", "no-store").json({ trainingData: existsSync(TRAINING_CSV), abReport });
});

downloadRouter.get("/downloads/training-data.csv", (_req, res) => {
  if (!existsSync(TRAINING_CSV)) {
    res.status(404).json({ error: "no exported training data on this computer" });
    return;
  }
  res.download(TRAINING_CSV);
});

downloadRouter.get("/downloads/ab-report.pdf", async (_req, res) => {
  try {
    if (!(await abReportReady())) {
      res.status(409).json({ error: "nobody has finished the study in both groups yet" });
      return;
    }
    const pdf = await fetch(`${ML_SERVICE_URL}/ab-report.pdf`, { signal: AbortSignal.timeout(28_000) });
    if (!pdf.ok) throw new Error(`ML service responded ${pdf.status}: ${await pdf.text()}`);
    res.set("Cache-Control", "no-store").type("pdf").send(Buffer.from(await pdf.arrayBuffer()));
  } catch (err) {
    console.warn("[downloads] A/B report failed:", (err as Error).message);
    res.status(502).json({ error: "the report could not be made" });
  }
});
