import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { requireMeChain } from '../src/deployment-check.js';
import { resolve } from 'node:path';
import { loadEnvFile, resolveFoundryBinary, ROOT } from './foundry-env.mjs';

loadEnvFile();

const rpcUrl = process.env.ME_RPC_URL || 'http://118.175.0.249:8545';
const privateKey = process.env.DEPLOYER_PRIVATE_KEY;

if (!privateKey) {
  console.error('Missing DEPLOYER_PRIVATE_KEY in .env or environment.');
  console.error('Copy .env.example to .env and fill DEPLOYER_PRIVATE_KEY (never commit .env).');
  process.exit(1);
}

const forge = resolveFoundryBinary('forge');
const cast = resolveFoundryBinary('cast');

function runForge(args) {
  return execFileSync(forge, args, {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

console.log('1. Building Solidity contracts (Paris EVM) and exporting ABIs...');
runForge(['build']);
execFileSync(process.execPath, [resolve(ROOT, 'scripts', 'export-abis.mjs')], {
  cwd: ROOT,
  stdio: 'inherit',
});

const chainIdHex = execFileSync(cast, ['chain-id', '--rpc-url', rpcUrl], {
  cwd: ROOT,
  encoding: 'utf8',
}).trim();
requireMeChain(chainIdHex);
console.log(`2. Connected to ME testnet (chainId=${chainIdHex})`);

console.log('3. Deploying VetoMandateRegistry...');
const regRaw = runForge([
  'create',
  'contracts/VetoMandateRegistry.sol:VetoMandateRegistry',
  '--rpc-url',
  rpcUrl,
  '--private-key',
  privateKey,
  '--broadcast',
  '--json',
]);
const regResult = JSON.parse(regRaw);
const registryAddress = regResult.deployedTo;
console.log(`   VetoMandateRegistry deployed at ${registryAddress} (tx: ${regResult.transactionHash})`);

console.log('4. Deploying VetoVault linked to Registry...');
const vaultRaw = runForge([
  'create',
  'contracts/VetoVault.sol:VetoVault',
  '--rpc-url',
  rpcUrl,
  '--private-key',
  privateKey,
  '--constructor-args',
  registryAddress,
  '--broadcast',
  '--json',
]);
const vaultResult = JSON.parse(vaultRaw);
const vaultAddress = vaultResult.deployedTo;
console.log(`   VetoVault deployed at ${vaultAddress} (tx: ${vaultResult.transactionHash})`);

const deploymentsDir = resolve(ROOT, 'deployments');
mkdirSync(deploymentsDir, { recursive: true });
const outFile = resolve(deploymentsDir, 'me-testnet.json');
const manifest = {
  network: 'me-testnet',
  cosmosChainId: 'mechain_400-1',
  evmChainId: Number(chainIdHex),
  rpcUrl,
  explorerUrl: 'https://www.explorer-testnet.me/',
  registryAddress,
  registryDeployTx: regResult.transactionHash,
  vaultAddress,
  vaultDeployTx: vaultResult.transactionHash,
  deployedAt: new Date().toISOString(),
};
writeFileSync(outFile, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
console.log(`5. Saved deployment manifest -> deployments/me-testnet.json`);
