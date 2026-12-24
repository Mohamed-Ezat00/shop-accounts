import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'حسابات المحل',
        short_name: 'حسابات المحل',
        description: 'المبيعات • المشتريات • التجار • الشيكات • النقدية والمخزون (يعمل أوفلاين)',
        theme_color: '#203b35',
        background_color: '#f3f5f2',
        display: 'standalone',
        dir: 'rtl',
        lang: 'ar',
        start_url: '/',
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/api/'),
            handler: 'NetworkOnly',
          },
        ],
      },
    }),
  ],
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:5034',
        changeOrigin: true,
      },
    },
  },
})
