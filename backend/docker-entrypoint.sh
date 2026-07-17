#!/bin/sh
set -e

# Apply pending migrations against the compiled datasource before boot.
# synchronize:false in typeorm.config.ts means schema is managed only via migrations.
echo "→ Running database migrations..."
node_modules/.bin/typeorm migration:run -d dist/config/typeorm.config.js

echo "→ Starting backend..."
exec node dist/main
