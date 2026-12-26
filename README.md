# AI Testing Agent

An autonomous AI-powered QA agent for web UI, REST/GraphQL API, and codebase test specifications.

Built using **TypeScript, Playwright, Vercel AI SDK, and a bounded Plan-Act-Observe loop**, it helps automate test planning, execution, verification, and reporting.

## Architecture

The workflow is simple:

``` mermaid
flowchart TD
    A["QA Engineer"] --> B["Testing Requirements"]
    B --> C["AI Testing Agent"]
    C --> D["AI Planner"]
    D --> E["Playwright Test Execution"]
    E --> F["Web Application / API"]
    F --> G["AI Verifier"]
    G --> H["Test Results"]
    H --> I["JUnit Report"]
    H --> J["Allure HTML Report"]

    K["n8n Workflow"] --> C
    L["Gemini / OpenAI / Anthropic"] <--> D
```
### How It Works

1. **Testing Requirements:** QA provides requirements through Markdown specifications or an API request.
2. **AI Planner:** An AI model understands the requirements and prepares test specifications.
3. **Test Execution:** Playwright executes browser and API tests.
4. **AI Verifier:** The system verifies the execution results.
5. **Reports:** Test results are generated in JUnit XML and Allure HTML formats.
6. **n8n Integration:** n8n can trigger and manage the testing workflow.

## Features

- Browser and API test execution using Playwright.
- Separate Planner, Executor, and Verifier agents.
- Bounded Plan-Act-Observe execution loop.
- Cached deterministic Playwright specifications.
- Self-healing support for test specifications.
- JUnit XML and business-readable Allure reports.
- Failure traces for browser tests.
- Authenticated HTTP API for n8n integration.
- Docker Compose deployment.
- GitHub Actions CI integration.

## Tech Stack

| Technology | Purpose |
|---|---|
| TypeScript | Core development |
| Playwright | Browser and API automation |
| Vercel AI SDK | AI model integration |
| Gemini / OpenAI / Anthropic | AI providers |
| n8n | Workflow automation |
| Docker Compose | Deployment |
| Allure | Test reporting |
| JUnit XML | Test result reporting |
| GitHub Actions | CI automation |

## Requirements

- Node.js 22.9 or newer
- npm
- API key from a supported AI provider
- Docker Desktop (only for Docker deployment or the Docker-based n8n workflow)

## Installation & Setup

Clone the repository:

```bash
git clone https://github.com/GauravThakar26/ai-testing-agent.git
cd ai-testing-agent
```

Install dependencies:

```bash
npm ci
```

Install Playwright Chromium:

```bash
npx playwright install chromium
```

Create your environment file:

```bash
cp .env.example .env
```

Configure the required environment variables:

```env
AI_PROVIDER=google
AI_MODEL=gemini-3.5-flash-lite
AI_API_KEY=your_api_key
API_BEARER_TOKEN=your_random_64_character_token
AGENT_API_PORT=3000
```

Keep your API keys and tokens private. Never commit your `.env` file.

## Running Tests

Run the local test execution:

```bash
npm run test:local
```

The agent reads Markdown test specifications from the `specs/` directory.

It uses cached specifications from `tests/cached/` when available and valid. Otherwise, it uses the AI pipeline to prepare the required specifications.

To run selected test specifications:

```bash
AI_TEST_SPEC_IDS=your_test_id npm run test:local
```

## AI Provider Configuration

The project supports:

- Google Gemini
- OpenAI
- Anthropic
- OpenAI-compatible API endpoints

Configure your preferred provider and model through the environment variables.

For OpenAI-compatible endpoints, configure `AI_BASE_URL`.

Use the corresponding provider-specific environment variables described in `.env.example`.

## Test Reports

The agent generates the following reports:

| Report | Location |
|---|---|
| JUnit XML | `reports/junit.xml` |
| Allure HTML | `allure-report/index.html` |
| Browser failure traces | `traces/` |

Generate the Allure report:

```bash
npm run report:allure
```

Open the report:

```bash
npm run open:allure
```

To inspect a Playwright failure trace:

```bash
npx playwright show-trace path/to/trace.zip
```

## Authentication Support

Authenticated test specifications support environment variable placeholders.

Example:

```text
{{env:CRM_USERNAME}}
```

Store credentials in `.env` rather than hardcoding them in test specifications.

For CI environments, use the repository's secret store.

## Docker Deployment

Start the agent using Docker Compose:

```bash
docker compose up --build -d
```

The API will be available at:

```text
http://127.0.0.1:3000
```

Every API request requires bearer-token authentication.

Docker Compose mounts the following directories:

- Reports
- Cached test specifications
- Authentication state
- Browser failure traces

Stop the containers:

```bash
docker compose down
```

## n8n Integration

The project includes ready-to-import n8n workflow templates.

### Available Workflows

| Workflow | Description |
|---|---|
| `n8n/ai-testing-agent-workflow.json` | Manual trigger, API polling, and report generation |
| `n8n/AI Testing Agent Report on email.json` | Webhook trigger and email report attachment |
| `n8n/jira-ai-testing-agent.json` | Jira-triggered test generation and execution |

### Setup

1. Import the required workflow JSON into n8n.
2. Configure Header Auth credentials.
3. Configure SMTP credentials if using email reporting.
4. Start the AI Testing Agent API.
5. Activate the workflow.

For Docker-based n8n integration, connect the n8n container to the agent network:

```bash
docker network connect ai-testing-agent-n8n <n8n-container-name>
```

Use this API URL inside the Docker network:

```text
http://aitestingagent-ai-testing-agent-1:3000
```

The following command triggers the n8n webhook:

```bash
npm run test:agent
```

This requires n8n to be running and the webhook to be active.

## CI/CD Integration

The repository includes a GitHub Actions workflow that runs:

```bash
npm run test:local
```

Configure the following repository secret:

```text
GEMINI_API_KEY
```

Keep all API credentials in GitHub Actions secrets rather than committing them to the repository.

## Security

Follow these security practices:

- Never commit `.env` files.
- Never expose API keys or bearer tokens.
- Do not commit application credentials.
- Keep browser authentication state private.
- Protect SMTP credentials.
- Avoid committing reports, traces, and generated artifacts containing sensitive data.
- Use environment variables and CI secret storage.

Before committing changes, verify staged files:

```bash
git status --short
git diff --cached --name-only
```

## Project Goal

The goal of this project is to make software testing more autonomous, structured, and repeatable by combining AI-based test planning with Playwright execution and automated reporting.
