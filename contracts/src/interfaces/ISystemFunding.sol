// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

/// @notice Funding surface shared by the Reactive system contract and the callback proxies.
/// `depositTo` settles the target's debt first and adds the rest to its reserves.
interface ISystemFunding {
    function depositTo(address target_) external payable;
    function reserves(address target_) external view returns (uint256);
    function debt(address target_) external view returns (uint256);
}
