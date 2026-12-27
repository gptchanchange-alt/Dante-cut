import { useEffect, useState } from 'react';
import { View } from 'react-native';

import DanteMediaEngine from '../../../modules/dante-media-engine';
import { useAppState } from '../../app/AppState';
import { COLOR_PRESETS, ColorGrade, clampGrade } from '../../color/grade';
import { HSL_HUES } from '../../color/hsl';
import { DEFAULT_COLOR_MANAGEMENT, ColorManagementState, media3ColorMetadata } from '../../color/management';
import { parseCubeLut, validateCubeLut } from '../../color/cubeLut';
import { computeHistogram, computeVectorscope, computeWaveform } from '../../color/scopes';
import { parseStudioJson } from '../../domain/studio';
import { ClipRecord, MediaAssetRecord } from '../../domain/types';
import { persistClipStudio } from '../../studio/studioActions';
import { Button, Card, Row, Subtitle } from '../../ui/primitives';
import { mediaDisplayUri } from '../../ui/mediaUri';
import { colors } from '../../ui/theme';

const GRADE_KEYS: Array<keyof ColorGrade> = [
  'brightness',
  'exposure',
  'contrast',
  'saturation',
  'temperature',
  'tint',
  'highlights',
  'shadows',
  'whites',
  'blacks',
];

export function ColorStudio({
  clip,
  asset,
}: {
  clip: ClipRecord | null;
  asset: MediaAssetRecord | null;
}) {
  const { session, currentProject, timeline, applyTimeline, refreshMedia, run } = useAppState();
  const [management, setManagement] = useState<ColorManagementState>(DEFAULT_COLOR_MANAGEMENT);
  const [histogram, setHistogram] = useState<number[]>([]);
  const [waveformMax, setWaveformMax] = useState(0);
  const [vectorMax, setVectorMax] = useState(0);
  const [scopeNote, setScopeNote] = useState('Sample the current frame to compute scopes from real pixels.');

  useEffect(() => {
    if (!session || !currentProject) return;
    void session.settings.get(`color_management_${currentProject.id}`, JSON.stringify(DEFAULT_COLOR_MANAGEMENT)).then((raw) => {
      try {
        setManagement({ ...DEFAULT_COLOR_MANAGEMENT, ...(JSON.parse(raw) as ColorManagementState), hdrEnabled: false });
      } catch {
        setManagement(DEFAULT_COLOR_MANAGEMENT);
      }
    });
  }, [session, currentProject?.id]);

  if (!session || !currentProject || !timeline) return null;
  if (!clip) {
    return (
      <Card>
        <Subtitle>Select a clip to grade color.</Subtitle>
      </Card>
    );
  }

  const studio = parseStudioJson(clip.studio_json);
  const patch = (next: Parameters<typeof persistClipStudio>[3]) =>
    run(async () => {
      const updated = await persistClipStudio(timeline, clip, session.studio, next);
      await applyTimeline('color', () => updated);
    });

  return (
    <Card>
      <Subtitle>Color Studio · SDR BT.709 working space</Subtitle>
      <Row>
        {GRADE_KEYS.map((key) => (
          <Button
            key={key}
            label={`${key} +`}
            tone="secondary"
            onPress={() => void patch({ colorGrade: clampGrade({ ...studio.colorGrade, [key]: studio.colorGrade[key] + 0.05 }) })}
          />
        ))}
        <Button
          label="WB +"
          tone="secondary"
          onPress={() => void patch({ colorGrade: clampGrade({ ...studio.colorGrade, whiteBalance: studio.colorGrade.whiteBalance + 150 }) })}
        />
        <Button
          label="WB -"
          tone="secondary"
          onPress={() => void patch({ colorGrade: clampGrade({ ...studio.colorGrade, whiteBalance: studio.colorGrade.whiteBalance - 150 }) })}
        />
      </Row>
      <Row>
        {HSL_HUES.map((hue) => (
          <Button
            key={hue}
            label={`${hue} sat +`}
            tone="secondary"
            onPress={() =>
              void patch({
                hsl: {
                  ...studio.hsl,
                  [hue]: { ...studio.hsl[hue], saturation: studio.hsl[hue].saturation + 0.08 },
                },
              })
            }
          />
        ))}
      </Row>
      <Row>
        <Button label="Lift +" tone="secondary" onPress={() => void patch({ wheels: { ...studio.wheels, lift: { r: studio.wheels.lift.r + 0.04, g: studio.wheels.lift.g + 0.04, b: studio.wheels.lift.b + 0.04 } } })} />
        <Button label="Gamma +" tone="secondary" onPress={() => void patch({ wheels: { ...studio.wheels, gamma: { r: studio.wheels.gamma.r + 0.04, g: studio.wheels.gamma.g + 0.04, b: studio.wheels.gamma.b + 0.04 } } })} />
        <Button label="Gain +" tone="secondary" onPress={() => void patch({ wheels: { ...studio.wheels, gain: { r: studio.wheels.gain.r + 0.04, g: studio.wheels.gain.g + 0.04, b: studio.wheels.gain.b + 0.04 } } })} />
        <Button
          label="Curve mid +"
          tone="secondary"
          onPress={() =>
            void patch({
              curves: {
                ...studio.curves,
                master: [
                  { x: 0, y: 0 },
                  { x: 0.5, y: Math.min(1, (studio.curves.master[1]?.y ?? 0.5) + 0.05) },
                  { x: 1, y: 1 },
                ],
              },
            })
          }
        />
      </Row>
      <Row>
        {COLOR_PRESETS.map((preset) => (
          <Button key={preset.id} label={preset.name} tone="secondary" onPress={() => void patch({ colorGrade: preset.grade })} />
        ))}
        <Button label={studio.beforeAfter ? 'Graded view' : 'Before/after split'} tone="secondary" onPress={() => void patch({ beforeAfter: !studio.beforeAfter, beforeAfterSplit: 0.5 })} />
        <Button label="LUT 100%" tone="secondary" onPress={() => void patch({ lutIntensity: 1 })} />
        <Button label="LUT 50%" tone="secondary" onPress={() => void patch({ lutIntensity: 0.5 })} />
        <Button
          label="Import .cube LUT"
          onPress={() =>
            void run(async () => {
              const picked = await DanteMediaEngine.pickDocumentsAsync('*/*', false);
              if (picked.cancelled || !picked.documents[0]) return;
              const document = picked.documents[0];
              const dest = session.files.join(session.files.root, 'dante-cut', 'luts', document.displayName ?? 'look.cube').replace('file://', '');
              const copied = await DanteMediaEngine.copyDocumentAsync(document.uri, dest);
              const text = await DanteMediaEngine.readDocumentAsync(document.uri);
              const parsed = parseCubeLut(text);
              validateCubeLut(parsed);
              await DanteMediaEngine.parseCubeLutAsync(mediaDisplayUri(copied));
              await session.media.importAsset({
                projectId: currentProject.id,
                kind: 'lut',
                displayName: document.displayName ?? parsed.title,
                uri: mediaDisplayUri(copied),
              });
              await refreshMedia();
              const updated = await persistClipStudio(timeline, clip, session.studio, {
                lutPath: mediaDisplayUri(copied),
                lutIntensity: 1,
              });
              await applyTimeline('lut', () => updated);
            })
          }
        />
      </Row>
      <Row>
        {(['bt709', 'bt601', 'srgb'] as const).map((profile) => (
          <Button
            key={profile}
            label={`Source ${profile}`}
            tone={management.source === profile ? 'primary' : 'secondary'}
            onPress={() =>
              void run(async () => {
                const next = { ...management, source: profile, hdrEnabled: false as const };
                setManagement(next);
                await session.settings.set(`color_management_${currentProject.id}`, JSON.stringify(next));
              })
            }
          />
        ))}
        <Button
          label="Output sRGB"
          tone="secondary"
          onPress={() =>
            void run(async () => {
              const next = { ...management, output: { profile: 'srgb' as const, gamma: 2.2, hdr: false as const }, hdrEnabled: false as const };
              setManagement(next);
              await session.settings.set(`color_management_${currentProject.id}`, JSON.stringify(next));
            })
          }
        />
        <Button
          label="Output BT.709"
          tone="secondary"
          onPress={() =>
            void run(async () => {
              const next = { ...management, output: { profile: 'bt709' as const, gamma: 2.4, hdr: false as const }, hdrEnabled: false as const };
              setManagement(next);
              await session.settings.set(`color_management_${currentProject.id}`, JSON.stringify(next));
            })
          }
        />
      </Row>
      <Subtitle>
        Media3 metadata {JSON.stringify(media3ColorMetadata(management))}. HDR remains gated until hardware end-to-end testing.
      </Subtitle>
      <Button
        label="Sample frame scopes"
        disabled={!asset}
        onPress={() =>
          asset &&
          void run(async () => {
            const sampled = await DanteMediaEngine.sampleFrameScopesAsync(asset.uri, timeline.playheadUs, 96);
            const pixels = Uint8Array.from(sampled.pixels);
            const hist = computeHistogram(pixels);
            const wave = computeWaveform(pixels, sampled.width, sampled.height);
            const vector = computeVectorscope(pixels);
            setHistogram(hist.luma);
            setWaveformMax(Math.max(...wave.luma));
            setVectorMax(Math.max(...vector.bins));
            setScopeNote(`Scopes from ${sampled.width}×${sampled.height} sampled pixels at ${sampled.timeUs} µs.`);
          })
        }
      />
      <Subtitle>{scopeNote}</Subtitle>
      {histogram.length ? (
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 48, gap: 1 }}>
          {histogram.filter((_, index) => index % 8 === 0).map((value, index) => (
            <View key={index} style={{ flex: 1, height: Math.max(1, (value / Math.max(1, Math.max(...histogram))) * 48), backgroundColor: colors.accent }} />
          ))}
        </View>
      ) : null}
      {waveformMax > 0 ? <Subtitle>Waveform peak bin {waveformMax.toFixed(0)} · vectorscope peak bin {vectorMax.toFixed(0)}</Subtitle> : null}
    </Card>
  );
}
