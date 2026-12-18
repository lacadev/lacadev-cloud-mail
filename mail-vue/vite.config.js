import {defineConfig, loadEnv} from 'vite'
import vue from '@vitejs/plugin-vue'
import path from 'path'
import AutoImport from 'unplugin-auto-import/vite'
import Components from 'unplugin-vue-components/vite'
import {ElementPlusResolver} from 'unplugin-vue-components/resolvers'
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(({mode}) => {
    const env = loadEnv(mode, process.cwd(), 'VITE')
    const pwaName = env.VITE_PWA_NAME || 'Cloud Mail'
    return {
        server: {
            host: true,
            port: 3001,
            hmr: true,
        },
        base: env.VITE_STATIC_URL || '/',
        plugins: [vue(),
            VitePWA({
                registerType: 'prompt',
                injectRegister: 'script-defer',
                manifest: {
                    id: '/',
                    name: pwaName,
                    short_name: pwaName,
                    description: 'Self-hosted webmail on Cloudflare Workers',
                    lang: 'en',
                    start_url: '/inbox',
                    scope: '/',
                    display: 'standalone',
                    orientation: 'any',
                    background_color: '#FFFFFF',
                    theme_color: '#FFFFFF',
                    categories: ['productivity'],
                    icons: [
                        {
                            src: '/icons/icon-192.png',
                            sizes: '192x192',
                            type: 'image/png',
                            purpose: 'any'
                        },
                        {
                            src: '/icons/icon-512.png',
                            sizes: '512x512',
                            type: 'image/png',
                            purpose: 'any'
                        },
                        {
                            src: '/icons/icon-512-maskable.png',
                            sizes: '512x512',
                            type: 'image/png',
                            purpose: 'maskable'
                        }
                    ],
                    shortcuts: [
                        {
                            name: 'Compose',
                            short_name: 'Compose',
                            url: '/inbox?compose=1',
                            icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }]
                        },
                        {
                            name: 'Inbox',
                            short_name: 'Inbox',
                            url: '/inbox',
                            icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }]
                        }
                    ]
                },
                workbox: {
                    disableDevLogs: true,
                    globPatterns: [],
                    runtimeCaching: [],
                    navigateFallback: null,
                    cleanupOutdatedCaches: true,
                    importScripts: ['/push-sw.js'],
                }
            }),
            AutoImport({
                resolvers: [ElementPlusResolver()],
            }),
            Components({
                resolvers: [ElementPlusResolver()],
            })
        ],
        resolve: {
            alias: {
                '@': path.resolve(__dirname, 'src')
            }
        },
        build: {
            target: 'es2022',
            outDir: env.VITE_OUT_DIR || 'dist',
            emptyOutDir: true,
            assetsInclude: ['**/*.json']
        }
    }
})
