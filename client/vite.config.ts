import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { execSync } from 'child_process';
import { rmSync } from 'node:fs';

let gitHash = 'nogit';
try {
  gitHash = execSync('git rev-parse --short HEAD').toString().trim();
} catch {
  gitHash = 'nogit';
}

const buildTimestamp = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
const BUILD_VERSION = `${buildTimestamp}-${gitHash}`;

function versionEmitterPlugin(): Plugin {
  return {
    name: 'version-emitter-plugin',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify(
          {
            version: BUILD_VERSION,
            builtAt: new Date().toISOString(),
          },
          null,
          2
        ),
      });
    },
  };
}

const mobileHtml: Plugin = {
  name: 'mobile-html',
  transformIndexHtml(html, context) {
    const mobile = html
      .replace('initial-scale=1.0', 'initial-scale=1.0, viewport-fit=cover')
      .replace(/<script src="https:\/\/accounts\.google\.com\/gsi\/client" async defer><\/script>/, '')
      .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, '');
    return context.server ? mobile : mobile.replace(' http://localhost:* ws://localhost:*', '');
  },
  writeBundle({ dir }) {
    if (!dir) return;
    for (const file of [
      'downloads/teacher-ivan-ios.mobileconfig', 'sw.js',
      'design-preview/preview.html', 'design-preview/preview-dark.html',
    ]) {
      rmSync(`${dir}/${file}`, { force: true });
    }
  },
};

export default defineConfig(({ mode }) => ({
  base: '/',
  envPrefix: mode === 'mobile' ? 'TEACHER_IVAN_MOBILE_PUBLIC_' : 'VITE_',
  define: {
    __APP_VERSION__: JSON.stringify(BUILD_VERSION),
  },
  plugins: [react(), versionEmitterPlugin(), ...(mode === 'mobile' ? [mobileHtml] : [])],
  build: {
    outDir: mode === 'mobile' ? 'dist-mobile' : 'dist',
    rollupOptions: {
      output: {
        entryFileNames: 'assets/[name].[hash].js',
        chunkFileNames: 'assets/[name].[hash].js',
        assetFileNames: 'assets/[name].[hash].[ext]',
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
        secure: false,
        ws: true,
      },
    },
  },
}));
