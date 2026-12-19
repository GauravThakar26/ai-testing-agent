import { createHash, randomUUID } from 'node:crypto';
import { copyFile, mkdir, readdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

export interface TestRunResult {
  testId: string;
  businessTitle?: string;
  specification?: string;
  mode: 'cached' | 'agent-healed';
  passed: boolean;
  durationMs: number;
  summary?: string;
  tracePath?: string;
}

export async function writeJUnitReport(
  results: TestRunResult[],
  outPath = 'reports/junit.xml'
) {
  const failures = results.filter((r) => !r.passed).length;
  const totalTimeSec = (results.reduce((sum, r) => sum + r.durationMs, 0) / 1000).toFixed(3);

  const cases = results.map((r) => {
    const time = (r.durationMs / 1000).toFixed(3);
    const name = escapeXml(`${r.testId} [${r.mode}]`);

    if (r.passed) {
      return `    <testcase classname="ai-testing-agent" name="${name}" time="${time}" />`;
    }

    const details = [r.summary ?? 'Test failed', r.tracePath ? `Trace: ${r.tracePath}` : '']
      .filter(Boolean)
      .join('\n');

    return [
      `    <testcase classname="ai-testing-agent" name="${name}" time="${time}">`,
      `      <failure message="${escapeXml(r.summary ?? 'Failed')}">${escapeXml(details)}</failure>`,
      `    </testcase>`,
    ].join('\n');
  });

  const xml = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<testsuites tests="${results.length}" failures="${failures}" time="${totalTimeSec}">`,
    `  <testsuite name="ai-testing-agent" tests="${results.length}" failures="${failures}" time="${totalTimeSec}">`,
    ...cases,
    `  </testsuite>`,
    `</testsuites>`,
    ``,
  ].join('\n');

  await mkdir(path.dirname(outPath), { recursive: true });
  await writeFile(outPath, xml, 'utf8');
  return outPath;
}

export async function writeAllureResults(
  results: TestRunResult[],
  outDir = 'allure-results'
): Promise<string> {
  await mkdir(outDir, { recursive: true });
  const entries = await readdir(outDir, { withFileTypes: true });
  await Promise.all(
    entries
      .filter((entry) => entry.isFile())
      .map((entry) => unlink(path.join(outDir, entry.name)))
  );

  const now = Date.now();
  for (const [index, result] of results.entries()) {
    const uuid = randomUUID();
    const status = result.passed ? 'passed' : 'failed';
    const details = result.summary ?? (result.passed ? 'All checks passed.' : 'The test failed.');
    const attachments = [
      await writeAttachment(outDir, uuid, 'Business outcome', details, 'text/plain'),
    ];

    if (result.tracePath) {
      const source = `${uuid}-trace.zip`;
      await copyFile(result.tracePath, path.join(outDir, source));
      attachments.push({ name: 'Playwright failure trace', source, type: 'application/zip' });
    }

    const title = result.businessTitle ?? humanize(result.testId);
    const resultDocument = {
      uuid,
      historyId: createHash('sha256').update(result.testId).digest('hex'),
      testCaseId: result.testId,
      name: title,
      fullName: `Business acceptance.${title}`,
      description: result.specification ?? '',
      status,
      stage: 'finished',
      start: now + index,
      stop: now + index + result.durationMs,
      labels: [
        { name: 'suite', value: 'Business acceptance' },
        { name: 'feature', value: title },
        { name: 'tag', value: result.mode === 'cached' ? 'Cached Playwright test' : 'AI-assisted test' },
      ],
      parameters: [{ name: 'Execution method', value: result.mode }],
      steps: [
        {
          name: 'Validate business requirement',
          status,
          stage: 'finished',
          start: now + index,
          stop: now + index + result.durationMs,
          statusDetails: result.passed ? undefined : { message: details },
          attachments,
        },
      ],
      statusDetails: result.passed
        ? undefined
        : {
            message: details,
            trace: result.tracePath ? `Playwright trace: ${result.tracePath}` : undefined,
          },
    };

    await writeFile(
      path.join(outDir, `${uuid}-result.json`),
      JSON.stringify(resultDocument, null, 2),
      'utf8'
    );
  }

  return outDir;
}

async function writeAttachment(
  outDir: string,
  uuid: string,
  name: string,
  content: string,
  type: string
) {
  const source = `${uuid}-outcome.txt`;
  await writeFile(path.join(outDir, source), content, 'utf8');
  return { name, source, type };
}

function humanize(value: string): string {
  return value
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
