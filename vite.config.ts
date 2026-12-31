import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import {createRequire} from 'module';
import path from 'path';
import {defineConfig} from 'vite';

const require = createRequire(import.meta.url);

export default defineConfig(() => {
  const isJ2Prime = process.env.VITE_J2_PRIME === '1' || process.env.VITE_SUPER_OPT === '1';
  return {
    ...(isJ2Prime
      ? {
          esbuild: {
            drop: ['debugger'] as ('debugger')[],
            pure: ['console.log', 'console.debug'],
          },
          build: {
            target: ['es2020', 'chrome80'],
            minify: 'esbuild' as const,
            sourcemap: false,
            assetsInlineLimit: 2048,
            cssCodeSplit: true,
          },
        }
      : {}),
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
          if (isJ2Prime && fs.existsSync(distDir)) {
            const {processDistCss} = require('./scripts/compat-css-android.cjs');
            processDistCss(distDir);
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
