export const SECURE_CACHE_MARKER = '// Cached test format: secure-auth-v1';
export const ENCODED_ENV_VALUE_PREFIX = '__AITESTING_AGENT_B64__:';

const environmentReference = /^\{\{env:([A-Za-z_][A-Za-z0-9_]*)\}\}$/;
const environmentReferences = /\{\{env:([A-Za-z_][A-Za-z0-9_]*)\}\}/g;

export function getEnvironmentReference(value: string | undefined): string | undefined {
  return value?.match(environmentReference)?.[1];
}

export function getEnvironmentReferences(text: string): string[] {
  return [...text.matchAll(environmentReferences)].map((match) => match[1]);
}

export function readRequiredEnvironmentValue(name: string): string {
  const value = process.env[name];
  if (value === undefined) {
    throw new Error(`Required environment variable ${name} is not set.`);
  }
  return value.startsWith(ENCODED_ENV_VALUE_PREFIX)
    ? Buffer.from(value.slice(ENCODED_ENV_VALUE_PREFIX.length), 'base64').toString('utf8')
    : value;
}

export function getCachedFillExpression(value: string | undefined): string {
  const name = getEnvironmentReference(value);
  return name
    ? `requireEnv(${JSON.stringify(name)})`
    : JSON.stringify(value ?? '');
}
