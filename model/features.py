"""Integer port of contracts/src/DefibFeatures.sol. Must stay bit-identical."""

N = 6


def lg(x: int) -> int:
    """Piecewise-linear log2(1 + x) in 1e6 fixed point."""
    y = x + 1
    n = y.bit_length() - 1
    p = 1 << n
    return n * 1_000_000 + ((y - p) * 1_000_000) // p


def extract(reverts: int, callbacks: int, blacklists: int, epoch_blocks: int, debt_wei: int) -> list:
    return [
        lg(reverts),
        lg(callbacks),
        (reverts * 1_000_000) // (reverts + callbacks + 1),
        lg(blacklists),
        lg(epoch_blocks // 60),
        lg(debt_wei // 10**12),
    ]


NAMES = ["reverts", "callbacks", "revert_share", "prior_blackouts", "epoch_minutes", "debt_ureact"]
