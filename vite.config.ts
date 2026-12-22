import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { visualizer } from 'rollup-plugin-visualizer';

export default defineConfig(({ mode }) => {
  const analyze = mode === 'analyze';

  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'favicon.ico',
          'apple-touch-icon.png',
          'icon.svg',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
        ],
        manifest: {
          id: '/',
          name: 'Gestor de Vencimientos & Inventario',
          short_name: 'Vencimientos',
          description:
            'Gestión especializada de vencimientos, auditoría de inventario y terminal de pistoleo para farmacias y bodegas.',
          theme_color: '#0f172a',
          background_color: '#090f1d',
          display: 'standalone',
          orientation: 'portrait-primary',
          start_url: '/',
          scope: '/',
          categories: ['business', 'productivity', 'utilities'],
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          globIgnores: [
            '**/vendor-charts-*.js',
            '**/AnalyticsDashboard-*.js',
            '**/StockCountTerminal-*.js',
            '**/CampaignConsolidationDashboard-*.js',
            '**/xlsx-*.js',
            '**/BluetoothPrinterModal-*.js',
          ],
          runtimeCaching: [
            {
              urlPattern: /assets\/(vendor-charts|AnalyticsDashboard|StockCountTerminal|CampaignConsolidationDashboard|xlsx|BluetoothPrinterModal).*\.js$/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'on-demand-modules-cache',
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
          type: 'module',
        },
      }),
      analyze && visualizer({ open: true, gzipSize: true, brotliSize: true, filename: 'bundle-stats.html' }),
    ].filter(Boolean),
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    build: {
      chunkSizeWarningLimit: 500,
      rollupOptions: {
        external: ['xlsx'],
        output: {
          manualChunks(id) {
            if (id.includes('node_modules')) {
              // lucide-react contiene "react" en el nombre: evaluar antes de vendor-react
              if (id.includes('lucide-react')) return 'vendor-icons';
              // Agrupar librerías principales en chunks separados para evitar chunks circulares
              if (/react|react-dom|react-router/.test(id)) return 'vendor-react';
              if (id.includes('recharts') || id.includes('d3-')) return 'vendor-charts';
              if (id.includes('motion')) return 'vendor-motion';
              if (id.includes('xlsx')) return 'vendor-xlsx';
              if (id.includes('zod')) return 'vendor-zod';
              if (id.includes('@tanstack')) return 'vendor-virtual';
              if (id.includes('html5-qrcode')) return 'vendor-qr-scan';
              if (id.includes('qrcode')) return 'vendor-qr-gen';
              // Los módulos de node_modules restantes se integran en el chunk principal
              // para evitar chunks circulares entre vendor chunks
              return null;
            }
            // Vistas y modales pesados lazy-loaded por ruta
            if (id.includes('AnalyticsDashboard')) return 'view-analytics';
            if (id.includes('StockCountTerminal')) return 'view-stockcount';
            if (id.includes('CampaignConsolidationDashboard')) return 'view-campaign';
            if (id.includes('BluetoothPrinterModal')) return 'modal-bluetooth';
            if (id.includes('UniversalImportModal')) return 'modal-import';
            if (id.includes('ItemFormModal')) return 'modal-itemform';
            if (id.includes('PmReportModal')) return 'modal-pmreport';
            if (id.includes('SliceEditorModal') || id.includes('SliceManagerModal')) return 'modal-slices';
            if (id.includes('FormatRulesManagerModal')) return 'modal-formatrules';
            if (id.includes('GlobalConfigModal')) return 'modal-globalconfig';
            if (id.includes('GmailDraftModal')) return 'modal-gmail';
            if (id.includes('AutomationStudioModal')) return 'modal-automation';
            if (id.includes('ErpSnapshotUploadModal')) return 'modal-erpsnapshot';
            if (id.includes('SyncAuditModal')) return 'modal-syncaudit';
            if (id.includes('TicketConfigModal')) return 'modal-ticketconfig';
            if (id.includes('ColumnManagerModal')) return 'modal-columnmanager';
            if (id.includes('CommandPaletteModal')) return 'modal-commandpalette';
            if (id.includes('BulkEditModal')) return 'modal-bulkedit';
            if (id.includes('BulkSalesAdjustmentModal')) return 'modal-bulksales';
            if (id.includes('CampaignQuickScanModal')) return 'modal-campaignscan';
            if (id.includes('MobilePistoleoTerminalModal')) return 'modal-pistoleo';
            if (id.includes('OperationalTaskModal')) return 'modal-operational';
            if (id.includes('QuickTransferModal')) return 'modal-quicktransfer';
            if (id.includes('ScriptCodeModal')) return 'modal-scriptcode';
            if (id.includes('WhatsAppModal')) return 'modal-whatsapp';
            if (id.includes('BarcodeScannerModal')) return 'modal-barcode';
          },
        },
      },
    },
    server: {
      port: 3000,
      host: '0.0.0.0',
      allowedHosts: true as const,
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
