# prisma_schema_inventory draft

## Setup

npm install @prisma/internals ajv markdown-table
npm install -D typescript tsx @types/node

## Run

npx tsx src/inventory.ts ./prisma/schema.prisma prisma_schema_inventory.json prisma_schema_inventory.md

## Notes

- Local parsing only; no database connection and no login.
- The JSON file is the auxiliary machine-readable inventory.
- The Markdown file is the primary report output for this planning-stage draft.
- Language labels should be adapted from the user language and schema comments in later versions.
