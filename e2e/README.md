# Chromium journey

From the repository root after npm ci, use a Python virtual environment and run

```sh
python -m pip install playwright==1.62.0
python -m playwright install chromium
python -B e2e/browser.py
```

On a clean Linux runner, use `python -m playwright install --with-deps chromium`. A system Chromium on PATH takes precedence. Pass `--setup-only` to check missing configuration on the two formerly blank routes.

The runner launches Vite on temporary loopback ports with file-based environment loading disabled. Chromium runs React Router and the Supabase JavaScript SDK. Playwright intercepts requests to the reserved test domains and the GitHub installation redirect using in-memory fixtures. Each execution starts with an empty account directory and generates a fresh disposable identity. No deployment credentials, API service, worker or Docker daemon are required.

This verifies client behavior, request payloads, project-scoped Vercel deployment history and build events, workspace selection and navigation. Use the API and RLS suites separately. A passing run cannot certify a hosted identity, GitHub ownership, live deployment data, model quality, database persistence or cross-workspace enforcement.
