AI Testing Agent — Quick Commands

Run Tests

npm run test:agent      # Trigger n8n + Docker run & email Allure report
npm run test:local      # Run directly on host (no n8n/Docker)

Docker & n8n

docker compose up -d            # Start containers
docker compose up --build -d    # Rebuild after code/package.json changes
docker compose down             # Stop containers
docker logs aitestingagent-ai-testing-agent-1 -f   # Live agent logs
Reports & Traces

npm run report:allure   # Generate single-file Allure report
npm run open:allure     # Open Allure report in browser
npx playwright show-trace traces/fail-*.zip   # Inspect failure trace
Key URLs

n8n UI: http://localhost:5678

Webhook (POST): http://localhost:5678/webhook/run-tests

Agent API (Docker): http://aitestingagent-ai-testing-agent-1:3000/api/runs

Report API (Docker): http://aitestingagent-ai-testing-agent-1:3000/api/report

SMTP Setup (n8n Email Node)

Get a Gmail App Password: Enable 2-Step Verification at https://myaccount.google.com/security, then generate a 16-character password at https://myaccount.google.com/apppasswords.

Add SMTP credentials in n8n (Send Test Result Email → Credentials):

User: your full Gmail address

Password: the 16-character Google App Password

Host: smtp.gmail.com

Port: 465

SSL/TLS: ON

(Outlook / M365 alternative: Host smtp.office365.com, Port 587, SSL/TLS OFF)

If you get a self-signed certificate error: Open the SMTP credential and toggle Ignore SSL Issues to ON (common on corporate networks, VPNs, or antivirus SSL scanning).

Email node fields: Set From Email and To Email, keep Email Format as HTML, and keep Options → Attachments set to data to attach allure-report.html.AI Testing Agent — Quick Commands

Run Tests

npm run test:agent      # Trigger n8n + Docker run & email Allure report
npm run test:local      # Run directly on host (no n8n/Docker)



Docker & n8n

docker compose up -d            # Start containers
docker compose up --build -d    # Rebuild after code/package.json changes
docker compose down             # Stop containers
docker logs aitestingagent-ai-testing-agent-1 -f   # Live agent logs



Reports & Traces

npm run report:allure   # Generate single-file Allure report
npm run open:allure     # Open Allure report in browser
npx playwright show-trace traces/fail-*.zip   # Inspect failure trace



Key URLs

n8n UI: http://localhost:5678

Webhook (POST): http://localhost:5678/webhook/run-tests

Agent API (Docker): http://aitestingagent-ai-testing-agent-1:3000/api/runs

Report API (Docker): http://aitestingagent-ai-testing-agent-1:3000/api/report

SMTP Setup (n8n Email Node)

Get a Gmail App Password: Enable 2-Step Verification at https://myaccount.google.com/security, then generate a 16-character password at https://myaccount.google.com/apppasswords.

Add SMTP credentials in n8n (Send Test Result Email → Credentials):

User: your full Gmail address

Password: the 16-character Google App Password

Host: smtp.gmail.com

Port: 465

SSL/TLS: ON

(Outlook / M365 alternative: Host smtp.office365.com, Port 587, SSL/TLS OFF)

If you get a self-signed certificate error: Open the SMTP credential and toggle Ignore SSL Issues to ON (common on corporate networks, VPNs, or antivirus SSL scanning).

Email node fields: Set From Email and To Email, keep Email Format as HTML, and keep Options → Attachments set to data to attach allure-report.html.