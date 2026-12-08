// Copies backend/src/shared/*.ts into frontend/src/shared/ so the frontend never hand-mirrors types.
// Run automatically by `predev` and `prebuild` at the repo root.
import fs from 'fs';
import path from 'path';

const from = path.resolve(__dirname, '..', 'src', 'shared');
const to = path.resolve(__dirname, '..', '..', 'frontend', 'src', 'shared');

fs.mkdirSync(to, { recursive: true });
for (const file of fs.readdirSync(from)) {
  if (!file.endsWith('.ts')) continue;
  const body = fs.readFileSync(path.join(from, file), 'utf8');
  const header = `// GENERATED from backend/src/shared/${file} - do not edit here (run npm run sync-types)\n`;
  fs.writeFileSync(path.join(to, file), header + body);
}
console.log(`Synced shared types to ${path.relative(process.cwd(), to)}`);
