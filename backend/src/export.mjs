import { writeFileSync } from 'node:fs';
import { getCatalog, openCatalog } from './catalog.mjs';

if (!process.argv[2]) {
  console.error('Использование: npm run export -- путь/для/каталога.json');
  process.exit(1);
}
const db = openCatalog();
try { writeFileSync(process.argv[2], JSON.stringify(getCatalog(db), null, 2) + '\n'); }
finally { db.close(); }
