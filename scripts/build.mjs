import { build } from 'esbuild'
import { mkdir, copyFile } from 'node:fs/promises'

await mkdir('.local/web', { recursive: true })
await build({
  entryPoints: ['ui/app.tsx'],
  bundle: true,
  minify: true,
  outdir: '.local/web',
  target: 'es2022',
  jsx: 'automatic',
  legalComments: 'eof',
  define: { 'process.env.NODE_ENV': '"production"' },
})
for (const name of ['index.html', 'logo.svg']) await copyFile('ui/' + name, '.local/web/' + name)
