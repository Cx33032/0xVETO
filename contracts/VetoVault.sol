// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./VetoMandateRegistry.sol";

/**
 * @title VetoVault
 * @notice On-chain custody and deterministic spend guard on ME Network.
 * @dev Enforces per-order caps, shared budget limits, recipient allowlists,
 *      single-use exceptions, and remote revocations even if the local
 *      agent runtime is compromised.
 */
contract VetoVault {
    VetoMandateRegistry public immutable registry;
    uint256 private _unlocked = 1;

    modifier nonReentrant() {
        require(_unlocked == 1, "Reentrancy");
        _unlocked = 2;
        _;
        _unlocked = 1;
    }

    mapping(bytes32 => uint256) public balances;
    mapping(bytes32 => uint256) public spent;
    mapping(bytes32 => mapping(address => bool)) public allowedRecipients;
    mapping(bytes32 => mapping(bytes32 => bool)) public consumedOrders;
    mapping(bytes32 => mapping(bytes32 => bytes32)) public approvedExceptions;

    event Deposited(bytes32 indexed grantId, address indexed owner, uint256 amount);
    event RecipientPolicyUpdated(bytes32 indexed grantId, address indexed recipient, bool allowed);
    event ExceptionApproved(
        bytes32 indexed grantId,
        uint32 indexed revision,
        bytes32 indexed orderId,
        address recipient,
        uint256 amount
    );
    event SpendExecuted(
        bytes32 indexed grantId,
        uint32 indexed revision,
        bytes32 indexed orderId,
        address recipient,
        uint256 amount,
        uint256 remainingBudget
    );
    event OwnerWithdrawn(bytes32 indexed grantId, address indexed owner, uint256 amount);

    constructor(address registryAddress) {
        require(registryAddress != address(0), "Invalid registry");
        registry = VetoMandateRegistry(registryAddress);
    }

    function _grantInfo(bytes32 grantId)
        internal
        view
        returns (
            address owner,
            address agent,
            uint256 perOrderCap,
            uint256 totalBudget,
            uint64 expiresAt,
            uint32 revision,
            bool revoked,
            bool exists
        )
    {
        (owner, agent, , perOrderCap, totalBudget, expiresAt, revision, revoked, exists) =
            registry.grants(grantId);
    }

    function depositForGrant(bytes32 grantId) external payable {
        (address owner, , , , , , bool revoked, bool exists) = _grantInfo(grantId);
        require(exists && !revoked, "Grant inactive");
        require(msg.sender == owner, "Only grant owner");
        require(msg.value > 0, "Zero deposit");

        balances[grantId] += msg.value;
        emit Deposited(grantId, msg.sender, msg.value);
    }

    function setAllowedRecipient(bytes32 grantId, address recipient, bool allowed) external {
        (address owner, , , , , , , bool exists) = _grantInfo(grantId);
        require(exists && msg.sender == owner, "Only grant owner");
        require(recipient != address(0), "Invalid recipient");

        allowedRecipients[grantId][recipient] = allowed;
        emit RecipientPolicyUpdated(grantId, recipient, allowed);
    }

    /**
     * @notice Owner-approved single-use exception bound to exact revision and order terms.
     */
    function approveException(
        bytes32 grantId,
        uint32 expectedRevision,
        bytes32 orderId,
        address recipient,
        uint256 amount
    ) external {
        (address owner, , , , , uint32 revision, bool revoked, bool exists) = _grantInfo(grantId);
        require(exists && !revoked, "Grant inactive");
        require(msg.sender == owner, "Only grant owner");
        require(revision == expectedRevision, "Revision mismatch");
        require(allowedRecipients[grantId][recipient], "Recipient not allowed");
        require(!consumedOrders[grantId][orderId], "Order already consumed");

        approvedExceptions[grantId][orderId] = keccak256(
            abi.encode(expectedRevision, recipient, amount)
        );
        emit ExceptionApproved(grantId, expectedRevision, orderId, recipient, amount);
    }

    function _validateGrantForSpend(
        bytes32 grantId,
        uint32 expectedRevision
    ) internal view returns (uint256 perOrderCap, uint256 totalBudget, uint32 revision) {
        address owner;
        address agent;
        uint64 expiresAt;
        bool revoked;
        bool exists;
        (owner, agent, , perOrderCap, totalBudget, expiresAt, revision, revoked, exists) =
            registry.grants(grantId);

        require(exists, "Grant not found");
        require(!revoked, "Grant revoked");
        require(expiresAt == 0 || block.timestamp <= expiresAt, "Grant expired");
        require(revision == expectedRevision, "Stale or forged revision");
        require(msg.sender == agent || msg.sender == owner, "Unauthorized caller");
    }

    /**
     * @notice Execute a protected on-chain transfer/spend within mandate bounds.
     */
    function executeSpend(
        bytes32 grantId,
        uint32 expectedRevision,
        bytes32 orderId,
        address recipient,
        uint256 amount
    ) external nonReentrant {
        (uint256 perOrderCap, uint256 totalBudget, uint32 revision) =
            _validateGrantForSpend(grantId, expectedRevision);

        require(recipient != address(0), "Invalid recipient");
        require(allowedRecipients[grantId][recipient], "Recipient not allowlisted");
        require(!consumedOrders[grantId][orderId], "Duplicate order");
        require(amount > 0 && balances[grantId] >= amount, "Insufficient vault balance");

        uint256 newSpent = spent[grantId] + amount;
        require(newSpent <= totalBudget, "Exceeds cumulative budget");

        if (amount > perOrderCap) {
            bytes32 expectedDigest = keccak256(abi.encode(expectedRevision, recipient, amount));
            require(
                approvedExceptions[grantId][orderId] == expectedDigest,
                "Exceeds per-order cap without exception"
            );
            delete approvedExceptions[grantId][orderId];
        }

        consumedOrders[grantId][orderId] = true;
        spent[grantId] = newSpent;
        balances[grantId] -= amount;

        emit SpendExecuted(
            grantId,
            revision,
            orderId,
            recipient,
            amount,
            totalBudget - newSpent
        );

        (bool sent, ) = recipient.call{value: amount}("");
        require(sent, "Transfer failed");
    }

    /**
     * @notice Owner can reclaim funds at any time, including after revocation.
     */
    function withdrawByOwner(bytes32 grantId, uint256 amount) external nonReentrant {
        (address owner, , , , , , , bool exists) = _grantInfo(grantId);
        require(exists && msg.sender == owner, "Only grant owner");
        require(amount > 0 && balances[grantId] >= amount, "Insufficient balance");

        balances[grantId] -= amount;
        emit OwnerWithdrawn(grantId, owner, amount);

        (bool sent, ) = owner.call{value: amount}("");
        require(sent, "Withdraw failed");
    }
}
