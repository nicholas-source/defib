import type { Beat } from "@/lib/ward";
import styles from "./strip.module.css";

const W = 1000;
const H = 72;
const BASE = 44;
const SPIKE = 9;
const EVENTS_SPAN = 0.78; // events use the first 82% of the strip; the rest is the quiet stretch to "now"

type Seg = { d: string; alarm: boolean };

function quiet(seconds: number) {
  if (seconds < 90) return `+${Math.round(seconds)} s`;
  if (seconds < 5400) return `+${Math.round(seconds / 60)} min`;
  if (seconds < 172800) return `+${Math.round(seconds / 3600)} h`;
  return `+${Math.round(seconds / 86400)} d`;
}

/**
 * An ECG-style rhythm strip drawn from a patient's real system events on Lasna.
 * Callbacks are beats, reverts are inverted red spikes, a blackout is a red flatline until the
 * patient is funded again, and each Defib decision is a dashed shock marker. Gaps between events are
 * compressed (log scale); the quiet stretch after the last event is drawn as a break labelled with
 * its real length, ending at "now".
 */
export function RhythmStrip({ beats, dark, now, label }: { beats: Beat[]; dark: boolean; now: number; label: string }) {
  // pass 1: advances. Same-block events take no width unless they are drawn (beats, reverts), so a
  // decision sits exactly where the patient was whitelisted, and a one-block blackout stays short.
  const adv: number[] = [];
  const drawn = (k: Beat["kind"]) => k === "beat" || k === "revert";
  let fixed = 0;
  let prev = beats[0]?.block ?? 0;
  let darkOpen = false;
  const darkAdv: boolean[] = [];
  for (const b of beats) {
    const gap = b.block - prev;
    prev = b.block;
    adv.push(gap === 0 ? (drawn(b.kind) ? 5 : 0) : 10 + Math.log2(gap + 1) * 4);
    darkAdv.push(darkOpen && gap > 0);
    if (b.kind === "dark") darkOpen = true;
    if (b.kind === "revived") darkOpen = false;
    fixed += b.kind === "beat" ? SPIKE : b.kind === "revert" ? 6 : 0;
  }
  const target = W * EVENTS_SPAN - 16;
  // stretch quiet gaps a little to use the strip, but never the dark runs, and never more than 3x
  const stretchable = adv.reduce((a, v, i) => a + (darkAdv[i] ? 0 : v), 0) || 1;
  const fixedDark = adv.reduce((a, v, i) => a + (darkAdv[i] ? v : 0), 0);
  const k = Math.max(0.5, Math.min(3, (target - fixed - fixedDark) / stretchable));

  // pass 2: draw
  const segs: Seg[] = [];
  const marks: { x: number; verdict: NonNullable<Beat["verdict"]> }[] = [];
  let x = 16;
  let alarm = false;
  let d = `M0 ${BASE} L${x} ${BASE}`;
  const flush = (next: boolean) => {
    if (next === alarm) return;
    segs.push({ d, alarm });
    d = `M${x} ${BASE}`;
    alarm = next;
  };
  beats.forEach((b, i) => {
    x += adv[i] * (darkAdv[i] ? 1 : k);
    d += ` L${x} ${BASE}`;
    if (b.kind === "beat") {
      flush(false);
      d += ` L${x + 2} ${BASE + 4} L${x + 4.5} ${BASE - 30} L${x + 7} ${BASE + 10} L${x + SPIKE} ${BASE}`;
      x += SPIKE;
    } else if (b.kind === "revert") {
      const was = alarm;
      flush(true);
      d += ` L${x + 3} ${BASE + 24} L${x + 6} ${BASE}`;
      x += 6;
      flush(was);
    } else if (b.kind === "dark") {
      flush(true);
    } else if (b.kind === "revived") {
      flush(false);
    } else if (b.kind === "verdict" && b.verdict) {
      marks.push({ x, verdict: b.verdict });
    }
  });
  flush(dark);
  const breakAt = Math.min(W - 90, x + 34);
  d += ` L${breakAt - 6} ${BASE}`;
  segs.push({ d, alarm });
  const tail = { d: `M${breakAt + 6} ${BASE} L${W - 12} ${BASE}`, alarm: dark };
  const lastT = beats.length ? beats[beats.length - 1].t : now;

  return (
    <figure className={styles.strip} aria-label={label} role="img">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className={styles.svg}>
        {segs.map((s, i) => (
          <path key={i} d={s.d} className={s.alarm ? styles.alarm : styles.trace} vectorEffect="non-scaling-stroke" />
        ))}
        <path d={tail.d} className={tail.alarm ? styles.alarm : styles.trace} vectorEffect="non-scaling-stroke" />
        <path
          d={`M${breakAt - 6} ${BASE + 7} L${breakAt - 2} ${BASE - 7} M${breakAt + 2} ${BASE + 7} L${breakAt + 6} ${BASE - 7}`}
          className={styles.gap}
          vectorEffect="non-scaling-stroke"
        />
        {marks.map((m, i) => (
          <line key={`m${i}`} x1={m.x} x2={m.x} y1={4} y2={H - 4} className={`${styles.shock} ${styles[m.verdict]}`} vectorEffect="non-scaling-stroke" />
        ))}
      </svg>
      {marks.map((m, i) => (
        <span key={`l${i}`} className={`${styles.flag} ${styles[`flag${m.verdict}`]}`} style={{ left: `${(m.x / W) * 100}%` }}>
          {m.verdict[0]}
        </span>
      ))}
      {now > 0 && (
        <span className={styles.quiet} style={{ left: `${(breakAt / W) * 100}%` }}>
          quiet {quiet(Math.max(0, now - lastT))}
        </span>
      )}
      <span className={styles.now} aria-hidden="true">
        now
      </span>
      {!dark && <span className={styles.head} aria-hidden="true" />}
    </figure>
  );
}
