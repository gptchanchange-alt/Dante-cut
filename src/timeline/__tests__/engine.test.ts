import { formatTimecode, framesToUs, snapUsToFrame } from '../../domain/time';
import { TrackRecord } from '../../domain/types';
import {
  addClip,
  addMarker,
  copyClips,
  createEmptyTimeline,
  deleteClips,
  duplicateClips,
  groupSelected,
  insertClip,
  moveClip,
  pasteClips,
  selectClips,
  setMagnetic,
  setPlayhead,
  splitClip,
  trimClip,
} from '../engine';
import { TimelineHistory } from '../history';

function track(id: string, kind: TrackRecord['kind'], index: number): TrackRecord {
  return {
    id,
    sequence_id: 'seq',
    kind,
    name: id,
    sort_index: index,
    locked: 0,
    hidden: 0,
    muted: 0,
    created_at: 'now',
    updated_at: 'now',
  };
}

function baseTimeline() {
  return createEmptyTimeline({
    projectId: 'prj',
    sequenceId: 'seq',
    fpsNum: 30,
    fpsDen: 1,
    tracks: [track('v1', 'video', 0), track('a1', 'audio', 1), track('t1', 'text', 2)],
  });
}

describe('multi-track timeline engine', () => {
  const frame = framesToUs(1, { fpsNum: 30, fpsDen: 1 });
  const second = framesToUs(30, { fpsNum: 30, fpsDen: 1 });

  it('adds, moves, trims, and splits clips on frame boundaries', () => {
    let state = addClip(baseTimeline(), {
      trackId: 'v1',
      name: 'A',
      startUs: 0,
      durationUs: second,
    });
    const clipId = state.clips[0].id;
    state = moveClip(state, clipId, second);
    expect(state.clips[0].start_us).toBe(second);

    state = trimClip(state, clipId, 'out', second + framesToUs(15, { fpsNum: 30, fpsDen: 1 }));
    expect(state.clips[0].duration_us).toBe(framesToUs(15, { fpsNum: 30, fpsDen: 1 }));

    state = setPlayhead(state, second + framesToUs(5, { fpsNum: 30, fpsDen: 1 }));
    state = splitClip(state, clipId, state.playheadUs);
    expect(state.clips).toHaveLength(2);
    expect(state.clips[0].duration_us + state.clips[1].duration_us).toBe(
      framesToUs(15, { fpsNum: 30, fpsDen: 1 })
    );
    const rate = { fpsNum: 30, fpsDen: 1 };
    expect(state.clips.every((clip) => snapUsToFrame(clip.start_us, rate) === clip.start_us)).toBe(true);
    expect(frame).toBeGreaterThan(0);
  });

  it('supports ripple delete, insert, copy/paste, grouping, snapping, and markers', () => {
    let state = addClip(baseTimeline(), {
      trackId: 'v1',
      name: 'A',
      startUs: 0,
      durationUs: second,
    });
    state = addClip(state, {
      trackId: 'v1',
      name: 'B',
      startUs: second,
      durationUs: second,
    });
    const first = state.clips.find((clip) => clip.name === 'A')!;
    state = deleteClips(state, [first.id], true);
    expect(state.clips).toHaveLength(1);
    expect(state.clips[0].start_us).toBe(0);

    state = insertClip(state, {
      trackId: 'v1',
      name: 'Insert',
      durationUs: second,
      atUs: 0,
    });
    expect(state.clips.find((clip) => clip.name === 'B')!.start_us).toBe(second);

    const clipboard = copyClips(state, [state.clips[0].id]);
    state = pasteClips(state, clipboard, second * 3);
    expect(state.clips.length).toBeGreaterThanOrEqual(3);

    state = selectClips(
      state,
      state.clips.slice(0, 2).map((clip) => clip.id)
    );
    state = groupSelected(state);
    expect(state.clips.filter((clip) => clip.group_id).length).toBe(2);

    state = addMarker(state, second, 'Beat');
    expect(state.markers[0].label).toBe('Beat');

    state = setMagnetic(state, true);
    const starts = state.clips
      .filter((clip) => clip.track_id === 'v1')
      .map((clip) => clip.start_us)
      .sort((a, b) => a - b);
    expect(starts[0]).toBe(0);
  });

  it('undoes and redoes timeline mutations', () => {
    const history = new TimelineHistory();
    const before = addClip(baseTimeline(), {
      trackId: 'v1',
      name: 'A',
      startUs: 0,
      durationUs: second,
    });
    const after = duplicateClips(before, [before.clips[0].id]);
    history.push('duplicate', before, after);
    expect(after.clips).toHaveLength(2);
    const undone = history.undo(after);
    expect(undone.clips).toHaveLength(1);
    const redone = history.redo(undone);
    expect(redone.clips).toHaveLength(2);
  });

  it('formats frame-accurate timecode', () => {
    expect(formatTimecode(0, { fpsNum: 30, fpsDen: 1 })).toBe('00:00:00:00');
    expect(formatTimecode(second, { fpsNum: 30, fpsDen: 1 })).toBe('00:00:01:00');
    expect(formatTimecode(Number.NaN, { fpsNum: 30, fpsDen: 1 })).toBe('00:00:00:00');
  });

  it('refuses edits on locked tracks', () => {
    const state = baseTimeline();
    state.tracks[0].locked = 1;
    expect(() =>
      addClip(state, { trackId: 'v1', name: 'Nope', startUs: 0, durationUs: second })
    ).toThrow(/locked/);
  });
});
