import { mergeConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import baseConfig from './vite.config';

const proxy = {
  '/api/multimodal': { target: 'http://127.0.0.1:5190', changeOrigin: true },
};

// Opt-in local configuration: the existing app's dev/build/deploy stays untouched.
export default mergeConfig(baseConfig, {
  server: { host: '127.0.0.1', port: 5180, strictPort: true, proxy },
  preview: { host: '127.0.0.1', port: 5180, strictPort: true, proxy },
  build: {
    outDir: fileURLToPath(new URL('../../temp/multimodal-lab/web-dist/', import.meta.url)),
    emptyOutDir: false,
    rollupOptions: {
      input: {
        play: fileURLToPath(new URL('./index.html', import.meta.url)),
        multimodal: fileURLToPath(new URL('./multimodal.html', import.meta.url)),
      },
    },
  },
});
