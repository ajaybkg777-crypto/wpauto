const { readdirSync } = require('node:fs');
const { join } = require('node:path');
const { execFileSync } = require('node:child_process');

let checked = 0;
function check(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (['node_modules', 'uploads', '.git'].includes(entry.name)) continue;
    const filename = join(directory, entry.name);
    if (entry.isDirectory()) check(filename);
    else if (/\.(js|cjs)$/.test(entry.name)) {
      execFileSync(process.execPath, ['--check', filename], { stdio: 'inherit' });
      checked++;
    }
  }
}
check(join(__dirname, '..'));
console.log(`Syntax checked ${checked} backend files`);
