import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'apple-touch-icon.png', 'masked-icon.svg'],
      manifest: {
        name: 'PlannerGPT',
        short_name: 'PlannerGPT',
        description: 'Planner personal – organiza, prioriza y mantén el avance de tus tareas.',
        theme_color: '#059669',
        background_color: '#0f172a',
        display: 'standalone',
        icons: [
          {
            src: 'data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 24 24%22><path fill=%22%23059669%22 d=%22M7 4a3 3 0 0 0-3 3v11a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3V7a3 3 0 0 0-3-3H7Zm0 2h10a1 1 0 0 1 1 1v2H6V7a1 1 0 0 1 1-1Zm-1 5h12v8a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-8Z%22/></svg>',
            sizes: '512x512',
            type: 'image/svg+xml',
            purpose: 'any maskable'
          }
        ]
      }
    })
  ],
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
