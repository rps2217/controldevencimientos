import { Database, FileSpreadsheet, Package, FileText, TableProperties, PieChart, Calendar, Truck, LucideIcon } from 'lucide-react';

export type ModuleTier = 'core' | 'operational' | 'advanced';

export interface ModuleDefinition {
  id: string;
  label: string;
  description: string;
  icon: LucideIcon;
  tier: ModuleTier;
  defaultEnabled: boolean;
  canBeDisabled: boolean;
}

export const ALL_APP_MODULES: ModuleDefinition[] = [
  {
    id: 'main',
    label: 'Vencimientos & Radar',
    description: 'Módulo principal de gestión de inventario, alertas de vencimiento y cálculo de retiro preventivo.',
    icon: Database,
    tier: 'core',
    defaultEnabled: true,
    canBeDisabled: false
  },
  {
    id: 'events',
    label: 'Incidencias & FRC',
    description: 'Gestión y registro de eventos, diferencias de stock, mermas, averías y control de calidad.',
    icon: FileSpreadsheet,
    tier: 'core',
    defaultEnabled: true,
    canBeDisabled: true
  },
  {
    id: 'products',
    label: 'Catálogo de Productos',
    description: 'Catálogo maestro de productos con referencias de SKUs, descripciones y políticas.',
    icon: Package,
    tier: 'core',
    defaultEnabled: true,
    canBeDisabled: true
  },
  {
    id: 'policies',
    label: 'Políticas de Canje',
    description: 'Definición de plazos de retiro preventivo y acuerdos comerciales con proveedores.',
    icon: FileText,
    tier: 'core',
    defaultEnabled: true,
    canBeDisabled: true
  },
  {
    id: 'calendar',
    label: 'Agenda & Calendario',
    description: 'Cronograma mensual de vencimientos automáticos combinados con rutinas y tareas operativas.',
    icon: Calendar,
    tier: 'operational',
    defaultEnabled: true,
    canBeDisabled: true
  },
  {
    id: 'analytics',
    label: 'Analítica & Dashboard',
    description: 'Estadísticas gerenciales, semáforo de mermas y panel gráfico de drenaje y alertas.',
    icon: PieChart,
    tier: 'operational',
    defaultEnabled: true,
    canBeDisabled: true
  },
  {
    id: 'recepBultos',
    label: 'Recepción de Bultos',
    description: 'Terminal móvil para pistoleo rápido de bultos cerrados y testimonio de arribo.',
    icon: Truck,
    tier: 'advanced',
    defaultEnabled: true,
    canBeDisabled: true
  },
  {
    id: 'schema',
    label: 'Estructura de Datos',
    description: 'Configuración técnica y mapeo semántico de las cabeceras de tus hojas de cálculo.',
    icon: TableProperties,
    tier: 'advanced',
    defaultEnabled: true,
    canBeDisabled: true
  }
];

export interface ModuleTierGroup {
  tier: ModuleTier;
  title: string;
  subtitle: string;
  modules: ModuleDefinition[];
}

export function groupModulesByTier(modules: ModuleDefinition[] = ALL_APP_MODULES): ModuleTierGroup[] {
  return [
    {
      tier: 'core',
      title: 'Núcleo Operativo & Relacional',
      subtitle: 'Las hojas principales que conectan vencimientos, catálogo maestro, políticas de canje e incidencias.',
      modules: modules.filter((m) => m.tier === 'core'),
    },
    {
      tier: 'operational',
      title: 'Operación & Analítica',
      subtitle: 'Vistas complementarias de planificación mensual e indicadores gerenciales.',
      modules: modules.filter((m) => m.tier === 'operational'),
    },
    {
      tier: 'advanced',
      title: 'Herramientas Especializadas',
      subtitle: 'Terminales puntuales y edición técnica de esquema, columnas virtuales y fórmulas.',
      modules: modules.filter((m) => m.tier === 'advanced'),
    },
  ];
}

export function isModuleEnabled(moduleId: string, enabledModules?: Record<string, boolean>): boolean {
  const definition = ALL_APP_MODULES.find(m => m.id === moduleId);
  if (!definition) return true;
  if (!definition.canBeDisabled) return true;
  return enabledModules?.[moduleId] ?? definition.defaultEnabled;
}
