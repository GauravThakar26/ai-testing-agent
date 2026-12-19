import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { generateText, ModelMessage } from 'ai';
import { createTestingTools, RecordedStep } from './tools/index.js';
import { getAuthStatePath } from './auth-state.js';
import { loadAgentInstructions } from './instructions.js';
import { createConfiguredModel } from './model-provider.js';
import {
  getCachedFillExpression,
  getEnvironmentReference,
  getEnvironmentReferences,
  ENCODED_ENV_VALUE_PREFIX,
  SECURE_CACHE_MARKER,
} from './secret-values.js';

export interface AgentRunResult {
  steps: number;
  passed: boolean;
  summary: string;
  tracePath?: string;
}

interface TestPlan {
  objective: string;
  steps: string[];
  assertions: Array<{
    name: string;
    method: 'browser' | 'http';
  }>;
}

export async function runTestAgent(
  testId: string,
  testGoal: string,
  maxSteps = 12
): Promise<AgentRunResult> {
  const model = createConfiguredModel();
  const browser = await chromium.launch({ headless: true });
  const authStatePath = getAuthStatePath(testId);
  const context = await browser.newContext(
    existsSync(authStatePath) ? { storageState: authStatePath } : {}
  );
  await context.tracing.start({ screenshots: true, snapshots: true, sources: true });

  const page = await context.newPage();
  const actionLog: RecordedStep[] = [];
  let sensitiveValueUsed = false;
  const tools = createTestingTools(page, actionLog, {
    onSensitiveValue: () => {
      sensitiveValueUsed = true;
    },
    credentialVariables: [...new Set(getEnvironmentReferences(testGoal))],
  });
  const instructions = await loadAgentInstructions(testGoal);
  const { finish_test: _finishTest, ...executionTools } = tools;
  void _finishTest;

  let passed = false;
  let agentSteps = 0;
  let finalResult: AgentRunResult = {
    steps: maxSteps,
    passed: false,
    summary: 'Exceeded max step budget',
  };

  try {
    const plannerResult = await generateText({
      model,
      instructions: instructions.planner,
      messages: [
        { role: 'user', content: `Create a test plan for:\n${testGoal}` },
      ],
    });
    agentSteps++;

    const plan = parseTestPlan(plannerResult.text, testGoal);
    console.log(`[Planner] ${plan.objective}`);

    const executorMessages: ModelMessage[] = [
      {
        role: 'user',
        content: [
          `Execute this plan:\n${JSON.stringify(plan)}`,
          `Original specification:\n${testGoal}`,
        ].join('\n\n'),
      },
    ];

    for (let step = 1; step <= maxSteps; step++) {
      agentSteps++;
      const response = await generateText({
        model,
        instructions: instructions.executor,
        messages: executorMessages,
        tools: executionTools,
      });

      executorMessages.push(...response.response.messages);

      if (response.toolCalls.length === 0) break;
      if (step === maxSteps) {
        executorMessages.push({
          role: 'user',
          content: 'No more execution steps are available.',
        });
      }
    }

    console.log(`[Executor] Collected ${actionLog.length} recorded actions`);

    const verifierMessages: ModelMessage[] = [
      {
        role: 'user',
        content: [
          `Independently verify this plan:\n${JSON.stringify(plan)}`,
          `Original specification:\n${testGoal}`,
          `Executor action count: ${actionLog.length}`,
          'Re-run the decisive browser/API assertions and call finish_test.',
        ].join('\n\n'),
      },
    ];

    for (let step = 1; step <= maxSteps; step++) {
      agentSteps++;
      const response = await generateText({
        model,
        instructions: instructions.verifier,
        messages: verifierMessages,
        tools,
      });

      verifierMessages.push(...response.response.messages);
      const verdict = response.toolResults.find((r) => r.toolName === 'finish_test');
      if (verdict) {
        const payload = verdict.output as { passed: boolean; summary: string };
        finalResult = {
          steps: agentSteps,
          passed: payload.passed,
          summary: payload.summary,
        };
        passed = payload.passed;
        break;
      }

      if (response.toolCalls.length === 0) break;
    }

    if (!passed) {
      console.log('[Verifier] Verification did not produce a passing verdict');
    } else {
      console.log('[Verifier] Verification passed');
    }

    if (passed && actionLog.length > 0) {
      await mkdir(path.dirname(authStatePath), { recursive: true });
      await context.storageState({ path: authStatePath });
      await writeCachedSpec(testId, testGoal, actionLog, plan);
    }

    return finalResult;
  } finally {
    if (!passed && !sensitiveValueUsed) {
      await mkdir('traces', { recursive: true });
      const tracePath = path.join('traces', `fail-${testId}-${Date.now()}.zip`);
      await context.tracing.stop({ path: tracePath });
      finalResult.tracePath = tracePath;
    } else {
      await context.tracing.stop();
    }
    await browser.close();
  }
}

function parseTestPlan(text: string, fallbackGoal: string): TestPlan {
  const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  try {
    const parsed = JSON.parse(cleaned) as Partial<TestPlan>;
    if (Array.isArray(parsed.steps) && Array.isArray(parsed.assertions)) {
      return {
        objective: parsed.objective ?? 'Execute the test specification',
        steps: parsed.steps,
        assertions: parsed.assertions,
      };
    }
  } catch {
    // Fall through to a safe plan based on the specification.
  }

  return {
    objective: 'Execute the test specification',
    steps: [fallbackGoal],
    assertions: [{ name: 'Test specification', method: 'browser' }],
  };
}

async function writeCachedSpec(
  testId: string,
  goal: string,
  steps: RecordedStep[],
  plan: TestPlan
) {
  await mkdir('tests/cached', { recursive: true });
  const authStatePath = getAuthStatePath(testId);
  const lines = steps.map((s) => {
    const sel = JSON.stringify(s.selector ?? '');
    if (s.type === 'goto') return `  await page.goto(${JSON.stringify(s.url)});`;
    if (s.type === 'click') return `  await page.locator(${sel}).first().click();`;
    if (s.type === 'fill') {
      return `  await page.locator(${sel}).first().fill(${getCachedFillExpression(s.value)});`;
    }
    if (s.type === 'press') return `  await page.locator(${sel}).first().press(${JSON.stringify(s.value ?? 'Enter')});`;

    if (s.assertion === 'toHaveURL') {
      return `  await expect(page).toHaveURL(new RegExp(${JSON.stringify(s.expected ?? '')}));`;
    }
    if (s.assertion === 'toHaveTitle') {
      return `  await expect(page).toHaveTitle(new RegExp(${JSON.stringify(s.expected ?? '')}));`;
    }
    if (s.assertion === 'toBeVisible') {
      return `  await expect(page.locator(${sel}).first()).toBeVisible();`;
    }
    return `  await expect(page.locator(${sel}).first()).toContainText(${JSON.stringify(s.expected ?? '')});`;
  });

  const content = [
    `import { test, expect } from '@playwright/test';`,
    ``,
    `// Auto-generated by AI testing agent`,
    SECURE_CACHE_MARKER,
    `// Specification fingerprint: ${createHash('sha256').update(goal).digest('hex')}`,
    `// Goal: ${goal.replace(/\n/g, ' ')}`,
    `// Planner objective: ${plan.objective.replace(/\n/g, ' ')}`,
    ...(steps.some((step) => step.type === 'fill' && getEnvironmentReference(step.value))
      ? []
      : [`test.use({ storageState: ${JSON.stringify(authStatePath.replace(/\\/g, '/'))} });`]),
    `const requireEnv = (name: string): string => {`,
    `  const value = process.env[name];`,
    `  if (value === undefined) throw new Error(\`Required environment variable \${name} is not set.\`);`,
    `  return value.startsWith(${JSON.stringify(ENCODED_ENV_VALUE_PREFIX)})`,
    `    ? Buffer.from(value.slice(${JSON.stringify(ENCODED_ENV_VALUE_PREFIX.length)}), 'base64').toString('utf8')`,
    `    : value;`,
    `};`,
    ``,
    `test(${JSON.stringify(testId)}, async ({ page }) => {`,
    ...lines,
    `});`,
    ``,
  ].join('\n');

  await writeFile(path.join('tests/cached', `${testId}.spec.ts`), content, 'utf8');
}
