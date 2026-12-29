import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
    plugins: [
        react(),
        VitePWA({
            registerType: 'autoUpdate',
            includeAssets: ['pwa-192x192.svg', 'pwa-512x512.svg'],
            manifest: {
                name: 'Shopper',
                short_name: 'Shopper',
                description: 'Fast, minimal-click family shopping list.',
                theme_color: '#182848',
                background_color: '#182848',
                display: 'standalone',
                icons: [
                    {
                        src: 'pwa-192x192.svg',
                        sizes: '192x192',
                        type: 'image/svg+xml'
                    },
                    {
                        src: 'pwa-512x512.svg',
                        sizes: '512x512',
                        type: 'image/svg+xml'
                    }
                ]
            }
        })
    ],
    server: {
        proxy: {
            '/api': {
                target: 'http://localhost:9001',
                changeOrigin: true
            },
            '/uploads': {
                target: 'http://localhost:9001',
                changeOrigin: true
            },
            '/socket.io': {
                target: 'http://localhost:9001',
                ws: true
            }
        }
    }
})
