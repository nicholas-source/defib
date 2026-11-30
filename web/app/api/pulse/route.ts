import { handleSchedule } from "@vercel/schedules";
import { createWalletClient, http, parseAbi } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";

/**
 * The pinger. Every 30 minutes Vercel's scheduler (and nothing else: this function has no public URL)
 * sends one ping on Ethereum Sepolia to the Heartbeat and Silent patients of run t2. Their reactions run
 * on Reactive Lasna; when their reserves run out, Defib decides on its own. This never touches Defib.
 * The key belongs to a dedicated wallet holding a little Sepolia ETH, stored as an encrypted env var.
 */
const PING_SOURCE = "0x95AaFd5bF151996E12c84DCb2a01D427AFACb8AC";
const PATIENTS = {
  heartbeat: "0x640097F462738D3B50f065A4357Da67Fd8e1e98F",
  silent: "0x2dc46202aB8847a860263d91b057d50b36bd66fa",
} as const;
const ABI = parseAbi(["function ping(address patient_)"]);

export const POST = handleSchedule(async (meta) => {
  const key = process.env.PINGER_PRIVATE_KEY as `0x${string}` | undefined;
  if (!key) throw new Error("PINGER_PRIVATE_KEY is not set");
  // after an outage every missed run is delivered; only the recent ones are worth a ping
  if (Date.now() - meta.scheduledAt.getTime() > 20 * 60_000) return;
  const wallet = createWalletClient({
    account: privateKeyToAccount(key),
    chain: sepolia,
    transport: http("https://ethereum-sepolia-rpc.publicnode.com"),
  });
  for (const [name, patient] of Object.entries(PATIENTS)) {
    const hash = await wallet.writeContract({ address: PING_SOURCE, abi: ABI, functionName: "ping", args: [patient] });
    console.log(`pulse ${meta.executionId}: ${name} ping ${hash}`);
  }
});
