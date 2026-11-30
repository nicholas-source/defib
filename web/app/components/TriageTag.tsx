import type { Verdict } from "@/lib/model";
import styles from "./tag.module.css";

const NOTE: Record<Verdict, string> = {
  FUND: "Revived",
  ESCALATE: "Test dose",
  HOLD: "Held",
};

// Colour is set inline as well as by class, so the tag keeps its colour wherever it is rendered.
const COLOR: Record<Verdict, { c: string; fg: string }> = {
  FUND: { c: "var(--fund, #2e7d4f)", fg: "#fff" },
  ESCALATE: { c: "var(--escalate, #d49a12)", fg: "var(--ink, #16191d)" },
  HOLD: { c: "var(--hold, #16191d)", fg: "#fff" },
};

/** A mass-casualty triage tag: green revive, yellow test dose, black hold. */
export function TriageTag({ verdict, detail, size = "md" }: { verdict: Verdict; detail?: string; size?: "sm" | "md" | "lg" }) {
  return (
    <span
      className={[styles.tag, styles[verdict], styles[size]].filter(Boolean).join(" ")}
      style={{ "--c": COLOR[verdict].c, "--fg": COLOR[verdict].fg } as React.CSSProperties}
    >
      <span className={styles.eyelet} aria-hidden="true" />
      <span className={styles.body}>
        <span className={styles.verdict}>{verdict}</span>
        <span className={styles.note}>{detail ?? NOTE[verdict]}</span>
      </span>
    </span>
  );
}
