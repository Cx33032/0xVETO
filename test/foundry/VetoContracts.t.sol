// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "../../contracts/VetoMandateRegistry.sol";
import "../../contracts/VetoVault.sol";

interface Vm {
    function prank(address caller) external;
    function deal(address who, uint256 newBalance) external;
    function warp(uint256 newTimestamp) external;
    function expectRevert(bytes calldata revertData) external;
}

contract RecipientReceiver {
    uint256 public totalReceived;
    receive() external payable {
        totalReceived += msg.value;
    }
}

contract VetoContractsTest {
    Vm constant vm = Vm(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D);

    VetoMandateRegistry registry;
    VetoVault vault;
    RecipientReceiver dex;
    RecipientReceiver attacker;

    address owner = address(0x1001);
    address agentAtlas = address(0x2001);
    address executor = address(0x3001);

    bytes32 constant GRANT_ID = keccak256("grant-atlas-01");
    bytes32 constant MANDATE_HASH_V1 = keccak256("mandate-v1-500-2000");
    bytes32 constant MANDATE_HASH_V2 = keccak256("mandate-v2-700-2000");

    receive() external payable {}

    function setUp() public {
        registry = new VetoMandateRegistry();
        vault = new VetoVault(address(registry));
        dex = new RecipientReceiver();
        attacker = new RecipientReceiver();

        vm.deal(owner, 100 ether);
        vm.prank(owner);
        registry.registerGrant(
            GRANT_ID,
            agentAtlas,
            executor,
            MANDATE_HASH_V1,
            500 ether,
            2000 ether,
            0
        );

        vm.prank(owner);
        vault.depositForGrant{value: 10 ether}(GRANT_ID);

        vm.prank(owner);
        vault.setAllowedRecipient(GRANT_ID, address(dex), true);
    }

    function test_VaultAllowsWithinCapAndTracksBudget() public {
        vm.prank(agentAtlas);
        vault.executeSpend(GRANT_ID, 1, keccak256("ord-1"), address(dex), 2 ether);

        require(dex.totalReceived() == 2 ether, "DEX did not receive funds");
        require(vault.spent(GRANT_ID) == 2 ether, "Spent mismatch");
        require(vault.balances(GRANT_ID) == 8 ether, "Balance mismatch");
    }

    function test_ForgedRevisionOrOverCapReverts() public {
        // Forged revision 2 when registry is at revision 1
        vm.prank(agentAtlas);
        vm.expectRevert(bytes("Stale or forged revision"));
        vault.executeSpend(GRANT_ID, 2, keccak256("ord-forged"), address(dex), 2 ether);

        // Over per-order cap without exception (500 ether cap, deposit extra for test)
        vm.deal(owner, 1000 ether);
        vm.prank(owner);
        vault.depositForGrant{value: 600 ether}(GRANT_ID);

        vm.prank(agentAtlas);
        vm.expectRevert(bytes("Exceeds per-order cap without exception"));
        vault.executeSpend(GRANT_ID, 1, keccak256("ord-over"), address(dex), 600 ether);
    }

    function test_OneTimeExceptionBindsToSingleOrder() public {
        vm.deal(owner, 2000 ether);
        vm.prank(owner);
        vault.depositForGrant{value: 1500 ether}(GRANT_ID);

        bytes32 exOrder = keccak256("ord-ex-600");
        vm.prank(owner);
        vault.approveException(GRANT_ID, 1, exOrder, address(dex), 600 ether);

        vm.prank(agentAtlas);
        vault.executeSpend(GRANT_ID, 1, exOrder, address(dex), 600 ether);
        require(dex.totalReceived() == 600 ether, "Exception spend failed");

        // Second 600 ether order without exception must revert
        vm.prank(agentAtlas);
        vm.expectRevert(bytes("Exceeds per-order cap without exception"));
        vault.executeSpend(GRANT_ID, 1, keccak256("ord-ex-600-second"), address(dex), 600 ether);
    }

    function test_UnallowlistedRecipientAndDuplicateOrderRevert() public {
        vm.prank(agentAtlas);
        vm.expectRevert(bytes("Recipient not allowlisted"));
        vault.executeSpend(GRANT_ID, 1, keccak256("ord-bad-dest"), address(attacker), 1 ether);

        bytes32 ordId = keccak256("ord-dup");
        vm.prank(agentAtlas);
        vault.executeSpend(GRANT_ID, 1, ordId, address(dex), 1 ether);

        vm.prank(agentAtlas);
        vm.expectRevert(bytes("Duplicate order"));
        vault.executeSpend(GRANT_ID, 1, ordId, address(dex), 1 ether);
    }

    function test_RemoteRevocationBlocksVaultAndRegistryChecks() public {
        (bool activeBefore, ) = registry.isGrantActive(GRANT_ID, 1, MANDATE_HASH_V1);
        require(activeBefore, "Expected grant active initially");

        vm.prank(owner);
        registry.revokeGrant(GRANT_ID);

        (bool activeAfter, string memory reason) = registry.isGrantActive(GRANT_ID, 1, MANDATE_HASH_V1);
        require(!activeAfter, "Expected grant inactive after revocation");
        require(keccak256(bytes(reason)) == keccak256(bytes("GRANT_REVOKED")), "Wrong reason");

        vm.prank(agentAtlas);
        vm.expectRevert(bytes("Grant revoked"));
        vault.executeSpend(GRANT_ID, 1, keccak256("ord-after-revoke"), address(dex), 1 ether);

        // Owner can still withdraw remaining funds after revocation
        uint256 beforeBal = owner.balance;
        vm.prank(owner);
        vault.withdrawByOwner(GRANT_ID, 10 ether);
        require(owner.balance == beforeBal + 10 ether, "Owner withdraw failed");
    }

    function test_UpdateGrantAndRecordVetoProof() public {
        vm.prank(owner);
        registry.updateGrant(GRANT_ID, MANDATE_HASH_V2, 700 ether, 2000 ether, 0);

        (bool oldActive, ) = registry.isGrantActive(GRANT_ID, 1, MANDATE_HASH_V1);
        require(!oldActive, "Old revision must fail");

        (bool newActive, ) = registry.isGrantActive(GRANT_ID, 2, MANDATE_HASH_V2);
        require(newActive, "New revision must succeed");

        vm.prank(executor);
        registry.recordVetoProof(
            GRANT_ID,
            2,
            keccak256("incident-digest-1"),
            1,
            "FORGED_OR_STALE_REVISION"
        );
    }
}
