import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = resolve(root, 'dist');
rmSync(output, { recursive: true, force: true });
mkdirSync(output, { recursive: true });
cpSync(resolve(root, 'frontend/public'), output, { recursive: true });
const snapshot = process.argv.includes('--static');
if (snapshot) cpSync(resolve(root, 'backend/data/catalog.json'), resolve(output, 'catalog.json'));
const catalogUrl = snapshot ? './catalog.json' : process.env.CATALOG_URL || '/api/catalog';
writeFileSync(resolve(output, 'config.json'), JSON.stringify({ catalogUrl }) + '\n');
console.log(`Фронтенд собран: dist/ (${snapshot ? 'статическая подборка' : catalogUrl})`);
