import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();

// Archivos con alta probabilidad de ser código muerto
// REVISA cada uno antes de ejecutar este script
const FILES_TO_DELETE = [
  'src/db/performanceCacheService.ts',
  'src/utils/labelRasterizer.ts',
];

// Carpetas completas que son proyectos separados copiados por error
const DIRS_TO_DELETE = [
  'conteo-stock',
  'conteo-stock-trabajo',
];

console.log('🗑️  SCRIPT DE ELIMINACIÓN SEGURA');
console.log('Revisa FILES_TO_DELETE y DIRS_TO_DELETE antes de ejecutar.\n');

let deleted = 0;
let errors = 0;

for (const file of FILES_TO_DELETE) {
  const fullPath = path.join(ROOT, file);
  try {
    if (fs.existsSync(fullPath)) {
      fs.unlinkSync(fullPath);
      console.log('✅ Eliminado:', file);
      deleted++;
    } else {
      console.log('⚠️  No existe:', file);
    }
  } catch (e) {
    console.log('❌ Error eliminando', file, ':', e.message);
    errors++;
  }
}

for (const dir of DIRS_TO_DELETE) {
  const fullPath = path.join(ROOT, dir);
  try {
    if (fs.existsSync(fullPath)) {
      fs.rmSync(fullPath, { recursive: true, force: true });
      console.log('✅ Carpeta eliminada:', dir);
      deleted++;
    } else {
      console.log('⚠️  Carpeta no existe:', dir);
    }
  } catch (e) {
    console.log('❌ Error eliminando carpeta', dir, ':', e.message);
    errors++;
  }
}

console.log('\nResumen: ' + deleted + ' elementos eliminados, ' + errors + ' errores');
