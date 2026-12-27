const { spawnSync } = require('node:child_process');

// Resolve the same dynamic app config and runtime fingerprint as the test APK.
const message = process.argv.slice(2).join(' ').trim();
if (!message || !process.env.npm_execpath) {
  console.error('Uso: npm run update:test -- "Descripción del cambio"');
  process.exit(1);
}
const result = spawnSync(process.execPath, [
  process.env.npm_execpath, 'exec', '--yes', '--package=eas-cli@28.3.1', '--',
  'eas', 'update', '--platform', 'android', '--channel', 'test',
  '--environment', 'preview', '--message', message,
], {
  env: { ...process.env, APP_VARIANT: 'hyggewick_test' },
  stdio: 'inherit',
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
