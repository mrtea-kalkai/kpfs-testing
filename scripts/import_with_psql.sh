#!/bin/bash
set -e

echo "📦 Importing backup.sql into database..."
echo "Database: $DATABASE_URL"

# Parse DATABASE_URL to extract connection parameters
# Format: postgresql://user:password@host:port/database
DB_USER=$(echo $DATABASE_URL | sed -n 's/.*:\/\/\([^:]*\):.*/\1/p')
DB_PASS=$(echo $DATABASE_URL | sed -n 's/.*:\/\/[^:]*:\([^@]*\)@.*/\1/p')
DB_HOST=$(echo $DATABASE_URL | sed -n 's/.*@\([^:]*\):.*/\1/p')
DB_PORT=$(echo $DATABASE_URL | sed -n 's/.*:\([0-9]*\)\/.*/\1/p')
DB_NAME=$(echo $DATABASE_URL | sed -n 's/.*\/\([^?]*\).*/\1/p')

echo "Connecting to: $DB_HOST:$DB_PORT/$DB_NAME"

# Set PGPASSWORD environment variable
export PGPASSWORD="$DB_PASS"

# Import the backup
psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -f backup.sql

echo "✅ Backup imported successfully!"
