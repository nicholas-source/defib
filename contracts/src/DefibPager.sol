// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { IPayable } from "@reactive/src/interfaces/IPayable.sol";
import { AbstractCallback } from "@reactive/src/base/AbstractCallback.sol";

/// @title DefibPager
/// @notice Destination-chain incident log for Defib. Every blackout Defib handles on Reactive
/// Network lands here as a callback, so an owner, an alerting service or a dashboard can follow
/// what happened without reading Reactive's system contract.
/// @dev Event-first on purpose: creating new storage slots is expensive on Ethereum Sepolia, and a
/// callback that runs out of gas is still charged. Each incident writes at most two slots.
contract DefibPager is AbstractCallback {
    enum Verdict { Fund, Escalate, Hold }

    uint256 public count;
    mapping(address => uint256) public lastOrigin; // origin tx of the last incident per patient

    event Paged(
        uint256 indexed id,
        address indexed patient,
        Verdict indexed verdict,
        int256 score,
        uint256 debt,
        uint256 paid,
        uint256 originTx
    );

    constructor(IPayable callbackProxy_, address defib_) payable AbstractCallback(callbackProxy_, defib_) { }

    function onIncident(
        address rvm_,
        address patient_,
        uint8 verdict_,
        int256 score_,
        uint256 debt_,
        uint256 paid_,
        uint256 originTx_
    ) external onlyServiceProvider onlyCallbackSender(rvm_) {
        // idempotent: the same blackout can be delivered twice
        if (lastOrigin[patient_] == originTx_) return;
        lastOrigin[patient_] = originTx_;
        emit Paged(count++, patient_, Verdict(verdict_), score_, debt_, paid_, originTx_);
    }

    function coverDebt() external {
        _coverDebt();
    }
}
