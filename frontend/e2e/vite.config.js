import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  root: process.cwd(),
  envDir: false,
  // 워크트리의 node_modules가 연결 디렉터리여도 글꼴을 루트 안의 경로로 제공한다.
  resolve: { preserveSymlinks: true },
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5184,
    strictPort: true,
  },
})
