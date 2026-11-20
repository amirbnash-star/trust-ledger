/* Writes prisma/schema.prisma from the template, picking the provider from DATABASE_URL. */
import 'dotenv/config';
import { readFileSync, writeFileSync } from 'node:fs';

const url = process.env.DATABASE_URL || 'file:./dev.db';
const provider = /^postgres(ql)?:\/\//.test(url) ? 'postgresql' : url.startsWith('file:') ? 'sqlite' : null;
if (!provider) {
  console.error('DATABASE_URL must start with file: (SQLite) or postgres:// (Postgres).');
  process.exit(1);
}
const tpl = readFileSync(new URL('../prisma/schema.template.prisma', import.meta.url), 'utf8');
const header = '// GENERATED from schema.template.prisma by scripts/prisma-schema.mjs. Do not edit.\n';
writeFileSync(new URL('../prisma/schema.prisma', import.meta.url), header + tpl.replace('__PROVIDER__', provider));
console.log(`prisma/schema.prisma written for ${provider}`);
