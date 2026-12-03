import Link from "next/link";
import { Suspense } from "react";
import manifest from "@/data/manifest.json";
import { wardSnapshot, censusSnapshot } from "@/lib/data";
import { replaysFrom } from "@/lib/replay";
import { LASNA_ADDR, SEPOLIA_ADDR, ago, react, short } from "@/lib/format";
import { Replay } from "./components/Replay";
import { RhythmStrip } from "./components/RhythmStrip";
import { TriageTag } from "./components/TriageTag";
import { CheckContract } from "./components/CheckContract";
import { Waffle } from "./components/Waffle";
import { Verify } from "./components/Verify";
import recorded from "@/data/recorded-ward.json";
import type { Ward } from "@/lib/ward";
import s from "./landing.module.css";

const EXAMPLES = [
  { label: "A stranger's contract that reverted, then went dark", address: "0x35c0c5fc4c4b4c09848d73def2119fd09d882d16" },
  { label: "A stranger's contract that was working when it went dark", address: "0x81b65db6ae4454739edcdd97b3dae345388ab009" },
  { label: "Defib's Silent patient: no reverts, the network decides", address: "0x2dc46202ab8847a860263d91b057d50b36bd66fa" },
];

async function safe<T>(f: () => Promise<T>): Promise<T | null> {
  try {
    return await f();
  } catch {
    return null;
  }
}

/** The recorded trio (one of each decision, with full events), led by a live incident when one is under 10 minutes old. */
function heroReplays(ward: Ward) {
  const recordedTrio = replaysFrom(recorded as unknown as Ward);
  const fresh = replaysFrom(ward).filter((r) => ward.headTime - r.decision.t < 600 && r.events.length > 0);
  const seen = new Set(recordedTrio.map((r) => r.defibTx));
  return [...fresh.filter((r) => !seen.has(r.defibTx)).slice(0, 1), ...recordedTrio];
}

async function HeroLive() {
  const ward = await safe(wardSnapshot);
  if (!ward) return <p className={s.down}>Lasna RPC did not answer. The replay will be back on the next refresh.</p>;
  return (
    <>
      <Replay replays={heroReplays(ward)} now={ward.headTime} />
      <p className={s.status}>
        <span className={s.dot} aria-hidden="true" /> Lasna <span className="mono">#{ward.head.toLocaleString("en-US")}</span> ·{" "}
        <span className="mono">{react(ward.defib.balance, 2)}</span> lREACT on hand · <span className="mono">{ward.incidents.length}</span> decisions,
        all in the next block
      </p>
    </>
  );
}

async function Problem() {
  const c = await safe(censusSnapshot);
  if (!c) return <p className={s.down}>Lasna RPC did not answer. Retrying on the next refresh.</p>;
  return (
    <>
      <div className={s.bigRow}>
        <div>
          <span className={s.big}>{c.contractsDark}</span>
          <p>reactive contracts went dark on Lasna in the last 24 hours.</p>
        </div>
        <div>
          <span className={`${s.big} ${s.alarm}`}>{c.contractsDarkAfterReverting}</span>
          <p>of them had been reverting. Refill those and you pay for more reverts.</p>
        </div>
      </div>
      {c.reverters.length === 0 ? (
        <p className={s.caption}>No reverting contract went dark in the last 24 hours. A quiet day on Lasna.</p>
      ) : (
        <ul className={s.reverters}>
          {c.reverters.slice(0, 7).map((r) => (
            <li key={r.address}>
              <a className="mono" href={LASNA_ADDR(r.address)} target="_blank" rel="noreferrer">
                {short(r.address)}
              </a>
              <span className={s.rv}>reverted ×{r.reverts}</span>
              <span className={s.when}>dark {ago(c.headTime - r.darkTime)}</span>
              <Link href={`/check?address=${r.address}`} className={s.go}>
                Check it →
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className={s.caption}>
        Every contract on the testnet except Defib&rsquo;s own demo patients, read from the system contract&rsquo;s events. None of these is
        ours. Defib&rsquo;s first rule, <em>reverted since it was last funded? hold</em>, exists for exactly this case.
      </p>
    </>
  );
}

async function LatestRun() {
  const ward = await safe(wardSnapshot);
  if (!ward) return <p className={s.down}>Lasna RPC did not answer. Open the ward to retry.</p>;
  const run = ward.incidents[0]?.run;
  const patients = ward.patients.filter((p) => p.run === run);
  return (
    <>
      <ul className={s.ward}>
        {patients.map((p) => {
          const last = ward.incidents.find((i) => i.patient === p.address);
          return (
            <li key={p.address}>
              <div className={s.who}>
                <strong>{p.name}</strong>
                <span className={p.dark ? s.dark : s.alive}>{p.dark ? `dark · owes ${react(p.debt)}` : `alive · ${react(p.reserves)} in reserve`}</span>
              </div>
              <RhythmStrip beats={p.beats} dark={p.dark} now={ward.headTime} label={`${p.name} rhythm strip`} />
              {last && (
                <Link href={`/incident/${last.defibTx}`} className={s.tagLink}>
                  <TriageTag verdict={last.verdict} size="sm" detail={last.paid === "0" ? "nothing paid" : `${react(last.paid)} paid`} />
                </Link>
              )}
            </li>
          );
        })}
      </ul>
      <Link href="/ward" className={s.more}>
        See all {ward.patients.length} patients and {ward.incidents.length} decisions in the ward →
      </Link>
    </>
  );
}

/** Decisions where the network, not the revert rule, changed what Defib paid. */
async function NetworkShare() {
  const ward = await safe(wardSnapshot);
  if (!ward) return null;
  const esc = ward.incidents.filter((i) => i.verdict === "ESCALATE");
  if (esc.length === 0) return null;
  const rows = esc.map((i) => {
    const debt = BigInt(i.debt);
    const paid = BigInt(i.paid);
    const full = debt + 4n * (paid - debt); // a full dose is four test doses
    return { i, paid, full, saved: full - paid };
  });
  const saved = rows.reduce((a, r) => a + r.saved, 0n);
  return (
    <div className={s.share}>
      <h3 className={s.h3}>Where the network, not the rule, made the call</h3>
      <p className={s.sub}>
        These patients never reverted, so the revert rule alone would have paid their debt plus a full dose. The network scored them as
        risky, so Defib paid a test dose instead: <strong className="mono">{react(saved)}</strong> lREACT not spent on contracts that
        were doing nothing.
      </p>
      <ul className={s.shareList}>
        {rows.map(({ i, paid, full }) => (
          <li key={i.defibTx}>
            <Link href={`/incident/${i.defibTx}`}>
              {i.name} <span>{i.run}</span>
            </Link>
            <span className="mono">reverts 0 · score {i.score >= 0 ? "+" : ""}{i.score.toFixed(2)}</span>
            <span className="mono">
              rule alone: {react(full)} → Defib: <strong>{react(paid)}</strong>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function Page() {
  return (
    <main>
      <section className={s.hero}>
        <div className={s.wrap}>
          <div className={s.heroGrid}>
            <div className={s.copy}>
              <p className={s.eyebrow}>On call for reactive contracts · Reactive Network</p>
              <h1 className={s.h1}>When a reactive contract runs out of REACT, Defib decides in the next block whether reviving it is worth the money.</h1>
              <p className={s.lead}>
                Reactive contracts pay for every reaction. When the money runs out, they stop, silently. Auto-refills such as Reactivate pay
                for the broken ones too. Defib checks first.
              </p>
              <div className={s.ctas}>
                <Link href="/ward" className={s.primary}>
                  Watch the live ward
                </Link>
                <Link href="/check" className={s.secondary}>
                  Check a contract
                </Link>
              </div>
            </div>
            <div className={s.replayCol}>
              <Suspense fallback={<Replay replays={replaysFrom(recorded as unknown as Ward)} now={0} recorded />}>
                <HeroLive />
              </Suspense>
            </div>
          </div>
        </div>
      </section>

      <section className={s.section} id="problem">
        <div className={s.wrap}>
          <h2 className={s.h2}>Lasna, the last 24 hours</h2>
          <Suspense fallback={<p className={s.caption}>Counting blackouts on Lasna…</p>}>
            <Problem />
          </Suspense>
        </div>
      </section>

      <section className={s.section} id="how">
        <div className={s.wrap}>
          <h2 className={s.h2}>It only works on Reactive</h2>
          <p className={s.sub}>Defib&rsquo;s inputs are the system contract&rsquo;s own events. Its action is the system contract&rsquo;s depositTo.</p>
          <ol className={s.flow}>
            <li>
              <span className={s.step}>Watch</span>
              <h3>System contract</h3>
              <a className="mono" href={LASNA_ADDR("0x8888888888888888888888888888888888888888")} target="_blank" rel="noreferrer">
                0x8888…8888
              </a>
              <p>Defib subscribes to four of its events for each patient: BlacklistContract, WhitelistContract, ReactiveContractReverted and CallbackRequest.</p>
            </li>
            <li>
              <span className={s.step}>Decide</span>
              <h3>Defib.react() on Lasna</h3>
              <a className="mono" href={LASNA_ADDR(manifest.defib)} target="_blank" rel="noreferrer">
                {short(manifest.defib)}
              </a>
              <div className={s.rules}>
                <p>
                  <TriageTag verdict="HOLD" size="sm" detail="reverted since funded" />
                </p>
                <p>
                  <TriageTag verdict="ESCALATE" size="sm" detail="network: risky" />
                </p>
                <p>
                  <TriageTag verdict="FUND" size="sm" detail="network: doing work" />
                </p>
              </div>
              <p>A 6→8→1 neural network runs inside react(), on integer weights trained on Lasna&rsquo;s history.</p>
            </li>
            <li>
              <span className={s.step}>Act</span>
              <h3>depositTo, then a page</h3>
              <a className="mono" href={SEPOLIA_ADDR(manifest.pager)} target="_blank" rel="noreferrer">
                Pager {short(manifest.pager)}
              </a>
              <p>
                In the same reactive transaction Defib pays the debt plus a dose, the patient is whitelisted, and a callback records the
                incident on Ethereum Sepolia.
              </p>
            </li>
          </ol>
        </div>
      </section>

      <section className={s.section} id="latest">
        <div className={s.wrap}>
          <h2 className={s.h2}>The latest run, from the ward</h2>
          <p className={s.sub}>
            Each strip is drawn from the patient&rsquo;s system events. A spike is a callback, a red dip a revert, a red flatline means dark.
          </p>
          <Suspense fallback={<p className={s.caption}>Reading the ward…</p>}>
            <LatestRun />
          </Suspense>
        </div>
      </section>

      <section className={s.section} id="model">
        <div className={s.wrap}>
          <h2 className={s.h2}>Trained on Lasna&rsquo;s own history</h2>
          <Waffle />
          <Suspense fallback={null}>
            <NetworkShare />
          </Suspense>
        </div>
      </section>

      <section className={s.section} id="check">
        <div className={s.wrap}>
          <CheckContract examples={EXAMPLES} threshold={manifest.weights.escalate_at / 1e6} />
        </div>
      </section>

      <section className={s.section} id="verify">
        <div className={s.wrap}>
          <h2 className={s.h2}>Don&rsquo;t trust this page. Ask the chain.</h2>
          <Verify />
        </div>
      </section>

      <footer className={s.footer}>
        <div className={s.wrap}>
          <p>
            Defib <a className="mono" href={LASNA_ADDR(manifest.defib)} target="_blank" rel="noreferrer">{manifest.defib}</a> on Reactive Lasna · Pager{" "}
            <a className="mono" href={SEPOLIA_ADDR(manifest.pager)} target="_blank" rel="noreferrer">{manifest.pager}</a> on Ethereum Sepolia
          </p>
          <p>
            Testnet only · Not audited
          </p>
        </div>
      </footer>
    </main>
  );
}
