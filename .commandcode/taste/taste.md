# Taste

- Prefers the simplest workable approach over extra security scaffolding: when a setup/token mechanism felt over-engineered, asked to drop it and just seed the admin account directly (e.g. `admin` / `admin123`) in a seeder script. Confidence: 0.6
- Wants external service endpoints (e.g. n8n webhook URLs) read from environment variables, never hardcoded in source. Confidence: 0.6
- Prefers non-destructive restructuring: when reorganizing project folders (e.g. preparing a `public/` frontend for deployment), copy rather than move files so existing local flows and backend references keep working, and verify relative asset paths afterward. Confidence: 0.55
- Prefers incremental, reversible rollouts over big-bang changes: wants new backend/deployment work gated behind feature flags defaulted off, deployed to preview first, with documented rollback steps, so functionality that already works (e.g. the live chat/n8n path) keeps running untouched. Confidence: 0.55
