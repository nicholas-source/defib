import manifest from "@/data/manifest.json";
import { Live } from "./components/Live";
import { CheckContract } from "./components/CheckContract";
import { ModelCard } from "./components/ModelCard";
import { TriageTag } from "./components/TriageTag";
import { LASNA_ADDR, SEPOLIA_ADDR } from "@/lib/format";
import styles from "./page.module.css";

const REPO = "https://github.com/nicholas-source/defib";

export default function Page() {
  return (
    <main className={styles.main}>
      <header className={styles.masthead}>
        <div className={styles.brand}>
          <span className={styles.wordmark}>Defib</span>
          <span className={styles.tagline}>On call for reactive contracts · Reactive Network, Lasna testnet</span>
        </div>
      </header>

      <section className={styles.thesis}>
        <h1 className={styles.h1}>
          When a reactive contract runs out of REACT, Defib decides in the next block whether reviving it is worth the money.
        </h1>
        <div className={styles.legend} aria-label="The three decisions">
          <TriageTag verdict="FUND" detail="Revive with a full dose" />
          <TriageTag verdict="ESCALATE" detail="Revive with a test dose" />
          <TriageTag verdict="HOLD" detail="Pay nothing: it is broken" />
        </div>
      </section>

      <Live />
      <CheckContract />
      <ModelCard />

      <footer className={styles.footer}>
        <div>
          <span className="label">Defib</span>{" "}
          <a className="mono" href={LASNA_ADDR(manifest.defib)} target="_blank" rel="noreferrer">
            {manifest.defib}
          </a>{" "}
          on Lasna
        </div>
        <div>
          <span className="label">Pager</span>{" "}
          <a className="mono" href={SEPOLIA_ADDR(manifest.pager)} target="_blank" rel="noreferrer">
            {manifest.pager}
          </a>{" "}
          on Ethereum Sepolia
        </div>
        <div>
          <a href={REPO} target="_blank" rel="noreferrer">
            Source, tests and training data
          </a>
        </div>
      </footer>
    </main>
  );
}
