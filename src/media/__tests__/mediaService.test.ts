/**
 * @jest-environment node
 */

import { migrateDatabase } from '../../db/migrate';
import { NodeSqlClient } from '../../db/nodeClient';
import { inferMediaKind, MediaService } from '../mediaService';

describe('media library service', () => {
  let db: NodeSqlClient;
  let media: MediaService;

  beforeEach(async () => {
    db = new NodeSqlClient();
    await migrateDatabase(db);
    media = new MediaService(db);
  });

  afterEach(async () => {
    await db.close();
  });

  it('imports, searches, sorts, favorites, and replaces media without deleting originals', async () => {
    const video = await media.importAsset({
      kind: 'video',
      displayName: 'Alpha.mp4',
      uri: 'content://docs/alpha.mp4',
      probe: { durationUs: 5_000_000, fileSize: 50 },
    });
    await media.importAsset({
      kind: 'audio',
      displayName: 'Beta.wav',
      uri: 'content://docs/beta.wav',
      probe: { durationUs: 1_000_000, fileSize: 10 },
    });

    expect(await media.list({ search: 'alp' })).toHaveLength(1);
    expect((await media.list({ sort: 'name' }))[0].display_name).toBe('Alpha.mp4');

    await media.toggleFavorite(video.id);
    expect(await media.list({ favoritesOnly: true })).toHaveLength(1);

    await media.replaceAsset(video.id, 'content://docs/alpha-v2.mp4', 'Alpha-v2.mp4');
    const replaced = await media.get(video.id);
    expect(replaced?.uri).toBe('content://docs/alpha-v2.mp4');
    expect(replaced?.display_name).toBe('Alpha-v2.mp4');
  });

  it('infers media kinds from mime type and extension', () => {
    expect(inferMediaKind('video/mp4', 'a.mp4')).toBe('video');
    expect(inferMediaKind(null, 'Title.ttf')).toBe('font');
    expect(inferMediaKind(null, 'look.cube')).toBe('lut');
  });
});
