import { tool } from 'ai';
import { z } from 'zod';
import { Page } from 'playwright';
import { expect } from '@playwright/test';
import { execFile } from 'node:child_process';
import {
  getEnvironmentReference,
  getEnvironmentReferences,
  readRequiredEnvironmentValue,
} from '../secret-values.js';
import { collectCredentials } from '../credentials.js';

interface ExecError extends Error {
  code?: string | number;
  stdout?: string;
  stderr?: string;
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const execFileAsync = (
  cmd: string,
  args: string[],
  options: { timeout: number }
): Promise<{ stdout: string; stderr: string }> =>
  new Promise((resolve, reject) => {
    execFile(cmd, args, options, (error, stdout, stderr) => {
      if (error) {
        Object.assign(error, { stdout, stderr });
        reject(error);
      } else {
        resolve({ stdout, stderr });
      }
    });
  });

export interface RecordedStep {
  type: 'goto' | 'click' | 'fill' | 'press' | 'assert';
  url?: string;
  selector?: string;
  value?: string;
  assertion?: 'toHaveURL' | 'toHaveTitle' | 'toBeVisible' | 'toContainText';
  expected?: string;
}

interface TestingToolOptions {
  allowedCommands?: string[];
  onSensitiveValue?: () => void;
  credentialVariables?: string[];
}

export function createTestingTools(
  page: Page,
  actionLog: RecordedStep[],
  {
    allowedCommands = ['npm', 'npx'],
    onSensitiveValue,
    credentialVariables = [],
  }: TestingToolOptions = {}
) {
  return {
    request_credentials: tool({
      description: [
        'Use when the website explicitly rejects login credentials or browser_act reports a missing credential variable.',
        'Ask the user in the terminal for replacement values using only variable names present in the test specification.',
        'The password is hidden while entered; never request credentials in chat or reveal the entered values.',
      ].join(' '),
      inputSchema: z.object({
        usernameVariable: z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/),
        passwordVariable: z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/),
      }),
      execute: async ({ usernameVariable, passwordVariable }) => {
        const allowed = new Set(credentialVariables);
        if (!allowed.has(usernameVariable) || !allowed.has(passwordVariable)) {
          throw new Error('Credential variable names must be declared in the test specification.');
        }
        const result = await collectCredentials(usernameVariable, passwordVariable);
        return {
          credentialsUpdated: true,
          savedToEnv: result.saved,
          usernameVariable,
          passwordVariable,
        };
      },
    }),

    browser_navigate: tool({
      description: 'Navigate to a URL and return the page title and accessibility snapshot.',
      inputSchema: z.object({ url: z.string().url() }),
      execute: async ({ url }) => {
        await page.goto(url, { waitUntil: 'domcontentloaded' });
        actionLog.push({ type: 'goto', url });
        const snapshot = await page.locator('body').ariaSnapshot();
        return { url: page.url(), title: await page.title(), snapshot: snapshot.slice(0, 8000) };
      },
    }),

    browser_act: tool({
      description: [
        'Click, fill, or press a key on a Playwright locator (role, text, or CSS).',
        'For credentials, pass an exact environment placeholder such as {{env:CRM_USERNAME}}.',
        'Never pass or repeat a real password; placeholder values are resolved locally and redacted.',
      ].join(' '),
      inputSchema: z.object({
        action: z.enum(['click', 'fill', 'press']),
        selector: z.string(),
        value: z.string().optional(),
      }),
      execute: async ({ action, selector, value }) => {
        const loc = page.locator(selector).first();
        const envName = action === 'fill' ? getEnvironmentReference(value) : undefined;
        const isPasswordInput = action === 'fill'
          ? await loc.evaluate((element) =>
              element instanceof HTMLInputElement && element.type === 'password')
          : false;
        if (isPasswordInput && value && !envName) {
          throw new Error('Password fields require an {{env:VARIABLE_NAME}} placeholder; no value was entered.');
        }

        const resolvedValue = envName ? readRequiredEnvironmentValue(envName) : value ?? '';
        if (envName) onSensitiveValue?.();

        try {
          if (action === 'click') await loc.click({ timeout: 5000 });
          if (action === 'fill') await loc.fill(resolvedValue, { timeout: 5000 });
          if (action === 'press') await loc.press(value ?? 'Enter', { timeout: 5000 });
        } catch (error: unknown) {
          if (envName) {
            throw new Error(`Failed to fill ${envName} into ${selector}; the credential value was redacted.`);
          }
          throw error;
        }

        actionLog.push({ type: action, selector, value });
        if (envName) {
          return { url: page.url(), message: `Filled ${selector} using ${envName}; credential value redacted.` };
        }
        const snapshot = await page.locator('body').ariaSnapshot();
        return { url: page.url(), snapshot: snapshot.slice(0, 8000) };
      },
    }),

    browser_assert: tool({
      description: 'Run a deterministic Playwright assertion and record it for test caching.',
      inputSchema: z.object({
        assertion: z.enum(['toHaveURL', 'toHaveTitle', 'toBeVisible', 'toContainText']),
        selector: z.string().optional().describe('Required for toBeVisible and toContainText'),
        expected: z.string().optional().describe('Expected substring or regex pattern'),
      }),
      execute: async ({ assertion, selector, expected }) => {
        try {
          if (assertion === 'toHaveURL') {
            await expect(page).toHaveURL(new RegExp(expected ?? ''), { timeout: 5000 });
          } else if (assertion === 'toHaveTitle') {
            await expect(page).toHaveTitle(new RegExp(expected ?? ''), { timeout: 5000 });
          } else if (assertion === 'toBeVisible') {
            if (!selector) throw new Error('selector is required for toBeVisible');
            await expect(page.locator(selector).first()).toBeVisible({ timeout: 5000 });
          } else if (assertion === 'toContainText') {
            if (!selector) throw new Error('selector is required for toContainText');
            await expect(page.locator(selector).first()).toContainText(expected ?? '', { timeout: 5000 });
          }

          actionLog.push({ type: 'assert', assertion, selector, expected });
          return { passed: true, assertion, selector, expected };
        } catch (error: unknown) {
          return { passed: false, assertion, error: getErrorMessage(error).slice(0, 1000) };
        }
      },
    }),

    http_request: tool({
      description: 'Send an HTTP/GraphQL request and inspect status and body.',
      inputSchema: z.object({
        method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']),
        url: z.string().url(),
        headers: z.record(z.string(), z.string()).optional(),
        body: z.unknown().optional(),
      }),
      execute: async ({ method, url, headers, body }) => {
        const res = await fetch(url, {
          method,
          headers: { 'content-type': 'application/json', ...headers },
          body: body ? JSON.stringify(body) : undefined,
        });
        const text = await res.text();
        return { status: res.status, ok: res.ok, body: text.slice(0, 6000) };
      },
    }),

    run_test_command: tool({
      description: 'Run an allowlisted test command in the workspace.',
      inputSchema: z.object({
        cmd: z.enum(['npm', 'npx']),
        args: z.array(z.string()),
      }),
      execute: async ({ cmd, args }) => {
        if (!allowedCommands.includes(cmd)) throw new Error(`Command not allowed: ${cmd}`);
        try {
          const { stdout, stderr } = await execFileAsync(cmd, args, { timeout: 30000 });
          return { exitCode: 0, stdout: stdout.slice(-4000), stderr: stderr.slice(-2000) };
        } catch (error: unknown) {
          const execError = error as ExecError;
          return {
            exitCode: execError.code ?? 1,
            stdout: String(execError.stdout ?? '').slice(-4000),
            stderr: String(execError.stderr ?? '').slice(-2000),
          };
        }
      },
    }),

    finish_test: tool({
      description: 'Call when all assertions are verified or a blocking failure is confirmed.',
      inputSchema: z.object({
        passed: z.boolean(),
        summary: z.string(),
        assertions: z.array(
          z.object({
            name: z.string(),
            passed: z.boolean(),
            evidence: z.string(),
          })
        ),
      }),
      execute: async (result) => result,
    }),
  };
}
