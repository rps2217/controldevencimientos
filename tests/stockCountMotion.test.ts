/**
 * Pruebas unitarias de Stock en Movimiento, desbloqueo BLIND al cerrar y seguridad de respaldo Apps Script.
 */

import { APPS_SCRIPT_TEMPLATE } from '../src/lib/appsScriptTemplate';
import { saveAuditRowsToDedicatedSheet } from '../src/lib/sheetsAuditLog';


let passed = 0;
let failed = 0;

function assert(condition: boolean, name: string) {
  if (condition) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.error(`  ✗ FALLÓ: ${name}`);
  }
}

async function runTests() {
  console.log('\n========================================');
  console.log('PRUEBAS: Stock en Movimiento & Blind & Audit');
  console.log('========================================');

  // 3. Seguridad Apps Script: setValues ANTES de clearContent en setSheetData
  const setSheetDataIdx = APPS_SCRIPT_TEMPLATE.indexOf("action === 'setSheetData'");
  const block = APPS_SCRIPT_TEMPLATE.slice(setSheetDataIdx, setSheetDataIdx + 2200);
  const setValuesIdx = block.indexOf('.setValues(normalizedData)');
  const clearContentIdx = block.indexOf('.clearContent()');
  assert(setValuesIdx > 0 && clearContentIdx > setValuesIdx, 'APPS_SCRIPT_TEMPLATE escribe setValues(normalizedData) ANTES de clearContent() en setSheetData');

  // 4. Error explícito si el respaldo en _AUDITORIA_INVENTARIO falla por completo (sin falso success: true)
  const originalFetch = globalThis.fetch;
  const localStorageStub: Record<string, string> = {
    appsheet_clone_scriptUrl: 'https://mock-apps-script.example.invalid/exec',
    appsheet_clone_securityToken: ''
  };
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    getItem: (k: string) => localStorageStub[k] ?? null,
    setItem: (k: string, v: string) => { localStorageStub[k] = v; },
    removeItem: (k: string) => { delete localStorageStub[k]; },
    clear: () => { Object.keys(localStorageStub).forEach(k => delete localStorageStub[k]); },
    key: (i: number) => Object.keys(localStorageStub)[i] ?? null,
    get length() { return Object.keys(localStorageStub).length; }
  };
  globalThis.fetch = async () => new Response(JSON.stringify({ error: 'Permiso denegado en Script' }), { status: 200 });

  let auditThrewOnJsonError = false;
  try {
    await saveAuditRowsToDedicatedSheet('_AUDITORIA_INVENTARIO', [
      { ID_AUDITORIA: 'a1', CAMPANA: 'Test', SKU: '780100', ESTADO_AUDITORIA: 'CUADRADO_OK', STOCK_FISICO: 10, STOCK_TEORICO: 10 }
    ]);
  } catch (err) {
    auditThrewOnJsonError = err instanceof Error && /No se pudo guardar|Permiso denegado/i.test(err.message);
  }

  // Fallback loop failure: getSheetData succeeds with header row, setSheetData fails, appendRow fails
  let callCount = 0;
  globalThis.fetch = async () => {
    callCount++;
    if (callCount === 1) {
      return new Response(JSON.stringify({ values: [['ID_AUDITORIA', 'CAMPANA', 'SKU', 'ESTADO_AUDITORIA', 'STOCK_FISICO', 'STOCK_TEORICO']] }), { status: 200 });
    }
    return new Response(JSON.stringify({ error: 'Fallo escritura fila' }), { status: 200 });
  };
  let auditThrewOnLoopFail = false;
  try {
    await saveAuditRowsToDedicatedSheet('_AUDITORIA_INVENTARIO', [
      { ID_AUDITORIA: 'a1', CAMPANA: 'Test', SKU: '780100', ESTADO_AUDITORIA: 'CUADRADO_OK', STOCK_FISICO: 10, STOCK_TEORICO: 10 }
    ]);
  } catch (err) {
    auditThrewOnLoopFail = err instanceof Error && /No se pudo guardar en "_AUDITORIA_INVENTARIO"/i.test(err.message);
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert(auditThrewOnJsonError && auditThrewOnLoopFail, 'saveAuditRowsToDedicatedSheet lanza error explícito cuando Apps Script falla (no devuelve éxito falso)');

  console.log(`\nResultado: ${passed} pasaron, ${failed} fallaron.`);
  if (failed > 0) process.exit(1);
}

void runTests();
