import {defineConfig} from 'vite'
import react from '@vitejs/plugin-react'
import {fileURLToPath} from 'node:url'

const path = (p) => fileURLToPath(new URL(p, import.meta.url))

// 对外展示站，单独打包。产物放在平台 dist 的 apps/ 里，只是为了跟着同一次部署上服务器，
// 线上由 Caddy 把展示站域名的根目录指到这里，和平台不共用任何文件。
export default defineConfig({
    root: path('.'),
    appType: 'mpa', // 没有的地址就是 404，不回落到首页
    plugins: [react()],
    server: {port: 5174},
    build: {
        outDir: path('../dist/apps'),
        emptyOutDir: true,
        rollupOptions: {
            input: {
                home: path('./index.html'),
                codemap: path('./codemap/index.html'),
                codemapPrivacy: path('./codemap/privacy/index.html'),
                codesleep: path('./codesleep/index.html'),
            },
        },
    },
})
