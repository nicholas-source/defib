// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

/// @notice Feature extraction shared, bit for bit, with model/features.py.
/// Every value is fixed point with 1e6 = 1.0.
library DefibFeatures {
    int256 internal constant ONE = 1e6;
    uint256 internal constant N = 6;

    /// @notice Piecewise-linear log2(1 + x) in 1e6 fixed point.
    function lg(uint256 x) internal pure returns (int256) {
        uint256 y = x + 1;
        uint256 n = 0;
        uint256 t = y;
        while (t > 1) {
            t >>= 1;
            n++;
        }
        uint256 p = uint256(1) << n;
        return int256(n * 1e6 + ((y - p) * 1e6) / p);
    }

    /// @param reverts_     react() reverts since the patient was last funded
    /// @param callbacks_   callbacks the patient requested since it was last funded
    /// @param blacklists_  times the patient went dark before this incident
    /// @param epochBlocks_ Reactive blocks between the last funding and this blackout
    /// @param debtWei_     debt the patient owes the system contract right now
    function extract(
        uint256 reverts_,
        uint256 callbacks_,
        uint256 blacklists_,
        uint256 epochBlocks_,
        uint256 debtWei_
    ) internal pure returns (int256[N] memory f) {
        f[0] = lg(reverts_);
        f[1] = lg(callbacks_);
        f[2] = int256((reverts_ * 1e6) / (reverts_ + callbacks_ + 1));
        f[3] = lg(blacklists_);
        f[4] = lg(epochBlocks_ / 60);
        f[5] = lg(debtWei_ / 1e12);
    }
}
