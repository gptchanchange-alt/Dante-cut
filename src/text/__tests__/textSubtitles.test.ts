/**
 * @jest-environment node
 */

import { migrateDatabase } from '../../db/migrate';
import { NodeSqlClient } from '../../db/nodeClient';
import { StudioService } from '../../studio/studioService';
import { activeKaraokeIndex, parseSrt, parseVtt, serializeSrt, serializeVtt } from '../../subtitles/srtVtt';
import { evaluateTextAnimation, TEXT_TEMPLATES } from '../animation';

const SRT = `1
00:00:00,000 --> 00:00:02,000
Hello world

2
00:00:02,000 --> 00:00:04,000
Second cue
`;

const VTT = `WEBVTT

00:00:00.000 --> 00:00:02.000
Hello world

00:00:02.000 --> 00:00:04.000
Second cue
`;

describe('Text and Subtitle Studio', () => {
  it('round-trips SRT and VTT including cue text that contains periods', () => {
    const srtCues = parseSrt(SRT);
    expect(srtCues).toHaveLength(2);
    expect(srtCues[0].content).toBe('Hello world');
    const roundTrip = parseSrt(serializeSrt(srtCues));
    expect(roundTrip[1].content).toBe('Second cue');
    expect(roundTrip[0].endUs).toBe(2_000_000);

    const vttCues = parseVtt(VTT);
    expect(vttCues[0].startUs).toBe(0);
    const vttAgain = parseVtt(serializeVtt(vttCues));
    expect(vttAgain[1].content).toBe('Second cue');
    const dotted = parseVtt(`WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nVersion 1.2 is ready.\n`);
    expect(dotted[0].content).toBe('Version 1.2 is ready.');
  });

  it('evaluates text animations against the playhead and exposes templates', () => {
    expect(TEXT_TEMPLATES.map((template) => template.id)).toEqual(['title', 'lower-third', 'caption']);
    const fadeIn = evaluateTextAnimation({
      animationIn: 'fade',
      animationOut: 'none',
      playheadUs: 200_000,
      startUs: 0,
      endUs: 2_000_000,
      contentLength: 10,
    });
    expect(fadeIn.opacity).toBeCloseTo(0.5);
    const typed = evaluateTextAnimation({
      animationIn: 'typewriter',
      animationOut: 'none',
      playheadUs: 200_000,
      startUs: 0,
      endUs: 2_000_000,
      contentLength: 10,
    });
    expect(typed.visibleChars).toBe(5);
    const popped = evaluateTextAnimation({
      animationIn: 'pop',
      animationOut: 'fade',
      playheadUs: 1_800_000,
      startUs: 0,
      endUs: 2_000_000,
      contentLength: 4,
    });
    expect(popped.opacity).toBeLessThan(1);
  });

  it('highlights karaoke words from playhead timing and persists subtitle rows', async () => {
    const cues = parseSrt(SRT);
    expect(activeKaraokeIndex(cues[0], 100_000)).toBe(0);
    expect(activeKaraokeIndex(cues[0], 1_500_000)).toBe(1);

    const db = new NodeSqlClient();
    await migrateDatabase(db);
    await db.run(
      `INSERT INTO projects (id, name, width, height, fps_num, fps_den, sample_rate, thumbnail_path, duration_us, schema_version, created_at, updated_at, last_opened_at, notes)
       VALUES ('prj', 'A', 1920, 1080, 30, 1, 48000, NULL, 0, 2, 'now', 'now', 'now', NULL)`
    );
    await db.run(
      `INSERT INTO sequences (id, project_id, name, is_root, duration_us, created_at, updated_at)
       VALUES ('seq', 'prj', 'Main', 1, 0, 'now', 'now')`
    );
    const studio = new StudioService(db);
    await studio.replaceSubtitles(
      'prj',
      'seq',
      cues.map((cue) => ({
        start_us: cue.startUs,
        end_us: cue.endUs,
        content: cue.content,
        style_json: JSON.stringify({ color: '#FFFFFF', highlight: '#7CDBD5' }),
        karaoke_json: JSON.stringify(cue.karaoke),
      }))
    );
    const stored = await studio.listSubtitles('prj');
    expect(stored).toHaveLength(2);
    const layer = await studio.upsertTextLayer({
      project_id: 'prj',
      content: 'Title',
      animation_in: 'slide-up',
      font_family: 'sans-serif',
    });
    expect((await studio.listTextLayers('prj'))[0].id).toBe(layer.id);
    await db.close();
  });
});
