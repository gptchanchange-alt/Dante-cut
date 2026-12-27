import { appendAssetsToTimeline } from '../editor/projectFlow';
import { MediaAssetRecord } from '../domain/types';
import { AppSession } from './session';
import { WEB_SAMPLE_ASSETS } from '../web/sampleCatalog';

export async function seedWebDemoIfNeeded(session: AppSession): Promise<void> {
  const existing = await session.projects.listProjects();
  if (existing.length > 0) {
    return;
  }

  const project = await session.projects.createProject({
    name: 'Demo Pantai Senja',
    width: 1920,
    height: 1080,
    fpsNum: 30,
  });

  const imported: MediaAssetRecord[] = [];
  for (const sample of WEB_SAMPLE_ASSETS) {
    imported.push(
      await session.media.importAsset({
        projectId: project.id,
        kind: sample.kind,
        displayName: sample.displayName,
        uri: sample.uri,
        probe: {
          durationUs: sample.durationUs,
          width: sample.width,
          height: sample.height,
          frameRate: sample.frameRate,
          codec: sample.codec,
          audioChannels: sample.audioChannels,
          sampleRate: sample.sampleRate,
          fileSize: sample.fileSize,
          mimeType: sample.mimeType,
          thumbnailPath: sample.thumbnailUri,
        },
      })
    );
  }

  let timeline = await session.projects.loadTimeline(project.id);
  timeline = appendAssetsToTimeline(
    timeline,
    imported.filter((asset) => asset.kind === 'video'),
    'video'
  );
  const audioTrack = timeline.tracks.find((track) => track.kind === 'audio');
  const beat = imported.find((asset) => asset.kind === 'audio');
  if (audioTrack && beat) {
    timeline = appendAssetsToTimeline(timeline, [beat], 'audio');
  }
  await session.projects.saveTimeline(timeline);

  const firstVideo = timeline.clips.find((clip) => clip.media_asset_id === imported[0]?.id);
  await session.studio.upsertTextLayer({
    project_id: project.id,
    clip_id: firstVideo?.id ?? null,
    content: 'Dante Cut Demo',
    font_family: 'Montserrat',
    font_size: 48,
    font_weight: '800',
    color: '#FFFFFF',
    x: 0.5,
    y: 0.82,
    animation_in: 'pudar-halus',
    animation_out: 'pudar-halus',
  });

  await session.projects.updateProjectSettings(project.id, {
    thumbnail_path: WEB_SAMPLE_ASSETS[0].thumbnailUri,
  });
}
