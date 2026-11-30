// Jana version.json untuk website: senarai fail + versi, dibaca oleh app Windows
// supaya ia boleh muat turun versi terbaru dan muat semula sendiri (update live).
// Guna: node site-manifest.mjs <folder-site> <sha>
import fs from 'node:fs';
import path from 'node:path';
const [root, sha] = process.argv.slice(2);
const files = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name !== 'version.json' && !e.name.startsWith('.')) files.push(path.relative(root, p).split(path.sep).join('/'));
  }
})(root);
let ext = '';
try { ext = JSON.parse(fs.readFileSync(path.join(root, 'ext', 'manifest.json'), 'utf8')).version; } catch { /* tiada extension */ }
fs.writeFileSync(path.join(root, 'version.json'), JSON.stringify({ sha, ext, files: files.sort() }, null, 1));
console.log(`version.json: ${files.length} fail, sha ${sha}, extension ${ext}`);
