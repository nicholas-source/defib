#!/usr/bin/env bash
# Deploy and admit a fresh trio of demo patients under the existing Defib, then ping them until
# each one goes dark. Usage: scripts/trio.sh <tag> [pings]
#   healthy  reacts to every ping with a heartbeat callback   -> Defib should FUND
#   silent   reacts but never produces a callback             -> Defib should ESCALATE (test dose)
#   broken   reverts on every ping                            -> Defib should HOLD
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ./.env; set +a

TAG=${1:?tag}
PINGS=${2:-6}
DEST_FILE=deployments/sepolia.json
DEST_RPC=https://ethereum-sepolia-rpc.publicnode.com
DEST_ID=11155111
PROXY=0xAa14d9Cd0f788Ca23d11805986C1d8bd035D23b4
LASNA=https://lasna-rpc.rnk.dev/
SYSTEM=0x8888888888888888888888888888888888888888
RESERVE=${RESERVE:-0.02ether}
BUDGET=${BUDGET:-500000000000000000}
DOSE=${DOSE:-200000000000000000}
OUT=deployments/trio-$TAG.json
[ -f "$OUT" ] || echo '{}' > "$OUT"

g() { python3 -c "import json;print(json.load(open('$1')).get('$2',''))"; }
put() { python3 -c "import json;d=json.load(open('$OUT'));d['$1']='$2';json.dump(d,open('$OUT','w'),indent=2)"; }
DEFIB=$(g $DEST_FILE Defib)
PING=$(g $DEST_FILE PingSource)

deploy_patient() { # name broken
  if [ -n "$(g "$OUT" "$1")" ]; then return 0; fi
  local j
  j=$(cd contracts && forge create src/demo/Patient.sol:Patient --broadcast --json --rpc-url $LASNA --chain-id 5318007 \
      --private-key "$DEPLOYER_PRIVATE_KEY" --constructor-args $DEST_ID "$PING" "$2" 2>&1) || { echo "deploy $1 failed" >&2; exit 1; }
  put "$1" "$(printf '%s' "$j" | python3 -c "import json,sys,re;m=re.findall(r'\{[^{}]*\"deployedTo\"[^{}]*\}',sys.stdin.read());print(json.loads(m[-1])['deployedTo'])")"
}
tx() { cast send "$@" --private-key "$DEPLOYER_PRIVATE_KEY" --json | python3 -c "import json,sys;d=json.load(sys.stdin);assert d['status']=='0x1',d;print(d['transactionHash'])"; }

deploy_patient healthy false
deploy_patient silent false
deploy_patient broken true
H=$(g "$OUT" healthy); S=$(g "$OUT" silent); B=$(g "$OUT" broken)
echo "healthy=$H silent=$S broken=$B"

if [ -z "$(g "$OUT" sink)" ]; then
  j=$(cd contracts && forge create src/demo/PatientSink.sol:PatientSink --broadcast --json --rpc-url $DEST_RPC \
      --chain-id $DEST_ID --private-key "$DEPLOYER_PRIVATE_KEY" --value 0.005ether --constructor-args $PROXY "$H" 2>&1)
  put sink "$(printf '%s' "$j" | python3 -c "import json,sys,re;m=re.findall(r'\{[^{}]*\"deployedTo\"[^{}]*\}',sys.stdin.read());print(json.loads(m[-1])['deployedTo'])")"
  tx "$H" "setSink(address)" "$(g "$OUT" sink)" --rpc-url $LASNA >/dev/null
fi

for p in healthy silent broken; do
  if [ -z "$(g "$OUT" "admit_$p")" ]; then
    A=$(g "$OUT" $p)
    tx $SYSTEM "depositTo(address)" "$A" --value "$RESERVE" --rpc-url $LASNA >/dev/null
    put "admit_$p" "$(tx "$DEFIB" "admit(address,uint96,uint96)" "$A" "$BUDGET" "$DOSE" --rpc-url $LASNA)"
  fi
done

if [ "$PINGS" = "0" ]; then echo "admitted; not pinging (PINGS=0)"; cat "$OUT"; exit 0; fi
echo "pinging each patient $PINGS times from Ethereum Sepolia"
for p in broken silent healthy; do
  put "ping_$p" "$(tx "$PING" "pingMany(address,uint256)" "$(g "$OUT" $p)" "$PINGS" --rpc-url $DEST_RPC)"
done
cat "$OUT"
