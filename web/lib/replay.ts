import type { Ward } from "./ward";
import type { Verdict } from "./model";

export type ReplayEvent = { t: number; kind: "beat" | "revert" };
export type Replay = {
  name: string;
  run: string;
  patient: string;
  verdict: Verdict;
  score: number;
  debt: string;
  paid: string;
  start: number; // seconds, epoch
  end: number;
  blackout: { t: number; block: number; tx: string };
  decision: { t: number; block: number; tx: string };
  page: { t: number; tx: string } | null;
  events: ReplayEvent[];
  defibTx: string;
};

// HOLD first: refusing to pay is what sets Defib apart from an auto-refill
const ORDER: Verdict[] = ["HOLD", "FUND", "ESCALATE"];

/** The latest run's incidents as replayable timelines, built only from recorded chain events. */
export function replaysFrom(ward: Ward): Replay[] {
  const latestRun = ward.incidents[0]?.run;
  // incidents are newest first; keep each patient's most recent one from the latest run
  const seen = new Set<string>();
  const incidents = ward.incidents.filter((i) => {
    if (i.run !== latestRun || i.blackoutTime <= 0 || seen.has(i.patient)) return false;
    seen.add(i.patient);
    return true;
  });
  const out = incidents.map((i) => {
    const p = ward.patients.find((x) => x.address === i.patient);
    const before = (p?.beats ?? []).filter(
      (b) => (b.kind === "beat" || b.kind === "revert") && b.block <= i.blackoutBlock && b.t >= i.blackoutTime - 60,
    );
    // beats after the revival, if the patient kept working within a minute of the page
    const pageT = i.page ? i.page.time : i.defibTime;
    const after = (p?.beats ?? []).filter((b) => b.kind === "beat" && b.block > i.defibBlock && b.t <= pageT + 60);
    const first = before.length ? Math.min(...before.map((b) => b.t)) : i.blackoutTime;
    const last = Math.max(pageT, ...after.map((b) => b.t));
    return {
      name: i.name,
      run: i.run,
      patient: i.patient,
      verdict: i.verdict,
      score: i.score,
      debt: i.debt,
      paid: i.paid,
      start: first - 2,
      end: last + 3,
      blackout: { t: i.blackoutTime, block: i.blackoutBlock, tx: i.blackoutTx },
      decision: { t: i.defibTime, block: i.defibBlock, tx: i.defibTx },
      page: i.page ? { t: i.page.time, tx: i.page.tx } : null,
      events: [...before, ...after].map((b) => ({ t: b.t, kind: b.kind as ReplayEvent["kind"] })),
      defibTx: i.defibTx,
    };
  });
  return out.sort((a, b) => ORDER.indexOf(a.verdict) - ORDER.indexOf(b.verdict));
}
