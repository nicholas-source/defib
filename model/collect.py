"""Collect Reactive Network system-contract logs (Omni era) into JSONL.

Usage: python model/collect.py <network: lasna|mainnet> <out.jsonl> [from_block]
Reads with eth_getLogs in 30,000-block windows (the node's maximum).
"""
import json, sys, time, urllib.request

RPCS = {"lasna": "https://lasna-rpc.rnk.dev/", "mainnet": "https://mainnet-rpc.rnk.dev/"}
TOPICS = {
    "0x930136576d6bd679046e0c2e6212ce4cacec0401db71e9a27f906d2bab5e08f3": "BlacklistContract",
    "0xc91181be4112cf78026ec1c30b4f5ecac00faa44c8d5e9523e08325cf186d8a7": "WhitelistContract",
    "0xade428889ac75005bd70004e1b1e262be6bf4f97bad5827315a7d58261a6dac7": "PaymentFailure",
    "0xe2ec81387b5c5afbb48878517c28d6f4edf6cb496a562e787d18ea8fca1da316": "ReactiveContractReverted",
    "0xef94dbc611c4b95bf4b8ba34b413972180c2faf26fbb480befacedd83e07b133": "CallbackRequest",
    "0xc10efa04ec3c0cf80c1776fbd473f14f41fd73580045dc415ce3abb7a478d817": "CallbackPosted",
    "0xe9b38458922e1af481b2244c7c2bb32e465e90c352946042d2a09472fad6c246": "Subscribe",
    "0x15fca4b8348be4e206988055f4ba52d98f0ba260e633cf0968042fcfb004a944": "Unsubscribe",
}
STEP = 30000


def rpc(url, method, params, tries=6):
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params}).encode()
    for i in range(tries):
        try:
            req = urllib.request.Request(url, data=body, headers={"content-type": "application/json"})
            out = json.load(urllib.request.urlopen(req, timeout=90))
            if "error" in out:
                raise RuntimeError(out["error"])
            return out["result"]
        except Exception as e:  # retry transient errors
            if i == tries - 1:
                raise
            time.sleep(2 * (i + 1))


def block_ts(url, n):
    return int(rpc(url, "eth_getBlockByNumber", [hex(n), False])["timestamp"], 16)


def main():
    net, out_path = sys.argv[1], sys.argv[2]
    url = RPCS[net]
    head = int(rpc(url, "eth_blockNumber", []), 16)
    start = int(sys.argv[3]) if len(sys.argv) > 3 else 0
    n = 0
    with open(out_path, "a") as f:
        for lo in range(start, head + 1, STEP):
            hi = min(lo + STEP - 1, head)
            logs = rpc(url, "eth_getLogs", [{"fromBlock": hex(lo), "toBlock": hex(hi), "topics": [list(TOPICS)]}])
            for lg in logs:
                f.write(json.dumps({
                    "event": TOPICS[lg["topics"][0]],
                    "address": lg["address"].lower(),
                    "block": int(lg["blockNumber"], 16),
                    "tx": lg["transactionHash"],
                    "logIndex": int(lg["logIndex"], 16),
                    "topics": lg["topics"],
                    "data": lg["data"],
                }) + "\n")
            n += len(logs)
            if (lo // STEP) % 20 == 0:
                print(f"{net} {lo}/{head} logs={n}", flush=True)
    print(f"done {net} head={head} logs={n} ts_head={block_ts(url, head)}", flush=True)


if __name__ == "__main__":
    main()
