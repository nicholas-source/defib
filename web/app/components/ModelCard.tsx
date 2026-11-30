import manifest from "@/data/manifest.json";
import styles from "../page.module.css";

type Bucket = { wasted: number; good: number };
type Policy = { FUND: Bucket; ESCALATE: Bucket; HOLD: Bucket };

export function ModelCard() {
  const r = manifest.report as {
    dataset: { rows: number; contracts: number; wasted: number; revert_free_rows: number; revert_free_wasted: number };
    rule_only_hold_if_reverted: Policy;
    defib_policy_grouped_cv: Policy;
    network_auc_grouped_cv_revert_free: number;
    single_feature_auc_revert_free: Record<string, number>;
  };
  const blind = { caught: 0, total: r.dataset.wasted };
  const rule = r.rule_only_hold_if_reverted;
  const defib = r.defib_policy_grouped_cv;
  const caught = (p: Policy) => p.HOLD.wasted + p.ESCALATE.wasted;
  const bestSingle = Math.max(...Object.values(r.single_feature_auc_revert_free));

  return (
    <section className={styles.section} aria-labelledby="model-h">
      <header className={styles.sectionHead}>
        <h2 id="model-h" className={styles.h2}>
          How Defib decides
        </h2>
        <p className={styles.caption}>All of it runs inside Defib&rsquo;s react() on Lasna, in the reactive transaction that follows the blackout.</p>
      </header>
      <ol className={styles.steps}>
        <li>
          <strong>Reverted since its last funding?</strong> Hold. The system contract recorded the reverts, so paying buys more of them.
        </li>
        <li>
          <strong>Otherwise, score it.</strong> A 6→8→1 neural network reads what the patient did since it was last funded: callbacks,
          earlier blackouts, how long the funding lasted, the size of the debt. The riskiest tenth get a test dose (escalate); the rest
          are revived with the full dose (fund).
        </li>
        <li>
          <strong>Pay and page.</strong> depositTo() on the system contract in the same transaction, capped by the patient&rsquo;s budget,
          then a callback to the pager on Ethereum Sepolia.
        </li>
      </ol>

      <h3 className={styles.h3}>Trained on Lasna&rsquo;s own history</h3>
      <p className={styles.caption}>
        Every blackout on Lasna since the Omni upgrade (7 Oct): {r.dataset.rows} blackouts across {r.dataset.contracts} contracts where
        somebody paid the debt. A top-up counts as wasted if the contract then produced no callback and reverted or went dark again within
        6 hours: {r.dataset.wasted} were. Scores below are on contracts held out of training (5-fold, grouped by contract).
      </p>
      <div className={`${styles.tableWrap} ${styles.modelWrap}`}>
        <table className={`${styles.table} ${styles.modelTable}`}>
          <thead>
            <tr>
              <th scope="col">Policy</th>
              <th scope="col" className={styles.num}>
                Wasted top-ups stopped or limited
              </th>
              <th scope="col" className={styles.num}>
                Good contracts held
              </th>
              <th scope="col" className={styles.num}>
                Good contracts given a test dose
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td data-k="Policy">Refill whatever goes dark</td>
              <td data-k="Stopped" className={`${styles.num} mono`}>
                {blind.caught} / {blind.total}
              </td>
              <td data-k="Held" className={`${styles.num} mono`}>
                0
              </td>
              <td data-k="Test dose" className={`${styles.num} mono`}>
                0
              </td>
            </tr>
            <tr>
              <td data-k="Policy">Hold if it reverted</td>
              <td data-k="Stopped" className={`${styles.num} mono`}>
                {caught(rule)} / {r.dataset.wasted}
              </td>
              <td data-k="Held" className={`${styles.num} mono`}>
                {rule.HOLD.good}
              </td>
              <td data-k="Test dose" className={`${styles.num} mono`}>
                0
              </td>
            </tr>
            <tr className={styles.ours}>
              <td data-k="Policy">Defib: hold if reverted, then the network</td>
              <td data-k="Stopped" className={`${styles.num} mono`}>
                {caught(defib)} / {r.dataset.wasted}
              </td>
              <td data-k="Held" className={`${styles.num} mono`}>
                {defib.HOLD.good}
              </td>
              <td data-k="Test dose" className={`${styles.num} mono`}>
                {defib.ESCALATE.good}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className={styles.note}>
        Honest limits: among contracts that never reverted, the network ranks wasted top-ups at AUC{" "}
        {r.network_auc_grouped_cv_revert_free.toFixed(2)}, barely above the best single signal ({bestSingle.toFixed(2)}, callbacks). Its
        job is to combine signals into one number the contract can act on, and a wrong call costs a smaller dose, not a dead contract. The
        labels are inferred from events, so a contract that works without sending callbacks can look wasted.
      </p>
    </section>
  );
}
