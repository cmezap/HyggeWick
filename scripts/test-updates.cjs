const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const eas = require('../eas.json');

function resolveProfile(profile) {
  const config = execFileSync(process.execPath, ['-e', 'console.log(JSON.stringify(require("./app.config.js")()))'], {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, APP_VARIANT: profile.env?.APP_VARIANT ?? '' },
    encoding: 'utf8',
  });
  return JSON.parse(config);
}

test('only the Android test variant opts into EAS Update', () => {
  const profile = eas.build.hyggewick_test;
  const config = resolveProfile(profile);
  assert.equal(profile.channel, 'test');
  assert.equal(profile.environment, 'preview');
  assert.equal(config.android.package, 'com.hyggewick.app.test');
  assert.equal(config.updates.enabled, true);
  assert.equal(config.updates.url, 'https://u.expo.dev/' + config.extra.eas.projectId);
  assert.equal(config.updates.checkAutomatically, 'ON_LOAD');
  assert.equal(config.runtimeVersion.policy, 'fingerprint');
  for (const [name, other] of Object.entries(eas.build)) {
    if (name === 'hyggewick_test') continue;
    assert.equal(resolveProfile(other).updates.enabled, false);
    assert.notEqual(other.channel, profile.channel);
  }
});

test('test update command resolves the test variant even from a dev shell, without publishing', () => {
  const script = require.resolve('./update-test.cjs');
  const args = execFileSync(process.execPath, ['-e', `
    require('node:child_process').spawnSync = (_, argv, options) => {
      console.log(JSON.stringify([options.env.APP_VARIANT, ...argv]));
      return {status: 0};
    };
    process.argv = ['node', 'update-test.cjs', 'Cambio de estante'];
    require(${JSON.stringify(script)});
  `], { env: { ...process.env, npm_execpath: 'mock', APP_VARIANT: 'hyggewick_devs' }, encoding: 'utf8' });
  const [variant, ...argv] = JSON.parse(args);
  const profile = eas.build.hyggewick_test;
  assert.equal(variant, profile.env.APP_VARIANT);
  assert.deepEqual(argv.slice(argv.indexOf('eas')), ['eas', 'update', '--platform', 'android',
    '--channel', profile.channel, '--environment', profile.environment, '--message', 'Cambio de estante']);
});
