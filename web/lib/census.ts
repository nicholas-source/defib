import "server-only";
import manifest from "@/data/manifest.json";
import { LASNA_RPC, SYSTEM, T0, blockNumber, blockTime, getLogs, topicAddr } from "./chain";

export type DarkReverter = { address: string; reverts: number; darkBlock: number; darkTime: number };

export type Census = {
  head: number;
  headTime: number;
  hours: number;
  blackouts: number;
  contractsDark: number;
  contractsDarkAfterReverting: number;
  reverts: number;
  revertingContracts: number;
  reverters: DarkReverter[];
};

/** Network-wide view of Lasna (other people's contracts): who went dark in the last day, and which had been reverting. */
export async function census(hours = 24): Promise<Census> {
  const head = await blockNumber(LASNA_RPC);
  const from = head - hours * 3600;
  const logs = await getLogs(LASNA_RPC, from, head, { address: SYSTEM, topics: [[T0.blacklist, T0.reverted]] });
  const lastDark = new Map<string, number>();
  const revertCount = new Map<string, number>();
  let blackouts = 0;
  let reverts = 0;
  // Defib's own demo patients are left out, so every number here is about other people's contracts.
  const ours = new Set(
    Object.entries(manifest.patients as Record<string, { role: string }>)
      .filter(([, m]) => m.role !== "outside")
      .map(([a]) => a),
  );
  for (const l of logs) {
    const who = topicAddr(l.topics[1]);
    if (ours.has(who)) continue;
    const b = parseInt(l.blockNumber, 16);
    if (l.topics[0] === T0.blacklist) {
      blackouts++;
      lastDark.set(who, Math.max(b, lastDark.get(who) ?? 0));
    } else {
      reverts++;
      revertCount.set(who, (revertCount.get(who) ?? 0) + 1);
    }
  }
  const headTime = await blockTime(LASNA_RPC, head);
  const both = [...lastDark.keys()].filter((a) => revertCount.has(a));
  const reverters: DarkReverter[] = both
    .map((a) => ({
      address: a,
      reverts: revertCount.get(a) ?? 0,
      darkBlock: lastDark.get(a) ?? 0,
      // Lasna runs ~1 s blocks; exact enough for "3 h ago"
      darkTime: headTime - (head - (lastDark.get(a) ?? head)),
    }))
    .sort((x, y) => y.darkBlock - x.darkBlock);
  return {
    head,
    headTime,
    hours,
    blackouts,
    contractsDark: lastDark.size,
    contractsDarkAfterReverting: both.length,
    reverts,
    revertingContracts: revertCount.size,
    reverters,
  };
}
