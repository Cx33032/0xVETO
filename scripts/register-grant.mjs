import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createMandate } from '../src/mandate.js';
import { computeToolsSha256 } from '../src/mcp-guard.js';
import { DEFAULT_OKX_MCP_TOOLS } from '../src/server.js';
import { verifyDeployment } from '../src/deployment-check.js';
import { loadEnvFile, resolveFoundryBinary, ROOT } from './foundry-env.mjs';

loadEnvFile();

const deployPath = resolve(ROOT, 'deployments', 'me-testnet.json');
if (!existsSync(deployPath)) {
  console.error('deployments/me-testnet.json not found. Run `npm run deploy:testnet` first.');
  process.exit(1);
}

const deployment = JSON.parse(readFileSync(deployPath, 'utf8'));
await verifyDeployment(deployment);
const ownerPrivateKey = process.env.GRANT_OWNER_PRIVATE_KEY || process.env.DEPLOYER_PRIVATE_KEY;
if (!ownerPrivateKey) {
  console.error('Set GRANT_OWNER_PRIVATE_KEY (or DEPLOYER_PRIVATE_KEY) in .env to sign registerGrant.');
  process.exit(1);
}

const cast = resolveFoundryBinary('cast');
const ownerAddr = execFileSync(cast, ['wallet', 'address', '--private-key', ownerPrivateKey], {
  encoding: 'utf8',
}).trim();
const agentAddr = process.env.ATLAS_AGENT_ADDRESS || ownerAddr;
const executorAddr = process.env.EXECUTOR_ADDRESS || ownerAddr;

const mandate = createMandate({
  grantId: process.env.TEST_GRANT_ID || 'grant-atlas-01',
  owner: ownerAddr,
  ownerMeId: process.env.OWNER_ME_ID || '5010874248025',
  agentId: 'Atlas',
  allowedAssets: ['BTC/USDT', 'MEC/USDT'],
  allowedVenues: ['OKX_SPOT', 'ME_VAULT'],
  perOrderCap: 500,
  totalBudget: 2000,
  toolsSha256: computeToolsSha256(DEFAULT_OKX_MCP_TOOLS),
});

const capWei = '500000000000000000000';
const budgetWei = '2000000000000000000000';

console.log(`Registering grant "${mandate.grantId}" (${mandate.grantIdBytes32}) as owner ${ownerAddr}...`);
const txOut = execFileSync(
  cast,
  [
    'send',
    deployment.registryAddress,
    'registerGrant(bytes32,address,address,bytes32,uint256,uint256,uint64)',
    mandate.grantIdBytes32,
    agentAddr,
    executorAddr,
    mandate.mandateHash,
    capWei,
    budgetWei,
    '0',
    '--rpc-url',
    deployment.rpcUrl,
    '--private-key',
    ownerPrivateKey,
  ],
  { cwd: ROOT, encoding: 'utf8' },
);
console.log(txOut);

const verifyOut = execFileSync(
  cast,
  [
    'call',
    deployment.registryAddress,
    'isGrantActive(bytes32,uint32,bytes32)(bool,string)',
    mandate.grantIdBytes32,
    '1',
    mandate.mandateHash,
    '--rpc-url',
    deployment.rpcUrl,
  ],
  { cwd: ROOT, encoding: 'utf8' },
);
console.log('isGrantActive verification:', verifyOut.trim());
