export function react(wei: string | bigint, digits = 4) {
  const v = Number(BigInt(wei)) / 1e18;
  return v.toFixed(digits);
}

export function short(a: string) {
  return a.slice(0, 6) + "…" + a.slice(-4);
}

export function ago(seconds: number) {
  if (seconds < 60) return `${Math.max(0, Math.round(seconds))} s ago`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)} h ago`;
  return `${Math.round(seconds / 86400)} d ago`;
}

export const LASNA_TX = (h: string) => `https://lasna.reactscan.net/tx/${h}`;
export const LASNA_ADDR = (a: string) => `https://lasna.reactscan.net/address/${a}`;
export const SEPOLIA_TX = (h: string) => `https://sepolia.etherscan.io/tx/${h}`;
export const SEPOLIA_ADDR = (a: string) => `https://sepolia.etherscan.io/address/${a}`;
