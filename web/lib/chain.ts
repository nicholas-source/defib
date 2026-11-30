import "server-only";

export const LASNA_RPC = "https://lasna-rpc.rnk.dev/";
export const SEPOLIA_RPC = "https://ethereum-sepolia-rpc.publicnode.com";
export const SYSTEM = "0x8888888888888888888888888888888888888888";
export const REACTIVE_IGNORE = "0xa65f96fc951c35ead38878e0f0b7a3c744a6f5ccc1476b313353ce31712313ad";

export const T0 = {
  blacklist: "0x930136576d6bd679046e0c2e6212ce4cacec0401db71e9a27f906d2bab5e08f3",
  whitelist: "0xc91181be4112cf78026ec1c30b4f5ecac00faa44c8d5e9523e08325cf186d8a7",
  paymentFailure: "0xade428889ac75005bd70004e1b1e262be6bf4f97bad5827315a7d58261a6dac7",
  reverted: "0xe2ec81387b5c5afbb48878517c28d6f4edf6cb496a562e787d18ea8fca1da316",
  callbackRequest: "0xef94dbc611c4b95bf4b8ba34b413972180c2faf26fbb480befacedd83e07b133",
  // Defib.Incident(address,uint8,int256,uint256,uint256,uint256,int256[6])
  incident: "0x4c5925d4720a16c72702ba706e34146f7758e85faa82019887c013945eeb5774",
  // Defib.Admitted(address,uint256,uint256)
  admitted: "0xf5131ced55b0acaf544756b84f53407bb074315875a8dca372802b3f1d7180c8",
  // DefibPager.Paged(uint256,address,uint8,int256,uint256,uint256,uint256)
  paged: "0x2669f63128e3739b56ea5d67caa84e4513484f42efedc6626d1c346217c66958",
};

const MAX_RANGE = 30_000; // Lasna node limit for eth_getLogs

export type RawLog = {
  address: string;
  topics: string[];
  data: string;
  blockNumber: string;
  transactionHash: string;
  logIndex: string;
  blockTimestamp?: string;
};

export async function rpc<T>(url: string, method: string, params: unknown[]): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        cache: "no-store",
      });
      const body = await res.json();
      if (body.error) throw new Error(`${method}: ${body.error.message}`);
      return body.result as T;
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 400 * (i + 1)));
    }
  }
  throw lastErr;
}

export async function blockNumber(url: string): Promise<number> {
  return parseInt(await rpc<string>(url, "eth_blockNumber", []), 16);
}

export async function getLogs(
  url: string,
  from: number,
  to: number,
  filter: { address?: string; topics?: (string | string[] | null)[] },
): Promise<RawLog[]> {
  const ranges: [number, number][] = [];
  for (let lo = from; lo <= to; lo += MAX_RANGE) ranges.push([lo, Math.min(lo + MAX_RANGE - 1, to)]);
  const parts = await Promise.all(
    ranges.map(([lo, hi]) =>
      rpc<RawLog[]>(url, "eth_getLogs", [{ fromBlock: hex(lo), toBlock: hex(hi), ...filter }]),
    ),
  );
  return parts.flat();
}

export async function blockTime(url: string, n: number): Promise<number> {
  const b = await rpc<{ timestamp: string }>(url, "eth_getBlockByNumber", [hex(n), false]);
  return parseInt(b.timestamp, 16);
}

export async function call(url: string, to: string, data: string): Promise<string> {
  return rpc<string>(url, "eth_call", [{ to, data }, "latest"]);
}

export function hex(n: number) {
  return "0x" + n.toString(16);
}

export function pad(addr: string) {
  return "0x" + addr.slice(2).toLowerCase().padStart(64, "0");
}

export function topicAddr(t: string) {
  return "0x" + t.slice(-40).toLowerCase();
}

export function words(data: string): bigint[] {
  const h = data.startsWith("0x") ? data.slice(2) : data;
  const out: bigint[] = [];
  for (let i = 0; i + 64 <= h.length; i += 64) out.push(BigInt("0x" + h.slice(i, i + 64)));
  return out;
}

export function signed(w: bigint): bigint {
  return w >= 1n << 255n ? w - (1n << 256n) : w;
}

/** debt(address) / reserves(address) on the system contract or a callback proxy */
export async function ledger(url: string, holder: string, target: string) {
  const arg = pad(target).slice(2);
  const [d, r] = await Promise.all([
    call(url, holder, "0x9b6c56ec" + arg), // debt(address)
    call(url, holder, "0xd66bd524" + arg), // reserves(address)
  ]);
  return { debt: BigInt(d === "0x" ? 0 : d), reserves: BigInt(r === "0x" ? 0 : r) };
}
