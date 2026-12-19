import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { writeEnvironmentValues } from './credentials.js';
import {
  ENCODED_ENV_VALUE_PREFIX,
  readRequiredEnvironmentValue,
} from './secret-values.js';

test('environment updates preserve unrelated settings and replace existing keys', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'ai-testing-agent-'));
  const filePath = path.join(directory, '.env');
  const updatedValue = 'new # "quoted" and \'single\' \\ value';
  const allQuotesValue = 'both " and \' and ` plus # and \\';
  const prefixedValue = `${ENCODED_ENV_VALUE_PREFIX}a-literal-password`;
  try {
    await writeEnvironmentValues(filePath, { EXISTING: 'old', KEEP: 'value' });
    await writeEnvironmentValues(filePath, {
      EXISTING: updatedValue,
      ALL_QUOTES: allQuotesValue,
      PREFIXED: prefixedValue,
    });

    const contents = await readFile(filePath, 'utf8');
    assert.match(contents, /EXISTING=`new # "quoted" and 'single' \\ value`/);
    assert.match(contents, /KEEP='value'/);
    assert.equal(contents.match(/^EXISTING=/gm)?.length, 1);
    const parsed = JSON.parse(execFileSync(
      process.execPath,
      [
        '--env-file',
        filePath,
        '-p',
        'JSON.stringify({ existing: process.env.EXISTING, allQuotes: process.env.ALL_QUOTES, prefixed: process.env.PREFIXED })',
      ],
      { encoding: 'utf8' }
    )) as { existing: string; allQuotes: string; prefixed: string };
    process.env.AITEST_EXISTING = parsed.existing;
    process.env.AITEST_ALL_QUOTES = parsed.allQuotes;
    process.env.AITEST_PREFIXED = parsed.prefixed;
    assert.equal(readRequiredEnvironmentValue('AITEST_EXISTING'), updatedValue);
    assert.equal(readRequiredEnvironmentValue('AITEST_ALL_QUOTES'), allQuotesValue);
    assert.equal(readRequiredEnvironmentValue('AITEST_PREFIXED'), prefixedValue);
  } finally {
    delete process.env.AITEST_EXISTING;
    delete process.env.AITEST_ALL_QUOTES;
    delete process.env.AITEST_PREFIXED;
    await rm(directory, { recursive: true, force: true });
  }
});
