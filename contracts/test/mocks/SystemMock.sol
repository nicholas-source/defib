// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { IPayer } from "@reactive/src/interfaces/IPayer.sol";

/// @notice Stand-in for the Reactive system contract (etched at 0x8888…8888) and for callback proxies.
contract SystemMock {
    struct Sub { uint256 chainId; address c; uint256 t0; uint256 t1; uint256 t2; uint256 t3; }
    struct Cb { uint256 chainId; address recipient; uint64 gasLimit; bytes payload; }

    mapping(address => uint256) public debt;
    mapping(address => uint256) public reserves;
    Sub[] public subs;
    uint256 public unsubs;
    Cb[] internal cbs;
    bool public refuseDeposits;

    function subscribe(uint256 a, address b, uint256 c, uint256 d, uint256 e, uint256 f) external { subs.push(Sub(a, b, c, d, e, f)); }
    function unsubscribe(uint256, address, uint256, uint256, uint256, uint256) external { unsubs++; }
    function requestCallbackV_1_0(Cb memory c) external { cbs.push(c); }

    function depositTo(address t) external payable {
        require(!refuseDeposits, "refused");
        uint256 v = msg.value;
        uint256 d = debt[t] < v ? debt[t] : v;
        debt[t] -= d;
        reserves[t] += v - d;
    }

    function setDebt(address t, uint256 d) external { debt[t] = d; }
    function setRefuse(bool r) external { refuseDeposits = r; }
    function subCount() external view returns (uint256) { return subs.length; }
    function cbCount() external view returns (uint256) { return cbs.length; }
    function cb(uint256 i) external view returns (Cb memory) { return cbs[i]; }
    function callPay(address payer, uint256 amount) external { IPayer(payable(payer)).pay(amount); }
    receive() external payable { }
}
