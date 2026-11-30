#!/usr/bin/env bash
# Deploy Defib and the demo patients. Idempotent: each step is skipped when its address is already
# recorded in deployments/<DEST>.json. Usage: scripts/deploy.sh [base|sepolia]
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ./.env; set +a

DEST="${1:-base}"
LASNA_RPC=https://lasna-rpc.rnk.dev/
case "$DEST" in
  base)    DEST_RPC=https://sepolia.base.org; DEST_ID=84532; PROXY=0x476F44b11F5C942c58f4c8E3d0300E5710743585 ;;
  sepolia) DEST_RPC=https://ethereum-sepolia-rpc.publicnode.com; DEST_ID=11155111; PROXY=0xAa14d9Cd0f788Ca23d11805986C1d8bd035D23b4 ;;
  *) echo "unknown destination $DEST" >&2; exit 1 ;;
esac
SYSTEM=0x8888888888888888888888888888888888888888
OUT="deployments/$DEST.json"
mkdir -p deployments
[ -f "$OUT" ] || echo '{}' > "$OUT"

DEFIB_FUND="${DEFIB_FUND:-2ether}"        # Defib's own balance: pays its reactions and revivals
PAGER_FUND="${PAGER_FUND:-0.002ether}"    # pager pays the Base Sepolia callback proxy
SINK_FUND="${SINK_FUND:-0.002ether}"
PATIENT_RESERVE="${PATIENT_RESERVE:-0.05ether}"
BUDGET="${BUDGET:-1000000000000000000}"   # 1 lREACT per patient
DOSE="${DOSE:-200000000000000000}"        # 0.2 lREACT on top of the debt

get() { python3 -c "import json,sys;print(json.load(open('$OUT')).get('$1',''))"; }
put() { python3 -c "import json;d=json.load(open('$OUT'));d['$1']='$2';json.dump(d,open('$OUT','w'),indent=2)"; }

create() { # name rpc chainid value contract [args...]
  local name=$1 rpc=$2 cid=$3 value=$4 contract=$5; shift 5
  if [ -n "$(get "$name")" ]; then echo "  $name = $(get "$name") (kept)"; return; fi
  local extra=()
  [ "$cid" = "5318007" ] && extra=(--verify --verifier sourcify)
  local args=()
  [ $# -gt 0 ] && args=(--constructor-args "$@")
  local j addr tx
  j=$(cd contracts && forge create "$contract" --broadcast --json --rpc-url "$rpc" --chain-id "$cid" \
        --private-key "$DEPLOYER_PRIVATE_KEY" --value "$value" ${extra[@]+"${extra[@]}"} ${args[@]+"${args[@]}"} 2>&1)
  addr=$(printf '%s' "$j" | python3 -c "import json,sys,re;t=sys.stdin.read();m=re.findall(r'\{[^{}]*\"deployedTo\"[^{}]*\}',t);assert m,t[-800:];d=json.loads(m[-1]);print(d['deployedTo'],d['transactionHash'])")
  tx=${addr#* }; addr=${addr% *}
  put "$name" "$addr"; put "${name}_tx" "$tx"
  echo "  $name = $addr"
}

send() { # label rpc to sig [args...] ; extra: VALUE env
  local label=$1 rpc=$2 to=$3; shift 3
  if [ -n "$(get "$label")" ]; then echo "  $label done (kept)"; return; fi
  local tx
  tx=$(cast send "$to" "$@" --value "${VALUE:-0}" --private-key "$DEPLOYER_PRIVATE_KEY" --rpc-url "$rpc" --json \
       | python3 -c "import json,sys;d=json.load(sys.stdin);assert d['status']=='0x1',d;print(d['transactionHash'])")
  put "$label" "$tx"
  echo "  $label tx $tx"
}

echo "== origin + destination on $DEST ($DEST_ID)"
create PingSource "$DEST_RPC" "$DEST_ID" 0 src/demo/PingSource.sol:PingSource

echo "== Lasna: Defib"
create Defib "$LASNA_RPC" 5318007 "$DEFIB_FUND" src/Defib.sol:Defib "$DEST_ID"
DEFIB=$(get Defib)

echo "== $DEST: DefibPager"
create DefibPager "$DEST_RPC" "$DEST_ID" "$PAGER_FUND" src/DefibPager.sol:DefibPager "$PROXY" "$DEFIB"
send setPager "$LASNA_RPC" "$DEFIB" "setPager(address)" "$(get DefibPager)"

echo "== Lasna: demo patients"
PING=$(get PingSource)
create PatientHealthy "$LASNA_RPC" 5318007 0 src/demo/Patient.sol:Patient "$DEST_ID" "$PING" false
create PatientBroken "$LASNA_RPC" 5318007 0 src/demo/Patient.sol:Patient "$DEST_ID" "$PING" true
create PatientSink "$DEST_RPC" "$DEST_ID" "$SINK_FUND" src/demo/PatientSink.sol:PatientSink "$PROXY" "$(get PatientHealthy)"
send setSink "$LASNA_RPC" "$(get PatientHealthy)" "setSink(address)" "$(get PatientSink)"

echo "== Lasna: reserves and admission"
VALUE=$PATIENT_RESERVE send reserveHealthy "$LASNA_RPC" "$SYSTEM" "depositTo(address)" "$(get PatientHealthy)"
VALUE=$PATIENT_RESERVE send reserveBroken "$LASNA_RPC" "$SYSTEM" "depositTo(address)" "$(get PatientBroken)"
send admitHealthy "$LASNA_RPC" "$DEFIB" "admit(address,uint96,uint96)" "$(get PatientHealthy)" "$BUDGET" "$DOSE"
send admitBroken "$LASNA_RPC" "$DEFIB" "admit(address,uint96,uint96)" "$(get PatientBroken)" "$BUDGET" "$DOSE"

echo "== done: $OUT"
cat "$OUT"
