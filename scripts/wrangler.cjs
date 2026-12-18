const fs = require('node:fs');
const path = require('node:path');

const cliPath = path.resolve(__dirname, '../node_modules/wrangler/wrangler-dist/cli.js');
process.argv = [process.argv[0], ...process.argv.slice(2)];
module._compile(fs.readFileSync(cliPath, 'utf8'), cliPath);
