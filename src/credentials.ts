import { createInterface } from 'node:readline/promises';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ENCODED_ENV_VALUE_PREFIX } from './secret-values.js';

const environmentNamePattern = /^[A-Za-z_][A-Za-z0-9_]*$/;

export async function collectCredentials(
  usernameVariable: string,
  passwordVariable: string
): Promise<{ saved: boolean }> {
  if (
    !environmentNamePattern.test(usernameVariable)
    || !environmentNamePattern.test(passwordVariable)
    || usernameVariable === passwordVariable
  ) {
    throw new Error('Credential variable names must be distinct valid environment variable names.');
  }
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error('Credential entry requires an interactive terminal.');
  }

  console.log(`Enter credentials for the rejected or missing login (${usernameVariable}, ${passwordVariable}).`);
  const currentUsername = getEnvironmentValue(usernameVariable);
  const enteredUsername = await promptLine(
    `${usernameVariable}${currentUsername ? ' (press Enter to keep current value)' : ''}: `
  );
  const username = enteredUsername || currentUsername || '';
  if (!username) throw new Error(`A value is required for ${usernameVariable}.`);

  const password = await promptHidden(`${passwordVariable}: `);
  if (!password) throw new Error(`A value is required for ${passwordVariable}.`);

  const save = (await promptLine('Save/update these credentials in .env? [y/N]: '))
    .trim()
    .toLowerCase() === 'y';
  if (save) {
    await writeEnvironmentValues(path.resolve('.env'), {
      [usernameVariable]: username,
      [passwordVariable]: password,
    });
  }

  process.env[usernameVariable] = username;
  process.env[passwordVariable] = password;
  if (!save) {
    console.log('Credentials will be used for this run only.');
  }
  return { saved: save };
}

export async function writeEnvironmentValues(
  filePath: string,
  values: Record<string, string>
): Promise<void> {
  let content = '';
  try {
    content = await readFile(filePath, 'utf8');
  } catch (error: unknown) {
    if (!(error instanceof Error) || !('code' in error) || error.code !== 'ENOENT') {
      throw error;
    }
  }

  const newline = content.includes('\r\n') ? '\r\n' : '\n';
  const lines = content.split(/\r?\n/);
  if (lines.at(-1) === '') lines.pop();

  for (const [name, value] of Object.entries(values)) {
    if (!environmentNamePattern.test(name)) {
      throw new Error(`Invalid environment variable name: ${name}`);
    }
    const assignment = new RegExp(`^\\s*(?:export\\s+)?${name}\\s*=`);
    const matchingIndexes = lines.reduce<number[]>((indexes, line, index) => {
      if (assignment.test(line)) indexes.push(index);
      return indexes;
    }, []);
    const serialized = `${name}=${serializeEnvironmentValue(value)}`;
    if (matchingIndexes.length === 0) {
      lines.push(serialized);
    } else {
      lines[matchingIndexes[0]] = serialized;
      for (const index of matchingIndexes.slice(1).reverse()) lines.splice(index, 1);
    }
  }

  await writeFile(filePath, `${lines.join(newline)}${newline}`, { encoding: 'utf8', mode: 0o600 });
}

function promptLine(question: string): Promise<string> {
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  return terminal.question(question).finally(() => terminal.close());
}

function getEnvironmentValue(name: string): string | undefined {
  const value = process.env[name];
  if (value === undefined) return undefined;
  return value.startsWith(ENCODED_ENV_VALUE_PREFIX)
    ? Buffer.from(value.slice(ENCODED_ENV_VALUE_PREFIX.length), 'base64').toString('utf8')
    : value;
}

function serializeEnvironmentValue(value: string): string {
  if (value.startsWith(ENCODED_ENV_VALUE_PREFIX)) {
    return `${ENCODED_ENV_VALUE_PREFIX}${Buffer.from(value, 'utf8').toString('base64')}`;
  }
  const delimiter = ["'", '`', '"'].find((candidate) => !value.includes(candidate));
  if (delimiter) return `${delimiter}${value}${delimiter}`;
  return `${ENCODED_ENV_VALUE_PREFIX}${Buffer.from(value, 'utf8').toString('base64')}`;
}

function promptHidden(question: string): Promise<string> {
  const input = process.stdin;
  const output = process.stdout;
  if (typeof input.setRawMode !== 'function') {
    return Promise.reject(new Error('Hidden password entry requires an interactive terminal.'));
  }

  return new Promise((resolve, reject) => {
    const previousRawMode = input.isRaw;
    let value = '';
    output.write(question);
    input.setRawMode(true);
    input.resume();

    const cleanup = () => {
      input.off('data', onData);
      input.setRawMode(previousRawMode);
      input.pause();
      output.write('\n');
    };

    const onData = (chunk: Buffer | string) => {
      for (const character of String(chunk)) {
        if (character === '\u0003') {
          cleanup();
          reject(new Error('Credential entry was cancelled.'));
          return;
        }
        if (character === '\r' || character === '\n') {
          cleanup();
          resolve(value);
          return;
        }
        if (character === '\u0008' || character === '\u007f') {
          if (value.length > 0) {
            value = Array.from(value).slice(0, -1).join('');
            output.write('\b \b');
          }
        } else if (character >= ' ') {
          value += character;
          output.write('*');
        }
      }
    };

    input.on('data', onData);
  });
}
