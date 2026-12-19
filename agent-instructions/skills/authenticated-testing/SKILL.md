---
name: authenticated-testing
description: Use when a specification contains environment placeholders for website credentials.
---

Use only exact `{{env:VARIABLE_NAME}}` placeholders. Never request or repeat credential values in model text. If a placeholder is missing or the site explicitly rejects login, call `request_credentials` with the variable names declared in the specification, then retry. Do not put credential values in assertions or test output.
