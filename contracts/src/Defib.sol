// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { ISystemContract } from "@reactive/src/interfaces/ISystemContract.sol";
import { IReactive } from "@reactive/src/interfaces/IReactive.sol";
import { AbstractReactive } from "@reactive/src/base/AbstractReactive.sol";
import { ISystemFunding } from "./interfaces/ISystemFunding.sol";
import { DefibFeatures } from "./DefibFeatures.sol";
import { DefibModel } from "./DefibModel.sol";

/// @title Defib
/// @notice On-call for reactive contracts. Watches the Reactive Network's own accounting events for
/// the contracts it is responsible for ("patients"). When a patient goes dark (BlacklistContract),
/// Defib decides on-chain whether reviving it is worth the money:
///   HOLD      the patient reverted since it was last funded; paying would buy more reverts
///   ESCALATE  the triage network rates the top-up as risky; revive with a test dose only
///   FUND      revive with the full dose
/// Each decision is enforced in the same reactive transaction (depositTo on the system contract)
/// and reported to the Pager on Base Sepolia through a callback.
contract Defib is AbstractReactive {
    enum Verdict { Fund, Escalate, Hold }

    struct Patient {
        bool admitted;
        uint96 budget; // most REACT Defib may ever spend on this patient
        uint96 spent;
        uint96 dose; // REACT added on top of the debt for a full revival
        uint32 reverts; // since last funded
        uint32 callbacks; // since last funded
        uint32 blackouts; // before the current one
        uint64 epochStart; // block of the last funding
    }

    // Reactive system contract events (emitted by 0x8888…8888 on the Reactive chain itself)
    uint256 internal constant BLACKLIST_T0 = 0x930136576d6bd679046e0c2e6212ce4cacec0401db71e9a27f906d2bab5e08f3;
    uint256 internal constant WHITELIST_T0 = 0xc91181be4112cf78026ec1c30b4f5ecac00faa44c8d5e9523e08325cf186d8a7;
    uint256 internal constant REVERTED_T0 = 0xe2ec81387b5c5afbb48878517c28d6f4edf6cb496a562e787d18ea8fca1da316;
    uint256 internal constant CALLBACK_REQUEST_T0 = 0xef94dbc611c4b95bf4b8ba34b413972180c2faf26fbb480befacedd83e07b133;

    uint64 internal constant PAGER_GAS = 700_000; // callback proxies keep ~200k of this for their own accounting
    uint256 internal constant TEST_DOSE_DIVISOR = 4;

    address public immutable owner;
    uint256 public immutable pagerChainId;
    address public pager;

    mapping(address => Patient) public patients;
    address[] public roster;

    event Admitted(address indexed patient, uint256 budget, uint256 dose);
    event Discharged(address indexed patient);
    event Vitals(address indexed patient, uint32 reverts, uint32 callbacks);
    event Incident(
        address indexed patient,
        Verdict indexed verdict,
        int256 score,
        uint256 debt,
        uint256 paid,
        uint256 originTx,
        int256[6] features
    );
    event DepositFailed(address indexed patient, uint256 amount);

    error NotOwner();
    error AlreadyAdmitted();
    error NotAdmitted();
    error SelfAdmission();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    constructor(uint256 pagerChainId_) payable {
        owner = msg.sender;
        pagerChainId = pagerChainId_;
    }

    // ---------------------------------------------------------------- admin

    function setPager(address pager_) external onlyOwner {
        pager = pager_;
    }

    /// @notice Put a reactive contract under Defib's care.
    function admit(address patient_, uint96 budget_, uint96 dose_) external onlyOwner {
        if (patient_ == address(this)) revert SelfAdmission();
        Patient storage p = patients[patient_];
        if (p.admitted) revert AlreadyAdmitted();
        p.admitted = true;
        p.budget = budget_;
        p.dose = dose_;
        p.epochStart = uint64(block.number);
        roster.push(patient_);
        _watch(patient_, true);
        emit Admitted(patient_, budget_, dose_);
    }

    function discharge(address patient_) external onlyOwner {
        if (!patients[patient_].admitted) revert NotAdmitted();
        patients[patient_].admitted = false;
        _watch(patient_, false);
        emit Discharged(patient_);
    }

    function setBudget(address patient_, uint96 budget_, uint96 dose_) external onlyOwner {
        Patient storage p = patients[patient_];
        if (!p.admitted) revert NotAdmitted();
        p.budget = budget_;
        p.dose = dose_;
    }

    /// @notice Settle Defib's own debt from its balance (it pays for every reaction it runs).
    function coverDebt() external {
        _coverDebt();
    }

    function withdraw(uint256 amount_) external onlyOwner {
        _pay(payable(owner), amount_);
    }

    function rosterLength() external view returns (uint256) {
        return roster.length;
    }

    // ---------------------------------------------------------------- reactive

    /// @inheritdoc IReactive
    function react(LogRecord calldata log_) external onlySystem {
        if (log_.chainId != block.chainid || log_.contractAddress != address(SYSTEM)) return;
        uint256 t0 = log_.topic0;
        if (t0 == CALLBACK_REQUEST_T0) {
            Patient storage p = patients[address(uint160(log_.topic2))];
            if (!p.admitted) return;
            p.callbacks++;
            return;
        }
        address who = address(uint160(log_.topic1));
        Patient storage pt = patients[who];
        if (!pt.admitted) return;
        if (t0 == REVERTED_T0) {
            pt.reverts++;
            emit Vitals(who, pt.reverts, pt.callbacks);
        } else if (t0 == WHITELIST_T0) {
            pt.reverts = 0;
            pt.callbacks = 0;
            pt.epochStart = uint64(block.number);
        } else if (t0 == BLACKLIST_T0) {
            _incident(who, pt, log_.txHash);
        }
    }

    /// @notice What Defib would decide for a patient right now. Pure view; used by the dashboard.
    function triage(address patient_) public view returns (Verdict verdict, int256 score, int256[6] memory f) {
        Patient storage p = patients[patient_];
        uint256 owed = SYSTEM.debt(patient_);
        f = DefibFeatures.extract(p.reverts, p.callbacks, p.blackouts, block.number - p.epochStart, owed);
        score = DefibModel.score(f);
        if (p.reverts > 0) verdict = Verdict.Hold;
        else if (score >= DefibModel.ESCALATE_AT) verdict = Verdict.Escalate;
        else verdict = Verdict.Fund;
    }

    function _incident(address who, Patient storage p, uint256 originTx) internal {
        (Verdict verdict, int256 score, int256[6] memory f) = triage(who);
        uint256 owed = SYSTEM.debt(who);
        uint256 paid;
        if (verdict != Verdict.Hold && owed > 0) {
            uint256 amount = owed + (verdict == Verdict.Fund ? p.dose : p.dose / TEST_DOSE_DIVISOR);
            uint256 left = p.budget > p.spent ? p.budget - p.spent : 0;
            if (amount > left) amount = left;
            // keep a reserve so Defib can pay for its own reactions
            if (amount >= owed && amount <= address(this).balance) {
                try ISystemFunding(address(SYSTEM)).depositTo{ value: amount }(who) {
                    paid = amount;
                    p.spent += uint96(amount);
                } catch {
                    emit DepositFailed(who, amount);
                }
            }
        }
        p.blackouts++;
        emit Incident(who, verdict, score, owed, paid, originTx, f);
        _page(who, verdict, score, owed, paid, originTx);
    }

    function _page(address who, Verdict v, int256 score, uint256 owed, uint256 paid, uint256 originTx) internal {
        if (pager == address(0)) return;
        bytes memory payload = abi.encodeWithSignature(
            "onIncident(address,address,uint8,int256,uint256,uint256,uint256)",
            address(0), // replaced by the network with this contract's address
            who,
            uint8(v),
            score,
            owed,
            paid,
            originTx
        );
        SYSTEM.requestCallbackV_1_0(ISystemContract.CallbackConfiguration_V_1_0({
            chainId: pagerChainId,
            recipient: pager,
            gasLimit: PAGER_GAS,
            payload: payload
        }));
    }

    function _watch(address patient_, bool on) internal {
        uint256 who = uint256(uint160(patient_));
        _sub(on, BLACKLIST_T0, who, REACTIVE_IGNORE);
        _sub(on, WHITELIST_T0, who, REACTIVE_IGNORE);
        _sub(on, REVERTED_T0, who, REACTIVE_IGNORE);
        // CallbackRequest(chainId indexed, sender indexed, recipient indexed): sender is topic2
        _sub(on, CALLBACK_REQUEST_T0, REACTIVE_IGNORE, who);
    }

    function _sub(bool on, uint256 t0, uint256 t1, uint256 t2) internal {
        if (on) SYSTEM.subscribe(block.chainid, address(SYSTEM), t0, t1, t2, REACTIVE_IGNORE);
        else SYSTEM.unsubscribe(block.chainid, address(SYSTEM), t0, t1, t2, REACTIVE_IGNORE);
    }
}
