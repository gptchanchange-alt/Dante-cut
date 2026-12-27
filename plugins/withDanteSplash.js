const { withDangerousMod } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

const DENSITIES = ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'];
const SPLASH_BG = '#0B0D10';

/**
 * Replace the Expo placeholder splash with the Dante Cut film-strip mark.
 * android/ is generated, so this runs on every prebuild.
 */
function withDanteSplash(config) {
  return withDangerousMod(config, [
    'android',
    async (mod) => {
      const projectRoot = mod.modRequest.projectRoot;
      const resRoot = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/res');
      const source = path.join(projectRoot, 'assets/splash-icon.png');
      if (!fs.existsSync(source)) {
        throw new Error('withDanteSplash expected assets/splash-icon.png');
      }

      for (const density of DENSITIES) {
        const dest = path.join(resRoot, `drawable-${density}/splashscreen_logo.png`);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.copyFileSync(source, dest);
      }

      const colorsPath = path.join(resRoot, 'values/colors.xml');
      let colors = fs.readFileSync(colorsPath, 'utf8');
      if (colors.includes('name="splashscreen_background"')) {
        colors = colors.replace(
          /<color name="splashscreen_background">[^<]*<\/color>/,
          `<color name="splashscreen_background">${SPLASH_BG}</color>`
        );
      } else {
        colors = colors.replace(
          '</resources>',
          `  <color name="splashscreen_background">${SPLASH_BG}</color>\n</resources>`
        );
      }
      fs.writeFileSync(colorsPath, colors);
      return mod;
    },
  ]);
}

module.exports = withDanteSplash;
