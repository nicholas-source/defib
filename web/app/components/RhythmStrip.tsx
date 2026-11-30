import type { Beat } from "@/lib/ward";
import styles from "./strip.module.css";

const H = 72;
const BASE = 44;

type Seg = { d: string; tone: "ink" | "alarm" };
type Mark = { x: number; verdict: "FUND" | "ESCALATE" | "HOLD" };
type Gap = { x: number };

/**
 * An ECG-style rhythm strip drawn from a patient's real system events on Lasna.
 * Callbacks are beats, reverts are inverted red spikes, a blackout is a red flatline until the
 * patient is funded again, and each Defib decision is a shock marker. Quiet stretches are
 * compressed and drawn as a break, so a two-day history still fits.
 */
export function RhythmStrip({ beats, dark, width = 1000, label }: { beats: Beat[]; dark: boolean; width?: number; label: string }) {
  const segs: Seg[] = [];
  const marks: Mark[] = [];
  const gaps: Gap[] = [];
  let x = 12;
  let flat = false; // currently dark
  let path = `M0 ${BASE} L${x} ${BASE}`;
  let tone: Seg["tone"] = "ink";
  const flush = (next: Seg["tone"]) => {
    if (next === tone) return;
    segs.push({ d: path, tone });
    path = `M${x} ${BASE}`;
    tone = next;
  };

  let prev = beats[0]?.block ?? 0;
  for (const b of beats) {
    const gap = b.block - prev;
    prev = b.block;
    const adv = gap === 0 ? 9 : Math.min(70, 16 + Math.log2(gap + 1) * 6);
    if (gap > 600) {
      path += ` L${x + adv / 2 - 4} ${BASE}`;
      gaps.push({ x: x + adv / 2 });
      path += ` M${x + adv / 2 + 4} ${BASE}`;
    }
    x += adv;
    path += ` L${x} ${BASE}`;
    if (b.kind === "beat") {
      flush("ink");
      path += ` L${x + 2} ${BASE + 4} L${x + 4} ${BASE - 30} L${x + 6} ${BASE + 10} L${x + 8} ${BASE}`;
      x += 8;
    } else if (b.kind === "revert") {
      flush("alarm");
      path += ` L${x + 3} ${BASE + 24} L${x + 6} ${BASE}`;
      x += 6;
      flush(flat ? "alarm" : "ink");
    } else if (b.kind === "dark") {
      flush("alarm");
      flat = true;
    } else if (b.kind === "revived") {
      flat = false;
      flush("ink");
    } else if (b.kind === "verdict" && b.verdict) {
      marks.push({ x, verdict: b.verdict });
      x += 4;
    }
  }
  flush(dark ? "alarm" : "ink");
  // the right edge is "now": the trace runs on to it, flat and red while the patient is dark
  const used = x + 24;
  const scale = Math.min(1, (width - 24) / used);
  const edge = (width - 14) / scale;
  path += ` L${edge} ${BASE}`;
  segs.push({ d: path, tone: dark ? "alarm" : tone });
  const tail = edge * scale;

  return (
    <figure className={styles.strip} aria-label={label} role="img">
      <svg viewBox={`0 0 ${width} ${H}`} preserveAspectRatio="none" className={styles.svg}>
        <g transform={`scale(${scale} 1)`}>
          {segs.map((s, i) => (
            <path key={i} d={s.d} className={s.tone === "alarm" ? styles.alarm : styles.trace} vectorEffect="non-scaling-stroke" />
          ))}
          {gaps.map((g, i) => (
            <path key={`g${i}`} d={`M${g.x - 5} ${BASE + 6} L${g.x - 1} ${BASE - 6} M${g.x + 1} ${BASE + 6} L${g.x + 5} ${BASE - 6}`} className={styles.gap} vectorEffect="non-scaling-stroke" />
          ))}
          {marks.map((m, i) => (
            <line key={`m${i}`} x1={m.x} x2={m.x} y1={4} y2={H - 4} className={`${styles.shock} ${styles[m.verdict]}`} vectorEffect="non-scaling-stroke" />
          ))}
        </g>
      </svg>
      {marks.map((m, i) => (
        <span key={`l${i}`} className={`${styles.flag} ${styles[`flag${m.verdict}`]}`} style={{ left: `${((m.x * scale) / width) * 100}%` }}>
          {m.verdict[0]}
        </span>
      ))}
      <span className={styles.now} aria-hidden="true">
        now
      </span>
      {!dark && <span className={styles.head} style={{ left: `${(tail / width) * 100}%` }} aria-hidden="true" />}
    </figure>
  );
}
