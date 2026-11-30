// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { IPayable } from "@reactive/src/interfaces/IPayable.sol";
import { AbstractCallback } from "@reactive/src/base/AbstractCallback.sol";

/// @title DefibPager
/// @notice Destination-chain incident log for Defib. Every blackout Defib handles on Reactive
/// Network lands here as a callback, so an owner (or a phone alert, or a dashboard) can follow
/// what happened without reading Reactive's system contract.
contract DefibPager is AbstractCallback {
    enum Verdict { Fund, Escalate, Hold }

    struct Record {
        address patient;
        Verdict verdict;
        int256 score;
        uint256 debt;
        uint256 paid;
        uint256 originTx;
        uint64 at;
    }

    Record[] public incidents;
    mapping(address => uint256) public lastIncident; // index + 1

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
        uint256 last = lastIncident[patient_];
        if (last != 0 && incidents[last - 1].originTx == originTx_) return;
        incidents.push(Record(patient_, Verdict(verdict_), score_, debt_, paid_, originTx_, uint64(block.timestamp)));
        lastIncident[patient_] = incidents.length;
        emit Paged(incidents.length - 1, patient_, Verdict(verdict_), score_, debt_, paid_, originTx_);
    }

    function count() external view returns (uint256) {
        return incidents.length;
    }

    function coverDebt() external {
        _coverDebt();
    }
}
