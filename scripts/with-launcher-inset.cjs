const { withFinalizedMod } = require('expo/config-plugins');
const fs = require('node:fs/promises');
const path = require('node:path');

// Android masks the middle 72 of 108 dp. The original artwork has its own 4% border.
module.exports = config => withFinalizedMod(config, ['android', async mod => {
  const dir = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/res/mipmap-anydpi-v26');
  for (const name of ['ic_launcher.xml', 'ic_launcher_round.xml']) {
    const file = path.join(dir, name);
    const xml = await fs.readFile(file, 'utf8');
    const foreground = '<foreground><inset android:inset="16%" android:drawable="@mipmap/ic_launcher_foreground"/></foreground>';
    await fs.writeFile(file, xml.replace('<foreground android:drawable="@mipmap/ic_launcher_foreground"/>', foreground));
  }
  return mod;
}]);
