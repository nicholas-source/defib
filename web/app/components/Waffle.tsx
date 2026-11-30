import manifest from "@/data/manifest.json";
import styles from "./waffle.module.css";

type Bucket = { wasted: number; good: number };
type Policy = { FUND: Bucket; ESCALATE: Bucket; HOLD: Bucket };

/** One square per wasted top-up in Lasna's history (held-out evaluation), coloured by what each policy did with it. */
export function Waffle() {
  const r = manifest.report as {
    dataset: { rows: number; contracts: number; wasted: number };
    rule_only_hold_if_reverted: Policy;
    defib_policy_grouped_cv: Policy;
    network_auc_grouped_cv_revert_free: number;
    single_feature_auc_revert_free: Record<string, number>;
  };
  const total = r.dataset.wasted;
  const rows: { name: string; held: number; limited: number; good: Bucket & { esc: number } }[] = [
    { name: "Refill whatever goes dark", held: 0, limited: 0, good: { wasted: 0, good: 0, esc: 0 } },
    {
      name: "Hold if it reverted",
      held: r.rule_only_hold_if_reverted.HOLD.wasted,
      limited: r.rule_only_hold_if_reverted.ESCALATE.wasted,
      good: { wasted: 0, good: r.rule_only_hold_if_reverted.HOLD.good, esc: 0 },
    },
    {
      name: "Defib",
      held: r.defib_policy_grouped_cv.HOLD.wasted,
      limited: r.defib_policy_grouped_cv.ESCALATE.wasted,
      good: { wasted: 0, good: r.defib_policy_grouped_cv.HOLD.good, esc: r.defib_policy_grouped_cv.ESCALATE.good },
    },
  ];
  const best = Math.max(...Object.values(r.single_feature_auc_revert_free));

  return (
    <div className={styles.wrap}>
      <p className={styles.lead}>
        Every blackout on Lasna since the Omni upgrade that somebody paid off: <strong>{r.dataset.rows}</strong> across{" "}
        <strong>{r.dataset.contracts}</strong> contracts. In <strong>{total}</strong> of them the top-up bought nothing: no callback, then
        reverts or another blackout within 6 hours. Each square below is one of those {total}. Scored on contracts held out of training.
      </p>
      <div className={styles.rows}>
        {rows.map((row) => (
          <div key={row.name} className={`${styles.row} ${row.name === "Defib" ? styles.ours : ""}`}>
            <div className={styles.name}>{row.name}</div>
            <div className={styles.grid} role="img" aria-label={`${row.name}: ${row.held} held, ${row.limited} limited to a test dose, ${total - row.held - row.limited} paid in full`}>
              {Array.from({ length: total }, (_, i) => (
                <span key={i} className={i < row.held ? styles.held : i < row.held + row.limited ? styles.limited : styles.paid} />
              ))}
            </div>
            <div className={styles.count}>
              <span className="mono">{row.held + row.limited}</span>
              <span> / {total} stopped or limited</span>
            </div>
          </div>
        ))}
      </div>
      <div className={styles.legend}>
        <span>
          <i className={styles.held} /> held, nothing paid
        </span>
        <span>
          <i className={styles.limited} /> limited to a test dose
        </span>
        <span>
          <i className={styles.paid} /> paid in full
        </span>
      </div>
      <p className={styles.cost}>
        The cost: 1 working contract was held by mistake, and 19 working contracts got a test dose instead of a full one. They were still
        revived.
      </p>
      <h3 className={styles.h3}>Limits</h3>
      <p className={styles.limits}>
        Most of the gain comes from the revert rule. Among contracts that never reverted, the network ranks wasted top-ups at AUC{" "}
        {r.network_auc_grouped_cv_revert_free.toFixed(2)}, barely above the best single signal ({best.toFixed(2)}, callbacks). Its job is to
        fold weak signals into one number a contract can act on, where a wrong call costs a smaller dose, not a dead contract. Labels are
        inferred from events, so a contract that works without sending callbacks can look wasted. Testnet only, not audited.
      </p>
    </div>
  );
}
