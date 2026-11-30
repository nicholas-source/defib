import manifest from "@/data/manifest.json";

/** Integer port of DefibFeatures.sol + DefibModel.sol (bit-exact with model/train.py). */

const SCALE = 1_000_000n;
const W = manifest.weights as { W1: number[][]; b1: number[]; W2: number[]; b2: number; escalate_at: number };

export const ESCALATE_AT = BigInt(W.escalate_at);
export const FEATURE_NAMES = ["Reverts", "Callbacks", "Revert share", "Earlier blackouts", "Minutes funded", "Debt"];

export type Verdict = "FUND" | "ESCALATE" | "HOLD";
export const VERDICTS: Verdict[] = ["FUND", "ESCALATE", "HOLD"];

export function lg(x: bigint): bigint {
  const y = x + 1n;
  const n = BigInt(y.toString(2).length - 1);
  const p = 1n << n;
  return n * SCALE + ((y - p) * SCALE) / p;
}

export function extract(reverts: bigint, callbacks: bigint, blackouts: bigint, epochBlocks: bigint, debtWei: bigint) {
  return [
    lg(reverts),
    lg(callbacks),
    (reverts * SCALE) / (reverts + callbacks + 1n),
    lg(blackouts),
    lg(epochBlocks / 60n),
    lg(debtWei / 10n ** 12n),
  ];
}

/** Solidity-style truncating division for signed bigints. BigInt division already truncates. */
export function score(f: bigint[]): bigint {
  let o = BigInt(W.b2);
  for (let j = 0; j < W.b1.length; j++) {
    let a = BigInt(W.b1[j]);
    for (let i = 0; i < 6; i++) a += (BigInt(W.W1[j][i]) * f[i]) / SCALE;
    if (a > 0n) o += (BigInt(W.W2[j]) * a) / SCALE;
  }
  return o;
}

export function decide(reverts: bigint, s: bigint): Verdict {
  if (reverts > 0n) return "HOLD";
  return s >= ESCALATE_AT ? "ESCALATE" : "FUND";
}
