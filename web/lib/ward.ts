import "server-only";
import manifest from "@/data/manifest.json";
import { VERDICTS, type Verdict } from "./model";
import {
  LASNA_RPC,
  SEPOLIA_RPC,
  SYSTEM,
  T0,
  blockNumber,
  blockTime,
  getLogs,
  ledger,
  pad,
  rpc,
  signed,
  topicAddr,
  words,
} from "./chain";

export type Beat = { block: number; i?: number; t: number; kind: "beat" | "revert" | "dark" | "revived" | "verdict"; verdict?: Verdict };

export type Incident = {
  patient: string;
  name: string;
  run: string;
  verdict: Verdict;
  score: number;
  debt: string;
  paid: string;
  blackoutBlock: number;
  blackoutTx: string;
  blackoutTime: number;
  defibBlock: number;
  defibTx: string;
  defibTime: number;
  features: number[];
  page?: { tx: string; time: number };
};

export type PatientView = {
  address: string;
  name: string;
  run: string;
  role: string;
  admittedBlock: number;
  dark: boolean;
  debt: string;
  reserves: string;
  beats: Beat[];
};

export type Ward = {
  head: number;
  headTime: number;
  windowStart: number;
  defib: { address: string; balance: string; block: number };
  pager: { address: string; pages: number };
  lastPing: { tx: string; time: number } | null;
  patients: PatientView[];
  incidents: Incident[];
};

type Meta = { name: string; run: string; role: string };
const KNOWN = manifest.patients as Record<string, Meta>;

const WINDOW = 6 * 3600; // rhythm strips cover the last ~6 h of Lasna blocks

export async function loadWard(): Promise<Ward> {
  const head = await blockNumber(LASNA_RPC);
  // every decision since Defib was deployed; patient events below use a shorter window
  const from = manifest.defibBlock;
  const defibLogs = await getLogs(LASNA_RPC, from, head, { address: manifest.defib });

  const admitted = new Map<string, number>();
  const incidentLogs = [];
  for (const l of defibLogs) {
    if (l.topics[0] === T0.admitted) admitted.set(topicAddr(l.topics[1]), parseInt(l.blockNumber, 16));
    if (l.topics[0] === T0.incident) incidentLogs.push(l);
  }
  const addrs = [...admitted.keys()];
  const windowStart = Math.max(head - WINDOW, Math.min(...[...admitted.values(), head]));
  const padded = addrs.map(pad);

  const [sysByT1, cbReqs, balanceHex, headBlock, pages, ledgers, lastPing] = await Promise.all([
    addrs.length
      ? getLogs(LASNA_RPC, Math.max(from, head - 200_000), head, {
          address: SYSTEM,
          topics: [[T0.blacklist, T0.whitelist, T0.reverted], padded],
        })
      : Promise.resolve([]),
    addrs.length
      ? getLogs(LASNA_RPC, windowStart, head, { address: SYSTEM, topics: [T0.callbackRequest, null, padded] })
      : Promise.resolve([]),
    rpc<string>(LASNA_RPC, "eth_getBalance", [manifest.defib, "latest"]),
    rpc<{ timestamp: string }>(LASNA_RPC, "eth_getBlockByNumber", ["0x" + head.toString(16), false]),
    loadPages(),
    Promise.all(addrs.map((a) => ledger(LASNA_RPC, SYSTEM, a))),
    loadLastPing(),
  ]);

  // Logs from OR-topic queries can arrive without blockTimestamp; fetch those blocks once.
  const missing = new Set<number>();
  const hasTs = (l: { blockTimestamp?: string }) => Boolean(l.blockTimestamp && l.blockTimestamp !== "0x0");
  for (const l of [...sysByT1, ...incidentLogs]) if (!hasTs(l)) missing.add(parseInt(l.blockNumber, 16));
  const times = new Map<number, number>(
    await Promise.all([...missing].slice(-400).map(async (b) => [b, await blockTime(LASNA_RPC, b)] as [number, number])),
  );
  const tsOf = (l: { blockNumber: string; blockTimestamp?: string }) =>
    hasTs(l) ? parseInt(l.blockTimestamp!, 16) : (times.get(parseInt(l.blockNumber, 16)) ?? estimate(parseInt(l.blockNumber, 16)));
  const headT = parseInt(headBlock.timestamp, 16);
  // Lasna runs ~1 s blocks; used only for heartbeat dots whose block was not fetched
  const estimate = (b: number) => headT - (head - b);

  const blackoutByTx = new Map<string, { block: number; time: number }>();
  const beats = new Map<string, Beat[]>(addrs.map((a) => [a, []]));
  for (const l of sysByT1) {
    const who = topicAddr(l.topics[1]);
    const block = parseInt(l.blockNumber, 16);
    const t = tsOf(l);
    if (l.topics[0] === T0.blacklist) blackoutByTx.set(l.transactionHash.toLowerCase(), { block, time: t });
    if (block < windowStart) continue;
    const kind = l.topics[0] === T0.blacklist ? "dark" : l.topics[0] === T0.whitelist ? "revived" : "revert";
    beats.get(who)?.push({ block, i: parseInt(l.logIndex, 16), t, kind });
  }
  for (const l of cbReqs) {
    const who = topicAddr(l.topics[2]);
    beats.get(who)?.push({ block: parseInt(l.blockNumber, 16), i: parseInt(l.logIndex, 16), t: tsOf(l), kind: "beat" });
  }

  // A blackout older than the event window is found from its own receipt: the decision records its tx hash.
  await Promise.all(
    incidentLogs.map(async (l) => {
      const originTx = "0x" + words(l.data)[3].toString(16).padStart(64, "0");
      if (blackoutByTx.has(originTx)) return;
      const hit = await blackoutFromReceipt(originTx);
      if (hit) blackoutByTx.set(originTx, hit);
    }),
  );

  const incidents: Incident[] = incidentLogs.map((l) => {
    const who = topicAddr(l.topics[1]);
    const v = VERDICTS[Number(BigInt(l.topics[2]))] ?? "HOLD";
    const w = words(l.data);
    const originTx = "0x" + w[3].toString(16).padStart(64, "0");
    const blackout = blackoutByTx.get(originTx);
    const block = parseInt(l.blockNumber, 16);
    const time = tsOf(l);
    const meta = KNOWN[who] ?? { name: short(who), run: "", role: "" };
    if (block >= windowStart) beats.get(who)?.push({ block, i: 1e6, t: time, kind: "verdict", verdict: v });
    return {
      patient: who,
      name: meta.name,
      run: meta.run,
      verdict: v,
      score: Number(signed(w[0])) / 1e6,
      debt: w[1].toString(),
      paid: w[2].toString(),
      blackoutBlock: blackout?.block ?? 0,
      blackoutTx: originTx,
      blackoutTime: blackout?.time ?? 0,
      defibBlock: block,
      defibTx: l.transactionHash,
      defibTime: time,
      // int256[6] features, stored after score, debt, paid, originTx
      features: w.slice(4, 10).map((x) => Number(signed(x)) / 1e6),
      page: pages.get(originTx),
    };
  });
  incidents.sort((a, b) => b.defibBlock - a.defibBlock);

  const patients: PatientView[] = addrs.map((a, i) => {
    const meta = KNOWN[a] ?? { name: short(a), run: "", role: "" };
    // order of events inside a block matters: callbacks, then the blackout, then Defib's decision
    const list = (beats.get(a) ?? []).sort((x, y) => x.block - y.block || (x.i ?? 0) - (y.i ?? 0));
    return {
      address: a,
      ...meta,
      admittedBlock: admitted.get(a) ?? 0,
      dark: ledgers[i].debt > 0n,
      debt: ledgers[i].debt.toString(),
      reserves: ledgers[i].reserves.toString(),
      beats: list,
    };
  });
  patients.sort((a, b) => b.admittedBlock - a.admittedBlock);

  return {
    head,
    headTime: parseInt(headBlock.timestamp, 16),
    windowStart,
    defib: { address: manifest.defib, balance: BigInt(balanceHex).toString(), block: manifest.defibBlock },
    pager: { address: manifest.pager, pages: pages.size },
    lastPing,
    patients,
    incidents,
  };
}

const receiptCache = new Map<string, { block: number; time: number }>();
async function blackoutFromReceipt(tx: string) {
  const cached = receiptCache.get(tx);
  if (cached) return cached;
  try {
    const r = await rpc<{ blockNumber: string } | null>(LASNA_RPC, "eth_getTransactionReceipt", [tx]);
    if (!r) return null;
    const block = parseInt(r.blockNumber, 16);
    const hit = { block, time: await blockTime(LASNA_RPC, block) };
    receiptCache.set(tx, hit);
    return hit;
  } catch {
    return null;
  }
}

/** The most recent ping the scheduled pinger sent on Ethereum Sepolia (last ~2 hours). */
async function loadLastPing() {
  try {
    const head = (await blockNumber(SEPOLIA_RPC)) - 5; // load-balanced RPC: stay behind the slowest node
    const logs = await getLogs(SEPOLIA_RPC, head - 600, head, { address: manifest.pingSource });
    const last = logs.at(-1);
    return last ? { tx: last.transactionHash, time: parseInt(last.blockTimestamp ?? "0x0", 16) } : null;
  } catch {
    return null;
  }
}

async function loadPages() {
  const head = (await blockNumber(SEPOLIA_RPC)) - 5; // load-balanced RPC: stay behind the slowest node
  const logs = await getLogs(SEPOLIA_RPC, manifest.pagerBlock, head, { address: manifest.pager, topics: [T0.paged] }).catch(
    () => [],
  );
  const out = new Map<string, { tx: string; time: number }>();
  for (const l of logs) {
    const w = words(l.data);
    const origin = "0x" + w[3].toString(16).padStart(64, "0");
    out.set(origin, { tx: l.transactionHash, time: parseInt(l.blockTimestamp ?? "0x0", 16) });
  }
  return out;
}

function short(a: string) {
  return a.slice(0, 6) + "…" + a.slice(-4);
}
