import { createAnthropic } from '@ai-sdk/anthropic';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createOpenAI } from '@ai-sdk/openai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';

type ProviderName = 'google' | 'openai' | 'anthropic' | 'openai-compatible';

export function createConfiguredModel() {
  const providerName = (process.env.AI_PROVIDER ?? 'google').trim().toLowerCase();
  const modelId = process.env.AI_MODEL?.trim()
    || (providerName === 'google' ? 'gemini-3.5-flash-lite' : '');

  if (!isProviderName(providerName)) {
    throw new Error(
      'AI_PROVIDER must be google, openai, anthropic, or openai-compatible.'
    );
  }
  if (!modelId) {
    throw new Error(`AI_MODEL must be set when AI_PROVIDER is ${providerName}.`);
  }

  switch (providerName) {
    case 'google': {
      const apiKey = getApiKey('AI_API_KEY', 'GOOGLE_GENERATIVE_AI_API_KEY');
      return createGoogleGenerativeAI({ apiKey })(modelId);
    }
    case 'openai': {
      const apiKey = getApiKey('AI_API_KEY', 'OPENAI_API_KEY');
      return createOpenAI({ apiKey }).chat(modelId);
    }
    case 'anthropic': {
      const apiKey = getApiKey('AI_API_KEY', 'ANTHROPIC_API_KEY');
      return createAnthropic({ apiKey })(modelId);
    }
    case 'openai-compatible': {
      const baseURL = process.env.AI_BASE_URL?.trim();
      if (!baseURL) {
        throw new Error('AI_BASE_URL must be set when AI_PROVIDER is openai-compatible.');
      }
      validateBaseUrl(baseURL);
      const apiKey = process.env.AI_API_KEY?.trim()
        || process.env.OPENAI_COMPATIBLE_API_KEY?.trim();
      return createOpenAICompatible({
        name: 'custom',
        baseURL: baseURL.replace(/\/+$/, ''),
        ...(apiKey ? { apiKey } : {}),
      })(modelId);
    }
  }
}

function isProviderName(value: string): value is ProviderName {
  return value === 'google'
    || value === 'openai'
    || value === 'anthropic'
    || value === 'openai-compatible';
}

function getApiKey(...names: string[]): string {
  for (const name of names) {
    const value = process.env[name]?.trim();
    if (value) return value;
  }
  throw new Error(`Set AI_API_KEY or the provider key variable: ${names.slice(1).join(', ')}.`);
}

function validateBaseUrl(value: string): void {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('AI_BASE_URL must be a valid absolute URL.');
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('AI_BASE_URL must use HTTP(S) and must not contain embedded credentials.');
  }
}
