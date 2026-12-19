// import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
// import { spawn } from 'node:child_process';
// import { createServer, IncomingMessage, Server, ServerResponse } from 'node:http';
// import { readdir } from 'node:fs/promises';
// import path from 'node:path';
// import { fileURLToPath } from 'node:url';
// import { readFile } from 'node:fs/promises';
// import { readFile } from 'node:fs/promises';

// type RunStatus = 'running' | 'succeeded' | 'failed';

// interface RunJob {
//   id: string;
//   status: RunStatus;
//   startedAt: string;
//   finishedAt?: string;
//   exitCode?: number;
// }

// interface ApiOptions {
//   token: string;
//   projectRoot?: string;
//   run?: (specIds?: string[]) => Promise<number>;
// }

// class HttpError extends Error {
//   constructor(readonly statusCode: number, message: string) {
//     super(message);
//   }

// }

// export function createAgentApiServer(options: ApiOptions): Server {
//   if (!options.token.trim()) {
//     throw new Error('API_BEARER_TOKEN must be configured before starting the API.');
//   }

//   const projectRoot = options.projectRoot ?? process.cwd();
//   const run = options.run ?? ((specIds) => runCli(projectRoot, specIds));
//   const jobs = new Map<string, RunJob>();
//   let activeJobId: string | undefined;

//   return createServer((request, response) => {
//     void handleRequest(request, response).catch((error: unknown) => {
//       if (error instanceof HttpError) {
//         sendJson(response, error.statusCode, { error: error.message });
//         return;
//       }
//       console.error('Agent API request failed.');
//       sendJson(response, 500, { error: 'Internal server error.' });
//     });
//   });

//   async function handleRequest(request: IncomingMessage, response: ServerResponse): Promise<void> {
//     const url = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`);
//     if (request.method === 'GET' && url.pathname === '/health') {
//       sendJson(response, 200, { status: 'ok' });
//       return;
//     }

//     if (!isAuthorized(request, options.token)) {
//       sendJson(response, 401, { error: 'Bearer token is missing or invalid.' });
//       return;
//     }

//     if (request.method === 'POST' && url.pathname === '/api/runs') {
//       if (activeJobId && jobs.get(activeJobId)?.status === 'running') {
//         sendJson(response, 409, { error: 'A test run is already in progress.' });
//         return;
//       }

//       const requestBody = await readJsonBody(request);
//       const specIds = await validateSpecIds(requestBody, projectRoot);
//       pruneJobs(jobs);

//       const job: RunJob = {
//         id: randomUUID(),
//         status: 'running',
//         startedAt: new Date().toISOString(),
//       };
//       jobs.set(job.id, job);
//       activeJobId = job.id;
//       void run(specIds).then(
//         (exitCode) => finishJob(job, exitCode),
//         () => finishJob(job, 1)
//       );

//       sendJson(response, 202, {
//         id: job.id,
//         status: job.status,
//         statusUrl: `/api/runs/${job.id}`,
//         pollAfterMs: 5000,
//       });
//       return;
//     }

//     const statusMatch = request.method === 'GET'
//       ? url.pathname.match(/^\/api\/runs\/([0-9a-f-]{36})$/i)
//       : null;
//     if (statusMatch) {
//       const job = jobs.get(statusMatch[1]);
//       if (!job) {
//         sendJson(response, 404, { error: 'Run not found.' });
//         return;
//       }
//       sendJson(response, 200, {
//         ...job,
//         statusUrl: `/api/runs/${job.id}`,
//         passed: job.status === 'succeeded',
//         junitReport: 'reports/junit.xml',
//         allureReport: 'allure-report/index.html',
//       });
//       return;
//     }

//     sendJson(response, 404, { error: 'Route not found.' });
//   }

//   function finishJob(job: RunJob, exitCode: number): void {
//     job.exitCode = exitCode;
//     job.status = exitCode === 0 ? 'succeeded' : 'failed';
//     job.finishedAt = new Date().toISOString();
//     if (activeJobId === job.id) activeJobId = undefined;
//   }
// }

// async function validateSpecIds(
//   body: unknown,
//   projectRoot: string
// ): Promise<string[] | undefined> {
//   if (!body || typeof body !== 'object' || Array.isArray(body)) {
//     throw new HttpError(400, 'Request body must be a JSON object.');
//   }

//   const specIdsValue = (body as { specIds?: unknown }).specIds;
//   if (specIdsValue === undefined) return undefined;
//   if (
//     !Array.isArray(specIdsValue)
//     || specIdsValue.length === 0
//     || specIdsValue.some((id) =>
//       typeof id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(id))
//   ) {
//     throw new HttpError(400, 'specIds must be a non-empty array of valid spec IDs.');
//   }

//   const requested = [...new Set(specIdsValue as string[])];
//   const files = await readdir(path.join(projectRoot, 'specs'));
//   const available = new Set(
//     files
//       .filter((file) => file.endsWith('.md'))
//       .map((file) => path.basename(file, '.md'))
//   );
//   const missing = requested.filter((id) => !available.has(id));
//   if (missing.length > 0) {
//     throw new HttpError(400, `Unknown spec ID(s): ${missing.join(', ')}`);
//   }
//   return requested;
// }

// async function readJsonBody(request: IncomingMessage): Promise<unknown> {
//   if (!request.headers['content-type']?.toLowerCase().includes('application/json')) {
//     throw new HttpError(415, 'Content-Type must be application/json.');
//   }

//   const chunks: Buffer[] = [];
//   let byteLength = 0;
//   for await (const chunk of request) {
//     const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
//     byteLength += buffer.length;
//     if (byteLength > 16_384) throw new HttpError(413, 'Request body is too large.');
//     chunks.push(buffer);
//   }
//   if (byteLength === 0) return {};

//   try {
//     return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
//   } catch {
//     throw new HttpError(400, 'Request body is not valid JSON.');
//   }
// }

// function isAuthorized(request: IncomingMessage, expectedToken: string): boolean {
//   const authorization = request.headers.authorization;
//   if (typeof authorization !== 'string' || !authorization.startsWith('Bearer ')) return false;
//   const suppliedToken = authorization.slice('Bearer '.length).trim();
//   const expectedHash = createHash('sha256').update(expectedToken).digest();
//   const suppliedHash = createHash('sha256').update(suppliedToken).digest();
//   return timingSafeEqual(expectedHash, suppliedHash);
// }

// function sendJson(response: ServerResponse, statusCode: number, body: unknown): void {
//   response.writeHead(statusCode, {
//     'Content-Type': 'application/json; charset=utf-8',
//     'Cache-Control': 'no-store',
//   });
//   response.end(JSON.stringify(body));
// }

// function pruneJobs(jobs: Map<string, RunJob>): void {
//   const maximumJobs = 100;
//   if (jobs.size < maximumJobs) return;
//   for (const [id, job] of jobs) {
//     if (job.status !== 'running') jobs.delete(id);
//     if (jobs.size < maximumJobs) return;
//   }
// }

// function runCli(projectRoot: string, specIds?: string[]): Promise<number> {
//   const environment = { ...process.env };
//   delete environment.AI_TEST_SPEC_IDS;
//   if (specIds) environment.AI_TEST_SPEC_IDS = JSON.stringify(specIds);

//   return new Promise((resolve, reject) => {
//     const child = spawn(
//       process.execPath,
//       ['--env-file-if-exists=.env', '--import', 'tsx', 'src/cli.ts'],
//       {
//         cwd: projectRoot,
//         env: environment,
//         stdio: 'ignore',
//       }
//     );
//     child.once('error', reject);
//     child.once('close', (code) => resolve(code ?? 1));
//   });
// }

// function startApi(): void {
//   const token = process.env.API_BEARER_TOKEN;
//   if (!token) throw new Error('Set API_BEARER_TOKEN before starting the agent API.');

//   const port = Number(process.env.AGENT_API_PORT ?? '3000');
//   if (!Number.isInteger(port) || port < 1 || port > 65_535) {
//     throw new Error('AGENT_API_PORT must be a valid TCP port.');
//   }

//   const server = createAgentApiServer({ token });
//   server.listen(port, '0.0.0.0', () => {
//     console.log(`AI testing agent API listening on port ${port}.`);
//   });
//   for (const signal of ['SIGINT', 'SIGTERM'] as const) {
//     process.once(signal, () => server.close());
//   }
// }

// if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
//   try {
//     startApi();
//   } catch (error: unknown) {
//     console.error(error instanceof Error ? error.message : 'Failed to start agent API.');
//     process.exitCode = 1;
//   }

// }
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createServer, IncomingMessage, Server, ServerResponse } from 'node:http';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

type RunStatus = 'running' | 'succeeded' | 'failed';

interface RunJob {
  id: string;
  status: RunStatus;
  startedAt: string;
  finishedAt?: string;
  exitCode?: number;
}

interface ApiOptions {
  token: string;
  projectRoot?: string;
  run?: (specIds?: string[]) => Promise<number>;
}

class HttpError extends Error {
  constructor(readonly statusCode: number, message: string) {
    super(message);
  }
}

export function createAgentApiServer(options: ApiOptions): Server {
  if (!options.token.trim()) {
    throw new Error('API_BEARER_TOKEN must be configured before starting the API.');
  }

  const projectRoot = options.projectRoot ?? process.cwd();
  const run = options.run ?? ((specIds) => runCli(projectRoot, specIds));
  const jobs = new Map<string, RunJob>();
  let activeJobId: string | undefined;

  return createServer((request, response) => {
    void handleRequest(request, response).catch((error: unknown) => {
      if (error instanceof HttpError) {
        sendJson(response, error.statusCode, { error: error.message });
        return;
      }
      console.error('Agent API request failed.');
      sendJson(response, 500, { error: 'Internal server error.' });
    });
  });

  async function handleRequest(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const url = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`);
    if (request.method === 'GET' && url.pathname === '/health') {
      sendJson(response, 200, { status: 'ok' });
      return;
    }

    if (!isAuthorized(request, options.token)) {
      sendJson(response, 401, { error: 'Bearer token is missing or invalid.' });
      return;
    }

    if (request.method === 'POST' && url.pathname === '/api/runs') {
      if (activeJobId && jobs.get(activeJobId)?.status === 'running') {
        sendJson(response, 409, { error: 'A test run is already in progress.' });
        return;
      }

      const requestBody = await readJsonBody(request);
      const specIds = await validateSpecIds(requestBody, projectRoot);
      pruneJobs(jobs);

      const job: RunJob = {
        id: randomUUID(),
        status: 'running',
        startedAt: new Date().toISOString(),
      };
      jobs.set(job.id, job);
      activeJobId = job.id;
      void run(specIds).then(
        (exitCode) => finishJob(job, exitCode),
        () => finishJob(job, 1)
      );

      sendJson(response, 202, {
        id: job.id,
        status: job.status,
        statusUrl: `/api/runs/${job.id}`,
        pollAfterMs: 5000,
      });
      return;
    }

    const statusMatch = request.method === 'GET'
      ? url.pathname.match(/^\/api\/runs\/([0-9a-f-]{36})$/i)
      : null;
    if (statusMatch) {
      const job = jobs.get(statusMatch[1]);
      if (!job) {
        sendJson(response, 404, { error: 'Run not found.' });
        return;
      }
      sendJson(response, 200, {
        ...job,
        statusUrl: `/api/runs/${job.id}`,
        passed: job.status === 'succeeded',
        junitReport: 'reports/junit.xml',
        allureReport: 'allure-report/index.html',
      });
      return;
    }

    if (request.method === 'GET' && url.pathname === '/api/report') {
      try {
        const html = await readFile(path.join(projectRoot, 'allure-report/index.html'));
        response.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Disposition': 'attachment; filename="allure-report.html"',
          'Cache-Control': 'no-store',
        });
        response.end(html);
      } catch {
        sendJson(response, 404, { error: 'Allure report not found yet.' });
      }
      return;
    }

    sendJson(response, 404, { error: 'Route not found.' });
  }

  function finishJob(job: RunJob, exitCode: number): void {
    job.exitCode = exitCode;
    job.status = exitCode === 0 ? 'succeeded' : 'failed';
    job.finishedAt = new Date().toISOString();
    if (activeJobId === job.id) activeJobId = undefined;
  }
}

async function validateSpecIds(
  body: unknown,
  projectRoot: string
): Promise<string[] | undefined> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Request body must be a JSON object.');
  }

  const specIdsValue = (body as { specIds?: unknown }).specIds;
  if (specIdsValue === undefined) return undefined;
  if (
    !Array.isArray(specIdsValue)
    || specIdsValue.length === 0
    || specIdsValue.some((id) =>
      typeof id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(id))
  ) {
    throw new HttpError(400, 'specIds must be a non-empty array of valid spec IDs.');
  }

  const requested = [...new Set(specIdsValue as string[])];
  const files = await readdir(path.join(projectRoot, 'specs'));
  const available = new Set(
    files
      .filter((file) => file.endsWith('.md'))
      .map((file) => path.basename(file, '.md'))
  );
  const missing = requested.filter((id) => !available.has(id));
  if (missing.length > 0) {
    throw new HttpError(400, `Unknown spec ID(s): ${missing.join(', ')}`);
  }
  return requested;
}

async function readJsonBody(request: IncomingMessage): Promise<unknown> {
  if (!request.headers['content-type']?.toLowerCase().includes('application/json')) {
    throw new HttpError(415, 'Content-Type must be application/json.');
  }

  const chunks: Buffer[] = [];
  let byteLength = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    byteLength += buffer.length;
    if (byteLength > 16_384) throw new HttpError(413, 'Request body is too large.');
    chunks.push(buffer);
  }
  if (byteLength === 0) return {};

  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
  } catch {
    throw new HttpError(400, 'Request body is not valid JSON.');
  }
}

function isAuthorized(request: IncomingMessage, expectedToken: string): boolean {
  const authorization = request.headers.authorization;
  if (typeof authorization !== 'string' || !authorization.startsWith('Bearer ')) return false;
  const suppliedToken = authorization.slice('Bearer '.length).trim();
  const expectedHash = createHash('sha256').update(expectedToken).digest();
  const suppliedHash = createHash('sha256').update(suppliedToken).digest();
  return timingSafeEqual(expectedHash, suppliedHash);
}

function sendJson(response: ServerResponse, statusCode: number, body: unknown): void {
  response.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  response.end(JSON.stringify(body));
}

function pruneJobs(jobs: Map<string, RunJob>): void {
  const maximumJobs = 100;
  if (jobs.size < maximumJobs) return;
  for (const [id, job] of jobs) {
    if (job.status !== 'running') jobs.delete(id);
    if (jobs.size < maximumJobs) return;
  }
}

function runCli(projectRoot: string, specIds?: string[]): Promise<number> {
  const environment = { ...process.env };
  delete environment.AI_TEST_SPEC_IDS;
  if (specIds) environment.AI_TEST_SPEC_IDS = JSON.stringify(specIds);

  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      ['--env-file-if-exists=.env', '--import', 'tsx', 'src/cli.ts'],
      {
        cwd: projectRoot,
        env: environment,
        stdio: 'ignore',
      }
    );
    child.once('error', reject);
    child.once('close', (code) => resolve(code ?? 1));
  });
}

function startApi(): void {
  const token = process.env.API_BEARER_TOKEN;
  if (!token) throw new Error('Set API_BEARER_TOKEN before starting the agent API.');

  const port = Number(process.env.AGENT_API_PORT ?? '3000');
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error('AGENT_API_PORT must be a valid TCP port.');
  }

  const server = createAgentApiServer({ token });
  server.listen(port, '0.0.0.0', () => {
    console.log(`AI testing agent API listening on port ${port}.`);
  });
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => server.close());
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    startApi();
  } catch (error: unknown) {
    console.error(error instanceof Error ? error.message : 'Failed to start agent API.');
    process.exitCode = 1;
  }
}