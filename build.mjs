// Bundles the React parts (glass bar, background) into vendor/, so the site itself needs no build step.
import { build } from 'esbuild';

await build({
  entryPoints: ['glass/tabbar.jsx'],
  outfile: 'vendor/tabbar.js',
  bundle: true,
  minify: true,
  format: 'esm',
  jsx: 'automatic',
  target: 'safari15',
  define: { 'process.env.NODE_ENV': '"production"' },
  legalComments: 'eof',
  banner: { js: '/* Includes GlassSurface and PixelSnow from React Bits (MIT + Commons Clause), see glass/LICENSE-react-bits.md */' },
});
