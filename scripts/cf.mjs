delete process.versions.electron;
const { runMain } = await import('../node_modules/cf/dist/index.mjs');
await runMain(process.argv.slice(2));
