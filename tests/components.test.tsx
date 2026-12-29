/**
 * Pruebas de caracterización de la Fase 0 (red de seguridad).
 *
 * No prueban funciones puras: prueban el *cableado* de componentes, que es donde
 * se escapó el bug de agrupación. `ViewConfigControlDrawer` se monta sin props en
 * InventoryDashboard, así que su único camino real de datos es el contexto. Estas
 * pruebas montan el componente exactamente como lo hace la app (sin props, con
 * DashboardProvider) y verifican que la acción del usuario llega al handler del
 * dashboard en vez de caer en un no-op silencioso.
 */
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { mount, makeContext, teardownDom } from './harness';
import { DashboardProvider } from '../src/context/DashboardContext';
import { AjustesView } from '../src/components/views/AjustesView';
import { RightDrawerProvider } from '../src/context/RightDrawerContext';
import { ModalsProvider, useModalsState } from '../src/context/ModalsContext';
import { UiSettingsProvider } from '../src/context/UiSettingsContext';
import { ViewConfigControlDrawer } from '../src/components/drawers/ViewConfigControlDrawer';
import { DashboardTopNav, INCIDENCIAS_APPS_SCRIPT_URL } from '../src/components/navigation/DashboardTopNav';
import { DashboardPageHeader } from '../src/components/navigation/DashboardPageHeader';
import { useTableGrouping } from '../src/hooks/useTableGrouping';
import { TicketConfigModal } from '../src/components/modals/TicketConfigModal';
import { useTicketPrinting } from '../src/hooks/useTicketPrinting';
import {
  STORAGE_KEYS,
  BUILTIN_APPS_SCRIPT_URL,
  getEffectiveScriptUrl,
  isUsingBuiltInScriptUrl,
  isDemoMode,
  setDemoEntry,
} from '../src/utils/appStorage';
import { ROLLOS } from '../src/utils/labelMediaProfile';
import { ScopedErrorBoundary } from '../src/components/common/ScopedErrorBoundary';
import { DashboardFilterPanels } from '../src/components/views/DashboardFilterPanels';
import { GlobalConfigModal } from '../src/components/modals/GlobalConfigModal';
import { ItemDetailStatusBanner } from '../src/components/drawers/itemDetail/ItemDetailStatusBanner';
import { useDashboardData } from '../src/context/DashboardDataProvider';
import { useDashboardUI } from '../src/context/DashboardUIProvider';
import { mergeCloudConfigs } from '../src/utils/dashboardConfigUtils';
import { ItemFormModal } from '../src/components/modals/ItemFormModal';
import { DashboardTableContainer } from '../src/components/dashboard/DashboardTableContainer';
import { InventoryMobileList } from '../src/components/InventoryMobileList';
import { BarcodeScannerModal } from '../src/components/modals/BarcodeScannerModal';
import { TablePagination } from '../src/components/dashboard/TablePagination';
import { buildExistingCuVcIndex, hasCuVcInIndex } from '../src/components/modals/itemForm/mobileQuickCaptureUtils';
import { getMasterCatalogIndex } from '../src/utils/referenceResolver';
import { orderFormHeaders, isFrcEssentialField } from '../src/utils/dynamicFormRules';
import { findColumnBySemantic } from '../src/utils/columnAliases';
import { useItemFormManager } from '../src/hooks/useItemFormManager';
import { TableCapabilitiesPanel } from '../src/components/settings/TableCapabilitiesPanel';
import { InventoryTableRow } from '../src/components/views/InventoryTableRow';
import {
  getCapabilityDetectionDetails,
  getTableCapabilitySetting,
  resolveTableCapabilities
} from '../src/utils/sliceRegistry';
import { buildBulkActionContext } from '../src/utils/bulkActionsRegistry';
import { getDefaultTicketTitle } from '../src/utils/ticketUtils';
import { resolveViewSheetTitles } from '../src/features/inventory/hooks/inventoryViewSheets';
import { ItemDetailFieldsGrid } from '../src/components/drawers/itemDetail/ItemDetailFieldsGrid';
import {
  buildGuiaInternaGmailSearchUrl,
  buildGuiaInternaSearchQuery,
  isGuiaInternaHeader
} from '../src/utils/gmailSearch';
import type { SheetConfig, ViewTicketSettings, InventoryItem } from '../src/types';

let passed = 0;
let failed = 0;

function assert(condition: boolean, testName: string, detail?: unknown) {
  if (condition) {
    passed++;
    console.log(`  ✓ ${testName}`);
  } else {
    failed++;
    console.error(`  ✗ FALLIDA: ${testName}`);
    if (detail !== undefined) console.error(`      detalle: ${JSON.stringify(detail)}`);
  }
}

const HEADERS = ['SKU', 'DESCRIPCION', 'PROVEEDOR', 'CANTIDAD'];

async function testGroupingWiring() {
  console.log('\n--- 1. Agrupación de filas conectada al contexto (bug corregido) ---');

  const calls: string[] = [];
  const ctx = makeContext({
    headers: HEADERS,
    activeView: 'main',
    groupByColumn: 'none',
    groupByDirection: 'asc',
    handleSetGroupByColumn: (col: string) => { calls.push(`col:${col}`); },
    handleSetGroupByDirection: (dir: string) => { calls.push(`dir:${dir}`); },
  });

  // Montaje idéntico al de la app: sin props, solo contexto.
  const view = await mount(
    <RightDrawerProvider initialOpen>
      <DashboardProvider value={ctx}>
        <ViewConfigControlDrawer />
      </DashboardProvider>
    </RightDrawerProvider>
  );

  // El valor mostrado viene del contexto.
  assert(view.selectValue() === 'none',
    'el selector arranca en "none" leyendo el contexto', view.selectValue());

  // La acción del usuario debe llegar al handler del dashboard.
  await view.chooseSelect('PROVEEDOR');
  assert(calls.includes('col:PROVEEDOR'),
    'elegir PROVEEDOR invoca handleSetGroupByColumn del dashboard', calls);

  // Regresión del bug: antes caía en un no-op y `calls` quedaba vacío.
  assert(calls.length > 0,
    'la selección no se pierde en un no-op silencioso (regresión del bug)', calls);

  await view.unmount();
}

async function testGroupingDirectionToggle() {
  console.log('\n--- 2. Toggle de dirección de agrupación ---');

  const calls: string[] = [];
  const ctx = makeContext({
    headers: HEADERS,
    activeView: 'main',
    groupByColumn: 'PROVEEDOR',
    groupByDirection: 'asc',
    handleSetGroupByColumn: (col: string) => { calls.push(`col:${col}`); },
    handleSetGroupByDirection: (dir: string) => { calls.push(`dir:${dir}`); },
  });

  const view = await mount(
    <RightDrawerProvider initialOpen>
      <DashboardProvider value={ctx}>
        <ViewConfigControlDrawer />
      </DashboardProvider>
    </RightDrawerProvider>
  );

  // El botón de dirección se renderiza como icono (sin texto) y expone su
  // estado por el atributo title; por eso se busca por ahí y no por contenido.
  const buttons = Array.from(view.container.querySelectorAll('button')) as HTMLButtonElement[];
  const toggle = buttons.find(b => /^Orden de grupo:/.test(b.getAttribute('title') || ''));
  assert(!!toggle,
    'el botón de orden aparece cuando la agrupación está activa', buttons.map(b => b.getAttribute('title')));

  assert(/A a Z/.test(toggle?.getAttribute('title') || ''),
    'con dirección "asc" el botón anuncia orden A a Z', toggle?.getAttribute('title'));

  // Y al pulsarlo debe invertir la dirección del contexto (asc -> desc).
  if (toggle) {
    await view.run(() => { toggle.click(); });
  }
  assert(calls.includes('dir:desc'),
    'pulsar el orden invierte la dirección vía handleSetGroupByDirection', calls);

  await view.unmount();
}

async function testDrawerClosedRendersNothing() {
  console.log('\n--- 3. El drawer cerrado no monta el selector ---');

  const ctx = makeContext({
    headers: HEADERS,
    activeView: 'main',
    groupByColumn: 'none',
  });

  const view = await mount(
    <RightDrawerProvider>
      <DashboardProvider value={ctx}>
        <ViewConfigControlDrawer />
      </DashboardProvider>
    </RightDrawerProvider>
  );

  assert(view.container.querySelectorAll('select').length === 0,
    'con el drawer cerrado no hay selects montados');

  await view.unmount();
}

async function testGroupingRestoredWhenConfigArrivesLate() {
  console.log('\n--- 4. La agrupación guardada se restaura aunque la config llegue tarde ---');

  // Escenario real: la config local no trae agrupación y la de la nube se aplica
  // después del montaje (fetchData resuelve tarde). Antes el efecto no volvía a
  // correr porque `tableGroupings` no era dependencia, y la agrupación se perdía.
  const base = { headers: HEADERS, activeSheetKey: 'main' } as unknown as SheetConfig;
  const withGrouping = {
    ...base,
    tableGroupings: { main: { groupByColumn: 'PROVEEDOR', groupByDirection: 'desc' } },
  } as unknown as SheetConfig;

  const probe = { col: 'none', dir: 'asc' as 'asc' | 'desc' };
  // El hook no expone la agrupación: la recibe y la escribe con los setters, que
  // aquí apuntan al estado del Probe. Ese estado es el observable real.
  function Probe({ config }: { config: SheetConfig }) {
    const [col, setCol] = React.useState('none');
    const [dir, setDir] = React.useState<'asc' | 'desc'>('asc');
    useTableGrouping({
      activeSheetKey: 'main',
      headers: HEADERS,
      visibleHeaders: HEADERS,
      sheetConfig: config,
      saveConfig: () => {},
      groupByColumn: col,
      setGroupByColumn: setCol,
      setGroupByDirection: setDir,
    });
    probe.col = col;
    probe.dir = dir;
    return <div data-col={col} data-dir={dir} />;
  }

  const view = await mount(<Probe config={base} />);
  assert(probe.col === 'none',
    'sin agrupación guardada arranca en "none"', probe);

  await view.update(<Probe config={withGrouping} />);
  assert(probe.col === 'PROVEEDOR',
    'al llegar la config con agrupación, se restaura la columna', probe);
  assert(probe.dir === 'desc',
    'y también la dirección guardada', probe);

  await view.unmount();
}
async function testSelectorPapelUnificado() {
  console.log('\n--- 9. Ancho de Papel agrupa ticket continuo y rollo troquelado ---');

  const config: ViewTicketSettings = {
    columns: { SKU: { show: true, size: 12, bold: true } },
    general: { title: 'T', paperWidth: '80mm', orientation: 'portrait' }
  };
  let guardado: ViewTicketSettings | null = null;
  const props = {
    isOpen: true,
    onClose: () => {},
    headers: ['SKU'],
    activeView: 'main',
    config,
    onSave: (_v: string, c: unknown) => { guardado = c as ViewTicketSettings; },
    sampleItems: [] as never[],
  };

  const view = await mount(<TicketConfigModal {...props} />);
  assert(view.selectValue() === '80mm',
    'sin rollo cargado el control arranca en 80 mm (predeterminado)', view.selectValue());

  const opciones = Array.from(view.container.querySelectorAll('select option'))
    .map(o => (o as HTMLOptionElement).value);
  assert(opciones.includes('80mm') && opciones.includes('58mm'),
    'el control conserva las opciones de ticket 80/58 mm', opciones.slice(0, 4));
  assert(ROLLOS.every(r => opciones.includes(r.id)),
    'y ofrece los rollos troquelados en el mismo control', opciones.length);

  // Elegir un rollo debe guardar labelRollId, no paperWidth.
  await view.chooseSelect('12x40');
  const guardarBtn = Array.from(view.container.querySelectorAll('button'))
    .find(b => (b.textContent || '').includes('Guardar Configuración'));
  await view.run(() => { (guardarBtn as HTMLButtonElement).click(); });
  assert(guardado!.general!.labelRollId === '12x40',
    'elegir un rollo persiste labelRollId', guardado!.general);

  // Volver a 80 mm debe limpiar el rollo: son excluyentes.
  await view.chooseSelect('58mm');
  await view.run(() => { (guardarBtn as HTMLButtonElement).click(); });
  assert(guardado!.general!.paperWidth === '58mm' && guardado!.general!.labelRollId === undefined,
    'volver a un ancho de ticket limpia el rollo (excluyentes)', guardado!.general);

  await view.unmount();

  // Con un rollo persistido, el control debe venir preseleccionado en ese rollo.
  const conRollo = await mount(
    <TicketConfigModal {...props} config={{ ...config, general: { ...config.general, labelRollId: '12x30' } }} />
  );
  assert(conRollo.selectValue() === '12x30',
    'un rollo guardado se muestra preseleccionado al reabrir', conRollo.selectValue());
  await conRollo.unmount();
}

async function testImpresionEtiquetaRespetaConfig() {
  console.log('\n--- 10. Imprimir código de barras respeta el formato configurado ---');

  const general = { paperWidth: '80mm' as const, orientation: 'portrait' as const };
  const config = { main: { columns: {}, general } };

  const imprimir = { fn: null as null | ((items: InventoryItem[], mode: 'standard' | 'barcode') => void) };
  function Probe() {
    const { handlePrintTicket } = useTicketPrinting({
      sheetConfig: {} as SheetConfig,
      setSheetConfig: () => {},
      saveConfig: () => {},
      activeView: 'main',
      showToast: () => '',
      closeTicketConfig: () => {},
    });
    imprimir.fn = handlePrintTicket;
    return <div />;
  }

  const item = { _rowIndex: 1, SKU: '2000210218569', DESCRIPCION: 'Producto' };
  const leerPageSize = () =>
    (document.getElementById('thermal-print-dynamic-page-style')?.textContent || '')
      .match(/size:\s*([^;]+);/)?.[1]?.trim() || '';

  // Sin rollo declarado: el caso del botón del drawer. Los 80 mm configurados deben mandar.
  localStorage.setItem(STORAGE_KEYS.TICKET_CONFIG, JSON.stringify(config));
  window.print = () => {};
  const view = await mount(<Probe />);
  await view.run(async () => { imprimir.fn!([item], 'barcode'); await new Promise(r => setTimeout(r, 200)); });
  const sizeSinRollo = leerPageSize();
  assert(sizeSinRollo.includes('80mm') && !/\d2mm\s+40mm/.test(sizeSinRollo),
    'imprimir etiqueta sin rollo declarado usa los 80 mm configurados, no el rollo por defecto',
    sizeSinRollo);

  // Con rollo declarado, manda el rollo troquelado.
  const conRollo = { main: { columns: {}, general: { ...general, labelRollId: '12x30' } } };
  localStorage.setItem(STORAGE_KEYS.TICKET_CONFIG, JSON.stringify(conRollo));
  const view2 = await mount(<Probe />);
  await view2.run(async () => { imprimir.fn!([item], 'barcode'); await new Promise(r => setTimeout(r, 200)); });
  const sizeConRollo = leerPageSize();
  assert(sizeConRollo.includes('12mm') && sizeConRollo.includes('30mm'),
    'con rollo declarado la etiqueta se imprime en la medida del rollo', sizeConRollo);

  await view.unmount();
  await view2.unmount();
  localStorage.removeItem(STORAGE_KEYS.TICKET_CONFIG);

  // `executeThermalPrint` programa un respaldo de limpieza a 4 s por si el
  // navegador no emite `afterprint` (jsdom no lo hace). Hay que dejarlo correr
  // antes de desmontar el DOM: si el temporizador dispara tras `teardownDom`,
  // referencia un `window` ya borrado y tumba el proceso de pruebas.
  await new Promise(r => setTimeout(r, 4200));
}

function BrokenComponent(): React.ReactElement {
  throw new Error('Error simulado en módulo secundario');
}

async function testScopedErrorBoundary() {
  console.log('\n--- 14. Error Boundaries Granulares (Aislamiento de Fallos en UI) ---');

  const resets: string[] = [];
  const view = await mount(
    <ScopedErrorBoundary moduleName="Módulo de Prueba" onReset={() => { resets.push('reset'); }}>
      <BrokenComponent />
    </ScopedErrorBoundary>
  );

  const text = view.container.textContent || '';
  assert(text.includes('Discrepancia en Módulo de Prueba'), 'el error boundary captura la excepción y muestra el nombre del módulo', text);
  assert(text.includes('Error simulado en módulo secundario'), 'muestra el mensaje de diagnóstico del error', text);

  const retryBtn = view.container.querySelector('button');
  assert(retryBtn !== null, 'ofrece un botón de reintento para recuperar el componente');
  if (retryBtn) {
    await React.act(async () => {
      retryBtn.click();
    });
    assert(resets.length === 1, 'el botón de reintento invoca el callback onReset', resets.length);
  }
}

async function testTopNavGroupedToolsMenu() {
  console.log('\n--- 15. Menú agrupado Herramientas en barra superior ---');

  let activeModalProbe = '';
  function ModalsSpy() {
    const state = useModalsState();
    activeModalProbe = [
      state.isBulkImportOpen ? 'import' : '',
      state.isScriptModalOpen ? 'script' : '',
      state.isConfigOpen ? 'config' : ''
    ].filter(Boolean).join(',');
    return <div data-testid="modals-spy" />;
  }

  const ctx = makeContext({
    activeView: 'main',
    activeSheet: { title: 'VENCIMIENTOS', sheetId: 1 },
    headers: HEADERS,
    filteredItems: [{ _rowIndex: 1, SKU: '100', DESCRIPCION: 'Test', PROVEEDOR: 'Lab', CANTIDAD: '5' }],
    searchableHeaders: HEADERS,
    tableCapabilities: new Set(['vencimiento']),
    drainageReportItems: [],
  });

  const view = await mount(
    <UiSettingsProvider value={{ themeMode: 'light', setThemeMode: () => {}, onEditBackendUrl: () => {} }}>
      <RightDrawerProvider>
        <ModalsProvider>
          <DashboardProvider value={ctx}>
            <DashboardTopNav />
            <ModalsSpy />
          </DashboardProvider>
        </ModalsProvider>
      </RightDrawerProvider>
    </UiSettingsProvider>
  );

  const toolsBtn = Array.from(view.container.querySelectorAll('button'))
    .find(b => (b.textContent || '').includes('Herramientas'));
  assert(!!toolsBtn, 'el botón Herramientas aparece en la barra superior');

  if (toolsBtn) {
    await view.run(() => { toolsBtn.click(); });
  }
  const menuText = view.text();
  assert(
    menuText.includes('Operación y Reportes') &&
    menuText.includes('Vista y Automatización') &&
    menuText.includes('Sistema y Conexión'),
    'el menú Herramientas agrupa las utilidades en 3 secciones claras'
  );

  const importBtn = Array.from(view.container.querySelectorAll('[role="menuitem"]'))
    .find(b => (b.textContent || '').includes('Importar Excel'));
  assert(!!importBtn, 'ofrece Importar Excel / CSV dentro de Herramientas');
  if (importBtn) {
    await view.run(() => { (importBtn as HTMLButtonElement).click(); });
  }
  assert(activeModalProbe === 'import',
    'pulsar Importar Excel / CSV abre el modal de importación', activeModalProbe);

  await view.unmount();
}

async function testPageHeaderProgressiveFilters() {
  console.log('\n--- 16. Cabecera unificada: Filtros progresivos ---');

  let filtersToggled: boolean | undefined;

  const ctx = makeContext({
    activeView: 'main',
    headers: HEADERS,
    tableCapabilities: new Set(['vencimiento']),
    pmRadarFilter: ['retire_now', 'drainage'],
    pmMetrics: { total: 10, retireNow: 2, drainage: 3, upcoming: 1, canjeProveedor: 1, mermaDirecta: 1, enRegla: 4 },
    areFiltersVisible: false,
    setAreFiltersVisible: (next: React.SetStateAction<boolean>) => { filtersToggled = typeof next === 'function' ? next(false) : next; },
  });

  const view = await mount(
    <RightDrawerProvider>
      <ModalsProvider>
        <DashboardProvider value={ctx}>
          <DashboardPageHeader />
        </DashboardProvider>
      </ModalsProvider>
    </RightDrawerProvider>
  );

  const buttons = Array.from(view.container.querySelectorAll('button'));
  const filtrosBtn = buttons.find(b => (b.textContent || '').includes('Filtros'));

  assert(!!filtrosBtn && (filtrosBtn.textContent || '').includes('2'),
    'el botón Filtros muestra el contador de filtros activos (2)', filtrosBtn?.textContent);

  if (filtrosBtn) await view.run(() => { filtrosBtn.click(); });

  assert(filtersToggled === true, 'pulsar Filtros invoca setAreFiltersVisible(true)', filtersToggled);

  await view.unmount();
}

async function testDashboardFilterPanelsOrthogonal() {
  console.log('\n--- 18. DashboardFilterPanels: filtros ortogonales y Limpiar todo ---');

  let cleared = 0;
  const ctxHidden = makeContext({
    activeView: 'main',
    activeSheet: { title: 'VENCIMIENTOS', sheetId: 1 },
    tableCapabilities: new Set(['vencimiento']),
    areFiltersVisible: false,
    quickChips: ['Lab A', 'Lab B'],
  });
  const hiddenView = await mount(
    <ModalsProvider>
      <DashboardProvider value={ctxHidden}>
        <DashboardFilterPanels />
      </DashboardProvider>
    </ModalsProvider>
  );
  assert(hiddenView.text().trim() === '', 'oculto cuando areFiltersVisible es false');
  await hiddenView.unmount();

  const ctxVisible = makeContext({
    activeView: 'main',
    activeSheet: { title: 'VENCIMIENTOS', sheetId: 1 },
    tableCapabilities: new Set(['vencimiento']),
    areFiltersVisible: true,
    quickChips: ['Lab A', 'Lab B'],
    dynamicMonthFilter: [1],
    setDynamicMonthFilter: () => {},
    clearAllFilters: () => { cleared++; },
  });
  const view = await mount(
    <ModalsProvider>
      <DashboardProvider value={ctxVisible}>
        <DashboardFilterPanels />
      </DashboardProvider>
    </ModalsProvider>
  );
  const text = view.text();
  assert(text.includes('Este mes') && text.includes('+1 mes') && text.includes('Lab A'),
    'muestra el horizonte mensual y los chips rápidos contextuales', text);

  const clearBtn = Array.from(view.container.querySelectorAll('button'))
    .find(b => (b.textContent || '').includes('Limpiar todo'));
  assert(!!clearBtn, 'muestra el botón Limpiar todo cuando hay filtros ortogonales activos');
  if (clearBtn) await view.run(() => { clearBtn.click(); });
  assert(cleared === 1, 'pulsar Limpiar todo invoca clearAllFilters', cleared);

  await view.unmount();
}

async function testGlobalConfigModalInitialTab() {
  console.log('\n--- 19. GlobalConfigModal respeta initialTab="bulkActions" ---');

  const view = await mount(
    <UiSettingsProvider value={{ themeMode: 'light', setThemeMode: () => {}, onEditBackendUrl: () => {} }}>
      <GlobalConfigModal
        isOpen
        onClose={() => {}}
        sheetConfig={{ main: 'VENCIMIENTOS' } as SheetConfig}
        setSheetConfig={() => {}}
        saveConfig={() => {}}
        metadata={null}
        fetchData={async () => {}}
        activeView="main"
        activeSheetTitle="VENCIMIENTOS"
        headers={HEADERS}
        initialTab="bulkActions"
      />
    </UiSettingsProvider>
  );

  const text = view.text();
  assert(
    text.includes('Acciones Masivas') && (text.includes('WhatsApp') || text.includes('Gmail')),
    'abre directamente la configuración de Acciones Masivas al recibir initialTab="bulkActions"',
    text.slice(0, 160)
  );
  await view.unmount();
}

async function testMergeCloudConfigsOperationalTasks() {
  console.log('\n--- 20. mergeCloudConfigs fusiona tareas del Turno y cierres diarios ---');

  const local: SheetConfig = {
    updatedAt: '2026-10-01T10:00:00.000Z',
    operationalTasks: [{ id: 't1', title: 'Revisar pasillo 1', date: '2026-10-01', category: 'ROTATIVO', isRecurring: false, recurrenceRule: 'NONE', completed: false, createdAt: '2026-10-01' }],
    operationalTasksCompletedDates: { '2026-10-01': true }
  };
  const remote: SheetConfig = {
    updatedAt: '2026-10-02T10:00:00.000Z',
    operationalTasks: [{ id: 't2', title: 'Canje Lab Sur', date: '2026-10-02', category: 'PROVEEDOR', isRecurring: false, recurrenceRule: 'NONE', completed: false, createdAt: '2026-10-02' }],
    operationalTasksCompletedDates: { '2026-10-02': true }
  };

  const merged = mergeCloudConfigs(local, remote);
  assert(
    merged.operationalTasks?.length === 2 &&
    merged.operationalTasks.some(t => t.id === 't1') &&
    merged.operationalTasks.some(t => t.id === 't2'),
    'fusiona tareas creadas en ambos dispositivos sin perder ninguna',
    merged.operationalTasks
  );
  assert(
    merged.operationalTasksCompletedDates?.['2026-10-01'] === true &&
    merged.operationalTasksCompletedDates?.['2026-10-02'] === true,
    'conserva el mapa de fechas completadas de ambos dispositivos',
    merged.operationalTasksCompletedDates
  );
}

async function testDashboardContextSplitIsolation() {
  console.log('\n--- 21. DashboardProvider aisla renders entre Data y UI ---');

  let dataRenders = 0;
  let uiRenders = 0;

  const DataSpy = React.memo(() => {
    useDashboardData();
    dataRenders++;
    return <div data-testid="data-spy">{dataRenders}</div>;
  });

  const UiSpy = React.memo(() => {
    const { areFiltersVisible } = useDashboardUI();
    uiRenders++;
    return <div data-testid="ui-spy">{areFiltersVisible ? 'open' : 'closed'}</div>;
  });

  const dataSlice = makeContext({ headers: HEADERS });
  const filterSlice = makeContext({ searchTerm: '' });
  const uiSlice1 = makeContext({ areFiltersVisible: false });
  const uiSlice2 = makeContext({ areFiltersVisible: true });

  const view = await mount(
    <DashboardProvider dataValue={dataSlice} filterValue={filterSlice} uiValue={uiSlice1}>
      <DataSpy />
      <UiSpy />
    </DashboardProvider>
  );

  assert(dataRenders === 1 && uiRenders === 1, 'ambos consumidores renderizan 1 vez en montaje inicial', { dataRenders, uiRenders });

  await view.update(
    <DashboardProvider dataValue={dataSlice} filterValue={filterSlice} uiValue={uiSlice2}>
      <DataSpy />
      <UiSpy />
    </DashboardProvider>
  );

  assert(uiRenders === 2, 'el consumidor UI sí se actualiza cuando cambia uiValue', uiRenders);
  assert(dataRenders === 1, 'el consumidor Data NO se re-renderiza cuando sólo cambia uiValue', dataRenders);

  await view.unmount();
}

async function testItemDetailStatusBannerCanjeAndMermaActions() {
  console.log('\n--- 22. ItemDetailStatusBanner expone acciones de cierre Canje / Merma ---');

  let canjeClicked = 0;
  let mermaClicked = 0;

  const canjeView = await mount(
    <ItemDetailStatusBanner
      detailMode="vencimiento"
      status={{
        code: 'RETIRE_NOW',
        label: 'Retiro Inmediato',
        color: 'bg-rose-50 text-rose-800 border-rose-200',
        icon: null,
        daysToExpiry: 15,
        daysToRetire: 0,
        actionType: 'CANJE_PROVEEDOR',
        actionLabel: 'Canje Proveedor',
        actionIcon: null,
        actionColor: 'bg-indigo-100 text-indigo-800 border-indigo-200'
      }}
      onDraftCanje={() => { canjeClicked++; }}
      onRegisterMerma={() => { mermaClicked++; }}
    />
  );

  const canjeBtn = Array.from(canjeView.container.querySelectorAll('button'))
    .find(b => (b.textContent || '').includes('Generar Borrador Canje'));
  assert(!!canjeBtn && !canjeView.text().includes('Registrar Merma Directa'),
    'para CANJE_PROVEEDOR muestra CTA de Borrador Canje y oculta Merma Directa');
  if (canjeBtn) await canjeView.run(() => { canjeBtn.click(); });
  assert(canjeClicked === 1, 'clic en Generar Borrador Canje dispara onDraftCanje', canjeClicked);
  await canjeView.unmount();

  const mermaView = await mount(
    <ItemDetailStatusBanner
      detailMode="vencimiento"
      status={{
        code: 'EXPIRED',
        label: 'Vencido',
        color: 'bg-rose-50 text-rose-800 border-rose-200',
        icon: null,
        daysToExpiry: -5,
        daysToRetire: -5,
        actionType: 'MERMA_DIRECTA',
        actionLabel: 'Merma Directa',
        actionIcon: null,
        actionColor: 'bg-rose-100 text-rose-800 border-rose-200'
      }}
      onDraftCanje={() => { canjeClicked++; }}
      onRegisterMerma={() => { mermaClicked++; }}
    />
  );

  const mermaBtn = Array.from(mermaView.container.querySelectorAll('button'))
    .find(b => (b.textContent || '').includes('Registrar Merma Directa'));
  assert(!!mermaBtn && !mermaView.text().includes('Generar Borrador Canje'),
    'para MERMA_DIRECTA vencido muestra CTA de Registrar Merma Directa');
  if (mermaBtn) await mermaView.run(() => { mermaBtn.click(); });
  assert(mermaClicked === 1, 'clic en Registrar Merma Directa dispara onRegisterMerma', mermaClicked);
  await mermaView.unmount();
}

async function testBuiltInScriptUrlResolution() {
  console.log('\n--- 23. URL integrada de Apps Script, sobrescritura y aislamiento Demo ---');

  const prevUrl = localStorage.getItem(STORAGE_KEYS.SCRIPT_URL);
  const prevDemo = localStorage.getItem(STORAGE_KEYS.DEMO_ENTRY);

  try {
    localStorage.removeItem(STORAGE_KEYS.SCRIPT_URL);
    setDemoEntry(false);

    assert(
      getEffectiveScriptUrl() === BUILTIN_APPS_SCRIPT_URL,
      'sin configuración previa resuelve la URL integrada oficial',
      getEffectiveScriptUrl()
    );
    assert(isUsingBuiltInScriptUrl() === true, 'reporta isUsingBuiltInScriptUrl() === true por defecto');
    assert(isDemoMode() === false, 'no cae en modo demo cuando la URL integrada está activa');

    setDemoEntry(true);
    assert(getEffectiveScriptUrl() === null, 'activar DEMO_ENTRY aísla las llamadas al script devolviendo null');
    assert(isDemoMode() === true, 'isDemoMode() === true al activar DEMO_ENTRY');

    setDemoEntry(false);
    const customUrl = 'https://script.google.com/macros/s/CUSTOM_TEST_DEPLOY/exec';
    localStorage.setItem(STORAGE_KEYS.SCRIPT_URL, customUrl);
    assert(getEffectiveScriptUrl() === customUrl, 'respeta una sobrescritura manual válida en localStorage');
    assert(isUsingBuiltInScriptUrl() === false, 'detecta que se usa una URL personalizada');
  } finally {
    if (prevUrl !== null) localStorage.setItem(STORAGE_KEYS.SCRIPT_URL, prevUrl);
    else localStorage.removeItem(STORAGE_KEYS.SCRIPT_URL);
    if (prevDemo !== null) localStorage.setItem(STORAGE_KEYS.DEMO_ENTRY, prevDemo);
    else localStorage.removeItem(STORAGE_KEYS.DEMO_ENTRY);
  }
}

async function testFrcFormFieldCustomization() {
  console.log('\n--- 24. Personalización de campos visibles y orden en formulario FRC ---');

  const headers = ['ID_FRC', 'SKU', 'DESCRIPCION', 'CANTIDAD', 'FRC_EVEN', 'N_TRASPASO', 'OBSERVACION', 'TIMESTAMP'];
  const formData: Record<string, string> = {
    ID_FRC: 'FRC-998877',
    SKU: '',
    DESCRIPCION: '',
    CANTIDAD: '',
    FRC_EVEN: 'DET. PED',
    N_TRASPASO: '',
    OBSERVACION: '',
    TIMESTAMP: '2026-12-12T10:30'
  };

  let savedConfig: SheetConfig = {
    schema: {
      FRC: {
        ID_FRC: { visible: true, searchable: true, type: 'text', behavior: 'auto_id', isKey: true }
      }
    }
  };

  const renderModal = (cfg: SheetConfig) => (
    <ItemFormModal
      isOpen={true}
      onClose={() => {}}
      editingItem={null}
      activeSheet={{ sheetId: 2, title: 'FRC' }}
      canExpire={false}
      canLogEvents={true}
      headers={headers}
      formData={formData}
      formErrors={{}}
      selectedEventCategory="TRANSPORTE"
      onSelectEventCategory={() => {}}
      onChange={() => {}}
      onSave={async () => {}}
      isSaving={false}
      sheetConfig={cfg}
      onSaveConfig={(next) => { savedConfig = next; }}
      products={[]}
    />
  );

  const view = await mount(renderModal(savedConfig));

  assert(
    view.container.querySelector('input[name="ID_FRC"]') !== null &&
    view.container.querySelector('input[name="TIMESTAMP"]') !== null,
    'inicialmente los campos automáticos con valor se muestran en el formulario FRC'
  );

  const customizerBtn = Array.from(view.container.querySelectorAll('button'))
    .find(b => b.textContent?.includes('Personalizar'));
  assert(Boolean(customizerBtn), 'muestra botón Personalizar en la cabecera del formulario');
  await view.run(() => (customizerBtn as HTMLButtonElement).click());

  const presetBtn = Array.from(view.container.querySelectorAll('button'))
    .find(b => b.textContent?.includes('Solo esenciales FRC'));
  assert(Boolean(presetBtn), 'ofrece preset rápido Solo esenciales FRC');
  await view.run(() => (presetBtn as HTMLButtonElement).click());

  // Reorder SKU up above ID_FRC in the customizer
  const moveSkuUpBtn = view.container.querySelector('button[aria-label="Subir SKU"]');
  assert(Boolean(moveSkuUpBtn), 'ofrece controles para reordenar campos en el formulario');
  await view.run(() => (moveSkuUpBtn as HTMLButtonElement).click());

  const saveLayoutBtn = Array.from(view.container.querySelectorAll('button'))
    .find(b => b.textContent?.includes('Guardar Diseño'));
  assert(Boolean(saveLayoutBtn), 'muestra botón Guardar Diseño');
  await view.run(() => (saveLayoutBtn as HTMLButtonElement).click());

  const frcLayout = savedConfig.formConfigs?.FRC;
  assert(
    Boolean(frcLayout?.hiddenFields?.includes('ID_FRC')) &&
    Boolean(frcLayout?.hiddenFields?.includes('TIMESTAMP')),
    'persiste ID_FRC y TIMESTAMP en sheetConfig.formConfigs.FRC.hiddenFields',
    frcLayout
  );
  assert(
    Array.isArray(frcLayout?.fieldOrder) && frcLayout!.fieldOrder![0] === 'SKU',
    'persiste el orden personalizado poniendo SKU primero',
    frcLayout?.fieldOrder
  );

  await view.update(renderModal(savedConfig));

  assert(
    view.container.querySelector('input[name="ID_FRC"]') === null &&
    view.container.querySelector('input[name="TIMESTAMP"]') === null,
    'oculta los campos personalizados en el formulario incluso si están autocompletados'
  );
  assert(
    view.container.querySelector('input[name="SKU"]') !== null &&
    view.container.querySelector('input[name="CANTIDAD"]') !== null,
    'mantiene visibles los campos operativos elegidos'
  );

  const showAllBtn = Array.from(view.container.querySelectorAll('button'))
    .find(b => b.textContent?.includes('Todos ('));
  assert(Boolean(showAllBtn), 'botón Todos muestra contador de campos ocultos');
  await view.run(() => (showAllBtn as HTMLButtonElement).click());

  assert(
    view.container.querySelector('input[name="ID_FRC"]') !== null,
    'activar Todos vuelve a mostrar temporalmente los campos ocultos'
  );

  // Cloud merge preserves formConfigs across devices
  const merged = mergeCloudConfigs(
    { formConfigs: { main: { hiddenFields: ['LOTE'] } }, updatedAt: '2026-12-12T10:00:00.000Z' },
    { formConfigs: { FRC: frcLayout! }, updatedAt: '2026-12-12T12:00:00.000Z' }
  );
  assert(
    Boolean(merged.formConfigs?.main?.hiddenFields?.includes('LOTE')) &&
    Boolean(merged.formConfigs?.FRC?.hiddenFields?.includes('ID_FRC')),
    'mergeCloudConfigs combina formConfigs por tabla sin destruir configuraciones de otros formularios'
  );

  assert(
    orderFormHeaders(['ID_FRC', 'SKU', 'NUEVA_COL'], ['SKU', 'ID_FRC']).join(',') === 'SKU,ID_FRC,NUEVA_COL',
    'orderFormHeaders conserva columnas nuevas agregadas en Sheets al final del orden personalizado'
  );

  await view.unmount();
}

async function testTableCapabilitiesHardening() {
  console.log('\n[25] Endurecimiento de tableCapabilities (SSOT, merge, exclusión y diagnóstico)');

  // 1. mergeCloudConfigs combina tableCapabilities por tabla sin destruir overrides de otros dispositivos
  const merged = mergeCloudConfigs(
    {
      tableCapabilities: { Clientes: { enabled: ['vencimiento'], disabled: [] } },
      updatedAt: '2026-12-12T10:00:00.000Z'
    },
    {
      tableCapabilities: { main: { enabled: [], disabled: ['incidencia'] } },
      updatedAt: '2026-12-12T12:00:00.000Z'
    }
  );
  assert(
    Boolean(merged.tableCapabilities?.Clientes?.enabled?.includes('vencimiento')) &&
      Boolean(merged.tableCapabilities?.main?.disabled?.includes('incidencia')),
    'mergeCloudConfigs conserva tableCapabilities de ambos dispositivos'
  );

  // 2. getCapabilityDetectionDetails devuelve exactamente los encabezados disparadores
  const det = getCapabilityDetectionDetails(['SKU', 'Producto', 'Cantidad', 'Fecha Vto', 'Tipo Evento']);
  assert(
    det.detected.has('vencimiento') &&
      det.reasons.vencimiento.includes('Fecha Vto') &&
      det.reasons.incidencia.includes('Tipo Evento'),
    'getCapabilityDetectionDetails identifica exactamente las columnas disparadoras',
    { detected: Array.from(det.detected), reasons: det.reasons }
  );

  // 3. Paridad entre módulos en `events` cuando existe columna de fecha
  const eventHeaders = ['ID_FRC', 'SKU', 'Tipo Evento', 'Fecha Vto'];
  const eventCaps = resolveTableCapabilities(eventHeaders, undefined, undefined, 'events');
  const bulkCtx = buildBulkActionContext(eventHeaders, 'events', 'Incidencias FRC', undefined, undefined);
  const ticketTitle = getDefaultTicketTitle({ headers: eventHeaders, activeView: 'events' });
  assert(
    eventCaps.has('incidencia') &&
      !eventCaps.has('vencimiento') &&
      bulkCtx.canLogEvents &&
      !bulkCtx.canExpire &&
      ticketTitle === 'REGISTRO DE INCIDENCIAS',
    'resolveTableCapabilities, buildBulkActionContext y getDefaultTicketTitle coinciden en vista events con fecha',
    { caps: Array.from(eventCaps), bulkCtx: { e: bulkCtx.canExpire, l: bulkCtx.canLogEvents }, ticketTitle }
  );

  // 4. getTableCapabilitySetting encuentra por activeView, activeSheetTitle o case-insensitive
  const cfgLookup: SheetConfig = {
    tableCapabilities: { 'Bodega Norte': { enabled: ['vencimiento'], disabled: [] } }
  };
  assert(
    Boolean(getTableCapabilitySetting(cfgLookup, 'other', 'Bodega Norte')?.enabled?.includes('vencimiento')) &&
      Boolean(getTableCapabilitySetting(cfgLookup, 'bodega norte')?.enabled?.includes('vencimiento')),
    'getTableCapabilitySetting resuelve por activeView, activeSheetTitle y sin distinguir mayúsculas'
  );

  // 5. DashboardPageHeader respeta Excluir en `main` (tableCapabilities vacío NO muestra botón de Turno)
  const headerExcluded = await mount(
    <DashboardProvider value={makeContext({
      activeView: 'main',
      tableCapabilities: new Set(),
      pmMetrics: { retireNow: 5, drainage: 3, upcoming: 0, healthy: 0, total: 8, orphanCount: 0, canjeCount: 0, mermaCount: 0, drainageActionCount: 0 }
    })}>
      <RightDrawerProvider>
        <ModalsProvider>
          <DashboardPageHeader />
        </ModalsProvider>
      </RightDrawerProvider>
    </DashboardProvider>
  );
  assert(
    !headerExcluded.container.textContent?.includes('Turno'),
    'DashboardPageHeader oculta el botón Turno cuando vencimiento e incidencia están excluidos en main'
  );
  await headerExcluded.unmount();

  // 6. TableCapabilitiesPanel muestra selector, columna disparadora y alerta de coexistencia
  let savedCfg: SheetConfig = {
    main: 'Vencimientos_Inventario',
    events: 'FRC',
    tableCapabilities: {
      main: { enabled: ['incidencia'], disabled: [] }
    }
  };
  const panelView = await mount(
    <TableCapabilitiesPanel
      sheetConfig={savedCfg}
      setSheetConfig={(next) => { savedCfg = typeof next === 'function' ? next(savedCfg) : next; }}
      saveConfig={(next) => { savedCfg = next; }}
      tableKey="main"
      activeSheetTitle="Vencimientos_Inventario"
      headers={['SKU', 'Cantidad', 'Fecha Vto', 'FRC_EVEN']}
      metadata={{
        spreadsheetId: 'test-id',
        sheets: [
          { properties: { title: 'Vencimientos_Inventario', sheetId: 1 } },
          { properties: { title: 'Clientes', sheetId: 2 } }
        ]
      }}
    />
  );
  const panelText = panelView.container.textContent || '';
  assert(
    panelView.container.querySelector('select[aria-label="Seleccionar tabla a configurar"]') !== null &&
      panelText.includes('Fecha Vto') &&
      panelText.includes('Vencimientos e Incidencias están activos a la vez'),
    'TableCapabilitiesPanel muestra selector de tabla, columnas disparadoras y aviso de coexistencia',
    panelText.slice(0, 300)
  );
  await panelView.unmount();

  // 7. TableCapabilitiesPanel sigue reportando "Sin semántica de dominio" en hoja genérica (compat E2E)
  const genericPanel = await mount(
    <TableCapabilitiesPanel
      sheetConfig={{}}
      setSheetConfig={() => {}}
      saveConfig={() => {}}
      tableKey="Clientes"
      activeSheetTitle="Clientes"
      headers={['Razon Social', 'Telefono', 'Email']}
    />
  );
  assert(
    /Sin semántica de dominio/i.test(genericPanel.container.textContent || '') &&
      (genericPanel.container.textContent || '').includes('Clientes'),
    'TableCapabilitiesPanel reporta "Sin semántica de dominio" para hojas genéricas'
  );
  await genericPanel.unmount();

  // 8. InventoryTableRow NO muestra badge "Evento" en vista móvil cuando no tiene vencimiento ni incidencia
  const rowView = await mount(
    <ModalsProvider>
      <table>
        <tbody>
          <InventoryTableRow
            item={{ _rowIndex: 2, 'Razon Social': 'Acme', 'Telefono': '555-1234' }}
            virtualIndex={0}
            headers={['Razon Social', 'Telefono']}
            visibleColumnMeta={[]}
            showExpiryCol={false}
            showResolutionCol={false}
            isCatalog={false}
            isSelected={false}
            frcBodFilter={[]}
            getColWidth={() => 120}
            onSelectRow={() => {}}
            onClickItem={() => {}}
            onDeleteRow={() => {}}
            onPmRadarFilterClick={() => {}}
            onEventResolutionFilterClick={() => {}}
            onEventFilterClick={() => {}}
            onFrcBodFilterClick={() => {}}
            onOpenQuickTraspaso={() => {}}
          />
        </tbody>
      </table>
    </ModalsProvider>
  );
  assert(
    !(rowView.container.textContent || '').includes('Evento'),
    'InventoryTableRow móvil no muestra badge "Evento" cuando no hay vencimiento ni incidencia'
  );
  await rowView.unmount();
}

async function testViewSheetResolution() {
  console.log('\n[26] Resolución de hojas por vista, exclusión técnica y tablas agregadas');

  const sheets = ['_CONFIG_APP', '_AUDITORIA', 'Stock_Bodega', 'FRC', 'Catalogo_Maestro', 'Politicas_Canje', 'Clientes'];

  const prodRes = resolveViewSheetTitles({}, 'products', sheets);
  assert(
    prodRes.main === 'Stock_Bodega' &&
      prodRes.target === 'Catalogo_Maestro' &&
      prodRes.events === 'FRC' &&
      prodRes.policies === 'Politicas_Canje',
    'excluye hojas técnicas (_) al detectar main y resuelve products/policies automáticamente',
    prodRes
  );

  const customRes = resolveViewSheetTitles({ main: 'Vencimientos_Inventario' }, 'Clientes', ['Vencimientos_Inventario', 'Clientes']);
  assert(
    customRes.target === 'Clientes' && customRes.events === undefined,
    'preserva tablas agregadas personalizadas sin colisionar con main ni falsos eventos',
    customRes
  );
}

async function testAjustesViewUnifiedHub() {
  console.log('\n--- 26. AjustesView unifica ajustes esenciales, avanzados y accesos ---');

  const probe = { open: false, tab: '' };
  const StateProbe: React.FC = () => {
    const ms = useModalsState();
    probe.open = ms.isConfigOpen;
    probe.tab = ms.configInitialTab;
    return null;
  };

  const ctx = makeContext({
    sheetConfig: {
      main: 'VENCIMIENTOS',
      products: 'CATALOGO',
      policies: 'POLITICAS',
      events: 'EVENTOS',
    },
  });

  const view = await mount(
    <MemoryRouter initialEntries={['/ajustes']}>
      <ModalsProvider>
        <DashboardProvider value={ctx}>
          <StateProbe />
          <AjustesView />
        </DashboardProvider>
      </ModalsProvider>
    </MemoryRouter>
  );

  const text = view.text();
  assert(
    text.includes('Centro de Ajustes') &&
      text.includes('Operación y Vista') &&
      text.includes('Avanzado, Esquema y Sistema') &&
      text.includes('Núcleo: 4/4 hojas'),
    'renderiza el resumen de núcleo y los dos niveles de configuración',
    text.slice(0, 220)
  );

  const sheetsBtn = Array.from(view.container.querySelectorAll('button')).find((b) =>
    (b.textContent || '').includes('Pestañas de Google Sheets')
  );
  assert(Boolean(sheetsBtn), 'botón "Pestañas de Google Sheets" existe en AjustesView');

  await view.run(async () => {
    sheetsBtn?.click();
  });
  assert(
    probe.open === true && probe.tab === 'sheets',
    'al pulsar "Pestañas de Google Sheets" abre GlobalConfigModal en la pestaña "sheets"',
    probe
  );

  await view.unmount();
}

async function testTopNavIncidenciasScriptButton() {
  console.log('\n--- 27. DashboardTopNav muestra el botón de Apps Script solo en Incidencias ---');

  const eventsCtx = makeContext({
    activeView: 'events',
    activeSheet: { title: 'FRC_EVENTOS', sheetId: 2 },
    headers: HEADERS,
    filteredItems: [],
    searchableHeaders: HEADERS,
    handleOpenModal: () => {},
  });

  const eventsView = await mount(
    <UiSettingsProvider value={{ themeMode: 'light', setThemeMode: () => {}, onEditBackendUrl: () => {} }}>
      <RightDrawerProvider>
        <ModalsProvider>
          <DashboardProvider value={eventsCtx}>
            <DashboardTopNav />
          </DashboardProvider>
        </ModalsProvider>
      </RightDrawerProvider>
    </UiSettingsProvider>
  );

  const scriptLink = eventsView.container.querySelector(`a[href="${INCIDENCIAS_APPS_SCRIPT_URL}"]`) as HTMLAnchorElement | null;
  assert(
    Boolean(scriptLink) &&
      scriptLink?.getAttribute('target') === '_blank' &&
      (scriptLink?.textContent || '').includes('Ejecutar Script') &&
      eventsView.text().includes('Nueva Incidencia'),
    'en el módulo de incidencias muestra el botón Ejecutar Script junto a Nueva Incidencia',
    { href: scriptLink?.href, text: scriptLink?.textContent }
  );
  await eventsView.unmount();

  const mainCtx = makeContext({
    activeView: 'main',
    activeSheet: { title: 'VENCIMIENTOS', sheetId: 1 },
    headers: HEADERS,
    filteredItems: [],
    searchableHeaders: HEADERS,
    handleOpenModal: () => {},
  });

  const mainView = await mount(
    <UiSettingsProvider value={{ themeMode: 'light', setThemeMode: () => {}, onEditBackendUrl: () => {} }}>
      <RightDrawerProvider>
        <ModalsProvider>
          <DashboardProvider value={mainCtx}>
            <DashboardTopNav />
          </DashboardProvider>
        </ModalsProvider>
      </RightDrawerProvider>
    </UiSettingsProvider>
  );

  const mainScriptLink = mainView.container.querySelector(`a[href="${INCIDENCIAS_APPS_SCRIPT_URL}"]`);
  assert(
    mainScriptLink === null,
    'fuera del módulo de incidencias no muestra el botón del script de incidencias'
  );
  await mainView.unmount();
}

async function testGuiaInternaGmailSearchLink() {
  console.log('\n--- 28. GUIA_INTERNA en Incidencias FRC abre búsqueda en Gmail con guía + SKU ---');

  assert(
    isGuiaInternaHeader('GUIA_INTERNA') &&
      isGuiaInternaHeader('Guía Interna') &&
      !isGuiaInternaHeader('GUIA_DESPACHO'),
    'detecta correctamente el encabezado GUIA_INTERNA'
  );
  assert(
    buildGuiaInternaSearchQuery('G-98765', '2000210218569') === 'G-98765 2000210218569' &&
      buildGuiaInternaGmailSearchUrl('G-98765', '2000210218569') ===
        'https://mail.google.com/mail/u/0/#search/G-98765%202000210218569' &&
      buildGuiaInternaGmailSearchUrl('-', '2000210218569') === null,
    'construye URL de Gmail con "<GUIA_INTERNA> <SKU>" e ignora vacíos/guiones'
  );

  const frcHeaders = ['SKU', 'DESCRIPCION', 'FRC_EVEN', 'GUIA_INTERNA'];
  const visibleColumnMeta = [
    { header: 'SKU', isSku: true, isEventCol: false, isTraspasoCol: false, isBodCol: false, isDateCol: false },
    { header: 'DESCRIPCION', isSku: false, isEventCol: false, isTraspasoCol: false, isBodCol: false, isDateCol: false },
    { header: 'FRC_EVEN', isSku: false, isEventCol: true, isTraspasoCol: false, isBodCol: false, isDateCol: false },
    { header: 'GUIA_INTERNA', isSku: false, isEventCol: false, isTraspasoCol: false, isBodCol: false, isDateCol: false },
  ];

  let rowClickCount = 0;
  const frcView = await mount(
    <ModalsProvider>
      <table>
        <tbody>
          <InventoryTableRow
            item={{
              _rowIndex: 2,
              SKU: '2000210218569',
              DESCRIPCION: 'Producto Demo',
              FRC_EVEN: 'TRANSPORTE',
              GUIA_INTERNA: 'G-98765',
            }}
            virtualIndex={0}
            headers={frcHeaders}
            visibleColumnMeta={visibleColumnMeta}
            showExpiryCol={false}
            showResolutionCol={true}
            isIncidenciaModule={true}
            isCatalog={false}
            isSelected={false}
            frcBodFilter={[]}
            getColWidth={() => 140}
            onSelectRow={() => {}}
            onClickItem={() => { rowClickCount++; }}
            onDeleteRow={() => {}}
            onPmRadarFilterClick={() => {}}
            onEventResolutionFilterClick={() => {}}
            onEventFilterClick={() => {}}
            onFrcBodFilterClick={() => {}}
            onOpenQuickTraspaso={() => {}}
          />
        </tbody>
      </table>
    </ModalsProvider>
  );

  const gmailLink = frcView.container.querySelector(
    'a[href="https://mail.google.com/mail/u/0/#search/G-98765%202000210218569"]'
  ) as HTMLAnchorElement | null;
  assert(
    Boolean(gmailLink) &&
      gmailLink?.getAttribute('target') === '_blank' &&
      gmailLink?.getAttribute('rel') === 'noopener noreferrer' &&
      (gmailLink?.textContent || '').includes('G-98765'),
    'en Incidencias FRC la celda GUIA_INTERNA renderiza el enlace a Gmail con guía + SKU',
    gmailLink?.href
  );

  await viewClickLink(frcView, gmailLink);
  assert(
    rowClickCount === 0,
    'pulsar el enlace de GUIA_INTERNA detiene la propagación y no abre el detalle de fila',
    rowClickCount
  );
  await frcView.unmount();

  // Celda con guión / vacía no debe generar enlace
  const emptyView = await mount(
    <ModalsProvider>
      <table>
        <tbody>
          <InventoryTableRow
            item={{ _rowIndex: 3, SKU: '2000210218569', DESCRIPCION: 'Producto Demo', FRC_EVEN: 'TRANSPORTE', GUIA_INTERNA: '-' }}
            virtualIndex={1}
            headers={frcHeaders}
            visibleColumnMeta={visibleColumnMeta}
            showExpiryCol={false}
            showResolutionCol={true}
            isIncidenciaModule={true}
            isCatalog={false}
            isSelected={false}
            frcBodFilter={[]}
            getColWidth={() => 140}
            onSelectRow={() => {}}
            onClickItem={() => {}}
            onDeleteRow={() => {}}
            onPmRadarFilterClick={() => {}}
            onEventResolutionFilterClick={() => {}}
            onEventFilterClick={() => {}}
            onFrcBodFilterClick={() => {}}
            onOpenQuickTraspaso={() => {}}
          />
        </tbody>
      </table>
    </ModalsProvider>
  );
  assert(
    emptyView.container.querySelector('a[href^="https://mail.google.com"]') === null,
    'cuando GUIA_INTERNA solo contiene "-" o está vacía no renderiza enlace'
  );
  await emptyView.unmount();

  // Fuera del módulo de incidencias no debe activar el enlace
  const nonFrcView = await mount(
    <ModalsProvider>
      <table>
        <tbody>
          <InventoryTableRow
            item={{ _rowIndex: 4, SKU: '2000210218569', DESCRIPCION: 'Producto Demo', FRC_EVEN: '', GUIA_INTERNA: 'G-98765' }}
            virtualIndex={0}
            headers={frcHeaders}
            visibleColumnMeta={visibleColumnMeta}
            showExpiryCol={true}
            showResolutionCol={false}
            isIncidenciaModule={false}
            isCatalog={false}
            isSelected={false}
            frcBodFilter={[]}
            getColWidth={() => 140}
            onSelectRow={() => {}}
            onClickItem={() => {}}
            onDeleteRow={() => {}}
            onPmRadarFilterClick={() => {}}
            onEventResolutionFilterClick={() => {}}
            onEventFilterClick={() => {}}
            onFrcBodFilterClick={() => {}}
            onOpenQuickTraspaso={() => {}}
          />
        </tbody>
      </table>
    </ModalsProvider>
  );
  assert(
    nonFrcView.container.querySelector('a[href^="https://mail.google.com"]') === null,
    'fuera de Incidencias FRC la columna GUIA_INTERNA se mantiene como texto plano'
  );
  await nonFrcView.unmount();

  // Detalle de registro también enlaza GUIA_INTERNA a Gmail cuando es incidencia
  const detailView = await mount(
    <ItemDetailFieldsGrid
      product={{ _rowIndex: 2, SKU: '2000210218569', DESCRIPCION: 'Producto Demo', FRC_EVEN: 'TRANSPORTE', GUIA_INTERNA: 'G-98765' }}
      productKeys={frcHeaders}
      orderedKeys={frcHeaders}
      hiddenFields={{}}
      showAllFields={true}
      isConfiguringFields={false}
      setShowAllFields={() => {}}
      setIsConfiguringFields={() => {}}
      toggleFieldVisibility={() => {}}
      handleShowAllFields={() => {}}
      isIncidencia={true}
    />
  );
  assert(
    Boolean(
      detailView.container.querySelector(
        'a[href="https://mail.google.com/mail/u/0/#search/G-98765%202000210218569"]'
      )
    ),
    'en el panel de detalle de una incidencia GUIA_INTERNA también abre Gmail con guía + SKU'
  );
  await detailView.unmount();
}

async function testFrcCantAllowsNegativeNumbers() {
  console.log('\n--- 29. FRC_CANT en editor FRC Incidencias acepta números negativos ---');

  assert(
    findColumnBySemantic(['FRC_SKU', 'FRC_CANT', 'FRC_EVEN'], 'cantidad') === 'FRC_CANT',
    'findColumnBySemantic reconoce FRC_CANT como columna semántica cantidad'
  );
  assert(
    isFrcEssentialField('FRC_CANT') === true,
    'isFrcEssentialField incluye FRC_CANT en el preset esencial FRC'
  );

  // Prueba de integración con useItemFormManager + ItemFormModal en módulo FRC
  const frcHeaders = ['ID_FRC', 'FRC_SKU', 'FRC_DESC', 'FRC_CANT', 'FRC_EVEN', 'OBSERVACION'];
  const sheetConfig: SheetConfig = {
    schema: {
      FRC: {
        ID_FRC: { visible: true, searchable: true, type: 'text', behavior: 'auto_id', isKey: true },
        FRC_CANT: { visible: true, searchable: false, type: 'number', behavior: 'none' }
      }
    }
  };

  let latestFormData: Record<string, string> = {};
  let latestValidationErrors: Record<string, string> = {};
  const validateRef: { current: (() => Record<string, string>) | null } = { current: null };

  function FrcFormProbe() {
    const manager = useItemFormManager({
      headers: frcHeaders,
      activeSheet: { sheetId: 2, title: 'FRC' },
      canLogEvents: true,
      sheetConfig,
      products: [],
      policies: [],
      eventFilter: ['DIFERENCIA'],
    });

    React.useEffect(() => {
      manager.handleOpenModal(
        { _rowIndex: 2, ID_FRC: 'FRC-101', FRC_SKU: '2000210', FRC_DESC: 'Producto A', FRC_CANT: '4', FRC_EVEN: 'DIF. PED', OBSERVACION: '' },
        undefined,
        'DIFERENCIA'
      );
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    latestFormData = manager.formData;
    latestValidationErrors = manager.formErrors;
    validateRef.current = manager.validateForm;

    return (
      <ItemFormModal
        isOpen={manager.isModalOpen}
        onClose={manager.handleCloseModal}
        editingItem={manager.editingItem}
        activeSheet={{ sheetId: 2, title: 'FRC' }}
        canExpire={false}
        canLogEvents={true}
        headers={frcHeaders}
        formData={manager.formData}
        formErrors={manager.formErrors}
        selectedEventCategory={manager.selectedEventCategory}
        onSelectEventCategory={manager.handleSelectEventCategory}
        onChange={manager.handleFormChange}
        onSave={async () => {
          const errs = manager.validateForm();
          manager.setFormErrors(errs);
        }}
        isSaving={false}
        sheetConfig={sheetConfig}
        products={[]}
        onBatchUpdateFormData={manager.handleBatchFormUpdate}
      />
    );
  }

  const view = await mount(<FrcFormProbe />);
  const frcCantInput = view.container.querySelector('input[name="FRC_CANT"]') as HTMLInputElement | null;
  assert(Boolean(frcCantInput), 'renderiza el input FRC_CANT en el editor de registro FRC');
  assert(frcCantInput?.getAttribute('min') === null, 'FRC_CANT no tiene atributo min="0" que bloquee negativos', frcCantInput?.getAttribute('min'));

  const setNativeValue = (el: HTMLInputElement, val: string) => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
    setter?.call(el, val);
    el.dispatchEvent(new window.Event('input', { bubbles: true }));
  };

  // Escribir "-" en curso y luego "-5"
  await view.run(() => {
    if (frcCantInput) setNativeValue(frcCantInput, '-');
  });
  assert(latestFormData.FRC_CANT === '-', 'permite escribir el signo negativo "-" inicial sin borrarlo', latestFormData.FRC_CANT);

  await view.run(() => {
    if (frcCantInput) setNativeValue(frcCantInput, '-5');
  });
  assert(latestFormData.FRC_CANT === '-5', 'FRC_CANT conserva el valor negativo "-5"', latestFormData.FRC_CANT);

  const negErrors = validateRef.current ? validateRef.current() : { __missing: 'no validate' };
  assert(
    Object.keys(negErrors).length === 0,
    'validateForm acepta "-5" en FRC_CANT sin errores de validación',
    negErrors
  );

  // Botón de acceso rápido "-5" y botón "+/-"
  const minus5Btn = Array.from(view.container.querySelectorAll('button')).find(b => b.textContent?.trim() === '-5');
  assert(Boolean(minus5Btn), 'muestra botón de ajuste rápido "-5" en FRC_CANT');
  await view.run(() => { minus5Btn?.click(); });
  assert(latestFormData.FRC_CANT === '-10', 'pulsar "-5" sobre "-5" ajusta FRC_CANT a "-10"', latestFormData.FRC_CANT);

  const toggleSignBtn = Array.from(view.container.querySelectorAll('button')).find(b => b.textContent?.trim() === '+/-');
  assert(Boolean(toggleSignBtn), 'muestra botón "+/-" para invertir signo');
  await view.run(() => { toggleSignBtn?.click(); });
  assert(latestFormData.FRC_CANT === '10', 'pulsar "+/-" sobre "-10" cambia a "10"', latestFormData.FRC_CANT);

  await view.run(() => { toggleSignBtn?.click(); });
  assert(latestFormData.FRC_CANT === '-10', 'pulsar "+/-" sobre "10" vuelve a "-10"', latestFormData.FRC_CANT);

  await view.run(() => {
    if (frcCantInput) setNativeValue(frcCantInput, '-2,5');
  });
  const decErrors = validateRef.current ? validateRef.current() : { __missing: 'no validate' };
  assert(Object.keys(decErrors).length === 0, 'validateForm acepta decimal negativo "-2,5" en FRC_CANT', decErrors);

  // Verificar que un texto inválido falla validación aunque el campo permita negativos
  await view.run(() => {
    if (frcCantInput) setNativeValue(frcCantInput, '10');
  });
  const form = view.container.querySelector('form') as HTMLFormElement | null;
  await view.run(() => {
    form?.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  });
  assert(Object.keys(latestValidationErrors).length === 0, 'permite enviar el formulario sin errores con valores válidos');

  await view.unmount();

  // Verificar que en Vencimiento (sin canLogEvents) CANTIDAD mantiene min=0
  const vencView = await mount(
    <ItemFormModal
      isOpen={true}
      onClose={() => {}}
      editingItem={null}
      activeSheet={{ sheetId: 1, title: 'VENCIMIENTOS' }}
      canExpire={true}
      canLogEvents={false}
      headers={['SKU', 'DESCRIPCION', 'CANTIDAD']}
      formData={{ SKU: '100', DESCRIPCION: 'Test', CANTIDAD: '5' }}
      formErrors={{}}
      selectedEventCategory="VENCIMIENTO"
      onSelectEventCategory={() => {}}
      onChange={() => {}}
      onSave={async () => {}}
      isSaving={false}
      sheetConfig={{}}
      products={[]}
    />
  );
  const vencCantInput = vencView.container.querySelector('input[name="CANTIDAD"]') as HTMLInputElement | null;
  assert(
    vencCantInput?.getAttribute('min') === '0',
    'fuera de Incidencias FRC, CANTIDAD en Vencimientos conserva min="0"',
    vencCantInput?.getAttribute('min')
  );
  await vencView.unmount();
}

async function testMobileVencimientosQuickCapture() {
  console.log('\n--- 25. Vista móvil de captura rápida de Vencimientos (cámara continua, PDA y lista de sesión) ---');

  const headers = ['SKU_VC', 'DESCRIPCION', 'MM', 'YYYY', 'FECHA_VC', 'CU_VC', 'CANTIDAD', 'POLITICA'];
  const products = [
    { SKU: '7801234567890', DESCRIPCION: 'Paracetamol 500mg Comprimidos', PROVEEDOR: 'Lab Chile', POLITICA: 'Canje 30d' },
  ];

  let nextRowIdx = 10;
  let savedRecords: InventoryItem[] = [];
  const deletedRowIndexes: number[] = [];

  const originalMatchMedia = window.matchMedia;
  window.matchMedia = ((query: string) => ({
    matches: query.includes('1023px'),
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;

  try {
    let view: Awaited<ReturnType<typeof mount>> | null = null;

    const MobileHarness: React.FC = () => {
      const manager = useItemFormManager({
        headers,
        activeSheet: { sheetId: 1, title: 'VENCIMIENTOS' },
        canLogEvents: false,
        sheetConfig: {},
        products,
        policies: [],
        eventFilter: [],
      });

      React.useEffect(() => {
        manager.handleOpenModal();
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, []);

      const handleSaveStub = async (
        e: React.FormEvent,
        opts?: { keepOpen?: boolean; formDataOverride?: Record<string, string> }
      ) => {
        e.preventDefault();
        const effectiveData = opts?.formDataOverride
          ? { ...manager.formData, ...opts.formDataOverride }
          : manager.formData;
        if (manager.editingItem) {
          const updated: InventoryItem = {
            ...manager.editingItem,
            ...effectiveData,
            _entityKey: `${effectiveData.SKU_VC}${effectiveData.YYYY}${effectiveData.MM}`,
          };
          savedRecords = savedRecords.map(r => (r._rowIndex === updated._rowIndex ? updated : r));
          return updated;
        }
        const created: InventoryItem = {
          ...effectiveData,
          _rowIndex: nextRowIdx++,
          _entityKey: `${effectiveData.SKU_VC}${effectiveData.YYYY}${effectiveData.MM}`,
        };
        savedRecords = [...savedRecords, created];
        return created;
      };

      const handleDeleteStub = async (item: InventoryItem) => {
        deletedRowIndexes.push(Number(item._rowIndex));
        savedRecords = savedRecords.filter(r => r._rowIndex !== item._rowIndex);
        return true;
      };

      return (
        <ItemFormModal
          isOpen={manager.isModalOpen}
          onClose={manager.handleCloseModal}
          editingItem={manager.editingItem}
          onSetEditingItem={manager.setEditingItem}
          existingItems={savedRecords}
          activeSheet={{ sheetId: 1, title: 'VENCIMIENTOS' }}
          canExpire={true}
          canLogEvents={false}
          headers={headers}
          formData={manager.formData}
          formErrors={manager.formErrors}
          selectedEventCategory={manager.selectedEventCategory}
          onSelectEventCategory={manager.handleSelectEventCategory}
          onChange={manager.handleFormChange}
          onSave={handleSaveStub}
          onDeleteItem={handleDeleteStub}
          isSaving={false}
          sheetConfig={{}}
          products={products}
          onBatchUpdateFormData={manager.handleBatchFormUpdate}
        />
      );
    };

    view = await mount(<MobileHarness />);

    const rootQuick = view.container.querySelector('[data-testid="mobile-vencimiento-quick-capture"]');
    assert(Boolean(rootQuick), 'abre automáticamente la vista de captura rápida en pantalla móvil de Vencimientos');

    // No debe forzar focus en el SKU al abrir (evita levantar el teclado virtual)
    const skuInput = view.container.querySelector('#mobile-quick-sku') as HTMLInputElement;
    assert(
      document.activeElement !== skuInput,
      'no fuerza foco en el input SKU al abrir para evitar el teclado móvil'
    );

    // Selector compacto de vencimiento visible; bottom sheet cerrado inicialmente
    const expiryTrigger = view.container.querySelector('[data-testid="mobile-expiry-trigger"]') as HTMLButtonElement | null;
    assert(Boolean(expiryTrigger), 'muestra el botón compacto de vencimiento en vez de grillas fijas');
    assert(
      view.container.querySelector('[data-testid="mobile-expiry-bottom-sheet"]') === null,
      'el bottom sheet de mes/año inicia cerrado hasta escanear o tocar fecha'
    );

    const visibleInputs = view.container.querySelectorAll('input');
    assert(
      visibleInputs.length === 1 && (visibleInputs[0] as HTMLInputElement).id === 'mobile-quick-sku',
      'muestra únicamente el input de captura SKU en el formulario principal',
      visibleInputs.length
    );

    // PDA listo y activo + toggle teclado oculto para escáner láser
    const pdaBtn = Array.from(view.container.querySelectorAll('button')).find(b => b.textContent?.trim() === 'PDA');
    assert(pdaBtn?.getAttribute('aria-pressed') === 'true', 'opción PDA activa y lista por defecto');

    const toggleKbBtn = Array.from(view.container.querySelectorAll('button')).find(b =>
      b.textContent?.includes('Con teclado') || b.textContent?.includes('Sin teclado')
    );
    assert(Boolean(toggleKbBtn), 'ofrece control para ocultar teclado virtual en PDA');
    await view.run(() => (toggleKbBtn as HTMLButtonElement).click());

    assert(
      skuInput.getAttribute('inputmode') === 'none',
      'activa inputMode="none" al ocultar teclado en modo PDA láser',
      skuInput.getAttribute('inputmode')
    );

    // Botón de cámara dentro del input SKU + visor continuo abierto
    const cameraBtn = view.container.querySelector('button[aria-label="Escanear con cámara"]') as HTMLButtonElement | null;
    assert(Boolean(cameraBtn), 'muestra botón de cámara integrado en el input de SKU');
    await view.run(() => cameraBtn?.click());

    const viewfinder = view.container.querySelector('[data-testid="mobile-camera-viewfinder"]');
    const scannerEl = view.container.querySelector('#mobile-vencimiento-quick-scanner');
    const keepOpenBtn = Array.from(view.container.querySelectorAll('button')).find(b => b.textContent?.includes('Mantener abierta'));
    const closeCameraBtn = view.container.querySelector('button[aria-label="Cerrar cámara"]');
    assert(
      Boolean(viewfinder) && keepOpenBtn?.getAttribute('aria-pressed') === 'true',
      'abre el visor de cámara con "Mantener abierta" activo para lecturas continuas'
    );
    assert(
      Boolean(closeCameraBtn && scannerEl?.parentElement && !scannerEl.parentElement.contains(keepOpenBtn ?? null)),
      'ubica "Mantener abierta" fuera del visor para no tapar la cámara'
    );

    // Simular captura por gatillo hardware PDA (global keydown wedge + Enter) cuando el foco NO está en el input
    const buttonTarget = expiryTrigger as HTMLButtonElement;
    await view.run(() => buttonTarget.focus());
    await view.run(() => {
      for (const ch of '7801234567890') {
        buttonTarget.dispatchEvent(new window.KeyboardEvent('keydown', { key: ch, bubbles: true }));
      }
      buttonTarget.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    assert(
      skuInput.value === '7801234567890',
      'modo PDA captura lectura hardware aunque el foco esté en otro botón',
      skuInput.value
    );

    const catalogDescriptorBox = view.container.querySelector('[data-testid="mobile-catalog-descriptor"]');
    assert(
      Boolean(catalogDescriptorBox && catalogDescriptorBox.textContent?.includes('Paracetamol 500mg Comprimidos')),
      'muestra el descriptor del producto del catálogo al detectar un código existente',
      catalogDescriptorBox?.textContent
    );

    // Bottom sheet se abre automáticamente en Paso 1 (Mes: 01..12)
    const sheetAfterScan = view.container.querySelector('[data-testid="mobile-expiry-bottom-sheet"]');
    assert(Boolean(sheetAfterScan), 'desliza el bottom sheet automáticamente al capturar el código');

    const monthButtons = Array.from(view.container.querySelectorAll('[aria-label="Mes de vencimiento"] button'));
    assert(
      monthButtons.length === 12 &&
      Boolean(monthButtons[0]?.textContent?.includes('01')) &&
      Boolean(monthButtons[11]?.textContent?.includes('12')),
      'Paso 1 muestra los 12 botones numerados del 01 al 12 para el mes',
      monthButtons.map(b => b.textContent?.trim())
    );

    // Tocar mes 05 -> transiciona al Paso 2 (Año: 2027 y 2028) dentro del mismo sheet
    const m05Btn = monthButtons[4] as HTMLButtonElement;
    await view.run(() => m05Btn.click());

    const yearButtons = Array.from(view.container.querySelectorAll('[aria-label="Año de vencimiento"] button'));
    assert(
      yearButtons.length === 2 &&
      Boolean(yearButtons[0]?.textContent?.includes('2027')) &&
      Boolean(yearButtons[1]?.textContent?.includes('2028')),
      'Paso 2 muestra los 2 botones rápidos de año 2027 y 2028 dentro del mismo sheet',
      yearButtons.map(b => b.textContent?.trim())
    );

    assert(
      view.container.querySelector('[data-testid="mobile-quick-cuvc"]') === null,
      'no muestra ningún campo visual para CU_VC en la captura rápida'
    );

    // Tocar año 2027 -> primero confirma visualmente (aria-pressed + "Guardando"), luego auto-guarda y cierra
    const y2027Btn = yearButtons[0] as HTMLButtonElement;
    await view.run(() => y2027Btn.click());
    assert(
      y2027Btn.getAttribute('aria-pressed') === 'true' &&
      Boolean(view.container.querySelector('[role="status"]')?.textContent?.includes('Guardando 05/2027')),
      'muestra selección visual inmediata y mensaje Guardando al tocar el año'
    );
    await view.run(async () => {
      await new Promise(resolve => window.setTimeout(resolve, 180));
    });

    assert(
      savedRecords.length === 1 && savedRecords[0].CU_VC === '7801234567890202705',
      'tocar el año guarda automáticamente el producto con CU_VC y fecha derivados',
      savedRecords[0]
    );
    assert(
      view.container.querySelector('[data-testid="mobile-expiry-bottom-sheet"]') === null,
      'cierra el bottom sheet automáticamente tras elegir el año'
    );
    assert(
      view.container.querySelector('[data-testid="mobile-camera-viewfinder"]') !== null,
      'mantiene el visor de cámara abierto tras guardar cuando "Mantener abierta" está activo'
    );
    assert(
      skuInput.value === '',
      'limpia el SKU tras guardar dejándolo listo para el siguiente producto',
      skuInput.value
    );

    // Guardar segundo producto manualmente: escribir SKU -> abrir selector compacto -> mes 11 -> año 2028 (auto-guarda)
    await view.run(() => {
      const nativeSet = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
      nativeSet?.call(skuInput, '2000999111');
      skuInput.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    assert(
      view.container.querySelector('[data-testid="mobile-catalog-descriptor"]') === null,
      'no muestra bloque de descriptor de catálogo cuando el código no existe en la base'
    );
    await view.run(() => expiryTrigger?.click());
    const m11Btn = Array.from(view.container.querySelectorAll('[aria-label="Mes de vencimiento"] button'))[10] as HTMLButtonElement;
    await view.run(() => m11Btn.click());
    const y2028Btn = Array.from(view.container.querySelectorAll('[aria-label="Año de vencimiento"] button'))[1] as HTMLButtonElement;
    await view.run(() => y2028Btn.click());
    await view.run(async () => {
      await new Promise(resolve => window.setTimeout(resolve, 180));
    });

    const sessionListItems = view.container.querySelectorAll('[data-testid="mobile-session-capture-list"] li');
    assert(
      sessionListItems.length === 2,
      'lista de sesión muestra ambos productos capturados en la sesión',
      sessionListItems.length
    );

    // Editar el primer producto capturado (7801234567890) desde la lista de sesión: cambiar mes 05 -> 09 vía bottom sheet
    const editFirstBtn = view.container.querySelector('button[aria-label="Editar 7801234567890"]') as HTMLButtonElement | null;
    assert(Boolean(editFirstBtn), 'incluye botón Editar en cada fila de la lista de sesión');
    await view.run(() => editFirstBtn?.click());

    assert(skuInput.value === '7801234567890', 'cargar registro desde lista rellena el SKU en el editor');
    await view.run(() => expiryTrigger?.click());
    const m09Btn = Array.from(view.container.querySelectorAll('[aria-label="Mes de vencimiento"] button'))[8] as HTMLButtonElement;
    await view.run(() => m09Btn.click());
    const y2027EditBtn = Array.from(view.container.querySelectorAll('[aria-label="Año de vencimiento"] button'))[0] as HTMLButtonElement;
    await view.run(() => y2027EditBtn.click());
    await view.run(async () => {
      await new Promise(resolve => window.setTimeout(resolve, 180));
    });

    const updatedRec = savedRecords.find(r => r.SKU_VC === '7801234567890');
    assert(
      updatedRec?.MM === '09' && updatedRec?.CU_VC === '7801234567890202709',
      'actualizar registro desde la lista de sesión modifica mes y CU_VC del registro real',
      updatedRec
    );

    // Eliminar el segundo producto (2000999111) desde la lista de sesión
    const deleteSecondBtn = view.container.querySelector('button[aria-label="Eliminar 2000999111"]') as HTMLButtonElement | null;
    assert(Boolean(deleteSecondBtn), 'incluye botón Eliminar en cada fila de la lista de sesión');
    await view.run(() => deleteSecondBtn?.click());

    const remainingListItems = view.container.querySelectorAll('[data-testid="mobile-session-capture-list"] li');
    assert(
      deletedRowIndexes.length === 1 && remainingListItems.length === 1,
      'eliminar desde lista de sesión borra el registro real y lo remueve de la lista',
      { deletedRowIndexes, remainingCount: remainingListItems.length }
    );

    await view.unmount();
  } finally {
    window.matchMedia = originalMatchMedia;
  }
}

async function testMobileQuickCaptureCuVcIndex() {
  console.log('\n--- 26. Índice O(1) de duplicados CU_VC para captura rápida móvil ---');

  const headersWithLot = ['SKU_VC', 'MM', 'YYYY', 'LOTE', 'CANTIDAD'];
  const itemsWithLot: InventoryItem[] = [
    { SKU_VC: '780111222', MM: '05', YYYY: '2027', LOTE: 'L-10', CANTIDAD: 2, _rowIndex: 2 },
    { SKU_VC: '780999000', MM: '11', YYYY: '2028', LOTE: '', CANTIDAD: 1, _rowIndex: 3 },
  ];

  const idx1 = buildExistingCuVcIndex(itemsWithLot, headersWithLot);
  assert(hasCuVcInIndex(idx1, '780111222202705', 'l-10'), 'detecta coincidencia exacta de CU_VC y lote ignorando mayúsculas');
  assert(!hasCuVcInIndex(idx1, '780111222202705', 'L-99'), 'no marca falso duplicado cuando el lote es distinto');
  assert(hasCuVcInIndex(idx1, '780111222202705'), 'detecta coincidencia por prefijo CU_VC cuando no se especificó lote');
  assert(hasCuVcInIndex(idx1, '780999000202811', 'NUEVO'), 'coincide cuando el registro existente no tiene lote');

  const headersDateFallback = ['SKU', 'FECHA_VC', 'CANTIDAD'];
  const itemsDateFallback: InventoryItem[] = [
    { SKU: '20001234', FECHA_VC: '31/08/2027', CANTIDAD: 4, _rowIndex: 2 },
  ];
  const idx2 = buildExistingCuVcIndex(itemsDateFallback, headersDateFallback);
  assert(hasCuVcInIndex(idx2, '20001234202708'), 'deriva MM y YYYY desde FECHA_VC al construir el índice O(1)');
  assert(!hasCuVcInIndex(idx2, '20001234202709'), 'distingue correctamente otro mes sobre el mismo SKU');

  const catalogWithDescriptorCol = [
    {
      SKU: '998877',
      PRODUCTO: 'INT-01',
      DESCRIPTOR: 'Ibuprofeno 400mg Cápsulas Blandas',
      EAN13: '7805554443332',
      PROVEEDOR: 'Mintlab',
    },
  ];
  const catalogIndex = getMasterCatalogIndex(catalogWithDescriptorCol);
  assert(
    catalogIndex.getBySku('998877')?.name === 'Ibuprofeno 400mg Cápsulas Blandas',
    'resuelve la columna DESCRIPTOR por encima de PRODUCTO genérico',
    catalogIndex.getBySku('998877')
  );
  assert(
    catalogIndex.getBySku('07805554443332')?.name === 'Ibuprofeno 400mg Cápsulas Blandas',
    'resuelve descriptor vía EAN con cero inicial adicional (GTIN-14 -> EAN-13)',
    catalogIndex.getBySku('07805554443332')
  );
}

async function testMobileAllBlocksImprovements() {
  console.log('\n--- 27. Mejoras móviles (Bloques 1-3: montaje exclusivo, aliases, paginación y escáner) ---');
  const { setupDom } = await import('./harness');
  setupDom();
  const originalMatchMedia = window.matchMedia;

  const setMobileViewport = (matches: boolean) => {
    window.matchMedia = ((query: string) => ({
      matches: query.includes('max-width') ? matches : false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as typeof window.matchMedia;
  };

  try {
    // 1. InventoryMobileList respeta customAliases y contextos divididos
    setMobileViewport(true);
    const aliasHeaders = ['COD_PROPIO', 'GLOSA_INTERNA', 'STOCK_ACTUAL'];
    const aliasItems: InventoryItem[] = [
      { COD_PROPIO: 'A-100', GLOSA_INTERNA: 'Paracetamol 500mg Custom', STOCK_ACTUAL: '7', _rowIndex: 2 },
    ];
    const listCtx = makeContext({
      headers: aliasHeaders,
      allTableHeaders: aliasHeaders,
      filteredItems: aliasItems,
      items: aliasItems,
      products: [],
      sheetConfig: {
        customAliases: {
          sku: ['COD_PROPIO'],
          descripcion: ['GLOSA_INTERNA'],
          cantidad: ['STOCK_ACTUAL'],
        },
      } as SheetConfig,
    });
    const listView = await mount(
      <DashboardProvider value={listCtx}>
        <InventoryMobileList />
      </DashboardProvider>
    );
    assert(listView.text().includes('A-100'), 'InventoryMobileList resuelve SKU mediante customAliases');
    assert(listView.text().includes('Paracetamol 500mg Custom'), 'InventoryMobileList resuelve descripción mediante customAliases');
    assert(listView.text().includes('Cant: 7'), 'InventoryMobileList resuelve cantidad mediante customAliases');
    await listView.unmount();

    // 2. DashboardTableContainer monta solo la lista móvil en < 768px (sin InventoryTable)
    const tableView = await mount(
      <DashboardProvider value={listCtx}>
        <DashboardTableContainer />
      </DashboardProvider>
    );
    assert(tableView.container.querySelector('table') === null, 'DashboardTableContainer no monta <table> en móvil (< 768px)');
    assert(tableView.text().includes('A-100'), 'DashboardTableContainer monta InventoryMobileList en móvil (< 768px)');
    await tableView.unmount();

    // 3. TablePagination usa botones de 44×44px (h-11 w-11)
    const pagCtx = makeContext({
      filteredItems: Array.from({ length: 120 }, (_, i) => ({ SKU: String(i), _rowIndex: i + 2 })),
      currentPage: 1,
      pageSize: 50,
      setCurrentPage: () => {},
    });
    const pagView = await mount(
      <DashboardProvider value={pagCtx}>
        <TablePagination />
      </DashboardProvider>
    );
    const prevBtn = pagView.container.querySelector('button[aria-label="Página anterior"]');
    const nextBtn = pagView.container.querySelector('button[aria-label="Página siguiente"]');
    assert(Boolean(prevBtn?.className.includes('h-11') && prevBtn.className.includes('w-11')), 'Botón página anterior tiene área táctil 44×44px');
    assert(Boolean(nextBtn?.className.includes('h-11') && nextBtn.className.includes('w-11')), 'Botón página siguiente tiene área táctil 44×44px');
    await pagView.unmount();

    // 4. BarcodeScannerModal usa tokens --app-*, diseño sheet móvil y sin animate-bounce/pulse ocioso
    const scanView = await mount(
      <BarcodeScannerModal
        isOpen={true}
        onClose={() => {}}
        onScanSuccess={() => {}}
      />
    );
    const modalHtml = scanView.container.innerHTML;
    assert(modalHtml.includes('bg-[var(--app-surface)]'), 'BarcodeScannerModal usa tokens --app-surface para soporte dual de tema');
    assert(modalHtml.includes('rounded-t-3xl sm:rounded-3xl'), 'BarcodeScannerModal usa formato sheet en móvil');
    assert(!modalHtml.includes('animate-bounce') && !modalHtml.includes('animate-pulse'), 'BarcodeScannerModal evita animaciones continuas animate-bounce/pulse');
    await scanView.unmount();
  } finally {
    window.matchMedia = originalMatchMedia;
  }
}

async function viewClickLink(
  mounted: Awaited<ReturnType<typeof mount>>,
  link: HTMLAnchorElement | null
) {
  if (!link) return;
  await mounted.run(() => {
    link.addEventListener('click', (ev) => ev.preventDefault(), { once: true });
    link.click();
  });
}

async function main() {
  console.log('========================================');
  console.log(' PRUEBAS DE COMPONENTE (Fase 0)');
  console.log('========================================');

  await testGroupingWiring();
  await testGroupingDirectionToggle();
  await testDrawerClosedRendersNothing();
  await testGroupingRestoredWhenConfigArrivesLate();
  await testSelectorPapelUnificado();
  await testImpresionEtiquetaRespetaConfig();
  await testScopedErrorBoundary();
  await testTopNavGroupedToolsMenu();
  await testPageHeaderProgressiveFilters();
  await testDashboardFilterPanelsOrthogonal();
  await testGlobalConfigModalInitialTab();
  await testMergeCloudConfigsOperationalTasks();
  await testDashboardContextSplitIsolation();
  await testItemDetailStatusBannerCanjeAndMermaActions();
  await testBuiltInScriptUrlResolution();
  await testFrcFormFieldCustomization();
  await testTableCapabilitiesHardening();
  await testViewSheetResolution();
  await testAjustesViewUnifiedHub();
  await testTopNavIncidenciasScriptButton();
  await testGuiaInternaGmailSearchLink();
  await testFrcCantAllowsNegativeNumbers();
  await testMobileVencimientosQuickCapture();
  await testMobileQuickCaptureCuVcIndex();
  await testMobileAllBlocksImprovements();

  teardownDom();

  console.log('\n========================================');
  console.log(`RESULTADOS DE COMPONENTE: ${passed} PASADAS, ${failed} FALLADAS`);
  console.log('========================================\n');

  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Error no controlado en las pruebas de componente:', err);
  process.exit(1);
});