import { resolve } from 'node:path';
import { importCatalog, openCatalog, readCatalog } from './catalog.mjs';

if (!process.argv[2]) {
  console.error('Использование: npm run import -- путь/к/каталогу.json');
  process.exit(1);
}
const input = readCatalog(resolve(process.argv[2]));
const db = openCatalog();
try { console.log(`Импортировано: ${importCatalog(db, input)}. Остальные записи сохранены.`); }
finally { db.close(); }
