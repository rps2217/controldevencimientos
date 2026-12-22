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
import { mount, makeContext, teardownDom } from './harness';
import { DashboardProvider } from '../src/context/DashboardContext';
import { RightDrawerProvider } from '../src/context/RightDrawerContext';
import { ModalsProvider, useModalsState } from '../src/context/ModalsContext';
import { UiSettingsProvider } from '../src/context/UiSettingsContext';
import { ViewConfigControlDrawer } from '../src/components/drawers/ViewConfigControlDrawer';
import { DashboardTopNav } from '../src/components/navigation/DashboardTopNav';
import { DashboardPageHeader } from '../src/components/navigation/DashboardPageHeader';
import { ShiftMissionsBar } from '../src/components/dashboard/ShiftMissionsBar';
import { CampaignMatrixTable } from '../src/components/campaign/CampaignMatrixTable';
import { CampaignProviderProgress } from '../src/components/campaign/CampaignProviderProgress';
import { CampaignLocationProgress } from '../src/components/campaign/CampaignLocationProgress';
import { computeCampaignConsolidationMatrix } from '../src/utils/campaignUtils';
import { computeProviderProgress, getProviderPendingSkus } from '../src/utils/campaignAggregation';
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
import { useHardwareBarcodeScanner } from '../src/hooks/useHardwareBarcodeScanner';
import { ScopedErrorBoundary } from '../src/components/common/ScopedErrorBoundary';
import { DashboardFilterPanels } from '../src/components/views/DashboardFilterPanels';
import { GlobalConfigModal } from '../src/components/modals/GlobalConfigModal';
import { ItemDetailStatusBanner } from '../src/components/drawers/itemDetail/ItemDetailStatusBanner';
import { useDashboardData } from '../src/context/DashboardDataProvider';
import { useDashboardUI } from '../src/context/DashboardUIProvider';
import { mergeCloudConfigs } from '../src/utils/dashboardConfigUtils';
import { ItemFormModal } from '../src/components/modals/ItemFormModal';
import { orderFormHeaders } from '../src/utils/dynamicFormRules';
import { TableCapabilitiesPanel } from '../src/components/settings/TableCapabilitiesPanel';
import { InventoryTableRow } from '../src/components/views/InventoryTableRow';
import {
  getCapabilityDetectionDetails,
  getTableCapabilitySetting,
  resolveTableCapabilities
} from '../src/utils/sliceRegistry';
import { buildBulkActionContext } from '../src/utils/bulkActionsRegistry';
import { getDefaultTicketTitle } from '../src/utils/ticketUtils';
import type { SheetConfig, CampaignAuditRow, CampaignConsolidationMatrix, ViewTicketSettings, InventoryItem, InventoryCampaign, StockCountSession } from '../src/types';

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
async function testPostCorteBadgeRenders() {
  console.log('\n--- 5. El badge POST-CORTE se pinta sólo en las filas marcadas ---');

  const rowBase: CampaignAuditRow = {
    sku: 'SKU-A',
    descripcion: 'Producto A',
    proveedor: 'Proveedor',
    stockTeorico: 100,
    stockFisicoTotal: 100,
    ventaRegistrada: 0,
    ajusteManualVenta: 0,
    stockTeoricoEfectivo: 100,
    diferenciaNeta: 0,
    estadoGlobal: 'VALIDADO_OK',
    conteoPosteriorAlCorte: true,
    esCerrado: false,
    sesionesDondeAparece: []
  };

  const matrix = {
    campaignId: 'c1', nombreCampana: 'Inv', fechaCalculo: '2026-09-19T00:00:00.000Z',
    corte: { fechaCorte: '2026-09-10T09:00:00.000Z', skusConLecturaPosterior: ['SKU-A'], skusPendientesDeConteo: [] },
    totalSkusTeoricos: 1, porcentajeCobertura: 100,
    cuadradosCount: 1, discrepanciasCount: 0, nuncaPistoleadosCount: 0, hallazgosCount: 0,
    totalFisicoContado: 100, totalTeoricoEsperado: 100, diferenciaNetaTotal: 0,
    cuadrados: [rowBase], discrepancias: [], nuncaPistoleados: [], hallazgos: [],
    resumenPorUbicacion: []
  } as unknown as CampaignConsolidationMatrix;

  const props = {
    matrix,
    displayedRows: [rowBase],
    providerList: [],
    matrixFilter: 'ALL' as const,
    searchTerm: '',
    selectedProvider: '',
    onMatrixFilterChange: () => {},
    onSearchTermChange: () => {},
    onSelectedProviderChange: () => {},
    onQuickScan: () => {},
    onExportDiscrepancies: () => {},
    onLaunchTargetedRecount: () => {},
    onToggleCloseSku: () => {},
    onUpdateSalesAdjustment: () => {}
  };

  const conMarca = await mount(<CampaignMatrixTable {...props} />);
  assert(conMarca.text().includes('POST-CORTE'),
    'la fila marcada muestra el badge POST-CORTE en la tabla real', conMarca.text().slice(0, 120));
  await conMarca.unmount();

  const sinMarca = await mount(
    <CampaignMatrixTable {...props} displayedRows={[{ ...rowBase, conteoPosteriorAlCorte: false }]} />
  );
  assert(!sinMarca.text().includes('POST-CORTE'),
    'una fila sin la marca no muestra el badge (badge vivo, no decorativo)');
  await sinMarca.unmount();
}

async function testIconoCoherenteConEstado() {
  console.log('\n--- 6. El icono de fila sigue a estadoGlobal, no a diferenciaNeta ---');

  // Un SKU del ERP con stock 0 y cero lecturas tiene diferenciaNeta 0, pero NO está
  // validado: es NUNCA_PISTOLEADO. El icono verde "Validado / Cuadrado" contradecía
  // al KPI rojo para el mismo SKU.
  const rowNunca: CampaignAuditRow = {
    sku: 'SKU-CERO',
    descripcion: 'Sin stock',
    proveedor: '',
    stockTeorico: 0,
    stockFisicoTotal: 0,
    ventaRegistrada: 0,
    ajusteManualVenta: 0,
    stockTeoricoEfectivo: 0,
    diferenciaNeta: 0,
    estadoGlobal: 'NUNCA_PISTOLEADO',
    conteoPosteriorAlCorte: false,
    esCerrado: false,
    sesionesDondeAparece: []
  };

  const matrix = {
    campaignId: 'c1', nombreCampana: 'Inv', fechaCalculo: '2026-09-19T00:00:00.000Z',
    corte: { fechaCorte: null, skusConLecturaPosterior: [], skusPendientesDeConteo: [] },
    totalSkusTeoricos: 1, porcentajeCobertura: 0,
    cuadradosCount: 0, discrepanciasCount: 0, nuncaPistoleadosCount: 1, hallazgosCount: 0,
    totalFisicoContado: 0, totalTeoricoEsperado: 0, diferenciaNetaTotal: 0,
    cuadrados: [], discrepancias: [], nuncaPistoleados: [rowNunca], hallazgos: [],
    resumenPorUbicacion: []
  } as unknown as CampaignConsolidationMatrix;

  const props = {
    matrix,
    displayedRows: [rowNunca],
    providerList: [],
    matrixFilter: 'ALL' as const,
    searchTerm: '',
    selectedProvider: '',
    onMatrixFilterChange: () => {},
    onSearchTermChange: () => {},
    onSelectedProviderChange: () => {},
    onQuickScan: () => {},
    onExportDiscrepancies: () => {},
    onLaunchTargetedRecount: () => {},
    onToggleCloseSku: () => {},
    onUpdateSalesAdjustment: () => {}
  };

  const view = await mount(<CampaignMatrixTable {...props} />);
  const html = view.container.innerHTML;
  assert(!html.includes('Validado / Cuadrado'),
    'un SKU NUNCA_PISTOLEADO con diferencia 0 NO muestra el check verde de validado');
  assert(html.includes('Nunca Pistoleado'),
    'muestra el icono rojo de nunca pistoleado, coherente con el KPI');
  await view.unmount();
}

async function testProviderPanelFiltra() {
  console.log('\n--- 7. El panel por proveedor se pinta y filtra la matriz ---');

  const providers = [
    { proveedor: 'Lab Norte', totalSkus: 2, contados: 2, cuadrados: 1, discrepancias: 1,
      porContar: 0, hallazgos: 0, cobertura: 100, totalTeorico: 150, totalFisico: 140 },
    { proveedor: 'Lab Centro', totalSkus: 1, contados: 0, cuadrados: 0, discrepancias: 0,
      porContar: 1, hallazgos: 0, cobertura: 0, totalTeorico: 30, totalFisico: 0 }
  ];

  let elegido = '';
  const view = await mount(
    <CampaignProviderProgress
      providers={providers}
      selectedProvider="ALL"
      onSelectProvider={(p) => { elegido = p; }}
    />
  );
  const texto = view.text();
  assert(texto.includes('Lab Norte') && texto.includes('Lab Centro'),
    'el panel lista los proveedores de la campana', texto.slice(0, 100));
  assert(texto.includes('100%') && texto.includes('0%'),
    'el panel muestra la cobertura de cada proveedor');
  assert(texto.includes('1 por contar'),
    'el panel destaca cuanto falta por contar, no solo el porcentaje');

  const botones = view.container.querySelectorAll('button');
  assert(botones.length === 2, 'hay un boton por proveedor');
  (botones[1] as HTMLButtonElement).click();
  await view.run(() => {});
  assert(elegido === 'Lab Centro',
    'tocar un proveedor lo selecciona para filtrar la matriz (no es un panel decorativo)');
  await view.unmount();
}

async function testProviderPanelLanzaConteo() {
  console.log('\n--- 8. El panel por proveedor lanza un conteo acotado ---');

  const providers = [
    { proveedor: 'Lab Norte', totalSkus: 2, contados: 2, cuadrados: 2, discrepancias: 0,
      porContar: 0, hallazgos: 0, cobertura: 100, totalTeorico: 150, totalFisico: 150 },
    { proveedor: 'Lab Centro', totalSkus: 1, contados: 0, cuadrados: 0, discrepancias: 0,
      porContar: 4, hallazgos: 0, cobertura: 0, totalTeorico: 30, totalFisico: 0 }
  ];

  let lanzado = '';
  const view = await mount(
    <CampaignProviderProgress
      providers={providers}
      selectedProvider="ALL"
      onSelectProvider={() => {}}
      onStartCount={(p) => { lanzado = p; }}
    />
  );

  // Solo el proveedor con pendientes ofrece arrancar el conteo: uno ya completo no
  // debe mostrar un boton que iniciaria una sesion vacia.
  const botones = Array.from(view.container.querySelectorAll('button'));
  const botonesContar = botones.filter(b => (b.textContent || '').includes('Contar'));
  assert(botonesContar.length === 1,
    'solo el proveedor con pendientes ofrece lanzar el conteo', String(botones.length));

  (botonesContar[0] as HTMLButtonElement).click();
  await view.run(() => {});
  assert(lanzado === 'Lab Centro',
    'el boton Contar entrega el proveedor exacto para acotar la sesion');

  // El boton de contar no debe seleccionar al proveedor: son acciones distintas.
  await view.unmount();

  // Sin `onStartCount` el panel no inventa el boton (YAGNI: no siempre se puede lanzar).
  const sinLanzador = await mount(
    <CampaignProviderProgress
      providers={providers}
      selectedProvider="ALL"
      onSelectProvider={() => {}}
    />
  );
  const sinContar = Array.from(sinLanzador.container.querySelectorAll('button'))
    .filter(b => (b.textContent || '').includes('Contar'));
  assert(sinContar.length === 0,
    'sin handler de conteo el panel no muestra el boton Contar');
  await sinLanzador.unmount();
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

async function testLocationProgressPanel() {
  console.log('\n--- 11. Barrido Físico por Mueble / Ubicación (resumenPorUbicacion) ---');

  const locations = [
    { ubicacion: 'Mueble 1 - Analgésicos', sesionesCount: 2, skusContados: 15, totalUnidades: 120 },
    { ubicacion: 'Góndola Central', sesionesCount: 1, skusContados: 8, totalUnidades: 45 },
  ];

  let selected = 'ALL';
  const view = await mount(
    <CampaignLocationProgress
      locations={locations}
      selectedLocation={selected}
      onSelectLocation={(loc) => { selected = loc; }}
    />
  );

  const text = view.container.textContent || '';
  assert(text.includes('Mueble 1 - Analgésicos'), 'el panel lista el primer mueble');
  assert(text.includes('Góndola Central'), 'el panel lista el segundo mueble');
  assert(text.includes('165 unids contadas'), 'muestra el total de unidades contadas');
  assert(text.includes('2 sesiones'), 'muestra el conteo de sesiones por mueble');

  // Pulsar una ubicación invoca onSelectLocation
  const btn = view.container.querySelector('button');
  assert(!!btn, 'cada ubicación tiene un botón seleccionable');
  btn?.click();
  assert(selected === 'Mueble 1 - Analgésicos', 'pulsar un mueble lo selecciona para filtrar la matriz', selected);

  await view.unmount();
}

async function testFullFlowContarCycle() {
  console.log('\n--- 12. Ciclo Completo Campaña ↔ Terminal ("Contar") ---');

  const camp: InventoryCampaign = {
    id: 'camp-test-e2e',
    nombre: 'Campaña Farmacia',
    local: 'Central',
    fechaInicio: '2026-09-01T00:00:00.000Z',
    fechaActualizacion: '2026-09-01T00:00:00.000Z',
    estado: 'ACTIVA',
    snapshotTeoricoActual: {
      'SKU-101': { sku: 'SKU-101', descripcion: 'Paracetamol', proveedor: 'Lab Norte', stockTeorico: 100, fechaCarga: '2026-09-01' },
      'SKU-102': { sku: 'SKU-102', descripcion: 'Ibuprofeno', proveedor: 'Lab Norte', stockTeorico: 50, fechaCarga: '2026-09-01' },
      'SKU-201': { sku: 'SKU-201', descripcion: 'Amoxicilina', proveedor: 'Lab Sur', stockTeorico: 30, fechaCarga: '2026-09-01' },
    },
    historialSnapshots: [],
    sessionIds: [],
    itemsValidadosCerrados: {},
    ajustesVentaManual: {}
  };

  // 1. Matriz inicial sin sesiones: Lab Norte tiene 2 pendientes, 0% cobertura
  const mInitial = computeCampaignConsolidationMatrix(camp, []);
  const progInitial = computeProviderProgress(mInitial);
  const labNorteInitial = progInitial.find(p => p.proveedor === 'Lab Norte')!;
  assert(labNorteInitial.porContar === 2, 'Lab Norte arranca con 2 SKUs por contar', labNorteInitial.porContar);
  assert(labNorteInitial.cobertura === 0, 'Lab Norte arranca con 0% de cobertura', labNorteInitial.cobertura);

  // 2. Extraer SKUs pendientes para acotar la sesión (skuScope)
  const pendingSkus = getProviderPendingSkus(mInitial, 'Lab Norte');
  assert(pendingSkus.length === 2 && pendingSkus.includes('SKU-101') && pendingSkus.includes('SKU-102'),
    'getProviderPendingSkus extrae exactamente los SKUs pendientes del proveedor', pendingSkus);

  // 3. Crear sesión acotada al proveedor y simular registro físico de SKU-101 (100 u.)
  const sessionNorte: StockCountSession = {
    id: 'ses-norte-1',
    nombre: 'Lab Norte - Conteo (2 SKUs)',
    modo: 'DOCUMENT',
    requiereVencimiento: false,
    hojaOrigen: 'main',
    estado: 'COMPLETED',
    fechaInicio: '2026-09-02T10:00:00.000Z',
    ubicacion: 'Lab Norte',
    conteos: [
      { id: 'c1', sku: 'SKU-101', descripcion: 'Paracetamol', cantidad: 100, timestamp: '2026-09-02T10:05:00.000Z' }
    ],
    skuScope: pendingSkus,
    deviceId: 'test'
  };

  // 4. Re-consolidar matriz de campaña con la nueva sesión
  const mAfter = computeCampaignConsolidationMatrix(camp, [sessionNorte]);
  const skuA = [...mAfter.cuadrados, ...mAfter.discrepancias].find(r => r.sku === 'SKU-101')!;
  assert(skuA.estadoGlobal === 'VALIDADO_OK', 'SKU-101 pasa a estado VALIDADO_OK tras el conteo físico', skuA.estadoGlobal);
  assert(skuA.stockFisicoTotal === 100, 'SKU-101 registra 100 unidades físicas contadas', skuA.stockFisicoTotal);
  assert(skuA.diferenciaNeta === 0, 'SKU-101 tiene diferencia neta 0', skuA.diferenciaNeta);

  // 5. Verificar que el progreso del proveedor aumentó a 50% de cobertura y 1 pendiente
  const progAfter = computeProviderProgress(mAfter);
  const labNorteAfter = progAfter.find(p => p.proveedor === 'Lab Norte')!;
  assert(labNorteAfter.cobertura === 50, 'la cobertura de Lab Norte sube a 50%', labNorteAfter.cobertura);
  assert(labNorteAfter.porContar === 1, 'los pendientes de Lab Norte bajan de 2 a 1', labNorteAfter.porContar);
  assert(labNorteAfter.contados === 1, 'Lab Norte tiene 1 SKU contado de 2', labNorteAfter.contados);
}

function TestScannerConsumer({ onScan }: { onScan: (code: string) => void }) {
  useHardwareBarcodeScanner({
    enabled: true,
    onScan,
    minBarcodeLength: 3,
    maxIntervalMs: 50,
  });
  return <div>Scanner Active</div>;
}

async function testHardwareBarcodeScanner() {
  console.log('\n--- 13. Lector Físico de Códigos de Barra (Hardware Laser / USB HID) ---');

  const scans: string[] = [];
  await mount(<TestScannerConsumer onScan={(code) => scans.push(code)} />);

  // Simular ráfaga de escáner (< 50ms entre caracteres) seguida de Enter
  const chars = ['7', '8', '0', '1', '2', '3', '4'];
  for (const char of chars) {
    window.dispatchEvent(new (window as any).KeyboardEvent('keydown', { key: char, bubbles: true }));
  }
  window.dispatchEvent(new (window as any).KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

  assert(scans.length === 1, 'una ráfaga con Enter dispara exactamente un escaneo', scans.length);
  assert(scans[0] === '7801234', 'el código de barras capturado coincide con la ráfaga', scans[0]);

  // Simular código demasiado corto (< minBarcodeLength 3)
  scans.length = 0;
  window.dispatchEvent(new (window as any).KeyboardEvent('keydown', { key: '1', bubbles: true }));
  window.dispatchEvent(new (window as any).KeyboardEvent('keydown', { key: '2', bubbles: true }));
  window.dispatchEvent(new (window as any).KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

  assert(scans.length === 0, 'códigos menores a la longitud mínima se descartan', scans.length);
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
    tableCapabilities: new Set(['vencimiento', 'conteo']),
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

async function testPageHeaderProgressiveFiltersAndShift() {
  console.log('\n--- 16. Cabecera unificada: Filtros progresivos y botón Turno ---');

  let filtersToggled: boolean | undefined;
  let shiftToggled: boolean | undefined;

  const ctx = makeContext({
    activeView: 'main',
    headers: HEADERS,
    tableCapabilities: new Set(['vencimiento']),
    pmRadarFilter: ['retire_now', 'drainage'],
    pmMetrics: { total: 10, retireNow: 2, drainage: 3, upcoming: 1, canjeProveedor: 1, mermaDirecta: 1, enRegla: 4 },
    areFiltersVisible: false,
    setAreFiltersVisible: (next: React.SetStateAction<boolean>) => { filtersToggled = typeof next === 'function' ? next(false) : next; },
    isShiftMissionsOpen: false,
    setIsShiftMissionsOpen: (next: React.SetStateAction<boolean>) => { shiftToggled = typeof next === 'function' ? next(false) : next; },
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
  const turnoBtn = buttons.find(b => (b.textContent || '').includes('Turno'));

  assert(!!filtrosBtn && (filtrosBtn.textContent || '').includes('2'),
    'el botón Filtros muestra el contador de filtros activos (2)', filtrosBtn?.textContent);
  assert(!!turnoBtn && (turnoBtn.textContent || '').includes('5'),
    'el botón Turno suma críticos (retireNow 2 + drainage 3 = 5)', turnoBtn?.textContent);

  if (filtrosBtn) await view.run(() => { filtrosBtn.click(); });
  if (turnoBtn) await view.run(() => { turnoBtn.click(); });

  assert(filtersToggled === true, 'pulsar Filtros invoca setAreFiltersVisible(true)', filtersToggled);
  assert(shiftToggled === true, 'pulsar Turno invoca setIsShiftMissionsOpen(true)', shiftToggled);

  await view.unmount();
}

async function testShiftMissionsBarMetricsAndDomain() {
  console.log('\n--- 17. ShiftMissionsBar: suma pmMetrics.drainage y filtra en minúsculas ---');

  let appliedRadarFilter: string[] = [];
  const ctx = makeContext({
    activeView: 'main',
    isShiftMissionsOpen: true,
    tableCapabilities: new Set(['vencimiento']),
    pmMetrics: { total: 12, retireNow: 2, drainage: 4, upcoming: 2, canjeProveedor: 1, mermaDirecta: 1, enRegla: 4 },
    visibleTableSlices: [],
    setPmRadarFilter: (updater: React.SetStateAction<string[]>) => {
      appliedRadarFilter = typeof updater === 'function' ? updater(appliedRadarFilter) : updater;
    },
  });

  const view = await mount(
    <ModalsProvider>
      <DashboardProvider value={ctx}>
        <ShiftMissionsBar />
      </DashboardProvider>
    </ModalsProvider>
  );

  const text = view.text();
  assert(text.includes('6 críticos'),
    'suma retireNow (2) + drainage (4) = 6 críticos (fix del bug drainagePm)', text);
  assert(!text.includes('Traspasos FRC'),
    'en vista solo de vencimientos no muestra la tarjeta ajena de Traspasos FRC');

  const filterBtn = Array.from(view.container.querySelectorAll('button'))
    .find(b => (b.textContent || '').trim() === 'Filtrar');
  if (filterBtn) {
    await view.run(() => { filterBtn.click(); });
  }
  assert(
    appliedRadarFilter.includes('retire_now') && appliedRadarFilter.includes('drainage'),
    'el filtro de respaldo usa claves minúsculas compatibles con matchesPmRadarFilter',
    appliedRadarFilter
  );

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
    const { isShiftMissionsOpen } = useDashboardUI();
    uiRenders++;
    return <div data-testid="ui-spy">{isShiftMissionsOpen ? 'open' : 'closed'}</div>;
  });

  const dataSlice = makeContext({ headers: HEADERS });
  const filterSlice = makeContext({ searchTerm: '' });
  const uiSlice1 = makeContext({ isShiftMissionsOpen: false });
  const uiSlice2 = makeContext({ isShiftMissionsOpen: true });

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
      tableCapabilities: { main: { enabled: [], disabled: ['conteo'] } },
      updatedAt: '2026-12-12T12:00:00.000Z'
    }
  );
  assert(
    Boolean(merged.tableCapabilities?.Clientes?.enabled?.includes('vencimiento')) &&
      Boolean(merged.tableCapabilities?.main?.disabled?.includes('conteo')),
    'mergeCloudConfigs conserva tableCapabilities de ambos dispositivos'
  );

  // 2. getCapabilityDetectionDetails devuelve exactamente los encabezados disparadores
  const det = getCapabilityDetectionDetails(['SKU', 'Producto', 'Cantidad', 'Fecha Vto', 'Tipo Evento']);
  assert(
    det.detected.has('vencimiento') &&
      det.reasons.vencimiento.includes('Fecha Vto') &&
      det.detected.has('conteo') &&
      det.reasons.conteo.includes('SKU') &&
      det.reasons.conteo.includes('Cantidad') &&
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

async function main() {
  console.log('========================================');
  console.log(' PRUEBAS DE COMPONENTE (Fase 0)');
  console.log('========================================');

  await testGroupingWiring();
  await testGroupingDirectionToggle();
  await testDrawerClosedRendersNothing();
  await testGroupingRestoredWhenConfigArrivesLate();
  await testPostCorteBadgeRenders();
  await testIconoCoherenteConEstado();
  await testProviderPanelFiltra();
  await testProviderPanelLanzaConteo();
  await testSelectorPapelUnificado();
  await testImpresionEtiquetaRespetaConfig();
  await testLocationProgressPanel();
  await testFullFlowContarCycle();
  await testHardwareBarcodeScanner();
  await testScopedErrorBoundary();
  await testTopNavGroupedToolsMenu();
  await testPageHeaderProgressiveFiltersAndShift();
  await testShiftMissionsBarMetricsAndDomain();
  await testDashboardFilterPanelsOrthogonal();
  await testGlobalConfigModalInitialTab();
  await testMergeCloudConfigsOperationalTasks();
  await testDashboardContextSplitIsolation();
  await testItemDetailStatusBannerCanjeAndMermaActions();
  await testBuiltInScriptUrlResolution();
  await testFrcFormFieldCustomization();
  await testTableCapabilitiesHardening();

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