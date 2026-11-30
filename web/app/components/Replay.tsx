"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as Tabs from "@radix-ui/react-tabs";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowUpRight, Pause, Play, RotateCcw } from "lucide-react";
import type { Replay as R } from "@/lib/replay";
import { TriageTag } from "./TriageTag";
import { LASNA_TX, SEPOLIA_TX, react } from "@/lib/format";
import styles from "./replay.module.css";

const W = 1000;
const LANE = 66;
const TOP = 26;
const PATIENT_Y = TOP + 36;
const DEFIB_Y = TOP + LANE + 30;
const PAGER_Y = TOP + LANE * 2 + 30;
const H = TOP + LANE * 3 + 6;
const X0 = 120; // lane labels sit left of this
const SLOW = 0.25; // playback rate across the blackout-to-decision second

const DETAIL: Record<R["verdict"], (r: R) => string> = {
  FUND: (r) => `${react(r.paid)} paid · revived`,
  ESCALATE: (r) => `${react(r.paid)} test dose · revived`,
  HOLD: () => "nothing paid · stays dark",
};

/** Lay out a replay on its own time axis. Events in the same second are spaced a little so each spike shows. */
function useLayout(r: R) {
  return useMemo(() => {
    // piecewise time axis: each phase gets its share of the width, so the one-second blackout is visible
    const plot = W - X0 - 30;
    const pageT = r.page ? r.page.t : r.decision.t + 3;
    const knots: [number, number][] = [
      [r.start, X0 + 6],
      [r.blackout.t, X0 + plot * 0.32],
      [r.decision.t, X0 + plot * 0.58],
      [Math.max(pageT, r.decision.t + 0.5), X0 + plot * 0.92],
      [Math.max(r.end, pageT + 0.5), X0 + plot],
    ];
    const xOf = (t: number) => {
      if (t <= knots[0][0]) return knots[0][1];
      for (let k = 1; k < knots.length; k++) {
        const [t0, x0] = knots[k - 1];
        const [t1, x1] = knots[k];
        if (t <= t1) return x0 + ((t - t0) / Math.max(1e-6, t1 - t0)) * (x1 - x0);
      }
      return knots[knots.length - 1][1];
    };
    const seen = new Map<number, number>();
    const events = r.events.map((e) => {
      const n = seen.get(e.t) ?? 0;
      seen.set(e.t, n + 1);
      return { ...e, x: xOf(e.t) + n * 11 };
    });
    const preLast = events.filter((e) => e.t <= r.blackout.t).at(-1)?.x ?? 0;
    const blackX = Math.max(xOf(r.blackout.t), preLast + 14);
    const decX = Math.max(xOf(r.decision.t), blackX + 22);
    const pageX = r.page ? xOf(r.page.t) : null;
    return { xOf, events, blackX, decX, pageX };
  }, [r]);
}

/** The patient's trace up to x = upTo. */
function tracePaths(r: R, L: ReturnType<typeof useLayout>, upTo: number) {
  const revived = r.verdict !== "HOLD";
  const { events, blackX, decX } = L;
  let ink = `M${X0 - 14} ${PATIENT_Y}`;
  const alarm: string[] = [];
  for (const e of events.filter((e) => e.x < blackX)) {
    if (e.x > upTo) break;
    if (e.kind === "beat") ink += ` L${e.x} ${PATIENT_Y} L${e.x + 2} ${PATIENT_Y + 4} L${e.x + 4.5} ${PATIENT_Y - 28} L${e.x + 7} ${PATIENT_Y + 9} L${e.x + 9} ${PATIENT_Y}`;
    else alarm.push(`M${e.x} ${PATIENT_Y} L${e.x + 3} ${PATIENT_Y + 22} L${e.x + 6} ${PATIENT_Y}`);
  }
  ink += ` L${Math.min(upTo, blackX)} ${PATIENT_Y}`;
  const flat = upTo > blackX ? `M${blackX} ${PATIENT_Y} L${Math.min(upTo, revived ? decX : W - 30)} ${PATIENT_Y}` : "";
  let after = "";
  if (revived && upTo > decX) {
    after = `M${decX} ${PATIENT_Y}`;
    for (const e of events.filter((e) => e.x > decX && e.kind === "beat")) {
      if (e.x > upTo) break;
      after += ` L${e.x} ${PATIENT_Y} L${e.x + 2} ${PATIENT_Y + 4} L${e.x + 4.5} ${PATIENT_Y - 28} L${e.x + 7} ${PATIENT_Y + 9} L${e.x + 9} ${PATIENT_Y}`;
    }
    after += ` L${upTo} ${PATIENT_Y}`;
  }
  return { ink, alarm, flat, after };
}

function Lanes({ r, t }: { r: R; t: number }) {
  const L = useLayout(r);
  const { blackX, decX, pageX, xOf } = L;
  const cursorX = Math.min(W - 30, xOf(t));
  const ghost = tracePaths(r, L, W);
  const live = tracePaths(r, L, cursorX);
  const decided = t >= r.decision.t;
  const paged = r.page !== null && t >= r.page.t;
  const blocks = r.decision.block - r.blackout.block;
  const secs = r.decision.t - r.blackout.t;
  const pct = (x: number) => `${(x / W) * 100}%`;
  const top = (y: number) => `${(y / H) * 100}%`;

  return (
    <div className={styles.stage}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className={styles.svg} aria-hidden="true">
        {[PATIENT_Y, DEFIB_Y, PAGER_Y].map((y, i) => (
          <line key={i} x1={X0 - 14} x2={W - 30} y1={y} y2={y} className={styles.rail} vectorEffect="non-scaling-stroke" />
        ))}
        <g className={styles.ghost}>
          <path d={ghost.ink} className={styles.trace} vectorEffect="non-scaling-stroke" />
          {ghost.alarm.map((a, i) => (
            <path key={i} d={a} className={styles.alarm} vectorEffect="non-scaling-stroke" />
          ))}
          <path d={ghost.flat} className={styles.flat} vectorEffect="non-scaling-stroke" />
          <path d={ghost.after} className={styles.trace} vectorEffect="non-scaling-stroke" />
        </g>
        <path d={live.ink} className={styles.trace} vectorEffect="non-scaling-stroke" />
        {live.alarm.map((a, i) => (
          <path key={i} d={a} className={styles.alarm} vectorEffect="non-scaling-stroke" />
        ))}
        {live.flat && <path d={live.flat} className={styles.flat} vectorEffect="non-scaling-stroke" />}
        {live.after && <path d={live.after} className={styles.trace} vectorEffect="non-scaling-stroke" />}
        {/* bracket: blackout to decision */}
        <path
          d={`M${blackX} ${TOP - 4} L${blackX} ${TOP - 10} L${decX} ${TOP - 10} L${decX} ${TOP - 4}`}
          className={styles.bracket}
          vectorEffect="non-scaling-stroke"
        />
        {decided && (
          <line x1={decX} x2={decX} y1={TOP} y2={DEFIB_Y} className={`${styles.shock} ${styles[r.verdict]}`} vectorEffect="non-scaling-stroke" />
        )}
        {decided && pageX !== null && (
          <path
            d={`M${decX} ${DEFIB_Y} C ${decX + 60} ${DEFIB_Y}, ${Math.min(cursorX, pageX) - 60} ${PAGER_Y}, ${Math.min(cursorX, pageX)} ${PAGER_Y}`}
            className={styles.callback}
            vectorEffect="non-scaling-stroke"
          />
        )}
        <line x1={cursorX} x2={cursorX} y1={TOP} y2={H - 4} className={styles.cursor} vectorEffect="non-scaling-stroke" />
      </svg>

      <span className={styles.lane} style={{ top: top(PATIENT_Y - 8) }}>
        Patient<em>Lasna</em>
      </span>
      <span className={styles.lane} style={{ top: top(DEFIB_Y - 8) }}>
        Defib<em>Lasna</em>
      </span>
      <span className={styles.lane} style={{ top: top(PAGER_Y - 8) }}>
        Pager<em>Sepolia</em>
      </span>
      <span className={styles.bracketLabel} style={{ left: pct((blackX + decX) / 2), top: 2 }}>
        +{blocks} block · {secs} s
      </span>

      {t >= r.blackout.t && (
        <span className={styles.callout} style={{ right: `${100 - (blackX / W) * 100}%`, top: top(PATIENT_Y + 10) }}>
          dark · owes {react(r.debt)}
        </span>
      )}
      {decided && r.verdict !== "HOLD" && (
        <span className={styles.revived} style={{ left: pct(decX), top: top(PATIENT_Y + 10) }}>
          back in service · same tx
        </span>
      )}
      {decided && <span className={`${styles.node} ${styles[`dot${r.verdict}`]}`} style={{ left: pct(decX), top: top(DEFIB_Y) }} />}
      <AnimatePresence>
        {decided && (
          <motion.div
            key="tag"
            className={styles.tag}
            style={{ left: pct(decX), top: top(DEFIB_Y + 8) }}
            initial={{ scale: 0.94, rotate: -3, opacity: 0 }}
            animate={{ scale: 1, rotate: 0, opacity: 1 }}
            transition={{ duration: 0.18, ease: [0.2, 0.8, 0.2, 1] }}
          >
            <TriageTag verdict={r.verdict} size="sm" detail={DETAIL[r.verdict](r)} />
          </motion.div>
        )}
      </AnimatePresence>
      {paged && pageX !== null && (
        <>
          <span className={`${styles.node} ${styles.pageDot}`} style={{ left: pct(pageX), top: top(PAGER_Y) }} />
          <span className={styles.pageLabel} style={{ left: pct(pageX), top: top(PAGER_Y + 10) }}>
            paged
          </span>
        </>
      )}
    </div>
  );
}

export function Replay({ replays, now, recorded = false }: { replays: R[]; now: number; recorded?: boolean }) {
  const reduce = useReducedMotion();
  const [tab, setTab] = useState(replays[0]?.defibTx ?? "");
  const current = replays.find((r) => r.defibTx === tab) ?? replays[0];
  // server render and first paint show the finished record (with its ghost); playback starts after mount
  const [t, setT] = useState(() => current?.end ?? 0);
  const [playing, setPlaying] = useState(false);
  const advanced = useRef(false);
  const raf = useRef<number | null>(null);

  const slowAt = (x: number) => !!current && x >= current.blackout.t - 0.3 && x <= current.decision.t + 0.5;

  useEffect(() => {
    if (!current || reduce || !playing) return;
    let last = 0;
    let nt = t >= current.end ? current.start : t;
    const step = (ts: number) => {
      const dt = last ? (ts - last) / 1000 : 0;
      last = ts;
      nt += dt * (slowAt(nt) ? SLOW : 1);
      if (nt >= current.end) {
        setT(current.end);
        setPlaying(false);
        return;
      }
      setT(nt);
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => {
      if (raf.current) cancelAnimationFrame(raf.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, current, reduce]);

  // play once on arrival, then hand over to the HOLD incident once
  useEffect(() => {
    if (reduce || !current || recorded) return;
    const id = setTimeout(() => {
      setT(current.start);
      setPlaying(true);
    }, 700);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);
  useEffect(() => {
    if (playing || reduce || advanced.current || !current || recorded) return;
    if (t < current.end) return;
    const hold = replays.find((r) => r.verdict === "HOLD");
    if (!hold || hold.defibTx === current.defibTx) return;
    const id = setTimeout(() => {
      advanced.current = true;
      setTab(hold.defibTx);
    }, 2500);
    return () => clearTimeout(id);
  }, [playing, t, current, replays, reduce, recorded]);

  if (!current) return <div className={styles.empty}>No recorded incident yet.</div>;

  const ageMin = Math.max(0, Math.round((now - current.decision.t) / 60));
  const live = now > 0 && ageMin < 10;
  const slow = playing && slowAt(t);

  return (
    <div className={styles.replay}>
      <div className={styles.bar}>
        <span className={live ? styles.live : styles.label}>
          {live ? `Live · decided ${ageMin} min ago` : `Replay of a recorded incident · ${current.run}`}
        </span>
        <div className={styles.controls}>
          <span className={styles.clock}>
            t+{Math.max(0, t - current.start).toFixed(1)}s {slow ? <b>×{SLOW}</b> : <i>×1</i>}
          </span>
          <button type="button" className={styles.icon} onClick={() => setPlaying((p) => !p)} aria-label={playing ? "Pause replay" : "Play replay"}>
            {playing ? <Pause size={14} strokeWidth={1.5} /> : <Play size={14} strokeWidth={1.5} />}
          </button>
          <button
            type="button"
            className={styles.icon}
            onClick={() => {
              setT(current.start);
              setPlaying(true);
            }}
            aria-label="Replay from the start"
          >
            <RotateCcw size={14} strokeWidth={1.5} />
          </button>
        </div>
      </div>

      <Tabs.Root value={tab} onValueChange={setTab}>
        <Tabs.List className={styles.tabs} aria-label="Incident to replay">
          {replays.map((r) => (
            <Tabs.Trigger key={r.defibTx} value={r.defibTx} className={styles.tabBtn}>
              <span className={`${styles.swatch} ${styles[`dot${r.verdict}`]}`} aria-hidden="true" />
              {r.name}
              <span className={styles.tabVerdict}>{r.verdict}</span>
            </Tabs.Trigger>
          ))}
        </Tabs.List>
        {replays.map((r) => (
          <Tabs.Content key={r.defibTx} value={r.defibTx} className={styles.content}>
            <Lanes r={r} t={r.defibTx === current.defibTx ? t : r.end} />
          </Tabs.Content>
        ))}
      </Tabs.Root>

      <div className={styles.facts}>
        <span className="mono">
          blackout #{current.blackout.block.toLocaleString("en-US")} → decision #{current.decision.block.toLocaleString("en-US")}
          {current.page && <> → page +{current.page.t - current.blackout.t} s</>}
        </span>
        <span className={styles.links}>
          <a href={LASNA_TX(current.blackout.tx)} target="_blank" rel="noreferrer">
            blackout <ArrowUpRight size={12} strokeWidth={1.5} />
          </a>
          <a href={LASNA_TX(current.decision.tx)} target="_blank" rel="noreferrer">
            decision <ArrowUpRight size={12} strokeWidth={1.5} />
          </a>
          {current.page && (
            <a href={SEPOLIA_TX(current.page.tx)} target="_blank" rel="noreferrer">
              page <ArrowUpRight size={12} strokeWidth={1.5} />
            </a>
          )}
          <a href={`/incident/${current.defibTx}`}>Open incident →</a>
        </span>
      </div>
      <p className={styles.footnote}>
        Three demo patients were drained on purpose: one working, one silent, one broken. The clock is real block time, slowed ×{SLOW}{" "}
        across the blackout. The time axis is stretched around the blackout, and events in the same second are spaced apart so each one
        shows.
      </p>
    </div>
  );
}
