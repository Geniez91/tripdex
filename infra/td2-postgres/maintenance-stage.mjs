import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { baseline, digest, hashes, migrationNames } from './maintenance-plan.mjs';
import { requireSafe } from './guard.mjs';

const execute = promisify(execFile);
export async function makeStage(workspace, local, legacy, environment) {
  const directory = join(local, 'runs', randomUUID());
  await mkdir(directory, { recursive: true });
  const api = join(workspace, 'apps/api');
  // Prisma derives its public import surface from the nearest npm manifest.
  for (const path of ['package.json', 'src/prisma/contract.prisma', 'src/prisma/contract.json', 'src/prisma/contract.d.ts']) {
    const source = `apps/api/${path}`;
    const content = legacy ? (await execute('git', ['show', `${baseline}:${source}`], {
      cwd: workspace, env: environment, windowsHide: true, maxBuffer: 8_000_000,
    })).stdout : await readFile(join(workspace, source), 'utf8');
    await writeFile(join(directory, path.split('/').at(-1)), content);
  }
  await cp(join(api, 'migrations'), join(directory, 'migrations'), { recursive: true });
  await writeFile(join(directory, 'empty.env'), '');
  await writeFile(join(directory, 'prisma.config.ts'), `import { definePrismaConfig } from '@prisma/cli-engine';
import { defineConfig } from '@prisma/orm-postgres/config';
export default definePrismaConfig({orm:defineConfig({contract:'./contract.prisma',...(process.env.DATABASE_URL?{db:{connection:process.env.DATABASE_URL}}:{})})});
`);
  const contract = JSON.parse(await readFile(join(directory, 'contract.json'), 'utf8'));
  const storageHash = contract.storage?.storageHash;
  requireSafe(storageHash === (legacy ? hashes.legacy : hashes.current), 'CONTRACT_HASH_REJECTED');
  let previous = hashes.legacy;
  for (const name of migrationNames) {
    const metadata = JSON.parse(await readFile(join(directory, 'migrations/app', name, 'migration.json'), 'utf8'));
    requireSafe(metadata.from === previous && /^[a-f0-9]{64}$/.test(metadata.migrationHash), 'MIGRATION_CHAIN_REJECTED');
    previous = metadata.to;
  }
  requireSafe(previous === hashes.current, 'MIGRATION_CHAIN_REJECTED');
  return { directory, storageHash };
}

export async function sourceFingerprint(workspace) {
  const paths = ['apps/api/package.json', 'apps/api/src/prisma/contract.prisma', 'apps/api/src/prisma/contract.json', 'apps/api/src/prisma/contract.d.ts'];
  async function collect(directory) {
    for (const entry of await readdir(join(workspace, directory), { withFileTypes: true })) {
      const path = `${directory}/${entry.name}`;
      if (entry.isDirectory()) await collect(path);
      else if (entry.isFile()) paths.push(path);
      else requireSafe(false, 'SOURCE_SYMLINK_REJECTED');
    }
  }
  await collect('apps/api/migrations');
  await collect('apps/api/src/prisma/data');
  await collect('infra/td2-postgres');
  for (const name of ['seed.ts', 'seed-collection.ts', 'seed-disney-cli.ts', 'seed-universal-cli.ts', 'seed-universal.ts', 'db.ts']) paths.push(`apps/api/src/prisma/${name}`);
  paths.push('apps/api/src/current-user/development-user.ts');
  return digest((await Promise.all(paths.sort().map(async path => `${path}:${digest(await readFile(join(workspace, path)))}`))).join('\n'));
}

export async function buildSeedStage(workspace, directory) {
  const { default: ts } = await import('typescript');
  const sources = ['prisma/seed.ts', 'prisma/seed-collection.ts', 'prisma/seed-disney-cli.ts',
    'prisma/seed-universal-cli.ts', 'prisma/seed-universal.ts', 'prisma/db.ts', 'current-user/development-user.ts'];
  for (const path of sources) {
    const target = join(directory, 'seed-build', path.replace(/\.ts$/, '.js'));
    await mkdir(dirname(target), { recursive: true });
    const source = await readFile(join(workspace, 'apps/api/src', path), 'utf8');
    const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2023 }, reportDiagnostics: true });
    requireSafe(!output.diagnostics?.some(diagnostic => diagnostic.category === ts.DiagnosticCategory.Error), 'SEED_BUILD_REJECTED');
    await writeFile(target, output.outputText);
  }
  await cp(join(workspace, 'apps/api/src/prisma/data'), join(directory, 'seed-build/prisma/data'), { recursive: true });
  await cp(join(workspace, 'apps/api/src/prisma/contract.json'), join(directory, 'seed-build/prisma/contract.json'));
  return join(directory, 'seed-build/prisma');
}
