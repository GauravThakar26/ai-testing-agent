import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  getCachedFillExpression,
  getEnvironmentReference,
  readRequiredEnvironmentValue,
} from './secret-values.js';

test('environment references are accepted only as complete placeholders', () => {
  assert.equal(getEnvironmentReference('{{env:CRM_PASSWORD}}'), 'CRM_PASSWORD');
  assert.equal(getEnvironmentReference('prefix-{{env:CRM_PASSWORD}}'), undefined);
  assert.equal(getEnvironmentReference('{{env:INVALID-NAME}}'), undefined);
});

test('cached fills reference environment variables without embedding their values', () => {
  assert.equal(getCachedFillExpression('{{env:CRM_PASSWORD}}'), 'requireEnv("CRM_PASSWORD")');
  assert.equal(getCachedFillExpression('ordinary text'), '"ordinary text"');
});

test('missing environment variables fail explicitly', () => {
  const name = 'AITESTINGAGENT_MISSING_SECRET_TEST';
  delete process.env[name];
  assert.throws(() => readRequiredEnvironmentValue(name), new RegExp(name));
});
