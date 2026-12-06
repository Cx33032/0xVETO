import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const contracts = ['VetoMandateRegistry', 'VetoVault'];
const root = process.cwd();
const abiDir = resolve(root, 'abi');
mkdirSync(abiDir, { recursive: true });

for (const name of contracts) {
  const artifactPath = resolve(root, 'out', `${name}.sol`, `${name}.json`);
  const artifact = JSON.parse(readFileSync(artifactPath, 'utf8'));
  const output = {
    contractName: name,
    methodIdentifiers: artifact.methodIdentifiers ?? {},
    abi: artifact.abi,
    bytecode: artifact.bytecode?.object ?? '',
  };
  const outPath = resolve(abiDir, `${name}.json`);
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(output, null, 2) + '\n', 'utf8');
  console.log(`Exported ${name} ABI + selectors + bytecode -> abi/${name}.json`);
}
