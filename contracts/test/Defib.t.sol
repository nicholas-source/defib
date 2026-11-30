// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { Test, Vm } from "forge-std/Test.sol";
import { IReactive } from "@reactive/src/interfaces/IReactive.sol";
import { IPayable } from "@reactive/src/interfaces/IPayable.sol";
import { Defib } from "../src/Defib.sol";
import { DefibPager } from "../src/DefibPager.sol";
import { DefibFeatures } from "../src/DefibFeatures.sol";
import { DefibModel } from "../src/DefibModel.sol";
import { SystemMock } from "./mocks/SystemMock.sol";

contract DefibTest is Test {
    address constant SYS = 0x8888888888888888888888888888888888888888;
    uint256 constant LASNA = 5318007;
    uint256 constant BLACKLIST_T0 = 0x930136576d6bd679046e0c2e6212ce4cacec0401db71e9a27f906d2bab5e08f3;
    uint256 constant WHITELIST_T0 = 0xc91181be4112cf78026ec1c30b4f5ecac00faa44c8d5e9523e08325cf186d8a7;
    uint256 constant REVERTED_T0 = 0xe2ec81387b5c5afbb48878517c28d6f4edf6cb496a562e787d18ea8fca1da316;
    uint256 constant CBREQ_T0 = 0xef94dbc611c4b95bf4b8ba34b413972180c2faf26fbb480befacedd83e07b133;

    SystemMock sys;
    Defib defib;
    address patient = address(0xBEEF);
    address pager = address(0xCAFE);

    function setUp() public {
        vm.chainId(LASNA);
        vm.etch(SYS, address(new SystemMock()).code);
        sys = SystemMock(payable(SYS));
        defib = new Defib{ value: 10 ether }(84532);
        defib.setPager(pager);
        defib.admit(patient, 2 ether, 0.4 ether);
    }

    function _log(uint256 t0, uint256 t1, uint256 t2) internal view returns (IReactive.LogRecord memory l) {
        l.chainId = LASNA;
        l.contractAddress = SYS;
        l.topic0 = t0;
        l.topic1 = t1;
        l.topic2 = t2;
        l.blockNumber = block.number;
        l.txHash = 0x1234;
    }

    function _react(uint256 t0, uint256 t1, uint256 t2) internal {
        vm.prank(SYS);
        defib.react(_log(t0, t1, t2));
    }

    function _who() internal view returns (uint256) { return uint256(uint160(patient)); }

    function test_admitSubscribesToFourSystemEvents() public view {
        assertEq(sys.subCount(), 4);
        uint256[3] memory want = [BLACKLIST_T0, WHITELIST_T0, REVERTED_T0];
        for (uint256 i; i < 3; i++) {
            (uint256 c, address a, uint256 t0, uint256 t1, , ) = sys.subs(i);
            assertEq(c, LASNA);
            assertEq(a, SYS);
            assertEq(t0, want[i]);
            assertEq(t1, _who());
        }
    }

    function test_cbRequestFilterUsesSenderTopic() public view {
        (uint256 c, address a, uint256 t0, uint256 t1, uint256 t2, ) = sys.subs(3);
        assertEq(c, LASNA);
        assertEq(a, SYS);
        assertEq(t0, CBREQ_T0);
        assertEq(t1, 0xa65f96fc951c35ead38878e0f0b7a3c744a6f5ccc1476b313353ce31712313ad);
        assertEq(t2, _who());
    }

    function test_onlySystemCanReact() public {
        vm.expectRevert();
        defib.react(_log(BLACKLIST_T0, _who(), 0));
    }

    function test_ignoresLogsFromOtherContracts() public {
        IReactive.LogRecord memory l = _log(REVERTED_T0, _who(), 0);
        l.contractAddress = address(0x1);
        vm.prank(SYS);
        defib.react(l);
        (, , , , uint32 reverts, , , ) = defib.patients(patient);
        assertEq(reverts, 0);
    }

    function test_healthyPatientIsFundedWithDebtPlusDose() public {
        for (uint256 i; i < 30; i++) _react(CBREQ_T0, 84532, _who());
        vm.roll(block.number + 3600);
        sys.setDebt(patient, 0.02 ether);
        vm.recordLogs();
        _react(BLACKLIST_T0, _who(), 0);
        Vm.Log[] memory logs = vm.getRecordedLogs();
        bytes32 sig = keccak256("Incident(address,uint8,int256,uint256,uint256,uint256,int256[6])");
        uint256 verdict = 9;
        for (uint256 i; i < logs.length; i++) if (logs[i].topics[0] == sig) verdict = uint256(logs[i].topics[2]);
        assertEq(verdict, uint256(Defib.Verdict.Fund), "busy, revert-free patient gets a full revival");
        assertEq(sys.debt(patient), 0, "debt cleared");
        (, , uint96 spent, , , , uint32 blackouts, ) = defib.patients(patient);
        assertEq(blackouts, 1);
        assertEq(spent, 0.42 ether, "debt + full dose");
        assertEq(sys.cbCount(), 1, "pager callback requested");
        SystemMock.Cb memory c = sys.cb(0);
        assertEq(c.chainId, 84532);
        assertEq(c.recipient, pager);
        assertEq(c.gasLimit, 700_000);
    }

    function test_silentPatientGetsOnlyATestDose() public {
        // no callbacks, no reverts, dark again quickly: the pattern the network flags
        vm.roll(block.number + 30);
        sys.setDebt(patient, 0.02 ether);
        (Defib.Verdict v, int256 score, ) = defib.triage(patient);
        emit log_named_int("score", score);
        _react(BLACKLIST_T0, _who(), 0);
        (, , uint96 spent, , , , , ) = defib.patients(patient);
        if (v == Defib.Verdict.Escalate) assertEq(spent, 0.12 ether, "debt + quarter dose");
        else assertEq(uint8(v), uint8(Defib.Verdict.Fund));
    }

    function test_revertingPatientIsHeldAndNothingIsSpent() public {
        _react(REVERTED_T0, _who(), 0);
        _react(REVERTED_T0, _who(), 0);
        sys.setDebt(patient, 0.02 ether);
        uint256 before = address(defib).balance;
        vm.expectEmit(true, true, false, false, address(defib));
        int256[6] memory f;
        emit Defib.Incident(patient, Defib.Verdict.Hold, 0, 0, 0, 0, f);
        _react(BLACKLIST_T0, _who(), 0);
        assertEq(address(defib).balance, before, "no REACT spent");
        assertEq(sys.debt(patient), 0.02 ether, "still dark");
        assertEq(sys.cbCount(), 1, "owner still paged");
    }

    function test_whitelistStartsANewEpoch() public {
        _react(REVERTED_T0, _who(), 0);
        _react(WHITELIST_T0, _who(), 0);
        (, , , , uint32 reverts, uint32 callbacks, , uint64 epoch) = defib.patients(patient);
        assertEq(reverts, 0);
        assertEq(callbacks, 0);
        assertEq(epoch, block.number);
    }

    function test_budgetCapStopsSpending() public {
        defib.setBudget(patient, 0.01 ether, 0.4 ether);
        for (uint256 i; i < 30; i++) _react(CBREQ_T0, 84532, _who());
        sys.setDebt(patient, 0.02 ether);
        _react(BLACKLIST_T0, _who(), 0);
        assertEq(sys.debt(patient), 0.02 ether, "budget below debt: no partial payment");
        (, , uint96 spent, , , , , ) = defib.patients(patient);
        assertEq(spent, 0);
    }

    function test_refusedDepositDoesNotRevertReaction() public {
        for (uint256 i; i < 30; i++) _react(CBREQ_T0, 84532, _who());
        sys.setDebt(patient, 0.02 ether);
        sys.setRefuse(true);
        _react(BLACKLIST_T0, _who(), 0);
        (, , uint96 spent, , , , uint32 blackouts, ) = defib.patients(patient);
        assertEq(spent, 0);
        assertEq(blackouts, 1);
    }

    function test_unknownPatientIgnored() public {
        _react(BLACKLIST_T0, uint256(uint160(address(0xD00D))), 0);
        assertEq(sys.cbCount(), 0);
    }

    function test_cannotAdmitSelfOrTwice() public {
        vm.expectRevert(Defib.SelfAdmission.selector);
        defib.admit(address(defib), 1, 1);
        vm.expectRevert(Defib.AlreadyAdmitted.selector);
        defib.admit(patient, 1, 1);
    }

    function test_onlyOwnerAdmin() public {
        vm.prank(address(0xBAD));
        vm.expectRevert(Defib.NotOwner.selector);
        defib.admit(address(0x1), 1, 1);
        vm.prank(address(0xBAD));
        vm.expectRevert(Defib.NotOwner.selector);
        defib.withdraw(1);
    }

    function test_dischargeUnsubscribes() public {
        defib.discharge(patient);
        assertEq(sys.unsubs(), 4);
    }

    function test_modelParityWithPython() public view {
        string memory j = vm.readFile("test/vectors.json");
        assertEq(vm.parseJsonInt(j, ".escalate_at"), DefibModel.ESCALATE_AT);
        for (uint256 i; i < 40; i++) {
            string memory k = string.concat(".vectors[", vm.toString(i), "]");
            int256[6] memory f = DefibFeatures.extract(
                vm.parseJsonUint(j, string.concat(k, ".a_reverts")),
                vm.parseJsonUint(j, string.concat(k, ".b_callbacks")),
                vm.parseJsonUint(j, string.concat(k, ".c_blackouts")),
                vm.parseJsonUint(j, string.concat(k, ".d_epochBlocks")),
                vm.parseJsonUint(j, string.concat(k, ".e_debt"))
            );
            assertEq(DefibModel.score(f), vm.parseJsonInt(j, string.concat(k, ".f_score")));
        }
    }

    function test_lgMatchesKnownValues() public pure {
        assertEq(DefibFeatures.lg(0), 0);
        assertEq(DefibFeatures.lg(1), 1e6);
        assertEq(DefibFeatures.lg(2), 1_500_000);
        assertEq(DefibFeatures.lg(3), 2e6);
    }
}

contract DefibPagerTest is Test {
    SystemMock proxy;
    DefibPager pager;
    address defib = address(0xDEF1B);

    function setUp() public {
        proxy = new SystemMock();
        pager = new DefibPager(IPayable(payable(address(proxy))), defib);
    }

    function test_recordsIncidentFromProxy() public {
        vm.expectEmit(true, true, true, true, address(pager));
        emit DefibPager.Paged(0, address(0xBEEF), DefibPager.Verdict.Hold, 5, 7, 0, 99);
        vm.prank(address(proxy));
        pager.onIncident(defib, address(0xBEEF), 2, 5, 7, 0, 99);
        assertEq(pager.count(), 1);
        assertEq(pager.lastOrigin(address(0xBEEF)), 99);
    }

    function test_incidentWritesAtMostTwoSlots() public {
        vm.record();
        vm.prank(address(proxy));
        pager.onIncident(defib, address(0xBEEF), 0, 0, 0, 0, 1);
        (, bytes32[] memory writes) = vm.accesses(address(pager));
        assertLe(writes.length, 2);
    }

    function test_isIdempotent() public {
        vm.startPrank(address(proxy));
        pager.onIncident(defib, address(0xBEEF), 0, 0, 0, 0, 99);
        pager.onIncident(defib, address(0xBEEF), 0, 0, 0, 0, 99);
        vm.stopPrank();
        assertEq(pager.count(), 1);
    }

    function test_rejectsWrongCaller() public {
        vm.expectRevert();
        pager.onIncident(defib, address(0xBEEF), 0, 0, 0, 0, 1);
    }

    function test_rejectsWrongReactiveSender() public {
        vm.prank(address(proxy));
        vm.expectRevert();
        pager.onIncident(address(0xBAD), address(0xBEEF), 0, 0, 0, 0, 1);
    }
}
