import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createConfiguredModel } from './model-provider.js';

test('configured model supports each built-in and OpenAI-compatible provider', () => {
  const names = [
    'AI_PROVIDER',
    'AI_MODEL',
    'AI_API_KEY',
    'AI_BASE_URL',
    'GOOGLE_GENERATIVE_AI_API_KEY',
    'OPENAI_API_KEY',
    'ANTHROPIC_API_KEY',
    'OPENAI_COMPATIBLE_API_KEY',
  ];
  const previous = new Map(names.map((name) => [name, process.env[name]]));

  try {
    process.env.AI_API_KEY = 'test-key';
    process.env.AI_PROVIDER = 'google';
    process.env.AI_MODEL = 'gemini-3.5-flash-lite';
    assert.equal(createConfiguredModel().modelId, 'gemini-3.5-flash-lite');

    process.env.AI_PROVIDER = 'openai';
    process.env.AI_MODEL = 'gpt-4o-mini';
    assert.equal(createConfiguredModel().modelId, 'gpt-4o-mini');

    process.env.AI_PROVIDER = 'anthropic';
    process.env.AI_MODEL = 'claude-3-5-haiku-latest';
    assert.equal(createConfiguredModel().modelId, 'claude-3-5-haiku-latest');

    process.env.AI_PROVIDER = 'openai-compatible';
    process.env.AI_MODEL = 'custom-model';
    process.env.AI_BASE_URL = 'https://provider.example/v1';
    assert.equal(createConfiguredModel().modelId, 'custom-model');
  } finally {
    for (const [name, value] of previous) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

test('provider configuration reports missing model or API key clearly', () => {
  const previous = {
    provider: process.env.AI_PROVIDER,
    model: process.env.AI_MODEL,
    apiKey: process.env.AI_API_KEY,
    openaiKey: process.env.OPENAI_API_KEY,
  };
  try {
    process.env.AI_PROVIDER = 'openai';
    delete process.env.AI_MODEL;
    delete process.env.AI_API_KEY;
    delete process.env.OPENAI_API_KEY;
    assert.throws(() => createConfiguredModel(), /AI_MODEL must be set/);

    process.env.AI_MODEL = 'gpt-4o-mini';
    assert.throws(() => createConfiguredModel(), /OPENAI_API_KEY/);
  } finally {
    if (previous.provider === undefined) delete process.env.AI_PROVIDER;
    else process.env.AI_PROVIDER = previous.provider;
    if (previous.model === undefined) delete process.env.AI_MODEL;
    else process.env.AI_MODEL = previous.model;
    if (previous.apiKey === undefined) delete process.env.AI_API_KEY;
    else process.env.AI_API_KEY = previous.apiKey;
    if (previous.openaiKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = previous.openaiKey;
  }
});
