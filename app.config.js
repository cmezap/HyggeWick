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
  android: {
    ...baseConfig.android,
    package: variantSuffix
      ? `${baseConfig.android.package}.${variantSuffix}`
      : baseConfig.android.package,
  },
});
