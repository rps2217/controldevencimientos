import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();
const SRC = path.join(ROOT, 'src');

const allFiles = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.isFile() && /\.(ts|tsx|js|jsx)$/.test(entry.name)) allFiles.push(full);
  }
}
walk(SRC);
allFiles.sort();

const imported = new Set();
const tsRegex = /from\s*['"]([^'"]+)['"]/g;
const dynamicRegex = /import\s*\(\s*['"]([^'"]+)['"]\s*\)/g;

for (const file of allFiles) {
  const content = fs.readFileSync(file, 'utf8');
  let m;
  while ((m = tsRegex.exec(content))) imported.add(m[1]);
  while ((m = dynamicRegex.exec(content))) imported.add(m[1]);
}

function resolveImport(imp, fromFile) {
  if (imp.startsWith('@/')) {
    const candidate = path.join(SRC, imp.slice(2));
    for (const ext of ['', '.ts', '.tsx', '.js', '.jsx', '/index.ts', '/index.tsx', '/index.js', '/index.jsx']) {
      if (fs.existsSync(candidate + ext)) return candidate + ext;
    }
    return null;
  }
  if (imp.startsWith('./') || imp.startsWith('../')) {
    const baseDir = path.dirname(fromFile);
    const candidate = path.join(baseDir, imp);
    for (const ext of ['', '.ts', '.tsx', '.js', '.jsx', '/index.ts', '/index.tsx', '/index.js', '/index.jsx']) {
      if (fs.existsSync(candidate + ext)) return candidate + ext;
    }
    return null;
  }
  return null;
}

const referenced = new Set();
for (const file of allFiles) {
  const content = fs.readFileSync(file, 'utf8');
  let m;
  while ((m = tsRegex.exec(content))) {
    const resolved = resolveImport(m[1], file);
    if (resolved) referenced.add(resolved);
  }
  while ((m = dynamicRegex.exec(content))) {
    const resolved = resolveImport(m[1], file);
    if (resolved) referenced.add(resolved);
  }
}

const ENTRY_POINTS = new Set(['src/App.tsx', 'src/main.tsx', 'src/vite-env.d.ts']);

console.log('🔍 Archivos bajo src/ que podrían NO estar referenciados (código muerto):\n');
let count = 0;
for (const file of allFiles) {
  const rel = path.relative(ROOT, file);
  if (ENTRY_POINTS.has(rel)) continue;
  if (!referenced.has(file)) {
    console.log('  ⚠️  ' + rel);
    count++;
  }
}
if (count === 0) console.log('  ✅ Todos los archivos parecen estar referenciados.');
else console.log('\nTotal posibles archivos sin usar: ' + count);

console.log('\nArchivos totales:', allFiles.length, '| Referenciados:', referenced.size);
