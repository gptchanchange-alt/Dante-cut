/**
 * @jest-environment node
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.join(__dirname, '../../..');

describe('consumer navigation', () => {
  it('removes the ten-tab developer bar from the app shell', () => {
    const source = fs.readFileSync(path.join(ROOT, 'src/app/AppRoot.tsx'), 'utf8');
    expect(source).toContain('HomeScreen');
    expect(source).toContain('EditorWorkspace');
    expect(source).toContain('SettingsScreen');
    expect(source).not.toContain('phonePrimary');
    expect(source).not.toContain('ROUTES');
    expect(source).not.toContain('DasScreen');
  });

  it('keeps DAS available only from collapsed developer settings', () => {
    const settings = fs.readFileSync(path.join(ROOT, 'src/screens/SettingsScreen.tsx'), 'utf8');
    expect(settings).toContain('Info Pengembang');
    expect(settings).toContain('DasScreen');
    expect(settings).toContain('Simpan Otomatis');
    expect(settings).toContain('15 detik');
    expect(settings).toContain('256 MB');
    expect(settings).toContain('Proxy Otomatis (Video >1080p / 60fps)');
    expect(settings).toContain('Bersihkan Cache');
    expect(settings).not.toContain('milliseconds');
    expect(settings).not.toContain('in bytes');
  });
});
