import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { runTestAgent } from './agent.js';
import { TestRunResult } from './reporter.js';
import { SECURE_CACHE_MARKER } from './secret-values.js';

const execFileAsync = promisify(execFile);

export async function runWithSelfHealing(
  testId: string,
  testGoal: string,
  businessTitle = humanize(testId)
): Promise<TestRunResult> {
  const cachedPath = `tests/cached/${testId}.spec.ts`;
  const start = Date.now();

  try {
    const cachedSpec = await readFile(cachedPath, 'utf8');
    if (!cachedSpec.includes(SECURE_CACHE_MARKER)) {
      throw new Error('Cached test predates secure credential handling.');
    }
    const expectedFingerprint = `// Specification fingerprint: ${createHash('sha256')
      .update(testGoal)
      .digest('hex')}`;
    if (!cachedSpec.includes(expectedFingerprint)) {
      throw new Error('Cached test does not match the current business specification.');
    }
    await runPlaywrightSpec(cachedPath);
    return withBusinessContext({
      testId,
      mode: 'cached',
      passed: true,
      durationMs: Date.now() - start,
      summary: 'All business checks passed using the previously generated Playwright test.',
    }, businessTitle, testGoal);
  } catch {
    let result;
    try {
      result = await runTestAgent(testId, testGoal);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return withBusinessContext({
        testId,
        mode: 'agent-healed',
        passed: false,
        durationMs: Date.now() - start,
        summary: `AI-assisted testing could not complete: ${message.slice(0, 1000)}`,
      }, businessTitle, testGoal);
    }

    if (result.passed) {
      try {
        await runPlaywrightSpec(cachedPath);
        return withBusinessContext({
          testId,
          mode: 'agent-healed',
          passed: true,
          durationMs: Date.now() - start,
          summary: 'AI agents verified the business checks and the generated Playwright test passed.',
        }, businessTitle, testGoal);
      } catch (cacheError) {
        const message = cacheError instanceof Error
          ? cacheError.message
          : 'Generated cached spec failed verification';
        return withBusinessContext({
          testId,
          mode: 'agent-healed',
          passed: false,
          durationMs: Date.now() - start,
          summary: `AI agents reported success, but the generated Playwright test failed: ${message.slice(0, 500)}`,
          tracePath: result.tracePath,
        }, businessTitle, testGoal);
      }
    }

    return withBusinessContext({
      testId,
      mode: 'agent-healed',
      passed: result.passed,
      durationMs: Date.now() - start,
      summary: result.summary,
      tracePath: result.tracePath,
    }, businessTitle, testGoal);
  }
}

function withBusinessContext(
  result: TestRunResult,
  businessTitle: string,
  specification: string
): TestRunResult {
  return { ...result, businessTitle, specification };
}

function humanize(value: string): string {
  return value.replace(/[-_]+/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function runPlaywrightSpec(specPath: string) {
  const playwrightCli = path.resolve('node_modules/playwright/cli.js');
  return execFileAsync(process.execPath, [playwrightCli, 'test', specPath]);
}
