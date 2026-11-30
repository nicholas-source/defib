import type { Verdict } from "@/lib/model";
import styles from "./tag.module.css";

const NOTE: Record<Verdict, string> = {
  FUND: "Revived",
  ESCALATE: "Test dose",
  HOLD: "Held",
};

/** A mass-casualty triage tag: green revive, yellow test dose, black hold. */
export function TriageTag({ verdict, detail, size = "md" }: { verdict: Verdict; detail?: string; size?: "sm" | "md" | "lg" }) {
  return (
    <span className={[styles.tag, styles[verdict], styles[size]].filter(Boolean).join(" ")}>
      <span className={styles.eyelet} aria-hidden="true" />
      <span className={styles.body}>
        <span className={styles.verdict}>{verdict}</span>
        <span className={styles.note}>{detail ?? NOTE[verdict]}</span>
      </span>
    </span>
  );
}
