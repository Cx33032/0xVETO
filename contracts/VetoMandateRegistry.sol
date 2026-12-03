// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title VetoMandateRegistry
 * @notice Anchors versioned mandate fingerprints, remote revocations, and
 *         privacy-preserving incident proofs for 0xVETO on Meta Earth (ME Network).
 * @dev Keeps raw prompts, holdings, and exchange credentials off-chain while
 *      enforcing a single cross-device source of truth for grant revisions.
 */
contract VetoMandateRegistry {
    struct Grant {
        address owner;
        address agent;
        bytes32 mandateHash;
        uint256 perOrderCap;
        uint256 totalBudget;
        uint64 expiresAt; // 0 means valid until explicitly revoked
        uint32 revision;
        bool revoked;
        bool exists;
    }

    mapping(bytes32 => Grant) public grants;
    mapping(bytes32 => address) public executors;

    event GrantRegistered(
        bytes32 indexed grantId,
        address indexed owner,
        address indexed agent,
        uint32 revision,
        bytes32 mandateHash,
        uint256 perOrderCap,
        uint256 totalBudget,
        uint64 expiresAt
    );

    event GrantUpdated(
        bytes32 indexed grantId,
        uint32 indexed revision,
        bytes32 mandateHash,
        uint256 perOrderCap,
        uint256 totalBudget,
        uint64 expiresAt
    );

    event GrantRevoked(
        bytes32 indexed grantId,
        address indexed owner,
        uint32 revision,
        uint256 timestamp
    );

    event VetoProofRecorded(
        bytes32 indexed grantId,
        uint32 indexed revision,
        bytes32 incidentHash,
        uint8 boundary, // 0 = INFO_BOUNDARY, 1 = EXECUTION_BOUNDARY
        string ruleCode,
        uint256 timestamp
    );

    modifier onlyOwner(bytes32 grantId) {
        require(grants[grantId].exists, "Grant does not exist");
        require(grants[grantId].owner == msg.sender, "Caller is not grant owner");
        _;
    }

    /**
     * @notice Register a new trading-agent grant owned by msg.sender.
     */
    function registerGrant(
        bytes32 grantId,
        address agent,
        address executor,
        bytes32 mandateHash,
        uint256 perOrderCap,
        uint256 totalBudget,
        uint64 expiresAt
    ) external {
        require(!grants[grantId].exists, "Grant already exists");
        require(agent != address(0), "Invalid agent");
        require(perOrderCap > 0 && totalBudget >= perOrderCap, "Invalid limits");
        require(expiresAt == 0 || expiresAt > block.timestamp, "Already expired");

        grants[grantId] = Grant({
            owner: msg.sender,
            agent: agent,
            mandateHash: mandateHash,
            perOrderCap: perOrderCap,
            totalBudget: totalBudget,
            expiresAt: expiresAt,
            revision: 1,
            revoked: false,
            exists: true
        });
        executors[grantId] = executor;

        emit GrantRegistered(
            grantId,
            msg.sender,
            agent,
            1,
            mandateHash,
            perOrderCap,
            totalBudget,
            expiresAt
        );
    }

    /**
     * @notice Bump grant revision and update committed mandate fingerprint.
     */
    function updateGrant(
        bytes32 grantId,
        bytes32 newMandateHash,
        uint256 perOrderCap,
        uint256 totalBudget,
        uint64 expiresAt
    ) external onlyOwner(grantId) {
        Grant storage g = grants[grantId];
        require(!g.revoked, "Grant already revoked");
        require(perOrderCap > 0 && totalBudget >= perOrderCap, "Invalid limits");
        require(expiresAt == 0 || expiresAt > block.timestamp, "Already expired");

        g.revision += 1;
        g.mandateHash = newMandateHash;
        g.perOrderCap = perOrderCap;
        g.totalBudget = totalBudget;
        g.expiresAt = expiresAt;

        emit GrantUpdated(
            grantId,
            g.revision,
            newMandateHash,
            perOrderCap,
            totalBudget,
            expiresAt
        );
    }

    /**
     * @notice Permanently revoke a grant from any bound owner device.
     */
    function revokeGrant(bytes32 grantId) external onlyOwner(grantId) {
        Grant storage g = grants[grantId];
        require(!g.revoked, "Grant already revoked");
        g.revoked = true;

        emit GrantRevoked(grantId, msg.sender, g.revision, block.timestamp);
    }

    /**
     * @notice Anchor a compact privacy-preserving incident digest on ME Network.
     */
    function recordVetoProof(
        bytes32 grantId,
        uint32 revision,
        bytes32 incidentHash,
        uint8 boundary,
        string calldata ruleCode
    ) external {
        Grant storage g = grants[grantId];
        require(g.exists, "Grant does not exist");
        require(
            msg.sender == g.owner || msg.sender == executors[grantId],
            "Unauthorized proof reporter"
        );
        require(boundary <= 1, "Invalid boundary");

        emit VetoProofRecorded(
            grantId,
            revision,
            incidentHash,
            boundary,
            ruleCode,
            block.timestamp
        );
    }

    /**
     * @notice Deterministic pre-execution check for off-chain CEX executors and VetoVault.
     */
    function isGrantActive(
        bytes32 grantId,
        uint32 expectedRevision,
        bytes32 expectedMandateHash
    ) external view returns (bool active, string memory reason) {
        Grant storage g = grants[grantId];
        if (!g.exists) return (false, "GRANT_NOT_FOUND");
        if (g.revoked) return (false, "GRANT_REVOKED");
        if (g.expiresAt != 0 && block.timestamp > g.expiresAt) return (false, "GRANT_EXPIRED");
        if (g.revision != expectedRevision) return (false, "REVISION_MISMATCH");
        if (expectedMandateHash != bytes32(0) && g.mandateHash != expectedMandateHash) {
            return (false, "MANDATE_HASH_MISMATCH");
        }
        return (true, "OK");
    }
}
