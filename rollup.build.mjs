import { mkdir, readFile, writeFile, cp, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rollup } from 'rollup';
import commonjs from '@rollup/plugin-commonjs';
import resolve from '@rollup/plugin-node-resolve';
import { transform } from 'sucrase';
import postcss from 'postcss';
import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';
import { loadEnv } from 'vite';

const root = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.join(root, 'dist');
const browserEnv = { ...loadEnv('production', root, 'VITE_'), MODE: 'production', PROD: true, DEV: false };

const emptyCssPlugin = {
  name: 'empty-css',
  resolveId(source) {
    return source.endsWith('.css') ? `\0empty-css:${source}` : null;
  },
  load(id) {
    return id.startsWith('\0empty-css:') ? 'export default {};' : null;
  }
};

const sucraseJsxPlugin = {
  name: 'sucrase-jsx',
  transform(code, id) {
    if (!/\.(jsx|js)$/.test(id) || id.includes('node_modules')) return null;

    const result = transform(code, {
      filePath: id,
      production: true,
      jsxRuntime: 'automatic',
      transforms: ['jsx']
    });

    return {
      code: result.code.replaceAll('import.meta.env', JSON.stringify(browserEnv)),
      map: result.sourceMap || null
    };
  }
};

const nodeEnvPlugin = {
  name: 'node-env-production',
  transform(code, id) {
    if (!id.includes('node_modules')) return null;
    return code.includes('process.env.NODE_ENV')
      ? code.replaceAll('process.env.NODE_ENV', JSON.stringify('production'))
      : null;
  }
};

// Rebuild only this generated directory, so old HTML/assets cannot survive a deploy.
await rm(distDir, { recursive: true, force: true });
await mkdir(path.join(distDir, 'assets'), { recursive: true });
await cp(path.join(root, 'public'), distDir, { recursive: true });

const cssInputFile = path.join(root, 'src', 'index.css');
const cssInput = await readFile(cssInputFile, 'utf8');
const cssResult = await postcss([
  tailwindcss(path.join(root, 'tailwind.config.js')),
  autoprefixer()
]).process(cssInput, {
  from: cssInputFile,
  to: path.join(distDir, 'assets', 'index.css')
});
const cssHash = createHash('sha256').update(cssResult.css).digest('hex').slice(0, 12);
const cssOutFile = path.join(distDir, 'assets', `index-${cssHash}.css`);
await writeFile(cssOutFile, cssResult.css);

const bundle = await rollup({
  input: path.join(root, 'src', 'main.jsx'),
  plugins: [
    emptyCssPlugin,
    sucraseJsxPlugin,
    nodeEnvPlugin,
    resolve({
      browser: true,
      extensions: ['.mjs', '.js', '.jsx', '.json'],
      preferBuiltins: false
    }),
    commonjs()
  ],
  treeshake: true,
  onwarn(warning, warn) {
    if (warning.code === 'MODULE_LEVEL_DIRECTIVE') return;
    warn(warning);
  }
});

const { output } = await bundle.write({
  dir: path.join(distDir, 'assets'),
  entryFileNames: '[name]-[hash].js',
  chunkFileNames: '[name]-[hash].js',
  format: 'es',
  sourcemap: false
});
await bundle.close();

const htmlPath = path.join(distDir, 'index.html');
const entry = output.find((item) => item.type === 'chunk' && item.isEntry);
let html = await readFile(path.join(root, 'index.html'), 'utf8');
html = html.replace(/<script type="module" src="\/src\/main\.jsx"><\/script>/, `<script type="module" crossorigin src="/assets/${entry.fileName}"></script>`);
html = html.replace('</head>', `    <link rel="stylesheet" crossorigin href="/assets/${path.basename(cssOutFile)}">\n  </head>`);
await writeFile(htmlPath, html);

console.log(`Built ${output.length} JavaScript chunks with content hashes`);
console.log(`Built ${path.relative(root, cssOutFile)}`);
