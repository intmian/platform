import {defineConfig} from 'vite'
import react from '@vitejs/plugin-react'
import {fileURLToPath} from 'node:url'

// 本地后端地址，默认 8080；同时跑多个后端时用 PLATFORM_BACKEND=http://127.0.0.1:8091 指定
const backend = process.env.PLATFORM_BACKEND || 'http://127.0.0.1:8080'

// 多页面构建：index.html 是平台本体；apps/ 下是对外展示站，每页一个 HTML（见 src/apps-site/main.tsx）
const page = (p) => fileURLToPath(new URL(p, import.meta.url))

export default defineConfig({
    plugins: [react()],
    build: {
        rollupOptions: {
            input: {
                main: page('./index.html'),
                apps: page('./apps/index.html'),
                codemap: page('./apps/codemap/index.html'),
                codemapPrivacy: page('./apps/codemap/privacy/index.html'),
                codesleep: page('./apps/codesleep/index.html'),
            },
        },
    },
    test: {
        environment: 'jsdom',
        globals: true,
        include: ['src/**/*.test.{ts,tsx}'],
    },
    server: {
        proxy: {
            '/api': {
                target: backend,
                changeOrigin: true, //支持跨域
                ws: true,
                // 重写路径,替换/api
                rewrite: (path) => path.replace(/^\/api/, ""),
            },
            '/share-link': {
                target: backend,
                changeOrigin: true,
            }
        },
        cors: true
    },
})
