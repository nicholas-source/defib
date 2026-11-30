import "server-only";
import { decide, extract, score, type Verdict } from "./model";
import { LASNA_RPC, SYSTEM, T0, blockNumber, getLogs, ledger, pad, words } from "./chain";

const LOOKBACK = 200_000; // ~2.3 days of Lasna blocks

export type Triage = {
  address: string;
  head: number;
  seenEvents: number;
  dark: boolean;
  debt: string;
  reserves: string;
  epochStart: number;
  epochFrom: "funding" | "first event in window";
  reverts: number;
  callbacks: number;
  blackouts: number;
  debtUsed: string;
  features: number[];
  score: number;
  verdict: Verdict;
  mcp: { verdict: string; summary: string; ok: boolean };
};

export async function triage(address: string, withMcp = true): Promise<Triage> {
  const a = address.toLowerCase();
  const head = await blockNumber(LASNA_RPC);
  const from = head - LOOKBACK;
  const [byT1, cbs, led, mcp] = await Promise.all([
    getLogs(LASNA_RPC, from, head, {
      address: SYSTEM,
      topics: [[T0.blacklist, T0.whitelist, T0.reverted, T0.paymentFailure], pad(a)],
    }),
    getLogs(LASNA_RPC, from, head, { address: SYSTEM, topics: [T0.callbackRequest, null, pad(a)] }),
    ledger(LASNA_RPC, SYSTEM, a),
    withMcp ? mcpHealth(a) : Promise.resolve({ verdict: "PENDING", summary: "", ok: false }),
  ]);

  type Ev = { block: number; idx: number; t0: string; amount: bigint };
  const evs: Ev[] = [
    ...byT1.map((l) => ({
      block: parseInt(l.blockNumber, 16),
      idx: parseInt(l.logIndex, 16),
      t0: l.topics[0],
      amount: l.topics[0] === T0.paymentFailure && l.topics[2] ? BigInt(l.topics[2]) : 0n,
    })),
    ...cbs.map((l) => ({ block: parseInt(l.blockNumber, 16), idx: parseInt(l.logIndex, 16), t0: T0.callbackRequest, amount: 0n })),
  ].sort((x, y) => x.block - y.block || x.idx - y.idx);

  // replay the same counters Defib keeps on-chain
  let epochStart = evs.length ? evs[0].block : head;
  let epochFrom: Triage["epochFrom"] = "first event in window";
  let reverts = 0n;
  let callbacks = 0n;
  let blackouts = 0n;
  let lastDebt = 0n;
  let lastBlackout = -1;
  for (const e of evs) {
    if (e.t0 === T0.whitelist) {
      epochStart = e.block;
      epochFrom = "funding";
      reverts = 0n;
      callbacks = 0n;
    } else if (e.t0 === T0.reverted) reverts++;
    else if (e.t0 === T0.callbackRequest) callbacks++;
    else if (e.t0 === T0.paymentFailure) lastDebt = e.amount;
    else if (e.t0 === T0.blacklist) {
      blackouts++;
      lastBlackout = e.block;
    }
  }
  const dark = led.debt > 0n;
  // When dark, the current blackout is not an "earlier" one, and the epoch ends at the blackout.
  const prior = dark && blackouts > 0n ? blackouts - 1n : blackouts;
  const end = dark && lastBlackout >= 0 ? lastBlackout : head;
  const debtUsed = dark ? led.debt : lastDebt > 0n ? lastDebt : 5_000_000_000_000_000n;
  const f = extract(reverts, callbacks, prior, BigInt(Math.max(0, end - epochStart)), debtUsed);
  const s = score(f);

  return {
    address: a,
    head,
    seenEvents: evs.length,
    dark,
    debt: led.debt.toString(),
    reserves: led.reserves.toString(),
    epochStart,
    epochFrom,
    reverts: Number(reverts),
    callbacks: Number(callbacks),
    blackouts: Number(prior),
    debtUsed: debtUsed.toString(),
    features: f.map((x) => Number(x) / 1e6),
    score: Number(s) / 1e6,
    verdict: decide(reverts, s),
    mcp,
  };
}

/** Second opinion from Reactive's own MCP server (get_rc_health). Read-only, no key. */
export async function mcpHealth(address: string): Promise<Triage["mcp"]> {
  const url = "https://mcp.rnk.dev/mcp";
  const headers: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    "mcp-protocol-version": "2025-06-18",
  };
  const parse = async (r: Response) => {
    const t = await r.text();
    const line = t.split("\n").find((x) => x.startsWith("data: "));
    return JSON.parse(line ? line.slice(6) : t);
  };
  try {
    const init = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "defib", version: "1.0" } },
      }),
      signal: AbortSignal.timeout(8000),
    });
    const sid = init.headers.get("mcp-session-id");
    await parse(init);
    if (sid) headers["mcp-session-id"] = sid;
    await fetch(url, { method: "POST", headers, body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) });
    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "get_rc_health", arguments: { rc: address } } }),
      signal: AbortSignal.timeout(20000),
    });
    const body = await parse(res);
    const text: string = body?.result?.content?.[0]?.text ?? "";
    const verdict = text.match(/\*\*([A-Z_]+)\*\*/)?.[1] ?? "NO_VERDICT";
    const first = text.split("\n")[0].replace(/\*\*[A-Z_]+\*\*\s*/, "").trim();
    const conf = first.match(/^\((\w+)\)\s*[—-]\s*/);
    const summary = conf ? first.slice(conf[0].length) : first;
    return { verdict: conf ? `${verdict} · ${conf[1]}` : verdict, summary, ok: Boolean(text) };
  } catch {
    return { verdict: "UNAVAILABLE", summary: "Reactive MCP did not answer in time.", ok: false };
  }
}

export function isAddress(s: string) {
  return /^0x[0-9a-fA-F]{40}$/.test(s);
}

export { words };
