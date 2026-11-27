import { rollup } from 'rollup';
import { nodeResolve } from '@rollup/plugin-node-resolve';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const p = (...s) => path.join(root, ...s);

const bundle = await rollup({
  input: p('src/main.js'),
  plugins: [nodeResolve({ browser: true })],
});

const { output } = await bundle.generate({ format: 'iife', name: 'SkinEditor' });
let js = output[0].code;
// 内联脚本中不能出现 </script>
js = js.replace(/<\/script/gi, '<\\/script');

const css = await fs.readFile(p('src/style.css'), 'utf8');
let html = await fs.readFile(p('index.html'), 'utf8');

html = html.replace(
  /<link rel="stylesheet" href="\.\/src\/style\.css"\s*\/?>/,
  `<style>\n${css}\n</style>`
);
html = html.replace(
  /<script type="module" src="\.\/src\/main\.js"><\/script>/,
  `<script>\n!function(){${js}}();\n</script>`
);

await fs.mkdir(p('dist'), { recursive: true });
await fs.writeFile(p('dist/index.html'), html, 'utf8');
await bundle.close();

const kb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(0);
console.log(`✓ dist/index.html 已生成（${kb} KB，单文件离线可用）`);
