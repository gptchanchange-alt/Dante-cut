const { withAndroidStyles } = require('expo/config-plugins');

const BAR_COLOR = '#0B0F14';

function assignItem(style, name, value) {
  style.item = style.item ?? [];
  const existing = style.item.find((item) => item.$?.name === name);
  if (existing) {
    existing._ = value;
    return;
  }
  style.item.push({ $: { name }, _: value });
}

function withDanteSystemBars(config) {
  return withAndroidStyles(config, (mod) => {
    const appTheme = mod.modResults.resources.style?.find((style) => style.$.name === 'AppTheme');
    if (!appTheme) {
      return mod;
    }
    assignItem(appTheme, 'android:statusBarColor', BAR_COLOR);
    assignItem(appTheme, 'android:navigationBarColor', BAR_COLOR);
    assignItem(appTheme, 'android:windowLightStatusBar', 'false');
    assignItem(appTheme, 'android:windowLightNavigationBar', 'false');
    assignItem(appTheme, 'android:windowDrawsSystemBarBackgrounds', 'true');
    assignItem(appTheme, 'android:enforceStatusBarContrast', 'false');
    assignItem(appTheme, 'android:enforceNavigationBarContrast', 'false');
    return mod;
  });
}

module.exports = withDanteSystemBars;
