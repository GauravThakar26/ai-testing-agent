# AI Testing Agent

An autonomous QA agent for web UI, REST/GraphQL API, and codebase test specifications. It uses
TypeScript, Playwright, the Vercel AI SDK, and a bounded Plan-Act-Observe loop.

## Features

- Browser and API test execution with Playwright
- Planner, executor, and verifier agents
- Cached deterministic Playwright specs with self-healing
- JUnit XML and business-readable Allure reports
- Failure traces for browser tests
- Authenticated HTTP API for n8n integration
- Docker Compose deployment

## Requirements

- Node.js 22.9 or newer
- npm
- An API key for Google, OpenAI, Anthropic, or an OpenAI-compatible provider
- Docker Desktop only for the Docker/n8n workflow

## Local quick start

From the project root:

```powershell
npm ci
npx playwright install chromium
Copy-Item .env.example .env
```

Edit `.env` and replace the placeholder values:

```env
AI_PROVIDER=google
AI_MODEL=gemini-3.5-flash-lite
AI_API_KEY=your-provider-api-key
API_BEARER_TOKEN=replace-with-a-random-64-character-token
AGENT_API_PORT=3000
```

Run all Markdown specifications:

```powershell
npm run test:local
```

Run only one specification:

```powershell
$env:AI_TEST_SPEC_IDS="example-web-and-api"
npm run test:local
```

The runner reads `.md` specifications from `specs/`. It uses cached Playwright specs from
`tests/cached/` when available, or invokes the AI-assisted pipeline when a cache is missing or
stale.

## AI provider configuration

Supported built-in providers are `google`, `openai`, and `anthropic`.

```env
AI_PROVIDER=google
AI_MODEL=gemini-3.5-flash-lite
AI_API_KEY=your-provider-key
```

Provider-specific variables are also accepted when `AI_API_KEY` is empty:

- `GOOGLE_GENERATIVE_AI_API_KEY`
- `OPENAI_API_KEY`
- `ANTHROPIC_API_KEY`

For an OpenAI-compatible endpoint:

```env
AI_PROVIDER=openai-compatible
AI_MODEL=your-model-name
AI_BASE_URL=https://provider.example/v1
AI_API_KEY=your-provider-key
```

`AI_API_KEY` takes precedence over provider-specific variables. Restart the process after changing
`.env`.

## Reports and traces

After a local run:

- JUnit report: `reports/junit.xml`
- Allure report: `allure-report/index.html`
- Failure traces: `traces/fail-<test-id>-<timestamp>.zip`

Open the Allure report:

```powershell
npm run open:allure
```

Regenerate it from the latest results:

```powershell
npm run report:allure
```

Inspect a failure trace:

```powershell
npx playwright show-trace traces/fail-<test-id>-<timestamp>.zip
```

## Authenticated test specifications

Keep credentials in `.env`, never in a specification or prompt. Reference them with exact
placeholders:

```md
Sign in with `{{env:CRM_USERNAME}}` and `{{env:CRM_PASSWORD}}`.
```

Add the values to `.env`:

```env
CRM_USERNAME=your-username
CRM_PASSWORD=your-password
```

The `.env` file is plain text and is ignored by Git. Restrict access to it and use a CI secret
store for automated runs.

## Docker API

Build and start the authenticated API:

```powershell
docker compose up --build -d
docker compose ps
```

The API is available on the host at:

```text
http://127.0.0.1:3000
```

The API requires `Authorization: Bearer <API_BEARER_TOKEN>` for every request.

Start a run:

```powershell
$headers = @{ Authorization = "Bearer $env:API_BEARER_TOKEN" }
Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:3000/api/runs" -Headers $headers -ContentType "application/json" -Body "{}"
```

The Docker setup mounts reports, cached tests, authentication state, and traces into the project
directory.

Stop the API:

```powershell
docker compose down
```

## n8n integration

The repository includes:

- `n8n/ai-testing-agent-workflow.json` - manual trigger, API polling, and report generation
- `n8n/AI Testing Agent Report on email.json` - webhook trigger plus email attachment
- `n8n/jira-ai-testing-agent.json` - Jira-triggered test generation and execution

The n8n workflow templates contain no credentials. Configure Header Auth and SMTP credentials in
your n8n instance after importing.

The Docker Compose network is named `ai-testing-agent-n8n`. If n8n runs in a different container,
connect it to that network:

```powershell
docker network connect ai-testing-agent-n8n <n8n-container-name>
```

The workflow's API URL uses the agent container name:

```text
http://aitestingagent-ai-testing-agent-1:3000
```

Use `http://127.0.0.1:3000` only when n8n is running directly on the host.

The `npm run test:agent` script sends a POST request to:

```text
http://localhost:5678/webhook/run-tests
```

It requires n8n to be running and the webhook workflow to be active. It does not run the tests
without n8n.

## CI

The GitHub Actions workflow runs `npm run test:local`. Configure the repository secret
`GEMINI_API_KEY` for the Google provider.

## Security

Never commit:

- `.env` or provider/API keys
- Website credentials or browser authentication state
- SMTP credentials
- Generated reports, traces, or test artifacts

The repository's `.gitignore` excludes these paths. Review staged files before committing:

```powershell
git status --short
git diff --cached --name-only
```
