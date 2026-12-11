import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), ['PORT', 'SQUIZ_PUBLIC_URL']);
  const apiPort = env.PORT || '3001';
  const apiTarget = `http://localhost:${apiPort}`;
  return {
    plugins: [react(), tailwindcss(), {
      name: 'keep-live-room-private',
      apply: 'build',
      generateBundle(_options, bundle) {
        for (const asset of Object.values(bundle)) {
          if (asset.type !== 'chunk') continue;
          if (Object.keys(asset.modules).some((id) => /\/src\/(?:shared\/content|server)\//.test(id.replaceAll('\\', '/')))) {
            this.error('The browser bundle imports private room content or server code.');
          }
        }
      },
    }],
    server: {
      host: true,
      port: 5173,
      strictPort: true,
      allowedHosts: env.SQUIZ_PUBLIC_URL ? [new URL(env.SQUIZ_PUBLIC_URL).hostname] : [],
      // The dev server is on the pub LAN. Only serve browser sources and runtime assets.
      fs: mode === 'test' && process.env.VITEST ? undefined : {
        allow: ['index.html', 'public', 'src/client', 'src/shared', 'node_modules'],
        deny: ['.env', '.env.*', '*.{crt,pem,key,p12,pfx,cer,der}', '.npmrc', '.yarnrc.yml',
          '**/.git/**', '**/src/shared/content/**', '**/*.test.*', '**/.vitest-cache/**',
          '**/.vite-temp/**', '**/.vite/vitest/**', '**/.data/**'],
      },
      proxy: {
        '/api': { target: apiTarget, changeOrigin: true },
        '/socket.io': { target: apiTarget, ws: true, changeOrigin: true },
      },
    },
    build: {
      outDir: 'dist/client',
      emptyOutDir: true,
    },
    test: {
      include: ['src/**/*.test.{ts,tsx}', 'tests/**/*.test.ts'],
    },
  };
});
