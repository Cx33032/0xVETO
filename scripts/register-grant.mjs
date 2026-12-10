import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  createDefaultAtlasMandate,
  createDefaultIrisMandate,
  DEFAULT_ALLOWLISTED_DEX,
  DEFAULT_OWNER_ME_ID,
} from '../src/presets.js';
import { verifyDeployment } from '../src/deployment-check.js';
import { loadEnvFile, resolveFoundryBinary, ROOT } from './foundry-env.mjs';

loadEnvFile();

const localPath = resolve(ROOT, 'deployments', 'me-testnet.json');
const publicPath = resolve(ROOT, 'deployments', 'harbor-public.json');
const deployPath = existsSync(localPath) ? localPath : publicPath;
if (!existsSync(deployPath)) {
  console.error('No deployment manifest found. Run `npm run deploy:testnet` first.');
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
const ownerMeId = process.env.OWNER_ME_ID || DEFAULT_OWNER_ME_ID;
const allowlistedDex = process.env.ALLOWLISTED_DEX || DEFAULT_ALLOWLISTED_DEX;

const registerAll = process.argv.includes('--all');
const targetAgent = process.argv.includes('--iris') ? 'Iris' : 'Atlas';
const targets = registerAll
  ? [
      createDefaultAtlasMandate({
        grantId: process.env.TEST_GRANT_ID || 'grant-atlas-01',
        owner: ownerAddr,
        ownerMeId,
        allowlistedDex,
      }),
      createDefaultIrisMandate({
        grantId: process.env.IRIS_GRANT_ID || 'grant-iris-01',
        owner: ownerAddr,
        ownerMeId,
      }),
    ]
  : [
      targetAgent === 'Iris'
        ? createDefaultIrisMandate({
            grantId: process.env.IRIS_GRANT_ID || 'grant-iris-01',
            owner: ownerAddr,
            ownerMeId,
          })
        : createDefaultAtlasMandate({
            grantId: process.env.TEST_GRANT_ID || 'grant-atlas-01',
            owner: ownerAddr,
            ownerMeId,
            allowlistedDex,
          }),
    ];

for (const mandate of targets) {
  const capWei = (BigInt(mandate.perOrderCap) * 10n ** 18n).toString();
  const budgetWei = (BigInt(mandate.totalBudget) * 10n ** 18n).toString();
  console.log(
    `Registering ${mandate.agentId} grant "${mandate.grantId}" (${mandate.grantIdBytes32}) on ${deployment.registryAddress} as owner ${ownerAddr}...`,
  );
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
  console.log(`${mandate.agentId} isGrantActive verification:`, verifyOut.trim());
}

console.log(`\nNext step: start the API with matching owner so mandateHash aligns:`);
console.log(`  CHRIS_PHONE_OWNER=${ownerAddr} npm run server:testnet`);
