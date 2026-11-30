// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { ISystemContract } from "@reactive/src/interfaces/ISystemContract.sol";
import { IReactive } from "@reactive/src/interfaces/IReactive.sol";
import { AbstractReactive } from "@reactive/src/base/AbstractReactive.sol";
import { AbstractPayer } from "@reactive/src/base/AbstractPayer.sol";
import { IPayer } from "@reactive/src/interfaces/IPayer.sol";

/// @notice Demo reactive contract on Lasna. It has no balance of its own, so it is paid only from
/// reserves, and goes dark (BlacklistContract) when they run out.
///   healthy: every ping becomes a heartbeat callback to PatientSink on Base Sepolia
///   broken:  react() reverts on every ping, the way a bad deploy does; each revert is still charged
contract Patient is AbstractReactive {
    uint256 internal constant PING_T0 = uint256(keccak256("Ping(address,uint256)"));
    uint64 internal constant GAS = 200_000;

    error Broken(uint256 n);

    address public immutable owner;
    uint256 public immutable originChainId;
    address public immutable pingSource;
    bool public immutable broken;
    address public sink;
    uint256 public beats;

    constructor(uint256 originChainId_, address pingSource_, bool broken_) {
        owner = msg.sender;
        originChainId = originChainId_;
        pingSource = pingSource_;
        broken = broken_;
        SYSTEM.subscribe(originChainId_, pingSource_, PING_T0, uint256(uint160(address(this))), REACTIVE_IGNORE, REACTIVE_IGNORE);
    }

    function setSink(address sink_) external {
        require(msg.sender == owner, "owner");
        sink = sink_;
    }

    /// @notice Patients never keep a balance, so pay() can never rescue them.
    receive() external payable override(AbstractPayer, IPayer) {
        revert("fund reserves via depositTo");
    }

    function react(LogRecord calldata log_) external onlySystem {
        if (log_.topic0 != PING_T0) return;
        uint256 n = abi.decode(log_.data, (uint256));
        if (broken) revert Broken(n);
        beats++;
        if (sink == address(0)) return;
        SYSTEM.requestCallbackV_1_0(ISystemContract.CallbackConfiguration_V_1_0({
            chainId: originChainId,
            recipient: sink,
            gasLimit: GAS,
            payload: abi.encodeWithSignature("heartbeat(address,uint256)", address(0), n)
        }));
    }
}
