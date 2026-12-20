/** Bundle eval/page-entry.ts into one IIFE the driver can inject into a YouTube tab. */
import { build } from 'esbuild';

await build({
  entryPoints: ['eval/page-entry.ts'],
  bundle: true,
  format: 'iife',
  target: 'chrome138',
  outfile: 'eval/.build/page.js',
  minify: false,
  legalComments: 'none',
});
console.log('eval/.build/page.js');
