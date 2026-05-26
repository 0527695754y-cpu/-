const fs = require('fs');
const path = require('path');

function search(dir) {
  const files = fs.readdirSync(dir);
  for (const f of files) {
    const full = path.join(dir, f);
    if (fs.statSync(full).isDirectory()) {
      if (!['.bin', '.cache', 'core-js'].includes(f)) {
        search(full);
      }
    } else if (f.endsWith('.js') || f.endsWith('.ts') || f.endsWith('.cjs') || f.endsWith('.mjs')) {
      const txt = fs.readFileSync(full, 'utf8');
      if (txt.includes('window.fetch =') || txt.includes('global.fetch =') || txt.includes('globalThis.fetch =')) {
        console.log("FOUND IN", full);
      }
    }
  }
}

search('node_modules');
