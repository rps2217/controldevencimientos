/**
 * Fachada pública del motor de referencias.
 *
 * La implementación vive en módulos por responsabilidad:
 * - textNormalization: normalización de RUT y texto
 * - masterCatalogResolver: catálogo maestro de productos
 * - policyResolver: política, días y fecha de retiro
 * - itemFormResolver: autocompletado del formulario de ítem
 *
 * Este archivo conserva la ruta histórica de importación para los consumidores.
 */
export * from './textNormalization';
export * from './masterCatalogResolver';
export * from './policyResolver';
export * from './itemFormResolver';
