const { withAppBuildGradle } = require('expo/config-plugins');

/**
 * Debug APKs normally skip JS bundling and expect Metro.
 * Dante Cut Phase 1 needs an installable debug APK for device validation
 * on machines that cannot run an emulator.
 */
function withBundleInDebug(config) {
  return withAppBuildGradle(config, (mod) => {
    if (mod.modResults.language !== 'groovy') {
      throw new Error('withBundleInDebug expected a Groovy app/build.gradle');
    }
    if (!mod.modResults.contents.includes('debuggableVariants = []')) {
      mod.modResults.contents = mod.modResults.contents.replace(
        '// debuggableVariants = ["liteDebug", "prodDebug"]',
        'debuggableVariants = []'
      );
    }
    return mod;
  });
}

module.exports = withBundleInDebug;
