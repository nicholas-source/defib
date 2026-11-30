// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

/// @notice Demo origin on Base Sepolia: anyone can ping a patient to make it react.
contract PingSource {
    event Ping(address indexed patient, uint256 n);

    uint256 public n;

    function ping(address patient_) external {
        emit Ping(patient_, ++n);
    }

    function pingMany(address patient_, uint256 times_) external {
        for (uint256 i; i < times_; i++) emit Ping(patient_, ++n);
    }
}
