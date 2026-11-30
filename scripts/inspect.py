#!/usr/bin/env python3
"""Print the Reactive-side story of a deployment: system events for each patient and Defib's decisions.

Usage: scripts/inspect.py deployments/<dest>.json [lookback_blocks]
"""
import json
import sys
import urllib.request

RPC = "https://lasna-rpc.rnk.dev/"
SYSTEM = "0x8888888888888888888888888888888888888888"
T = {
    "0x930136576d6bd679046e0c2e6212ce4cacec0401db71e9a27f906d2bab5e08f3": "BlacklistContract",
    "0xc91181be4112cf78026ec1c30b4f5ecac00faa44c8d5e9523e08325cf186d8a7": "WhitelistContract",
    "0xade428889ac75005bd70004e1b1e262be6bf4f97bad5827315a7d58261a6dac7": "PaymentFailure",
    "0xe2ec81387b5c5afbb48878517c28d6f4edf6cb496a562e787d18ea8fca1da316": "ReactiveContractReverted",
    "0xef94dbc611c4b95bf4b8ba34b413972180c2faf26fbb480befacedd83e07b133": "CallbackRequest",
}
VERDICT = ["FUND", "ESCALATE", "HOLD"]


def rpc(method, params):
    req = urllib.request.Request(RPC, data=json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params}).encode(),
                                 headers={"content-type": "application/json"})
    out = json.load(urllib.request.urlopen(req, timeout=60))
    if "error" in out:
        raise RuntimeError(out["error"])
    return out["result"]


def pad(a):
    return "0x" + a[2:].lower().rjust(64, "0")


def logs(frm, to, address=None, topics=None):
    out = []
    for lo in range(frm, to + 1, 30000):
        q = {"fromBlock": hex(lo), "toBlock": hex(min(lo + 29999, to))}
        if address:
            q["address"] = address
        if topics:
            q["topics"] = topics
        out += rpc("eth_getLogs", [q])
    return out


def main():
    d = json.load(open(sys.argv[1]))
    if "Defib" not in d:
        d["Defib"] = json.load(open("deployments/sepolia.json"))["Defib"]
    back = int(sys.argv[2]) if len(sys.argv) > 2 else 3600
    head = int(rpc("eth_blockNumber", []), 16)
    frm = head - back
    skip = {"Defib", "DefibPager", "PingSource", "PatientSink", "sink"}
    patients = {k: v.lower() for k, v in d.items()
                if isinstance(v, str) and len(v) == 42 and k not in skip and not k.startswith("DefibPager")}
    rows = []
    for name, addr in patients.items():
        for t0, ev in T.items():
            pos = [t0, None, pad(addr)] if ev == "CallbackRequest" else [t0, pad(addr)]
            for lg in logs(frm, head, SYSTEM, pos):
                rows.append((int(lg["blockNumber"], 16), int(lg["logIndex"], 16), name, ev, lg["transactionHash"]))
    defib = d["Defib"].lower()
    for lg in logs(frm, head, defib):
        t = lg["topics"]
        if len(t) >= 3 and len(lg["data"]) > 2:
            who = "0x" + t[1][-40:]
            name = next((n for n, a in patients.items() if a == who), who)
            v = int(t[2], 16)
            words = [lg["data"][2 + i:66 + i] for i in range(0, len(lg["data"]) - 2, 64)]
            score = int(words[0], 16)
            if score >= 2 ** 255:
                score -= 2 ** 256
            debt, paid = int(words[1], 16), int(words[2], 16)
            ev = f"Defib Incident {VERDICT[v] if v < 3 else v} score={score / 1e6:+.3f} debt={debt / 1e18:.4f} paid={paid / 1e18:.4f}"
        else:
            name, ev = "Defib", "event " + t[0][:10]
        rows.append((int(lg["blockNumber"], 16), int(lg["logIndex"], 16), name, ev, lg["transactionHash"]))
    for blk, _, name, ev, tx in sorted(rows):
        print(f"{blk}  {name:15s} {ev:60s} {tx}")
    print(f"head={head}, scanned {back} blocks")


if __name__ == "__main__":
    main()
