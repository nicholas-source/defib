#!/usr/bin/env python3
"""Build web/data/manifest.json from deployments/ and the model artifacts."""
import glob
import json
import subprocess

dep = json.load(open("deployments/sepolia.json"))


def block_of(tx, rpc):
    out = subprocess.run(["cast", "receipt", tx, "blockNumber", "--rpc-url", rpc], capture_output=True, text=True)
    return int(out.stdout.strip())


LASNA = "https://lasna-rpc.rnk.dev/"
SEPOLIA = "https://ethereum-sepolia-rpc.publicnode.com"
patients = {
    dep["PatientHealthy"].lower(): {"name": "Heartbeat", "run": "first run", "role": "healthy"},
    dep["PatientBroken"].lower(): {"name": "Broken", "run": "first run", "role": "broken"},
}
for path in sorted(glob.glob("deployments/trio-*.json")):
    t = json.load(open(path))
    tag = path.split("trio-")[1].split(".")[0]
    for role, name in (("healthy", "Heartbeat"), ("silent", "Silent"), ("broken", "Broken")):
        if role in t:
            patients[t[role].lower()] = {"name": name, "run": f"run {tag}", "role": role}

# contracts deployed by other builders that Defib was asked to watch
try:
    for addr in json.load(open("deployments/strangers.json")):
        patients.setdefault(addr.lower(), {"name": "Outside contract", "run": "not ours", "role": "outside"})
except FileNotFoundError:
    pass

manifest = {
    "defib": dep["Defib"],
    "defibBlock": block_of(dep["Defib_tx"], LASNA),
    "pager": dep["DefibPager"],
    "pagerBlock": block_of(dep["DefibPager_tx"], SEPOLIA),
    "pingSource": dep["PingSource"],
    "destChainId": 11155111,
    "patients": patients,
    "report": json.load(open("model/report.json")),
    "weights": json.load(open("model/weights.json")),
}
json.dump(manifest, open("web/data/manifest.json", "w"), indent=1)
print("patients:", len(patients), "defibBlock", manifest["defibBlock"], "pagerBlock", manifest["pagerBlock"])
