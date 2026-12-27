const baseConfig = require('./app.json').expo;

const appVariant = process.env.APP_VARIANT;
const variantSuffix = appVariant === 'hyggewick_devs'
  ? 'devs'
  : appVariant === 'hyggewick_test'
    ? 'test'
    : null;

module.exports = () => ({
  ...baseConfig,
  name: appVariant ?? baseConfig.name,
  ...(variantSuffix === 'test'
    ? {
        runtimeVersion: { policy: 'fingerprint' },
        updates: {
          enabled: true,
          url: `https://u.expo.dev/${baseConfig.extra.eas.projectId}`,
          checkAutomatically: 'ON_LOAD',
          fallbackToCacheTimeout: 0,
        },
      }
    : { updates: { enabled: false } }),
  android: {
    ...baseConfig.android,
    package: variantSuffix
      ? `${baseConfig.android.package}.${variantSuffix}`
      : baseConfig.android.package,
  },
});
