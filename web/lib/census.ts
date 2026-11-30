import "server-only";
import { LASNA_RPC, SYSTEM, T0, blockNumber, getLogs, topicAddr } from "./chain";

export type Census = {
  head: number;
  hours: number;
  blackouts: number;
  contractsDark: number;
  contractsDarkAfterReverting: number;
  reverts: number;
  revertingContracts: number;
};

/** Network-wide view of Lasna: who went dark in the last day, and how many of them were reverting. */
export async function census(hours = 24): Promise<Census> {
  const head = await blockNumber(LASNA_RPC);
  const from = head - hours * 3600;
  const logs = await getLogs(LASNA_RPC, from, head, { address: SYSTEM, topics: [[T0.blacklist, T0.reverted]] });
  const dark = new Set<string>();
  const reverting = new Set<string>();
  let blackouts = 0;
  let reverts = 0;
  for (const l of logs) {
    const who = topicAddr(l.topics[1]);
    if (l.topics[0] === T0.blacklist) {
      blackouts++;
      dark.add(who);
    } else {
      reverts++;
      reverting.add(who);
    }
  }
  const both = [...dark].filter((a) => reverting.has(a)).length;
  return {
    head,
    hours,
    blackouts,
    contractsDark: dark.size,
    contractsDarkAfterReverting: both,
    reverts,
    revertingContracts: reverting.size,
  };
}
