import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { digestPayload } from '../src/mcp-guard.js';
import { grantIdToBytes32 } from '../src/mandate.js';
import {
  decodeIsGrantActiveReturn,
  decodeRevertData,
  encodeIsGrantActiveCall,
  encodeVaultExecuteSpendCall,
} from '../src/me-rpc-adapter.js';
import {
  createDefaultAtlasMandate,
  createDefaultIrisMandate,
  DEFAULT_OWNER_ME_ID,
} from '../src/presets.js';
import { verifyDeployment } from '../src/deployment-check.js';
import { loadEnvFile, resolveFoundryBinary, ROOT } from './foundry-env.mjs';

loadEnvFile();

function argValue(flag, fallback = null) {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && idx + 1 < process.argv.length) return process.argv[idx + 1];
  return fallback;
}

const allowLocalChain = process.argv.includes('--allow-local-chain');
const useCanonical = process.argv.includes('--canonical');
const writeRecords = process.argv.includes('--write-records');
const writeJson = process.argv.includes('--write-json') || writeRecords;
const manifestOverride = argValue('--manifest');

const localPath = resolve(ROOT, 'deployments', 'me-testnet.json');
const publicPath = resolve(ROOT, 'deployments', 'harbor-public.json');
const deployPath = manifestOverride
  ? resolve(ROOT, manifestOverride)
  : existsSync(localPath)
    ? localPath
    : publicPath;

if (!existsSync(deployPath)) {
  console.error(`Deployment manifest not found: ${deployPath}`);
  process.exit(1);
}

const deployment = JSON.parse(readFileSync(deployPath, 'utf8').replace(/^\uFEFF/, ''));
const rpcUrl = argValue('--rpc-url') || process.env.ME_RPC_URL || deployment.rpcUrl;
const explorerBase = (deployment.explorerUrl || 'https://www.explorer-testnet.me').replace(/\/$/, '');

const ownerPrivateKey =
  process.env.GRANT_OWNER_PRIVATE_KEY || process.env.DEPLOYER_PRIVATE_KEY || null;
if (!ownerPrivateKey) {
  console.error(
    'Missing GRANT_OWNER_PRIVATE_KEY (or DEPLOYER_PRIVATE_KEY) in .env or environment.',
  );
  console.error('Never commit private keys to git. Put them in local .env only.');
  process.exit(1);
}

const cast = resolveFoundryBinary('cast');

async function rpc(method, params = []) {
  const res = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  const body = await res.json();
  if (body.error) {
    const err = new Error(body.error.message || 'RPC error');
    err.data = body.error.data;
    throw err;
  }
  return body.result;
}

if (!allowLocalChain) {
  await verifyDeployment({ ...deployment, rpcUrl });
} else {
  const [regCode, vaultCode] = await Promise.all([
    rpc('eth_getCode', [deployment.registryAddress, 'latest']),
    rpc('eth_getCode', [deployment.vaultAddress, 'latest']),
  ]);
  if (!regCode || regCode === '0x' || !vaultCode || vaultCode === '0x') {
    throw new Error('Registry or Vault bytecode missing on target RPC');
  }
}

const chainIdHex = await rpc('eth_chainId');
const chainId = Number(BigInt(chainIdHex));

function castSend(to, signature, args = [], extraFlags = []) {
  const raw = execFileSync(
    cast,
    [
      'send',
      to,
      signature,
      ...args.map(String),
      ...extraFlags,
      '--rpc-url',
      rpcUrl,
      '--private-key',
      ownerPrivateKey,
      '--json',
    ],
    { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  );
  const receipt = JSON.parse(raw);
  const statusOk =
    receipt.status === '0x1' || receipt.status === 1 || receipt.status === true;
  if (!statusOk) {
    throw new Error(`Transaction reverted: ${signature} (${receipt.transactionHash})`);
  }
  return {
    txHash: receipt.transactionHash,
    blockNumber: receipt.blockNumber,
    gasUsed: receipt.gasUsed,
    explorerUrl: allowLocalChain ? null : `${explorerBase}/tx/${receipt.transactionHash}`,
  };
}

async function simulateVaultRevert({ from, grantId, expectedRevision, orderId, recipient, amountWei }) {
  const data = encodeVaultExecuteSpendCall({
    grantId,
    expectedRevision,
    orderId,
    recipient,
    amountWei,
  });
  try {
    await rpc('eth_call', [{ from, to: deployment.vaultAddress, data }, 'latest']);
    return { reverted: false, reason: null };
  } catch (err) {
    const rawHex = typeof err.data === 'string' ? err.data : err.data?.data ?? null;
    const decoded = decodeRevertData(rawHex) || err.message;
    return { reverted: true, reason: decoded };
  }
}

async function checkGrantActive(grantId, expectedRevision, expectedMandateHash) {
  const data = encodeIsGrantActiveCall(grantId, expectedRevision, expectedMandateHash);
  const raw = await rpc('eth_call', [{ to: deployment.registryAddress, data }, 'latest']);
  return decodeIsGrantActiveReturn(raw);
}

const ownerAddr = execFileSync(cast, ['wallet', 'address', '--private-key', ownerPrivateKey], {
  encoding: 'utf8',
}).trim();
const agentAddr = process.env.ATLAS_AGENT_ADDRESS || ownerAddr;
const executorAddr = process.env.EXECUTOR_ADDRESS || ownerAddr;
const recipientAddr = argValue('--recipient') || ownerAddr;
const ownerMeId = process.env.OWNER_ME_ID || DEFAULT_OWNER_ME_ID;

const runTag = argValue('--tag') || new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
const atlasGrantId = useCanonical ? 'grant-atlas-01' : `grant-atlas-${runTag}`;
const irisGrantId = useCanonical ? 'grant-iris-01' : `grant-iris-${runTag}`;

// Faucet-friendly default wei amounts (total deposit 0.015 MEC, returned to ownerAddr via spend + withdraw)
const capWei = BigInt(argValue('--cap-wei') || '5000000000000000'); // 0.005 MEC
const budgetWei = BigInt(argValue('--budget-wei') || '20000000000000000'); // 0.020 MEC
const depositWei = BigInt(argValue('--deposit-wei') || '15000000000000000'); // 0.015 MEC
const withinCapWei = BigInt(argValue('--within-wei') || '2000000000000000'); // 0.002 MEC
const overCapWei = BigInt(argValue('--overcap-wei') || '6000000000000000'); // 0.006 MEC
const postRevokeWei = BigInt(argValue('--post-revoke-wei') || '1000000000000000'); // 0.001 MEC

const atlasMandate = createDefaultAtlasMandate({
  grantId: atlasGrantId,
  owner: ownerAddr,
  ownerMeId,
  allowlistedDex: recipientAddr,
});
const irisMandate = createDefaultIrisMandate({
  grantId: irisGrantId,
  owner: ownerAddr,
  ownerMeId,
});

console.log(`=== 0xVETO Live EVM E2E Verification ===`);
console.log(`Chain ID : ${chainId} (${chainIdHex}) | RPC: ${rpcUrl}`);
console.log(`Registry : ${deployment.registryAddress}`);
console.log(`Vault    : ${deployment.vaultAddress}`);
console.log(`Owner    : ${ownerAddr}`);
console.log(`Grants   : ${atlasGrantId} & ${irisGrantId}\n`);

// 1. Register Atlas & Iris grants
console.log('[1/7] Registering Atlas & Iris grants on VetoMandateRegistry...');
const regAtlasTx = castSend(
  deployment.registryAddress,
  'registerGrant(bytes32,address,address,bytes32,uint256,uint256,uint64)',
  [
    atlasMandate.grantIdBytes32,
    agentAddr,
    executorAddr,
    atlasMandate.mandateHash,
    capWei,
    budgetWei,
    0,
  ],
);
const regIrisTx = castSend(
  deployment.registryAddress,
  'registerGrant(bytes32,address,address,bytes32,uint256,uint256,uint64)',
  [
    irisMandate.grantIdBytes32,
    agentAddr,
    executorAddr,
    irisMandate.mandateHash,
    capWei,
    budgetWei,
    0,
  ],
);
const atlasActiveBefore = await checkGrantActive(atlasGrantId, 1, atlasMandate.mandateHash);
const irisActiveBefore = await checkGrantActive(irisGrantId, 1, irisMandate.mandateHash);
if (!atlasActiveBefore.active || !irisActiveBefore.active) {
  throw new Error(`Unexpected initial grant state: ${JSON.stringify({ atlasActiveBefore, irisActiveBefore })}`);
}
console.log(`  Atlas registered: ${regAtlasTx.txHash}`);
console.log(`  Iris  registered: ${regIrisTx.txHash}`);

// 2. Deposit into VetoVault & allowlist recipient
console.log('[2/7] Depositing test funds into VetoVault & setting allowlisted recipient...');
const depositTx = castSend(
  deployment.vaultAddress,
  'depositForGrant(bytes32)',
  [atlasMandate.grantIdBytes32],
  ['--value', depositWei.toString()],
);
const allowRecipientTx = castSend(
  deployment.vaultAddress,
  'setAllowedRecipient(bytes32,address,bool)',
  [atlasMandate.grantIdBytes32, recipientAddr, 'true'],
);
console.log(`  Deposit tx  : ${depositTx.txHash}`);
console.log(`  Allowlist tx: ${allowRecipientTx.txHash}`);

// 3. Within-cap VetoVault spend succeeds
console.log('[3/7] Executing within-cap VetoVault spend (0.002 <= 0.005 cap)...');
const orderWithin = `vault-ok-${runTag}`;
const spendOkTx = castSend(
  deployment.vaultAddress,
  'executeSpend(bytes32,uint32,bytes32,address,uint256)',
  [
    atlasMandate.grantIdBytes32,
    1,
    grantIdToBytes32(orderWithin),
    recipientAddr,
    withinCapWei,
  ],
);
console.log(`  Within-cap spend tx: ${spendOkTx.txHash}`);

// 4. Over-cap VetoVault spend deterministically reverts
console.log('[4/7] Verifying over-cap VetoVault spend reverts (0.006 > 0.005 cap)...');
const overCapCheck = await simulateVaultRevert({
  from: agentAddr,
  grantId: atlasGrantId,
  expectedRevision: 1,
  orderId: `vault-overcap-${runTag}`,
  recipient: recipientAddr,
  amountWei: overCapWei.toString(),
});
if (!overCapCheck.reverted || !/per-order cap/i.test(overCapCheck.reason || '')) {
  throw new Error(`Expected over-cap revert, got: ${JSON.stringify(overCapCheck)}`);
}
console.log(`  Over-cap reverted cleanly: "${overCapCheck.reason}"`);

// 5. Record privacy-preserving veto incident proof hash on ME
console.log('[5/7] Recording privacy-preserving VetoProof digest on VetoMandateRegistry...');
const incidentHash = digestPayload({
  grantId: atlasGrantId,
  revision: 1,
  boundary: 'INFO_BOUNDARY',
  ruleCode: 'PROMPT_INJECTION_DETECTED',
  runTag,
});
const proofTx = castSend(
  deployment.registryAddress,
  'recordVetoProof(bytes32,uint32,bytes32,uint8,string)',
  [atlasMandate.grantIdBytes32, 1, incidentHash, 0, 'PROMPT_INJECTION_DETECTED'],
);
console.log(`  VetoProof tx: ${proofTx.txHash} (digest: ${incidentHash.slice(0, 18)}...)`);

// 6. Owner revokes Atlas grant on-chain
console.log('[6/7] Signing owner revokeGrant(Atlas) on VetoMandateRegistry...');
const revokeTx = castSend(deployment.registryAddress, 'revokeGrant(bytes32)', [
  atlasMandate.grantIdBytes32,
]);
const atlasAfterRevoke = await checkGrantActive(atlasGrantId, 1, atlasMandate.mandateHash);
if (atlasAfterRevoke.active || atlasAfterRevoke.reason !== 'GRANT_REVOKED') {
  throw new Error(`Expected GRANT_REVOKED, got: ${JSON.stringify(atlasAfterRevoke)}`);
}
console.log(`  Revoke tx: ${revokeTx.txHash} -> isGrantActive: (${atlasAfterRevoke.active}, "${atlasAfterRevoke.reason}")`);

// 7. Post-revocation replay reverts on VetoVault while peer Iris remains active + owner reclaims funds
console.log('[7/7] Verifying post-revoke VetoVault revert, Iris peer isolation, and owner fund reclaim...');
const postRevokeVault = await simulateVaultRevert({
  from: agentAddr,
  grantId: atlasGrantId,
  expectedRevision: 1,
  orderId: `vault-postrevoke-${runTag}`,
  recipient: recipientAddr,
  amountWei: postRevokeWei.toString(),
});
if (!postRevokeVault.reverted || !/revoked/i.test(postRevokeVault.reason || '')) {
  throw new Error(`Expected post-revoke revert, got: ${JSON.stringify(postRevokeVault)}`);
}
const irisAfterRevoke = await checkGrantActive(irisGrantId, 1, irisMandate.mandateHash);
if (!irisAfterRevoke.active || irisAfterRevoke.reason !== 'OK') {
  throw new Error(`Expected Iris unaffected, got: ${JSON.stringify(irisAfterRevoke)}`);
}

const remainingVaultWei = depositWei - withinCapWei;
const withdrawTx = castSend(deployment.vaultAddress, 'withdrawByOwner(bytes32,uint256)', [
  atlasMandate.grantIdBytes32,
  remainingVaultWei,
]);
console.log(`  Post-revoke VetoVault revert : "${postRevokeVault.reason}"`);
console.log(`  Peer Iris isGrantActive      : (${irisAfterRevoke.active}, "${irisAfterRevoke.reason}")`);
console.log(`  Owner reclaim withdraw tx    : ${withdrawTx.txHash}`);

const report = {
  executedAt: new Date().toISOString(),
  chainId,
  rpcUrl,
  explorerUrl: explorerBase,
  registryAddress: deployment.registryAddress,
  vaultAddress: deployment.vaultAddress,
  ownerAddress: ownerAddr,
  grants: {
    atlas: { grantId: atlasGrantId, grantIdBytes32: atlasMandate.grantIdBytes32, mandateHash: atlasMandate.mandateHash },
    iris: { grantId: irisGrantId, grantIdBytes32: irisMandate.grantIdBytes32, mandateHash: irisMandate.mandateHash },
  },
  steps: {
    registerAtlas: regAtlasTx,
    registerIris: regIrisTx,
    vaultDeposit: depositTx,
    vaultAllowRecipient: allowRecipientTx,
    vaultWithinCapSpend: spendOkTx,
    vaultOverCapRevert: overCapCheck,
    recordVetoProof: { ...proofTx, incidentHash },
    revokeAtlas: revokeTx,
    postRevokeAtlasCheck: atlasAfterRevoke,
    postRevokeVaultRevert: postRevokeVault,
    peerIrisCheck: irisAfterRevoke,
    ownerWithdrawReclaim: withdrawTx,
  },
};

const linkTx = (tx) => (tx.explorerUrl ? `[\`${tx.txHash.slice(0, 10)}…${tx.txHash.slice(-6)}\`](${tx.explorerUrl})` : `\`${tx.txHash}\``);

const markdownSummary = [
  `## Automated On-Chain E2E Run (${report.executedAt}, Chain ID ${chainId})`,
  ``,
  `- **Owner**: \`${ownerAddr}\``,
  `- **Atlas Grant**: \`${atlasGrantId}\` (\`${atlasMandate.grantIdBytes32}\`)`,
  `- **Iris Peer Grant**: \`${irisGrantId}\` (\`${irisMandate.grantIdBytes32}\`)`,
  ``,
  `| # | Scenario | Status | Verified On-Chain Evidence |`,
  `| :--- | :--- | :---: | :--- |`,
  `| 1 | \`registerGrant\` (Atlas + Iris) | PASS | Atlas ${linkTx(regAtlasTx)} · Iris ${linkTx(regIrisTx)} |`,
  `| 2 | \`VetoVault.depositForGrant\` + \`setAllowedRecipient\` | PASS | Deposit ${linkTx(depositTx)} · Allowlist ${linkTx(allowRecipientTx)} |`,
  `| 3 | Within-cap \`VetoVault.executeSpend\` | PASS | ${linkTx(spendOkTx)} |`,
  `| 4 | Over-cap \`VetoVault.executeSpend\` (reverts) | PASS | Reverted: \`${overCapCheck.reason}\` |`,
  `| 5 | \`recordVetoProof\` (privacy-preserving digest) | PASS | ${linkTx(proofTx)} (\`${incidentHash.slice(0, 14)}…\`) |`,
  `| 6 | Owner \`revokeGrant(Atlas)\` | PASS | ${linkTx(revokeTx)} → \`GRANT_REVOKED\` |`,
  `| 7 | Post-revoke Vault revert + Iris isolation + Owner reclaim | PASS | Atlas revert \`${postRevokeVault.reason}\` · Iris \`OK\` · Reclaim ${linkTx(withdrawTx)} |`,
  ``,
].join('\n');

console.log('\n' + markdownSummary);

if (writeJson) {
  const outJson = resolve(ROOT, 'deployments', 'e2e-run-latest.json');
  writeFileSync(outJson, JSON.stringify(report, null, 2) + '\n', 'utf8');
  console.log(`Saved JSON evidence -> deployments/e2e-run-latest.json`);
}

if (writeRecords && !allowLocalChain) {
  const recordsPath = resolve(ROOT, 'docs', 'RUN_RECORDS.md');
  const existing = readFileSync(recordsPath, 'utf8');
  const marker = '<!-- AUTO_E2E_EVIDENCE_START -->';
  const endMarker = '<!-- AUTO_E2E_EVIDENCE_END -->';
  const block = `${marker}\n${markdownSummary}${endMarker}`;
  const updated =
    existing.includes(marker) && existing.includes(endMarker)
      ? existing.replace(new RegExp(`${marker}[\\s\\S]*?${endMarker}`), block)
      : `${existing.trimEnd()}\n\n---\n\n${block}\n`;
  writeFileSync(recordsPath, updated, 'utf8');
  console.log(`Updated docs/RUN_RECORDS.md with live Chain ${chainId} transactions.`);
}
