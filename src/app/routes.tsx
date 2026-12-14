import { Suspense } from 'react';
import { RouteObject } from 'react-router-dom';
import { InventoryDashboard } from '../features/inventory';

export const appRoutes: RouteObject[] = [
  {
    path: '/',
    element: (
      <Suspense fallback={null}>
        <InventoryDashboard />
      </Suspense>
    ),
  },
  {
    path: '/ajustes',
    element: (
      <Suspense fallback={null}>
        <InventoryDashboard />
      </Suspense>
    ),
  },
  { path: '*', element: <></> },
];

