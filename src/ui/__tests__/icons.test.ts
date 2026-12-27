/**
 * @jest-environment node
 */

import fs from 'node:fs';
import path from 'node:path';

import { iconForLabel, ROUTE_ICONS, statusIcon, STUDIO_TAB_ICONS } from '../iconMap';

const ROOT = path.join(__dirname, '../../..');

describe('offline vector icons', () => {
  it('maps navigation, transport, studio, and project actions to named icons', () => {
    expect(ROUTE_ICONS.home).toBe('home');
    expect(ROUTE_ICONS.projects).toBe('folder-open');
    expect(ROUTE_ICONS.media).toBe('images');
    expect(ROUTE_ICONS.editor).toBe('film');
    expect(ROUTE_ICONS.timeline).toBe('reorder-three');
    expect(ROUTE_ICONS.studio).toBe('color-wand');
    expect(ROUTE_ICONS.export).toBe('download');
    expect(ROUTE_ICONS.recovery).toBe('refresh');
    expect(ROUTE_ICONS.portability).toBe('archive');
    expect(ROUTE_ICONS.settings).toBe('settings');
    expect(ROUTE_ICONS.das).toBe('shield-checkmark');

    expect(STUDIO_TAB_ICONS.video).toBe('videocam');
    expect(STUDIO_TAB_ICONS.audio).toBe('musical-notes');
    expect(STUDIO_TAB_ICONS.color).toBe('color-palette');

    expect(iconForLabel('Play')).toBe('play');
    expect(iconForLabel('Pause')).toBe('pause');
    expect(iconForLabel('Step -1f')).toBe('play-skip-back');
    expect(iconForLabel('Step +1f')).toBe('play-skip-forward');
    expect(iconForLabel('Undo')).toBe('arrow-undo');
    expect(iconForLabel('Redo')).toBe('arrow-redo');
    expect(iconForLabel('Split')).toBe('cut');
    expect(iconForLabel('Trim in')).toBe('crop');
    expect(iconForLabel('Ripple delete')).toBe('trash');
    expect(iconForLabel('Zoom in')).toBe('expand');
    expect(iconForLabel('Snap on')).toBe('scan');
    expect(iconForLabel('Magnetic on')).toBe('magnet');
    expect(iconForLabel('Lock')).toBe('lock-closed');
    expect(iconForLabel('Hide')).toBe('eye-off');
    expect(iconForLabel('Mute')).toBe('volume-mute');
    expect(iconForLabel('Solo')).toBe('headset');
    expect(iconForLabel('Crop inset')).toBe('crop');
    expect(iconForLabel('Rotate 90')).toBe('sync');
    expect(iconForLabel('Flip H')).toBe('swap-horizontal');
    expect(iconForLabel('Freeze frame')).toBe('snow');
    expect(iconForLabel('Key green')).toBe('color-wand');
    expect(iconForLabel('Record voice-over')).toBe('mic');
    expect(iconForLabel('Extract waveform')).toBe('pulse');
    expect(iconForLabel('Compressor 4:1')).toBe('contract');
    expect(iconForLabel('Duck under video')).toBe('volume-low');
    expect(iconForLabel('Import SRT/VTT')).toBe('chatbox');
    expect(iconForLabel('Import .cube LUT')).toBe('color-fill');
    expect(iconForLabel('Create project')).toBe('add');
    expect(iconForLabel('Import video')).toBe('videocam');
    expect(iconForLabel('Start export')).toBe('download');
    expect(iconForLabel('Retry from beginning')).toBe('refresh');
    expect(iconForLabel('Export .dcpz archive')).toBe('archive');
    expect(statusIcon('VERIFIED')).toBe('checkmark-circle');
    expect(statusIcon('BLOCKED')).toBe('ban');
  });

  it('bundles Ionicons locally with no remote font URL', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as {
      dependencies: Record<string, string>;
    };
    expect(pkg.dependencies['@expo/vector-icons']).toBeTruthy();

    const fontPath = path.join(
      ROOT,
      'node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/Ionicons.ttf'
    );
    const glyphPath = path.join(
      ROOT,
      'node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Ionicons.json'
    );
    expect(fs.existsSync(fontPath)).toBe(true);
    expect(fs.statSync(fontPath).size).toBeGreaterThan(10_000);

    const glyphs = JSON.parse(fs.readFileSync(glyphPath, 'utf8')) as Record<string, number>;
    for (const name of Object.values(ROUTE_ICONS)) {
      expect(glyphs[name]).toBeDefined();
    }
    expect(glyphs[iconForLabel('Play')]).toBeDefined();
    expect(glyphs[iconForLabel('Start export')]).toBeDefined();

    const iconSource = fs.readFileSync(path.join(ROOT, 'src/ui/icons.tsx'), 'utf8');
    expect(iconSource).toContain("@expo/vector-icons");
    expect(iconSource).not.toMatch(/https?:\/\//);
  });

  it('ships a custom Dante Cut launcher instead of the Expo placeholder', () => {
    const icon = path.join(ROOT, 'assets/icon.png');
    const foreground = path.join(ROOT, 'assets/android-icon-foreground.png');
    const splash = path.join(ROOT, 'assets/splash-icon.png');
    expect(fs.existsSync(icon)).toBe(true);
    expect(fs.statSync(icon).size).toBeGreaterThan(1000);
    expect(fs.existsSync(foreground)).toBe(true);
    expect(fs.existsSync(splash)).toBe(true);

    const app = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8')) as {
      expo: { icon: string; android: { adaptiveIcon: { foregroundImage: string } }; plugins: unknown[] };
    };
    expect(app.expo.icon).toBe('./assets/icon.png');
    expect(app.expo.android.adaptiveIcon.foregroundImage).toBe('./assets/android-icon-foreground.png');
    expect(app.expo.plugins).toContain('./plugins/withDanteSplash');
  });
});
