"""Write parity vectors (real dataset rows -> features -> integer score) for the Solidity tests."""
import json
from features import extract
from train import int_score

w = json.load(open("weights.json"))
q = (w["W1"], w["b1"], w["W2"], w["b2"])
rows = json.load(open("data/dataset.json"))["rows"]
pick = [r for r in rows if r["raw"][0] == 0][:40]
out = []
for r in pick:
    rv, cb, bl, ep, debt = r["raw"]
    f = extract(rv, cb, bl, ep, debt)
    assert f == r["features"]
    out.append({"a_reverts": rv, "b_callbacks": cb, "c_blackouts": bl, "d_epochBlocks": ep, "e_debt": str(debt),
                "f_score": str(int_score(q, f))})
json.dump({"escalate_at": w["escalate_at"], "vectors": out}, open("../contracts/test/vectors.json", "w"), indent=1)
print(len(out), "vectors")
