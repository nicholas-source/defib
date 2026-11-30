// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { IPayable } from "@reactive/src/interfaces/IPayable.sol";
import { AbstractCallback } from "@reactive/src/base/AbstractCallback.sol";

/// @notice Demo callback contract on Base Sepolia: proof that a healthy patient is alive.
contract PatientSink is AbstractCallback {
    event Heartbeat(address indexed patient, uint256 n);

    uint256 public last;

    constructor(IPayable callbackProxy_, address patient_) payable AbstractCallback(callbackProxy_, patient_) { }

    function heartbeat(address rvm_, uint256 n_) external onlyServiceProvider onlyCallbackSender(rvm_) {
        last = n_;
        emit Heartbeat(rvm_, n_);
    }
}
