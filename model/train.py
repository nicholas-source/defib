"""Train the Defib triage network and export it as integer Solidity.

Policy enforced on-chain by contracts/src/Defib.sol:
  1. reverts since last funding > 0   -> HOLD      (proven: react() is failing; money would burn)
  2. otherwise the network scores the blackout:
       logit >= ESCALATE_AT             -> ESCALATE  (revive with a test dose only, flag the owner)
       logit <  ESCALATE_AT             -> FUND      (revive with the full dose)

The network only sees blackouts with zero reverts, the cases the rule cannot decide.
Network: 6 inputs -> 8 ReLU -> 1 logit ("this top-up will be wasted").
Inputs 0 and 2 (reverts, revert share) are always zero in that subset; their weights are 0.
Evaluation is grouped by contract: no contract is in both train and test.

Outputs: contracts/src/DefibModel.sol, model/weights.json, model/report.json
"""
import json
import sys

import numpy as np

from features import NAMES

H = 8
SCALE = 1_000_000
USED = [1, 3, 4, 5]  # callbacks, prior_blackouts, epoch_minutes, debt_ureact
ESCALATE_SHARE = 0.10  # riskiest 10% of revert-free blackouts get a test dose
SEEDS = 5


def load(path):
    rows = [r for r in json.load(open(path))["rows"] if r["label"] is not None]
    X = np.array([r["features"] for r in rows], dtype=float) / SCALE
    y = np.array([r["label"] for r in rows], dtype=float)
    g = np.array([r["contract"] for r in rows])
    raw = np.array([r["raw"] for r in rows])
    counts = {c: int((g == c).sum()) for c in set(g)}
    # one busy contract has 64 blackouts; cap each contract at ~5 rows of weight
    w = np.array([min(1.0, 5.0 / counts[c]) for c in g])
    return rows, X, y, g, w, raw


def fit(X, y, w, seed, l2=3e-3, epochs=4000, lr=0.01):
    r = np.random.default_rng(seed)
    mu, sd = X.mean(0), X.std(0) + 1e-6
    Z = (X - mu) / sd
    P = [r.normal(0, 0.4, (H, X.shape[1])), np.zeros(H), r.normal(0, 0.4, H), np.zeros(1)]
    M = [np.zeros_like(p) for p in P]
    V = [np.zeros_like(p) for p in P]
    pos, neg = (w * y).sum(), (w * (1 - y)).sum()
    cw = np.where(y == 1, np.sqrt(neg / pos), 1.0) * w
    for t in range(1, epochs + 1):
        W1, b1, W2, b2 = P
        A = Z @ W1.T + b1
        Hh = np.maximum(A, 0)
        p = 1 / (1 + np.exp(-(Hh @ W2 + b2[0])))
        d = (p - y) * cw / cw.sum()
        dH = np.outer(d, W2) * (A > 0)
        G = [dH.T @ Z + l2 * W1, dH.sum(0), Hh.T @ d + l2 * W2, np.array([d.sum()])]
        for i in range(4):
            M[i] = 0.9 * M[i] + 0.1 * G[i]
            V[i] = 0.999 * V[i] + 0.001 * G[i] ** 2
            P[i] -= lr * (M[i] / (1 - 0.9 ** t)) / (np.sqrt(V[i] / (1 - 0.999 ** t)) + 1e-8)
    W1, b1, W2, b2 = P
    # fold standardisation into layer 1 so the chain feeds raw features
    return W1 / sd, b1 - (W1 * mu / sd).sum(1), W2, float(b2[0])


def logit(m, X):
    W1, b1, W2, b2 = m
    return np.maximum(X @ W1.T + b1, 0) @ W2 + b2


def tdiv(a, b):
    q = abs(a) // abs(b)
    return q if (a >= 0) == (b > 0) else -q


def quantize(m):
    W1, b1, W2, b2 = m
    full = np.zeros((H, 6))
    full[:, USED] = W1
    return ([[int(round(v * SCALE)) for v in row] for row in full], [int(round(v * SCALE)) for v in b1],
            [int(round(v * SCALE)) for v in W2], int(round(b2 * SCALE)))


def int_score(q, f):
    """Bit-exact mirror of DefibModel.score (Solidity truncating division)."""
    W1, b1, W2, b2 = q
    o = b2
    for j in range(H):
        a = b1[j]
        for i in range(6):
            a += tdiv(W1[j][i] * f[i], SCALE)
        o += tdiv(W2[j] * max(a, 0), SCALE)
    return o


def grouped_folds(g, k=5, seed=7):
    cs = sorted(set(g))
    np.random.default_rng(seed).shuffle(cs)
    return [np.isin(g, cs[i::k]) for i in range(k)]


def auc(s, y):
    order = np.argsort(s, kind="stable")
    rank = np.empty(len(s))
    rank[order] = np.arange(len(s))
    pos = y == 1
    return float((rank[pos].sum() - pos.sum() * (pos.sum() - 1) / 2) / (pos.sum() * (~pos).sum()))


def policy_counts(verdict, y):
    out = {}
    for v in ("FUND", "ESCALATE", "HOLD"):
        m = verdict == v
        out[v] = {"wasted": int((m & (y == 1)).sum()), "good": int((m & (y == 0)).sum())}
    return out


def main():
    rows, X, y, g, w, raw = load(sys.argv[1])
    free = raw[:, 0] == 0  # no reverts in the epoch: the network decides
    Xs, ys, gs, ws = X[free][:, USED], y[free], g[free], w[free]

    # grouped cross-validation, out-of-fold scores
    oof = np.zeros(len(ys))
    for test in grouped_folds(gs):
        ms = [fit(Xs[~test], ys[~test], ws[~test], seed=s) for s in range(SEEDS)]
        oof[test] = np.mean([logit(m, Xs[test]) for m in ms], 0)
    cut = np.quantile(oof, 1 - ESCALATE_SHARE)
    v_cv = np.where(raw[:, 0] > 0, "HOLD", "FUND").astype(object)
    v_cv[np.where(free)[0][oof >= cut]] = "ESCALATE"
    single = {NAMES[c]: auc(-Xs[:, k] if NAMES[c] == "callbacks" else Xs[:, k], ys) for k, c in enumerate(USED)}

    rule_only = np.where(raw[:, 0] > 0, "HOLD", "FUND").astype(object)

    # final network: pick the seed whose fit on all revert-free data has the best in-sample AUC
    cands = [fit(Xs, ys, ws, seed=s) for s in range(SEEDS)]
    best = max(cands, key=lambda m: auc(logit(m, Xs), ys))
    q = quantize(best)
    ints = np.array([int_score(q, rows[i]["features"]) for i in np.where(free)[0]])
    escalate_at = int(np.quantile(ints, 1 - ESCALATE_SHARE))

    report = {
        "dataset": {"rows": len(y), "contracts": len(set(g)), "wasted": int(y.sum()),
                    "revert_free_rows": int(free.sum()), "revert_free_wasted": int(ys.sum())},
        "rule_only_hold_if_reverted": policy_counts(rule_only, y),
        "defib_policy_grouped_cv": policy_counts(v_cv, y),
        "network_auc_grouped_cv_revert_free": auc(oof, ys),
        "single_feature_auc_revert_free": single,
        "export": {
            "escalate_at_logit": escalate_at,
            "int_vs_float_max_abs_logit_err": float(np.abs(ints / SCALE - logit(best, Xs)).max()),
            "in_sample_auc": auc(ints, ys),
        },
        "notes": "Labels: a top-up is wasted if the paid epoch produced no callback and either reverted "
                 "or went dark again within 6 h. Counts are rows; grouped by contract for CV.",
    }
    json.dump(report, open("report.json", "w"), indent=2)
    json.dump({"features": NAMES, "scale": SCALE, "W1": q[0], "b1": q[1], "W2": q[2], "b2": q[3],
               "escalate_at": escalate_at}, open("weights.json", "w"), indent=2)
    write_sol(q, escalate_at)
    print(json.dumps(report, indent=2))


def write_sol(q, escalate_at):
    W1, b1, W2, b2 = q
    L = ["// SPDX-License-Identifier: MIT", "pragma solidity ^0.8.29;", "",
         "/// @notice Defib triage network. Generated by model/train.py from Lasna history; do not edit.",
         "/// 6 features -> 8 ReLU -> 1 logit (1e6 = 1.0). A higher logit means a top-up is more",
         "/// likely to be wasted. Only consulted when the patient has no reverts in the epoch.",
         "library DefibModel {",
         "    int256 internal constant SCALE = 1e6;",
         f"    int256 internal constant ESCALATE_AT = {escalate_at};", "",
         "    function score(int256[6] memory f) internal pure returns (int256 o) {",
         f"        o = {b2};",
         "        int256 a;"]
    for j in range(H):
        terms = "".join(f" + ({W1[j][i]} * f[{i}]) / SCALE" for i in range(6) if W1[j][i] != 0)
        L.append(f"        a = {b1[j]}{terms};")
        L.append(f"        if (a > 0) o += ({W2[j]} * a) / SCALE;")
    L += ["    }", "}", ""]
    open("../contracts/src/DefibModel.sol", "w").write("\n".join(L))


if __name__ == "__main__":
    main()
