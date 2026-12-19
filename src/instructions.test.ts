import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadAgentInstructions } from './instructions.js';

test('authentication skill is omitted for public specs and loaded for credential placeholders', async () => {
  const publicInstructions = await loadAgentInstructions('Check the page title.');
  const authenticatedInstructions = await loadAgentInstructions(
    'Sign in with {{env:CRM_USERNAME}} and {{env:CRM_PASSWORD}}.'
  );

  assert.doesNotMatch(publicInstructions.executor, /request_credentials/);
  assert.match(authenticatedInstructions.executor, /request_credentials/);
  assert.match(authenticatedInstructions.verifier, /request_credentials/);
  assert.doesNotMatch(authenticatedInstructions.planner, /request_credentials/);
});
