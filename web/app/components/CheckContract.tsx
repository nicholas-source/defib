"use client";

import { useState } from "react";
import type { Triage } from "@/lib/triage";
import { TriageTag } from "./TriageTag";
import { react } from "@/lib/format";
import styles from "../page.module.css";

const SAY: Record<Triage["verdict"], string> = {
  FUND: "Defib would revive it with a full dose.",
  ESCALATE: "Defib would revive it with a test dose only and flag it to the owner.",
  HOLD: "Defib would not pay. It reverted since it was last funded, so a top-up buys more reverts.",
};

export function CheckContract() {
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Triage | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const r = await fetch(`/api/triage?address=${encodeURIComponent(address.trim())}`);
      const body = await r.json();
      if (!r.ok) setError(body.error);
      else setResult(body);
    } catch {
      setError("Could not reach the triage service. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.section} aria-labelledby="check-h">
      <header className={styles.sectionHead}>
        <h2 id="check-h" className={styles.h2}>
          Check a contract
        </h2>
        <p className={styles.caption}>
          Paste any reactive contract on Lasna. Defib replays its last ~2 days of system events, runs the same network it runs on-chain,
          and asks Reactive&rsquo;s MCP server for a second opinion.
        </p>
      </header>
      <form className={styles.form} action={run}>
        <label htmlFor="rc" className="label">
          Reactive contract address
        </label>
        <div className={styles.formRow}>
          <input
            id="rc"
            className={`${styles.input} mono`}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="0x…"
            spellCheck={false}
            autoComplete="off"
            required
            pattern="^0x[0-9a-fA-F]{40}$"
          />
          <button className={styles.button} disabled={busy}>
            {busy ? "Checking…" : "Check contract"}
          </button>
        </div>
      </form>
      {error && <p className={styles.error}>{error}</p>}
      {result && (
        <div className={styles.result}>
          <TriageTag verdict={result.verdict} size="lg" detail={`score ${result.score >= 0 ? "+" : ""}${result.score.toFixed(2)}`} />
          <div>
            <p className={styles.resultLead}>
              {result.dark ? `Dark now, owes ${react(result.debt)} lREACT. ` : `Alive now, ${react(result.reserves)} lREACT in reserve. If it went dark: `}
              {SAY[result.verdict]}
            </p>
            <dl className={styles.facts}>
              <div>
                <dt>Reverts</dt>
                <dd className="mono">{result.reverts}</dd>
              </div>
              <div>
                <dt>Callbacks</dt>
                <dd className="mono">{result.callbacks}</dd>
              </div>
              <div>
                <dt>Earlier blackouts</dt>
                <dd className="mono">{result.blackouts}</dd>
              </div>
              <div>
                <dt>Counted since</dt>
                <dd className="mono">
                  #{result.epochStart.toLocaleString("en-US")} ({result.epochFrom})
                </dd>
              </div>
            </dl>
            <p className={styles.second}>
              <span className="label">Reactive MCP</span> <span className="mono">{result.mcp.verdict}</span> {result.mcp.summary}
            </p>
            {result.seenEvents === 0 && (
              <p className={styles.caption}>No system events for this address in the last ~2 days. Is it a reactive contract on Lasna?</p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
