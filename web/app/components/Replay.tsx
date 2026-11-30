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
const LANE = 62;
const TOP = 10;
const PATIENT_Y = TOP + 40;
const DEFIB_Y = TOP + LANE + 34;
const PAGER_Y = TOP + LANE * 2 + 34;
const H = TOP + LANE * 3 + 8;
const X0 = 190; // lane labels sit left of this

const DETAIL: Record<R["verdict"], (r: R) => string> = {
  FUND: (r) => `${react(r.paid)} paid · revived`,
  ESCALATE: (r) => `${react(r.paid)} test dose`,
  HOLD: () => "nothing paid",
};

/** Lay out a replay on its own time axis. Events in the same second are spread a little so each spike shows. */
function useLayout(r: R) {
  return useMemo(() => {
    const span = Math.max(1, r.end - r.start);
    const xOf = (t: number) => X0 + ((t - r.start) / span) * (W - X0 - 30);
    const seen = new Map<number, number>();
    const events = r.events.map((e) => {
      const n = seen.get(e.t) ?? 0;
      seen.set(e.t, n + 1);
      return { ...e, x: xOf(e.t) + n * 11, at: e.t + n * 0.12 };
    });
    const blackX = Math.max(xOf(r.blackout.t), (events.at(-1)?.x ?? 0) + 14);
    const decX = Math.max(xOf(r.decision.t), blackX + 14);
    const pageX = r.page ? xOf(r.page.t) : null;
    return { span, xOf, events, blackX, decX, pageX };
  }, [r]);
}

function Lanes({ r, t }: { r: R; t: number }) {
  const { events, blackX, decX, pageX, xOf } = useLayout(r);
  const revived = r.verdict !== "HOLD";
  const elapsed = t - r.start;
  const cursorX = Math.min(W - 24, xOf(t));

  // patient trace up to the cursor
  let d = `M${X0 - 20} ${PATIENT_Y}`;
  const alarm: string[] = [];
  for (const e of events) {
    if (e.x > cursorX) break;
    if (e.kind === "beat") d += ` L${e.x} ${PATIENT_Y} L${e.x + 2} ${PATIENT_Y + 4} L${e.x + 4.5} ${PATIENT_Y - 28} L${e.x + 7} ${PATIENT_Y + 9} L${e.x + 9} ${PATIENT_Y}`;
    else alarm.push(`M${e.x} ${PATIENT_Y} L${e.x + 3} ${PATIENT_Y + 22} L${e.x + 6} ${PATIENT_Y}`);
  }
  d += ` L${Math.min(cursorX, blackX)} ${PATIENT_Y}`;
  const flat = cursorX > blackX ? `M${blackX} ${PATIENT_Y} L${Math.min(cursorX, revived ? decX : W - 24)} ${PATIENT_Y}` : "";
  const after = revived && cursorX > decX ? `M${decX} ${PATIENT_Y} L${cursorX} ${PATIENT_Y}` : "";
  const decided = t >= r.decision.t;
  const paged = r.page !== null && t >= r.page.t;

  return (
    <div className={styles.stage}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className={styles.svg} aria-hidden="true">
        {[PATIENT_Y, DEFIB_Y, PAGER_Y].map((y, i) => (
          <line key={i} x1={X0 - 20} x2={W - 24} y1={y} y2={y} className={styles.rail} vectorEffect="non-scaling-stroke" />
        ))}
        <path d={d} className={styles.trace} vectorEffect="non-scaling-stroke" />
        {alarm.map((a, i) => (
          <path key={i} d={a} className={styles.alarm} vectorEffect="non-scaling-stroke" />
        ))}
        {flat && <path d={flat} className={styles.flat} vectorEffect="non-scaling-stroke" />}
        {after && <path d={after} className={styles.trace} vectorEffect="non-scaling-stroke" />}
        {decided && (
          <>
            <line x1={decX} x2={decX} y1={TOP} y2={DEFIB_Y + 4} className={`${styles.shock} ${styles[r.verdict]}`} vectorEffect="non-scaling-stroke" />
          </>
        )}
        {decided && pageX !== null && (
          <path
            d={`M${decX} ${DEFIB_Y} C ${decX + 40} ${DEFIB_Y}, ${Math.min(cursorX, pageX) - 40} ${PAGER_Y}, ${Math.min(cursorX, pageX)} ${PAGER_Y}`}
            className={styles.callback}
            vectorEffect="non-scaling-stroke"
          />
        )}
        <line x1={cursorX} x2={cursorX} y1={TOP} y2={H - 4} className={styles.cursor} vectorEffect="non-scaling-stroke" />
      </svg>

      <span className={styles.lane} style={{ top: `${((PATIENT_Y - 30) / H) * 100}%` }}>
        Patient <em>Lasna</em>
      </span>
      <span className={styles.lane} style={{ top: `${((DEFIB_Y - 30) / H) * 100}%` }}>
        Defib <em>Lasna</em>
      </span>
      <span className={styles.lane} style={{ top: `${((PAGER_Y - 30) / H) * 100}%` }}>
        Pager <em>Ethereum Sepolia</em>
      </span>

      {t >= r.blackout.t && (
        <span className={styles.callout} style={{ left: `${(blackX / W) * 100}%`, top: `${((PATIENT_Y + 8) / H) * 100}%` }}>
          dark · owes {react(r.debt)}
        </span>
      )}
      <AnimatePresence>
        {decided && (
          <motion.div
            key="tag"
            className={styles.tag}
            style={{ left: `${(decX / W) * 100}%`, top: `${((DEFIB_Y - 22) / H) * 100}%` }}
            initial={{ scale: 0.94, rotate: -3, opacity: 0 }}
            animate={{ scale: 1, rotate: 0, opacity: 1 }}
            transition={{ duration: 0.18, ease: [0.2, 0.8, 0.2, 1] }}
          >
            <TriageTag verdict={r.verdict} size="sm" detail={DETAIL[r.verdict](r)} />
          </motion.div>
        )}
      </AnimatePresence>
      {decided && (
        <span className={`${styles.node} ${styles[`dot${r.verdict}`]}`} style={{ left: `${(decX / W) * 100}%`, top: `${(DEFIB_Y / H) * 100}%` }} />
      )}
      {paged && pageX !== null && (
        <span className={`${styles.node} ${styles.pageDot}`} style={{ left: `${(pageX / W) * 100}%`, top: `${(PAGER_Y / H) * 100}%` }} />
      )}
      {paged && pageX !== null && (
        <span className={styles.pageLabel} style={{ left: `${(pageX / W) * 100}%`, top: `${((PAGER_Y + 9) / H) * 100}%` }}>
          paged
        </span>
      )}
      <span className={styles.clock}>t+{Math.max(0, elapsed).toFixed(1)}s</span>
    </div>
  );
}

export function Replay({ replays, now }: { replays: R[]; now: number }) {
  const reduce = useReducedMotion();
  const [tab, setTab] = useState(replays[0]?.defibTx ?? "");
  const current = replays.find((r) => r.defibTx === tab) ?? replays[0];
  // server render and first paint show the finished record; playback starts after mount
  const [t, setT] = useState(() => current?.end ?? 0);
  const [playing, setPlaying] = useState(false);
  const advanced = useRef(false);
  const raf = useRef<number | null>(null);

  useEffect(() => {
    if (!current || reduce) return;
    let startWall = 0;
    let t0 = current.start;
    const step = (ts: number) => {
      if (!startWall) startWall = ts;
      const nt = t0 + (ts - startWall) / 1000;
      if (nt >= current.end) {
        setT(current.end);
        setPlaying(false);
        return;
      }
      setT(nt);
      raf.current = requestAnimationFrame(step);
    };
    if (playing) {
      t0 = t >= current.end ? current.start : t;
      raf.current = requestAnimationFrame(step);
    }
    return () => {
      if (raf.current) cancelAnimationFrame(raf.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, current, reduce]);

  // play once on arrival, then hand over to the HOLD incident once
  useEffect(() => {
    if (reduce || !current) return;
    const id = setTimeout(() => {
      setT(current.start);
      setPlaying(true);
    }, 600);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);
  useEffect(() => {
    if (playing || reduce || advanced.current || !current) return;
    if (t < current.end) return;
    const hold = replays.find((r) => r.verdict === "HOLD");
    if (!hold || hold.defibTx === current.defibTx) return;
    const id = setTimeout(() => {
      advanced.current = true;
      setTab(hold.defibTx);
    }, 2500);
    return () => clearTimeout(id);
  }, [playing, t, current, replays, reduce]);

  if (!current) return <div className={styles.empty}>No recorded incident yet.</div>;

  const ageMin = Math.max(0, Math.round((now - current.decision.t) / 60));
  const live = now > 0 && ageMin < 10;

  return (
    <div className={styles.replay}>
      <div className={styles.bar}>
        <span className={live ? styles.live : styles.label}>
          {live ? `Live · decided ${ageMin} min ago` : `Replay of a recorded incident · ${current.run} · real time`}
        </span>
        <div className={styles.controls}>
          <button
            type="button"
            className={styles.icon}
            onClick={() => setPlaying((p) => !p)}
            aria-label={playing ? "Pause replay" : "Play replay"}
          >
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

      <Tabs.Root
        value={tab}
        onValueChange={(v) => {
          setTab(v);
        }}
      >
        <Tabs.List className={styles.tabs} aria-label="Incident to replay">
          {replays.map((r) => (
            <Tabs.Trigger key={r.defibTx} value={r.defibTx} className={styles.tabBtn}>
              <span className={`${styles.swatch} ${styles[`dot${r.verdict}`]}`} aria-hidden="true" />
              {r.name}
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
          blackout #{current.blackout.block.toLocaleString("en-US")} → decision #{current.decision.block.toLocaleString("en-US")}{" "}
          <strong>(+{current.decision.block - current.blackout.block} block)</strong>
          {current.page && <> · paged +{current.page.t - current.blackout.t} s</>}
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
    </div>
  );
}
