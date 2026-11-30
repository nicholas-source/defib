"""Turn collected system logs into (features, label) rows, one per blackout.

A blackout is a BlacklistContract event from the system contract. Features describe
the contract's behaviour in the funding epoch that just ended. The label looks at the
epoch that follows the next WhitelistContract (someone paid the debt):
  wasted = 1 if that paid epoch produced no callback but did produce reverts,
           or produced no callback and blacked out again within HORIZON blocks.
Blackouts that were never paid off are unlabelled; they are kept for inference only.
"""
import json, sys, collections
from features import extract

SYSTEM = "0x8888888888888888888888888888888888888888"
HORIZON = 6 * 3600  # Reactive blocks (~1 s each)


def addr(topic):
    return "0x" + topic[-40:]


def load(path):
    per = collections.defaultdict(list)
    for line in open(path):
        e = json.loads(line)
        if e["address"] != SYSTEM:
            continue
        ev, t = e["event"], e["topics"]
        if ev in ("BlacklistContract", "WhitelistContract", "ReactiveContractReverted", "PaymentFailure"):
            c = addr(t[1])
        elif ev == "CallbackRequest":
            c = addr(t[2])
        elif ev == "Subscribe":
            c = addr(t[1])
        else:
            continue
        amt = int(t[2], 16) if ev == "PaymentFailure" else 0
        per[c].append((e["block"], e["logIndex"], ev, amt, e["tx"]))
    for c in per:
        per[c].sort()
    return per


def rows_for(contract, evs, head):
    rows = []
    epoch_start = evs[0][0]
    reverts = callbacks = blackouts = 0
    pending_debt = 0
    for i, (blk, _, ev, amt, tx) in enumerate(evs):
        if ev == "ReactiveContractReverted":
            reverts += 1
        elif ev == "CallbackRequest":
            callbacks += 1
        elif ev == "PaymentFailure":
            pending_debt = amt
        elif ev == "WhitelistContract":
            epoch_start, reverts, callbacks = blk, 0, 0
        elif ev == "BlacklistContract":
            f = extract(reverts, callbacks, blackouts, blk - epoch_start, pending_debt)
            label, paid_at = label_after(evs, i, head)
            rows.append({"contract": contract, "block": blk, "tx": tx, "features": f,
                         "raw": [reverts, callbacks, blackouts, blk - epoch_start, pending_debt],
                         "label": label, "paid_at": paid_at})
            blackouts += 1
    return rows


def label_after(evs, i, head):
    # find the payment that revived it
    j = i + 1
    while j < len(evs) and evs[j][2] != "WhitelistContract":
        if evs[j][2] == "BlacklistContract":
            return None, None
        j += 1
    if j >= len(evs):
        return None, None
    paid = evs[j][0]
    if head - paid < HORIZON:
        return None, paid  # too recent to judge
    rv = cb = 0
    reblack = False
    for blk, _, ev, _, _ in evs[j + 1:]:
        if blk - paid > HORIZON:
            break
        if ev == "ReactiveContractReverted":
            rv += 1
        elif ev == "CallbackRequest":
            cb += 1
        elif ev == "BlacklistContract":
            reblack = True
            break
    wasted = int(cb == 0 and (rv > 0 or reblack))
    return wasted, paid


def main():
    path, out = sys.argv[1], sys.argv[2]
    per = load(path)
    head = max(e[0] for v in per.values() for e in v)
    rows = []
    for c, evs in per.items():
        rows += rows_for(c, evs, head)
    json.dump({"head": head, "rows": rows}, open(out, "w"))
    lab = [r for r in rows if r["label"] is not None]
    print(f"contracts={len(per)} blackouts={len(rows)} labelled={len(lab)} "
          f"wasted={sum(r['label'] for r in lab)} distinct_labelled_contracts={len(set(r['contract'] for r in lab))}")


if __name__ == "__main__":
    main()
