import { execFile } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import path from 'node:path';
import { runWithSelfHealing } from './runner.js';
import { writeAllureResults, writeJUnitReport, TestRunResult } from './reporter.js';

const execFileAsync = promisify(execFile);

async function main() {
  const specsDir = path.resolve('specs');
  const allEntries = (await readdir(specsDir)).filter((f) => f.endsWith('.md'));
  const requestedSpecIds = readRequestedSpecIds();
  const entries = requestedSpecIds
    ? allEntries.filter((file) => requestedSpecIds.has(path.basename(file, '.md')))
    : allEntries;

  if (requestedSpecIds) {
    const availableIds = new Set(allEntries.map((file) => path.basename(file, '.md')));
    const unknownIds = [...requestedSpecIds].filter((id) => !availableIds.has(id));
    if (unknownIds.length > 0) {
      throw new Error(`Unknown spec ID(s): ${unknownIds.join(', ')}`);
    }
  }

  if (entries.length === 0) {
    console.log('No .md specs found to run.');
    return;
  }

  const results: TestRunResult[] = [];

  for (const file of entries) {
    const testId = path.basename(file, '.md');
    const goal = await readFile(path.join(specsDir, file), 'utf8');
    const businessTitle = goal.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? humanize(testId);
    console.log(`Running: ${testId}...`);

    const res = await runWithSelfHealing(testId, goal, businessTitle);
    results.push(res);

    const icon = res.passed ? 'PASS' : 'FAIL';
    console.log(`[${icon}] ${testId} (${res.mode}, ${res.durationMs}ms) - ${res.summary ?? ''}`);
    if (res.tracePath) {
      console.log(`       Trace saved: ${res.tracePath}`);
    }
  }

  const reportPath = await writeJUnitReport(results);
  console.log(`JUnit report written to ${reportPath}`);

  const allureResultsPath = await writeAllureResults(results);
  const allureCli = path.resolve('node_modules/allure-commandline/bin/allure');
  await execFileAsync(process.execPath, [
    allureCli,
    'generate',
    allureResultsPath,
    '--clean',
    '--single-file',
    '-o',
    'allure-report',
  ], {
    env: {
      ...process.env,
      JAVA_HOME: await resolveJavaHome(),
    },
  });
  console.log('Business-readable Allure report generated at allure-report/index.html');

  const passedCount = results.filter((result) => result.passed).length;
  console.log(`Business summary: ${passedCount} of ${results.length} checks passed.`);

  if (results.some((r) => !r.passed)) {
    process.exitCode = 1;
  }
}

function readRequestedSpecIds(): Set<string> | undefined {
  const value = process.env.AI_TEST_SPEC_IDS;
  if (value === undefined) return undefined;

  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error('AI_TEST_SPEC_IDS must be a JSON array of spec IDs.');
  }
  if (!Array.isArray(parsed) || parsed.length === 0 || parsed.some((id) => typeof id !== 'string')) {
    throw new Error('AI_TEST_SPEC_IDS must be a non-empty JSON array of spec IDs.');
  }
  return new Set(parsed);
}

function humanize(value: string): string {
  return value.replace(/[-_]+/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

async function resolveJavaHome(): Promise<string> {
  const { stdout, stderr } = await execFileAsync('java', [
    '-XshowSettings:properties',
    '-version',
  ]);
  const javaHome = `${stdout}\n${stderr}`.match(/java\.home\s*=\s*(.+)/)?.[1]?.trim();
  if (!javaHome) {
    throw new Error('Unable to determine Java home required to generate the Allure report.');
  }
  return javaHome;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
