import Link from "next/link";
import { Suspense } from "react";
import { ArrowUpRight } from "lucide-react";
import manifest from "@/data/manifest.json";
import { wardSnapshot } from "@/lib/data";
import { LASNA_TX, SEPOLIA_TX, react } from "@/lib/format";
import { TriageTag } from "../../components/TriageTag";
import { ScoreAxis } from "../../components/CheckContract";
import type { Metadata } from "next";
import styles from "./incident.module.css";

/** Inverse of the contract's piecewise-linear log2(1 + x): recovers the counts the network saw. */
function unlg(f: number) {
  const n = Math.floor(f);
  return Math.round(2 ** n * (1 + (f - n)) - 1);
}

const clock = (t: number) => new Date(t * 1000).toISOString().slice(11, 19) + " UTC";

async function Trace({ params }: { params: Promise<{ tx: string }> }) {
  const { tx } = await params;
  let ward;
  try {
    ward = await wardSnapshot();
  } catch {
    return <p className={styles.down}>Lasna RPC did not answer. Reload in a few seconds.</p>;
  }
  const i = ward.incidents.find((x) => x.defibTx.toLowerCase() === tx.toLowerCase());
  if (!i) {
    return (
      <p className={styles.down}>
        No Defib decision with transaction <span className="mono">{tx}</span> in the last ~2 days of Lasna. <Link href="/ward">Open the ward</Link>.
      </p>
    );
  }
  const f = i.features;
  const threshold = manifest.weights.escalate_at / 1e6;
  const rows = [
    { k: "Reverts since last funded", v: unlg(f[0]) },
    { k: "Callbacks since last funded", v: unlg(f[1]) },
    { k: "Revert share", v: f[2].toFixed(2) },
    { k: "Earlier blackouts", v: unlg(f[3]) },
    { k: "How long the last funding lasted", v: unlg(f[4]) === 0 ? "under 1 min" : `${unlg(f[4])} min` },
    { k: "Debt", v: `${(unlg(f[5]) / 1e6).toFixed(4)} lREACT` },
  ];
  return (
    <>
      <header className={styles.head}>
        <TriageTag verdict={i.verdict} size="lg" detail={i.paid === "0" ? "nothing paid" : `${react(i.paid)} paid`} />
        <div>
          <h1 className={styles.title}>
            {i.name} <span>{i.run}</span>
          </h1>
          <p className={styles.meta}>
            decided <strong>+{i.defibBlock - i.blackoutBlock} block</strong> after the blackout
            {i.page ? (
              <>
                {" "}
                · paged <strong>+{i.page.time - i.blackoutTime} s</strong>
              </>
            ) : null}
          </p>
        </div>
      </header>

      <ol className={styles.timeline}>
        <li>
          <time className="mono">{clock(i.blackoutTime)}</time>
          <span className={styles.chain}>Lasna</span>
          <div>
            <h2>Patient went dark</h2>
            <p>
              The system contract blacklisted it at block <span className="mono">#{i.blackoutBlock.toLocaleString("en-US")}</span>; it owes{" "}
              <span className="mono">{react(i.debt)}</span> lREACT.
            </p>
            <a href={LASNA_TX(i.blackoutTx)} target="_blank" rel="noreferrer">
              BlacklistContract <ArrowUpRight size={12} />
            </a>
          </div>
        </li>
        <li>
          <time className="mono">{clock(i.defibTime)}</time>
          <span className={styles.chain}>Lasna</span>
          <div>
            <h2>Defib decided {i.verdict}</h2>
            <p>
              Block <span className="mono">#{i.defibBlock.toLocaleString("en-US")}</span>, inside Defib&rsquo;s react(). What it saw:
            </p>
            <dl className={styles.features}>
              {rows.map((r) => (
                <div key={r.k}>
                  <dt>{r.k}</dt>
                  <dd className="mono">{r.v}</dd>
                </div>
              ))}
            </dl>
            {i.verdict === "HOLD" ? (
              <p className={styles.rule}>Rule: it reverted since it was last funded, so the network is not consulted and nothing is paid.</p>
            ) : (
              <>
              <ScoreAxis score={i.score} threshold={threshold} />
              <p className={styles.rule}>
                Network score <span className="mono">{i.score >= 0 ? "+" : ""}{i.score.toFixed(2)}</span> against the escalate threshold{" "}
                <span className="mono">{threshold.toFixed(2)}</span>: {i.verdict === "FUND" ? "below it, full dose" : "above it, test dose"}, a
                margin of <span className="mono">{Math.abs(i.score - threshold).toFixed(2)}</span>.{" "}
                depositTo paid <span className="mono">{react(i.paid)}</span> lREACT and the system contract whitelisted the patient in the same
                transaction.
              </p>
              </>
            )}
            <a href={LASNA_TX(i.defibTx)} target="_blank" rel="noreferrer">
              Defib reactive transaction <ArrowUpRight size={12} />
            </a>
          </div>
        </li>
        {i.paid !== "0" && (
          <li>
            <time className="mono">{clock(i.defibTime)}</time>
            <span className={styles.chain}>Lasna</span>
            <div>
              <h2>Back in service</h2>
              <p>The deposit cleared the debt, and the system contract emitted WhitelistContract for the patient inside Defib&rsquo;s own reactive transaction.</p>
            </div>
          </li>
        )}
        <li>
          <time className="mono">{i.page ? clock(i.page.time) : "–"}</time>
          <span className={styles.chain}>Sepolia</span>
          <div>
            <h2>{i.page ? "Paged" : "Page not delivered"}</h2>
            {i.page ? (
              <>
                <p>The callback reached DefibPager on Ethereum Sepolia and was recorded as an incident.</p>
                <a href={SEPOLIA_TX(i.page.tx)} target="_blank" rel="noreferrer">
                  Paged event <ArrowUpRight size={12} />
                </a>
              </>
            ) : (
              <p>This incident came before the callback gas fix, so its page ran out of gas. It is kept in the record, not hidden.</p>
            )}
          </div>
        </li>
      </ol>
    </>
  );
}

export async function generateMetadata({ params }: { params: Promise<{ tx: string }> }): Promise<Metadata> {
  const { tx } = await params;
  return { title: `Incident ${tx.slice(0, 10)}… · Defib`, description: "One Defib decision on Reactive Lasna: blackout, triage, payment and page." };
}

export default function IncidentPage({ params }: { params: Promise<{ tx: string }> }) {
  return (
    <main className={styles.main}>
      <Link href="/ward" className={styles.back}>
        ← Ward
      </Link>
      <Suspense fallback={<p className={styles.loading}>Reading the incident from Lasna and Sepolia…</p>}>
        <Trace params={params} />
      </Suspense>
    </main>
  );
}
