import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 31357,
    strictPort: true,
    watch: { ignored: ['**/src-tauri/**'] },
  },
  worker: { format: 'es' },
});
