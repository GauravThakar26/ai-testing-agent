import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { createAgentApiServer } from './api.js';

test('agent API requires a bearer token and reports asynchronous run status', async () => {
  const projectRoot = await mkdtemp(path.join(os.tmpdir(), 'ai-testing-agent-api-'));
  await mkdir(path.join(projectRoot, 'specs'));
  await writeFile(path.join(projectRoot, 'specs', 'smoke.md'), '# Smoke test\n');
  const server = createAgentApiServer({
    token: 'test-token',
    projectRoot,
    run: async () => 0,
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const health = await fetch(`${baseUrl}/health`);
    assert.equal(health.status, 200);

    const unauthorized = await fetch(`${baseUrl}/api/runs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ specIds: ['smoke'] }),
    });
    assert.equal(unauthorized.status, 401);

    const started = await fetch(`${baseUrl}/api/runs`, {
      method: 'POST',
      headers: {
        authorization: 'Bearer test-token',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ specIds: ['smoke'] }),
    });
    assert.equal(started.status, 202);
    const run = await started.json() as { id: string; statusUrl: string };

    let status: Response;
    for (let attempt = 0; attempt < 20; attempt++) {
      status = await fetch(`${baseUrl}${run.statusUrl}`, {
        headers: { authorization: 'Bearer test-token' },
      });
      const body = await status.json() as { status: string };
      if (body.status !== 'running') {
        assert.equal(body.status, 'succeeded');
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 5));
    }

    assert.equal(status!.status, 200);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
    await rm(projectRoot, { recursive: true, force: true });
  }
});
