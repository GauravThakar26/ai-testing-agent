import path from 'node:path';

export function getAuthStatePath(testId: string): string {
  return path.join('.auth', `${testId}.json`);
}
