const { withAppBuildGradle, withDangerousMod } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

const SIGNING_MARKER = 'danteHasReleaseKeystore';
const PROGUARD_MARKER = '# Dante Cut native engine';

const DEFAULT_SIGNING_CONFIGS = `    signingConfigs {
        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }
    }`;

const STANDALONE_SIGNING_CONFIGS = `    def danteBotKeystoreProps = file('/cursor/stores/bot/dante-cut-keystore.properties')
    def danteBotProps = new Properties()
    if (danteBotKeystoreProps.exists()) {
        danteBotKeystoreProps.withInputStream { danteBotProps.load(it) }
    }
    def danteReleaseStoreFile = findProperty('DANCUT_STORE_FILE') ?: System.getenv('DANCUT_STORE_FILE') ?: danteBotProps.getProperty('storeFile')
    def danteReleaseStorePassword = findProperty('DANCUT_STORE_PASSWORD') ?: System.getenv('DANCUT_STORE_PASSWORD') ?: danteBotProps.getProperty('storePassword')
    def danteReleaseKeyAlias = findProperty('DANCUT_KEY_ALIAS') ?: System.getenv('DANCUT_KEY_ALIAS') ?: danteBotProps.getProperty('keyAlias')
    def danteReleaseKeyPassword = findProperty('DANCUT_KEY_PASSWORD') ?: System.getenv('DANCUT_KEY_PASSWORD') ?: danteBotProps.getProperty('keyPassword')
    def ${SIGNING_MARKER} = danteReleaseStoreFile && danteReleaseStorePassword && danteReleaseKeyAlias && danteReleaseKeyPassword

    signingConfigs {
        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }
        release {
            if (${SIGNING_MARKER}) {
                storeFile file(danteReleaseStoreFile)
                storePassword danteReleaseStorePassword
                keyAlias danteReleaseKeyAlias
                keyPassword danteReleaseKeyPassword
            }
        }
    }`;

const PROGUARD_RULES = `
${PROGUARD_MARKER}
-keep class expo.modules.dantemediaengine.** { *; }
-keep class androidx.media3.** { *; }
-dontwarn androidx.media3.**
-keep class com.facebook.react.** { *; }
-keep class com.facebook.hermes.** { *; }
-keep class expo.modules.** { *; }
-keep class org.vosk.** { *; }
-keep class com.sun.jna.** { *; }
-keepclassmembers class * extends com.sun.jna.** { public *; }
-keep class com.google.mlkit.** { *; }
-keep class com.google.android.gms.** { *; }
-dontwarn org.vosk.**
-dontwarn com.sun.jna.**
-dontwarn com.google.mlkit.**
`;

function applyStandaloneSigning(contents) {
  if (!contents.includes(SIGNING_MARKER)) {
    if (!contents.includes(DEFAULT_SIGNING_CONFIGS)) {
      throw new Error('withStandaloneRelease could not find the default signingConfigs block');
    }
    contents = contents.replace(DEFAULT_SIGNING_CONFIGS, STANDALONE_SIGNING_CONFIGS);
  }

  const releaseSigning = `signingConfig ${SIGNING_MARKER} ? signingConfigs.release : signingConfigs.debug`;
  contents = contents.replace(
    /(buildTypes \{\s*debug \{\s*)signingConfig [^\n]+/,
    '$1signingConfig signingConfigs.debug'
  );
  const replaced = contents.replace(
    /(buildTypes \{[\s\S]*?\n        release \{[\s\S]*?)signingConfig [^\n]+/,
    `$1${releaseSigning}`
  );
  if (!replaced.includes(releaseSigning)) {
    throw new Error('withStandaloneRelease could not find the release signingConfig');
  }
  contents = replaced;

  contents = contents.replace(
    /def enableShrinkResources = findProperty\('android.enableShrinkResourcesInReleaseBuilds'\) \?: 'false'/,
    "def enableShrinkResources = findProperty('android.enableShrinkResourcesInReleaseBuilds') ?: 'true'"
  );
  contents = contents.replace(
    /shrinkResources enableShrinkResources\.toBoolean\(\)/,
    'shrinkResources true'
  );
  if (!contents.includes('minifyEnabled true') && contents.includes('minifyEnabled enableMinifyInReleaseBuilds')) {
    contents = contents.replace('minifyEnabled enableMinifyInReleaseBuilds', 'minifyEnabled true');
  }

  return contents;
}

/**
 * Phone-installable standalone APKs:
 * - embed the JS bundle in debug as well as release
 * - sign release with the debug keystore when no release keystore is configured
 * - keep Dante / Media3 / Expo native classes through R8
 */
function withStandaloneRelease(config) {
  config = withAppBuildGradle(config, (mod) => {
    if (mod.modResults.language !== 'groovy') {
      throw new Error('withStandaloneRelease expected a Groovy app/build.gradle');
    }
    if (!mod.modResults.contents.includes('debuggableVariants = []')) {
      mod.modResults.contents = mod.modResults.contents.replace(
        '// debuggableVariants = ["liteDebug", "prodDebug"]',
        'debuggableVariants = []'
      );
    }
    mod.modResults.contents = applyStandaloneSigning(mod.modResults.contents);
    return mod;
  });

  return withDangerousMod(config, [
    'android',
    async (mod) => {
      const file = path.join(mod.modRequest.platformProjectRoot, 'app/proguard-rules.pro');
      let contents = fs.readFileSync(file, 'utf8');
      if (!contents.includes(PROGUARD_MARKER)) {
        contents = `${contents.trimEnd()}\n${PROGUARD_RULES}`;
        fs.writeFileSync(file, contents);
      }
      const gradleProps = path.join(mod.modRequest.platformProjectRoot, 'gradle.properties');
      if (fs.existsSync(gradleProps)) {
        let props = fs.readFileSync(gradleProps, 'utf8');
        if (!props.includes('android.enableMinifyInReleaseBuilds=true')) {
          props = `${props.trimEnd()}\nandroid.enableMinifyInReleaseBuilds=true\n`;
        }
        if (props.includes('android.enableShrinkResourcesInReleaseBuilds=')) {
          props = props.replace(/android\.enableShrinkResourcesInReleaseBuilds=.*/g, 'android.enableShrinkResourcesInReleaseBuilds=true');
        } else {
          props = `${props.trimEnd()}\nandroid.enableShrinkResourcesInReleaseBuilds=true\n`;
        }
        fs.writeFileSync(gradleProps, props);
      }
      return mod;
    },
  ]);
}

module.exports = withStandaloneRelease;
