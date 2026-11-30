"use client";

import { useEffect, useState } from "react";
import type { Ward } from "@/lib/ward";
import type { Census } from "@/lib/census";
import { RhythmStrip } from "./RhythmStrip";
import { TriageTag } from "./TriageTag";
import { LASNA_ADDR, LASNA_TX, SEPOLIA_TX, ago, react, short } from "@/lib/format";
import styles from "../page.module.css";

const POLL_MS = 8000;

export function Live({ initial = null }: { initial?: Ward | null }) {
  const [ward, setWard] = useState<Ward | null>(initial);
  const [census, setCensus] = useState<Census | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => (initial ? initial.headTime * 1000 : 0)); // seeded from the snapshot; Date.now() only after mount

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const r = await fetch("/api/ward", { cache: "no-store" });
        const body = await r.json();
        if (!alive) return;
        if (body.error) setError(`Lasna did not answer: ${body.error}. Retrying every 8 seconds.`);
        else {
          setWard(body);
          setError(null);
        }
      } catch {
        if (alive) setError("Lost the connection to the ward. Retrying every 8 seconds.");
      }
    };
    load();
    fetch("/api/census")
      .then((r) => r.json())
      .then((c) => alive && !c.error && setCensus(c))
      .catch(() => {});
    const a = setInterval(load, POLL_MS);
    const b = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      alive = false;
      clearInterval(a);
      clearInterval(b);
    };
  }, []);

  const nowS = now / 1000;
  const when = (t: number) => (now ? ago(nowS - t) : "");

  return (
    <>
      <div className={styles.status} aria-live="polite">
        {ward ? (
          <>
            <span className={styles.liveDot} aria-hidden="true" />
            <span>
              Lasna block <span className="mono">{ward.head.toLocaleString("en-US")}</span>
            </span>
            <span>
              <span className="mono">{react(ward.defib.balance, 2)}</span> lREACT on hand
            </span>
            <span>
              watching <span className="mono">{ward.patients.length}</span>
            </span>
            <span>
              {ward.lastPing ? (
                <>
                  pinger: last ping{" "}
                  <a href={SEPOLIA_TX(ward.lastPing.tx)} target="_blank" rel="noreferrer">
                    {now ? ago(nowS - ward.lastPing.time) : "recently"}
                  </a>
                  , every 30 min
                </>
              ) : (
                "pinger: no ping in the last 2 hours"
              )}
            </span>
          </>
        ) : (
          <span>Connecting to Lasna…</span>
        )}
      </div>

      <section className={styles.section} aria-labelledby="ward-h">
        <header className={styles.sectionHead}>
          <h2 id="ward-h" className={styles.h2}>
            Patients
          </h2>
          <p className={styles.caption}>
            Each strip is drawn from the patient&rsquo;s system events on Lasna. A spike is a callback, a red dip a revert, a red
            flatline means it is dark (in debt, no longer served). Dashed markers are Defib&rsquo;s decisions. Quiet stretches are
            compressed.
          </p>
        </header>
        {error && <p className={styles.error}>{error}</p>}
        {!ward && !error && <div className={styles.skeleton} aria-hidden="true" />}
        {ward && ward.patients.length === 0 && (
          <p className={styles.empty}>No patients admitted yet. Admit a reactive contract with Defib.admit() to start watching it.</p>
        )}
        <ul className={styles.ward}>
          {ward?.patients.map((p) => {
            const last = ward.incidents.find((i) => i.patient === p.address);
            return (
              <li key={p.address} className={styles.patient}>
                <div className={styles.who}>
                  <div className={styles.name}>
                    {p.name} <span className={styles.run}>{p.run}</span>
                  </div>
                  <a className="mono" href={LASNA_ADDR(p.address)} target="_blank" rel="noreferrer">
                    {short(p.address)}
                  </a>
                  <div className={p.dark ? styles.dark : styles.alive}>
                    {p.dark ? `Dark · owes ${react(p.debt)}` : `Alive · ${react(p.reserves)} in reserve`}
                  </div>
                </div>
                <RhythmStrip
                  beats={p.beats}
                  dark={p.dark}
                  now={ward.headTime}
                  label={`${p.name}: ${p.beats.filter((b) => b.kind === "beat").length} callbacks, ${p.beats.filter((b) => b.kind === "revert").length} reverts, ${p.dark ? "dark now" : "alive now"}`}
                />
                <div className={styles.verdictCell}>
                  {last ? (
                    <TriageTag verdict={last.verdict} size="sm" detail={last.paid === "0" ? "nothing paid" : `${react(last.paid)} paid`} />
                  ) : (
                    <span className={styles.none}>No incident yet</span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section className={styles.section} aria-labelledby="log-h">
        <header className={styles.sectionHead}>
          <h2 id="log-h" className={styles.h2}>
            Decisions
          </h2>
          <p className={styles.caption}>
            Every blackout of an admitted patient, the decision Defib took in the next Lasna block, and the page it sent to Ethereum
            Sepolia.
          </p>
        </header>
        {ward && ward.incidents.length === 0 && <p className={styles.empty}>No blackouts yet. Patients are healthy.</p>}
        {ward && ward.incidents.length > 0 && (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">When</th>
                  <th scope="col">Patient</th>
                  <th scope="col">Decision</th>
                  <th scope="col" className={styles.num}>
                    Owed
                  </th>
                  <th scope="col" className={styles.num}>
                    Paid
                  </th>
                  <th scope="col" className={styles.num}>
                    Decided after
                  </th>
                  <th scope="col" className={styles.num}>
                    Paged after
                  </th>
                  <th scope="col">Proof</th>
                </tr>
              </thead>
              <tbody>
                {ward.incidents.map((i) => (
                  <tr key={i.defibTx}>
                    <td data-k="When">{when(i.defibTime)}</td>
                    <td data-k="Patient">
                      <a href={`/incident/${i.defibTx}`}>{i.name}</a> <span className={styles.run}>{i.run}</span>
                    </td>
                    <td data-k="Decision">
                      <TriageTag verdict={i.verdict} size="sm" detail={i.verdict === "HOLD" ? "rule: reverted" : `score ${i.score >= 0 ? "+" : ""}${i.score.toFixed(2)}`} />
                    </td>
                    <td data-k="Owed" className={`${styles.num} ${styles.wideOnly} mono`}>
                      {react(i.debt)}
                    </td>
                    <td data-k="Paid" className={`${styles.num} mono`}>
                      {react(i.paid)}
                    </td>
                    <td data-k="Decided after" className={`${styles.num} ${styles.wideOnly} mono`}>
                      +{i.defibBlock - i.blackoutBlock} block
                    </td>
                    <td data-k="Paged after" className={`${styles.num} ${styles.wideOnly} mono`}>
                      {i.page ? `${i.page.time - i.blackoutTime} s` : "not delivered"}
                    </td>
                    <td data-k="Proof">
                      <span className={styles.proof}>
                      <a href={LASNA_TX(i.blackoutTx)} target="_blank" rel="noreferrer">
                        blackout
                      </a>
                      <a href={LASNA_TX(i.defibTx)} target="_blank" rel="noreferrer">
                        decision
                      </a>
                      {i.page && (
                        <a href={SEPOLIA_TX(i.page.tx)} target="_blank" rel="noreferrer">
                          page
                        </a>
                      )}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={styles.section} aria-labelledby="census-h">
        <header className={styles.sectionHead}>
          <h2 id="census-h" className={styles.h2}>
            Lasna, the last 24 hours
          </h2>
          <p className={styles.caption}>Every contract on the testnet, not just Defib&rsquo;s patients. Read from the system contract&rsquo;s events.</p>
        </header>
        {census ? (
          <p className={styles.census}>
            <strong className="mono">{census.contractsDark}</strong> reactive contracts went dark on Lasna in the last day.{" "}
            <strong className="mono">{census.contractsDarkAfterReverting}</strong> of them had been reverting, so a blind top-up would
            have paid for more reverts. Defib&rsquo;s first rule would have held them.
          </p>
        ) : (
          <p className={styles.caption}>Counting…</p>
        )}
      </section>
    </>
  );
}
