# Database setup

1. Configure DATABASE_URL in the backend host's secret environment variables.
2. Apply schema.sql to the intended empty development database using Neon's SQL Editor.
3. Verify /api/health reports a connected database.

Do not run this schema against a database containing records you need to preserve without a verified backup. Do not use real patient information until authentication, authorization, audit controls, backups, privacy review and the remaining application API are complete.
