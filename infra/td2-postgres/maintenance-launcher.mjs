import { fork } from 'node:child_process';
import { readFile, realpath, rename } from 'node:fs/promises';
import { join, resolve, relative } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { childEnvironment, GuardError, requireSafe, safeWorkerCode } from './guard.mjs';
import { cliArguments, maintenanceCommand, maintenanceTarget, operationTarget } from './maintenance-plan.mjs';
import { makeStage, sourceFingerprint } from './maintenance-stage.mjs';
import { prismaEntry, runClosedNode } from './maintenance-cli.mjs';
import { acquireMaintenanceLock } from './maintenance-lock.mjs';
import { integrationVerdict } from './integration-result.mjs';

const normalizeNewlines = text => text.replaceAll('\r\n', '\n');

async function checkDeclaration(path) {
  const { default: ts } = await import('typescript');
  const options = {
    module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext,
    target: ts.ScriptTarget.ES2023, strict: true, skipLibCheck: false, noEmit: true, types: ['node'],
  };
  const program = ts.createProgram([path], options);
  const source = program.getSourceFile(path);
  requireSafe(source, 'ARTIFACT_DECLARATION_MISSING');
  const imports = source.statements.filter(ts.isImportDeclaration).map(node => node.moduleSpecifier.text);
  const expected = ['adapter/operation-types', 'target/codec-types', 'family-contract/types', 'contract/types'];
  const errors = ts.getPreEmitDiagnostics(program).filter(diagnostic => diagnostic.category === ts.DiagnosticCategory.Error);
  return {
    publicImportsResolved: !imports.some(name => name.startsWith('@internal/')) &&
      expected.every(subpath => {
        const name = `@prisma/orm-postgres/${subpath}`;
        return imports.includes(name) && Boolean(ts.resolveModuleName(
          name, path, options, ts.sys, undefined, undefined, ts.ModuleKind.ESNext,
        ).resolvedModule);
      }),
    declarationErrors: errors.filter(diagnostic => diagnostic.file === source).length,
    typeErrors: errors.length,
    typeErrorCodes: [...new Set(errors.map(diagnostic => diagnostic.code))],
  };
}

export async function runMaintenance(args, context) {
  const { command, parameters } = maintenanceCommand(args);
  const { workspace, local, environment, loadState, inspectIdentity, explicitUrl, sqlQualification } = context;
  if (command === 'artifacts-check') {
    const reports = [];
    for (const legacy of [true, false]) {
      const { directory } = await makeStage(workspace, join(workspace, 'artifacts', 'td2-postgres-offline'), legacy, environment);
      const beforeJson = JSON.parse(await readFile(join(directory, 'contract.json'), 'utf8'));
      const beforeTypes = await readFile(join(directory, 'contract.d.ts'), 'utf8');
      for (const name of ['contract.json', 'contract.d.ts']) await rename(join(directory, name), join(directory, 'expected-' + name));
      await runClosedNode(workspace, directory, [prismaEntry(workspace), ...cliArguments('emit')], environment, undefined, [], 'emit');
      reports.push({ legacy, directory,
        jsonEqual: isDeepStrictEqual(beforeJson, JSON.parse(await readFile(join(directory, 'contract.json'), 'utf8'))),
        declarationsEqual: normalizeNewlines(beforeTypes) === normalizeNewlines(await readFile(join(directory, 'contract.d.ts'), 'utf8')),
        ...await checkDeclaration(join(directory, 'contract.d.ts')) });
    }
    process.stdout.write(JSON.stringify({ operation: command, reports }) + '\n');
    requireSafe(reports.every(report => report.jsonEqual), 'ARTIFACT_JSON_DRIFT');
    requireSafe(reports.every(report => report.declarationsEqual), 'ARTIFACT_DECLARATION_DRIFT');
    requireSafe(reports.every(report => report.publicImportsResolved && report.typeErrors === 0), 'ARTIFACT_DECLARATION_TYPECHECK_FAILED');
    return;
  }
  const finish = await acquireMaintenanceLock(local, command);
  let cleanupComplete = true;
  try {
  const state = await loadState();
  requireSafe(state.containerId, 'PINNED_CONTAINER_REQUIRED');
  const database = operationTarget(command, parameters);
  const paths = ['qualify-postinit', 'seed-catalogs'].includes(command) ? parameters.slice(1) : parameters.slice(0, 2);
  const runtime = await explicitUrl(paths[0], database);
  // The explicitly named existing admin secret is read only after runtime URL
  // and Docker identity checks. No admin URL or additional secret file is written.
  requireSafe(relative(local, resolve(workspace, paths[1])) === 'admin-password', 'ADMIN_SECRET_FILE_REJECTED');
  await inspectIdentity(state, state.containerId);
  const mode = ['fresh-preview', 'fresh-init', 'upgrade-preview', 'upgrade-init'].includes(command) ? 'empty' : 'postinit';
  await sqlQualification(runtime, state.marker, mode);
  requireSafe(relative(await realpath(local), await realpath(join(local, 'admin-password'))) === 'admin-password', 'ADMIN_SECRET_FILE_REJECTED');
  const password = (await readFile(join(local, 'admin-password'), 'utf8')).trim();
  const raw = `postgresql://td2_admin:${password}@127.0.0.1:55432/${database}`;
  maintenanceTarget(raw, database, password);
  const fingerprint = await sourceFingerprint(workspace);
  const phase = command.startsWith('upgrade-migration') || command === 'upgrade-migrate' ? parameters[2] : undefined;
  const stage = await makeStage(workspace, local, command.startsWith('upgrade-') && !phase || phase === 'foundation', environment);
  const payload = { command, database, phase, suite: ['fresh-integration', 'fresh-concurrency'].includes(command) ? parameters[2] : undefined, raw, password, runtime, marker: state.marker, containerId: state.containerId,
    sourceFingerprint: fingerprint, stage: stage.directory, workspace, local,
    approval: ['fresh-init', 'upgrade-init', 'upgrade-migrate'].includes(command) ? parameters.at(-1) : undefined };
  const result = await new Promise((resolveResult, reject) => {
    cleanupComplete = false;
    const child = fork(join(workspace, 'infra/td2-postgres/maintenance-worker.mjs'), [], {
      cwd: stage.directory, env: childEnvironment(environment), execArgv: [], silent: true, windowsHide: true,
    });
    let response;
    child.stdout.resume(); child.stderr.resume();
    child.on('message', value => { response = value; });
    child.once('error', () => { reject(new GuardError('MAINTENANCE_WORKER_FAILED')); });
    child.once('exit', code => {
      cleanupComplete = response?.cleanupComplete === true;
      if (code === 0 && response?.ok === true) resolveResult(response.result);
      else reject(new GuardError(safeWorkerCode(response?.code)));
    });
    child.send(payload);
  });
  const verdict = ['fresh-integration', 'fresh-concurrency'].includes(command)
    ? integrationVerdict(parameters[2], result) : { release: true, error: null };
  cleanupComplete = cleanupComplete && verdict.release;
  process.stdout.write(JSON.stringify({ operation: command, database, ...result }) + '\n');
  requireSafe(!verdict.error, verdict.error);
  } finally { await finish(cleanupComplete); }
}
