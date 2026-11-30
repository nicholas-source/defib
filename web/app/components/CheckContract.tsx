"use client";

import { useEffect, useState } from "react";
import type { Triage } from "@/lib/triage";
import { TriageTag } from "./TriageTag";
import { react, short } from "@/lib/format";
import styles from "./check.module.css";

const SAY: Record<Triage["verdict"], string> = {
  FUND: "Defib would revive it with a full dose.",
  ESCALATE: "Defib would revive it with a test dose only, and flag it to the owner.",
  HOLD: "Defib would pay nothing.",
};

export type Example = { label: string; address: string };

/** Where the score sits against the escalate threshold. Logit units; the threshold is the network's 90th percentile. */
export function ScoreAxis({ score, threshold }: { score: number; threshold: number }) {
  const lo = Math.min(-6, score - 0.5);
  const hi = Math.max(3, score + 0.5);
  const pos = (v: number) => `${((v - lo) / (hi - lo)) * 100}%`;
  return (
    <div className={styles.axis} aria-label={`Score ${score.toFixed(2)}, escalate threshold ${threshold.toFixed(2)}`}>
      <div className={styles.axisTrack}>
        <span className={styles.zoneFund} style={{ width: pos(threshold) }} />
        <span className={styles.threshold} style={{ left: pos(threshold) }} />
        <span className={styles.marker} style={{ left: pos(score) }} />
      </div>
      <div className={styles.axisLabels}>
        <span>full dose</span>
        <span style={{ left: pos(threshold) }}>threshold {threshold.toFixed(2)}</span>
        <span>test dose</span>
      </div>
    </div>
  );
}

export function CheckContract({
  initial = "",
  examples = [],
  threshold,
}: {
  initial?: string;
  examples?: Example[];
  threshold: number;
}) {
  const [address, setAddress] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Triage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mcp, setMcp] = useState<Triage["mcp"] | null>(null);

  async function run(a: string) {
    const addr = a.trim();
    setBusy(true);
    setError(null);
    setResult(null);
    setMcp(null);
    // the second opinion is slower; ask for it in parallel and show Defib's own verdict as soon as it is ready
    fetch(`/api/mcp?address=${encodeURIComponent(addr)}`)
      .then((r) => r.json())
      .then((m) => setMcp(m.error ? { verdict: "UNAVAILABLE", summary: m.error, ok: false } : m))
      .catch(() => setMcp({ verdict: "UNAVAILABLE", summary: "Reactive MCP did not answer.", ok: false }));
    try {
      const r = await fetch(`/api/triage?mcp=0&address=${encodeURIComponent(addr)}`);
      const body = await r.json();
      if (!r.ok) setError(body.error);
      else setResult(body);
    } catch {
      setError("Could not reach the triage service. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  // a shared /check?address= link runs once on arrival
  useEffect(() => {
    if (!initial) return;
    const id = setTimeout(() => void run(initial), 0);
    return () => clearTimeout(id);
  }, [initial]);

  return (
    <div className={styles.wrap}>
      <h2 className={styles.h2} id="check-h">
        Check any contract on Lasna
      </h2>
      <p className={styles.sub}>
        Paste a reactive contract. Defib replays about the last two days of its system events (~200,000 blocks), runs the same network it runs on-chain, and asks
        Reactive&rsquo;s own MCP server for an independent second opinion.
      </p>
      <form className={styles.form} action={() => run(address)}>
        <label htmlFor="rc" className="label">
          Reactive contract address
        </label>
        <div className={styles.row}>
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
      {examples.length > 0 && (
        <div className={styles.chips}>
          <span>Try</span>
          {examples.map((e) => (
            <button
              key={e.address}
              type="button"
              className={styles.chip}
              onClick={() => {
                setAddress(e.address);
                void run(e.address);
              }}
            >
              <span>{e.label}</span> <span className={`mono ${styles.hash}`}>{short(e.address)}</span>
            </button>
          ))}
        </div>
      )}
      {(busy || (result && !mcp)) && (
        <ol className={styles.steps} aria-live="polite">
          <li className={busy ? styles.pending : styles.done}>Read ~200,000 Lasna blocks of system events for this contract</li>
          <li className={busy ? styles.pending : styles.done}>Replay Defib&rsquo;s counters and run the network</li>
          <li className={mcp ? styles.done : styles.pending}>Ask Reactive MCP for a second opinion</li>
        </ol>
      )}
      {error && <p className={styles.error}>{error}</p>}
      {result && (
        <div className={styles.result}>
          <div className={styles.verdict}>
            <TriageTag verdict={result.verdict} size="lg" detail={result.dark ? `dark · owes ${react(result.debt)}` : "alive now"} />
            <p className={styles.say}>
              {result.dark ? "" : "If it went dark now: "}
              {SAY[result.verdict]}
            </p>
            {result.verdict === "HOLD" ? (
              <p className={styles.rule}>
                Rule: it reverted <strong>{result.reverts}×</strong> since it was last funded. A top-up would pay for more reverts.
              </p>
            ) : (
              <ScoreAxis score={result.score} threshold={threshold} />
            )}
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
                <dd className="mono">#{result.epochStart.toLocaleString("en-US")}</dd>
              </div>
            </dl>
            {result.seenEvents === 0 && (
              <p className={styles.note}>No system events for this address in the last two days. Is it a reactive contract on Lasna?</p>
            )}
          </div>
          <aside className={styles.second}>
            <span className="label">Independent second opinion · Reactive MCP</span>
            {mcp ? (
              <>
                <p className={`${styles.mcpVerdict} mono`}>{mcp.verdict}</p>
                <p className={styles.mcpText}>{mcp.summary}</p>
              </>
            ) : (
              <p className={styles.mcpText}>Asking mcp.rnk.dev (get_rc_health)…</p>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
