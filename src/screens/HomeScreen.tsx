import { useEffect, useMemo, useState } from 'react';
import { Alert, Image, Modal, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';

import { useAppState } from '../app/AppState';
import { appendAssetsToTimeline } from '../editor/projectFlow';
import { importAssetsFromSaf } from '../media/importMedia';
import { detectAspectRatio, projectSizeForAspect } from '../export/aspect';
import { exportProjectArchive } from '../portability/actions';
import { persistTemplateProject } from '../templates/apply';
import { OFFLINE_TEMPLATES, TEMPLATE_CATEGORIES, TemplateCategory, templateDurationUs } from '../templates/catalog';
import { formatDuration, formatResolutionBadge } from '../ui/format';
import { AppIcon } from '../ui/icons';
import { IconName } from '../ui/iconMap';
import { Field } from '../ui/primitives';
import { mediaDisplayUri } from '../ui/mediaUri';
import { useSafeAreaPadding } from '../ui/safeArea';
import { colors } from '../ui/theme';
import { MediaLibraryScreen } from './MediaLibraryScreen';
import { SettingsScreen } from './SettingsScreen';

type HomeTab = 'edit' | 'template' | 'library' | 'settings';

const QUICK_TOOLS: Array<{ id: string; label: string; icon: IconName }> = [
  { id: 'autocut', label: 'AutoCut', icon: 'cut' },
  { id: 'cutout', label: 'Hapus Latar', icon: 'scan' },
  { id: 'subtitle', label: 'Subtitle', icon: 'chatbox' },
  { id: 'lut', label: 'Filter & LUT', icon: 'color-filter' },
  { id: 'stabilize', label: 'Stabilkan', icon: 'locate' },
  { id: 'silence', label: 'Potong Hening', icon: 'volume-mute' },
  { id: 'cover', label: 'Sampul', icon: 'image' },
  { id: 'splitAudio', label: 'Pisah Audio', icon: 'musical-notes' },
  { id: 'proxy', label: 'Proxy', icon: 'flash' },
];

export function HomeScreen() {
  const { session, projects, refreshProjects, openProject, setRoute, run } = useAppState();
  const [tab, setTab] = useState<HomeTab>('edit');
  const [menuId, setMenuId] = useState<string | null>(null);
  const [rename, setRename] = useState('');
  const [category, setCategory] = useState<TemplateCategory | 'Semua'>('Semua');
  const [recoverId, setRecoverId] = useState<string | null>(null);
  const menuProject = projects.find((project) => project.id === menuId) ?? null;
  const templates = useMemo(
    () => (category === 'Semua' ? OFFLINE_TEMPLATES : OFFLINE_TEMPLATES.filter((item) => item.category === category)),
    [category]
  );
  useEffect(() => {
    if (!session) return;
    void (async () => {
      const latest = projects[0];
      if (!latest) return;
      const autosave = session.files.join(session.files.root, 'dante-cut', 'projects', latest.id, 'autosave.dcp');
      const dirty = (await session.settings.get('clean_shutdown', '1')) !== '1';
      if (dirty && (await session.files.exists(autosave))) {
        setRecoverId(latest.id);
      }
    })();
  }, [session, projects]);

  const { width } = useWindowDimensions();
  const desktop = width > 768;
  const safe = useSafeAreaPadding();
  const recent = projects.slice(0, 12);

  const createAndOpen = (withMedia: boolean, pendingTool?: string) =>
    run(async () => {
      if (!session) return;
      const resolution = await session.settings.get('default_resolution', '1080p');
      const project = await session.projects.createProject({
        name: 'Video Baru',
        width: resolution === '720p' ? 1280 : 1920,
        height: resolution === '720p' ? 720 : 1080,
        fpsNum: 30,
      });
      await openProject(project.id);
      if (withMedia) {
        const assets = await importAssetsFromSaf(session.media, pendingTool === 'splitAudio' ? 'audio' : 'visual', project.id);
        if (assets.length > 0) {
          const timeline = await session.projects.loadTimeline(project.id);
          const next = appendAssetsToTimeline(timeline, assets, pendingTool === 'splitAudio' ? 'audio' : 'video');
          await session.projects.saveTimeline(next);
          if (assets[0].thumbnail_path) {
            await session.projects.updateProjectSettings(project.id, { thumbnail_path: assets[0].thumbnail_path });
          }
          const firstVideo = assets.find((asset) => asset.kind === 'video' && asset.width && asset.height);
          if (firstVideo?.width && firstVideo.height) {
            await session.projects.updateProjectSettings(project.id, projectSizeForAspect(detectAspectRatio(firstVideo.width, firstVideo.height)));
          }
        }
      }
      if (pendingTool) {
        await session.settings.set(`pending_tool_${project.id}`, pendingTool);
      }
      await refreshProjects();
      await openProject(project.id);
      setRoute('editor');
    });

  const openExisting = (projectId: string, pendingTool?: string) =>
    run(async () => {
      if (!session) return;
      if (pendingTool) await session.settings.set(`pending_tool_${projectId}`, pendingTool);
      await openProject(projectId);
      setRoute('editor');
    });

  const useTemplate = (templateId: string) =>
    run(async () => {
      if (!session) return;
      const template = OFFLINE_TEMPLATES.find((item) => item.id === templateId);
      if (!template) return;
      const project = await session.projects.createProject({
        name: template.name,
        width: template.width,
        height: template.height,
        fpsNum: 30,
      });
      const assets = await importAssetsFromSaf(session.media, 'visual', project.id);
      if (assets.length === 0) {
        await session.projects.deleteProject(project.id);
        await refreshProjects();
        return;
      }
      await persistTemplateProject({
        projects: session.projects,
        studio: session.studio,
        projectId: project.id,
        template,
        assets,
      });
      if (assets[0]?.thumbnail_path) {
        await session.projects.updateProjectSettings(project.id, { thumbnail_path: assets[0].thumbnail_path });
      }
      await refreshProjects();
      await openProject(project.id);
      setRoute('editor');
    });

  const launchTool = (toolId: string) => {
    const latest = projects[0];
    if (toolId === 'cover' && latest) {
      void openExisting(latest.id, toolId);
      return;
    }
    void createAndOpen(toolId !== 'subtitle', toolId);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ flex: 1, paddingTop: safe.top + 8 }}>
        {tab === 'settings' ? (
          <SettingsScreen embedded />
        ) : tab === 'library' ? (
          <MediaLibraryScreen />
        ) : (
          <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24, gap: 16, alignItems: desktop ? 'center' : 'stretch' }}>
            <View style={{ width: '100%', maxWidth: desktop ? 920 : undefined, gap: 16 }}>
              {tab === 'edit' ? (
                <>
                  <View style={{ borderRadius: 22, padding: 18, backgroundColor: '#102026', borderWidth: 1, borderColor: '#1E3A40', gap: 10 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <AppIcon name="film" size={22} color={colors.accent} />
                      <Text style={{ color: colors.text, fontWeight: '800', fontSize: 24, flex: 1 }}>Dante Cut</Text>
                    </View>
                    <Text style={{ color: colors.muted, fontSize: 13 }}>Editor video offline. Semua proses tetap di perangkat.</Text>
                    <View style={{ alignSelf: 'flex-start', backgroundColor: 'rgba(6,182,212,0.16)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 }}>
                      <Text style={{ color: '#67E8F9', fontWeight: '800', fontSize: 12 }}>100% Offline • Tanpa Watermark</Text>
                    </View>
                  </View>

                  <View style={{ flexDirection: 'row', gap: 12 }}>
                    <Pressable
                      onPress={() => void createAndOpen(true)}
                      accessibilityLabel="+ Video Baru"
                      style={{ flex: 1, minHeight: 92, borderRadius: 20, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', padding: 12 }}
                    >
                      <Text style={{ color: colors.accentText, fontWeight: '800', fontSize: 18 }}>+ Video Baru</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setTab('template')}
                      accessibilityLabel="Template"
                      style={{ flex: 1, minHeight: 92, borderRadius: 20, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', padding: 12 }}
                    >
                      <Text style={{ color: colors.text, fontWeight: '800', fontSize: 18 }}>Template</Text>
                    </Pressable>
                  </View>

                  <View style={{ gap: 10 }}>
                    <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>Proyek Terbaru</Text>
                    {recent.length === 0 ? (
                      <Text style={{ color: colors.muted }}>Belum ada proyek. Ketuk Video Baru untuk mulai.</Text>
                    ) : (
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                        {recent.map((project) => (
                          <Pressable
                            key={project.id}
                            onPress={() => void openExisting(project.id)}
                            onLongPress={() => {
                              setMenuId(project.id);
                              setRename(project.name);
                            }}
                            style={{ width: 168, backgroundColor: colors.panel, borderRadius: 16, overflow: 'hidden' }}
                          >
                            <View style={{ height: 88, backgroundColor: colors.panelAlt }}>
                              {project.thumbnail_path ? (
                                <Image source={{ uri: mediaDisplayUri(project.thumbnail_path) }} style={{ width: 168, height: 88 }} />
                              ) : (
                                <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                                  <AppIcon name="film" size={22} color={colors.muted} />
                                </View>
                              )}
                              <View style={{ position: 'absolute', left: 8, bottom: 8, backgroundColor: 'rgba(0,0,0,0.7)', borderRadius: 8, paddingHorizontal: 6, paddingVertical: 2 }}>
                                <Text style={{ color: '#fff', fontSize: 10, fontWeight: '800' }}>{formatDuration(project.duration_us)}</Text>
                              </View>
                            </View>
                            <View style={{ padding: 10, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                              <View style={{ flex: 1 }}>
                                <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '800' }}>{project.name}</Text>
                                <Text numberOfLines={1} style={{ color: colors.muted, fontSize: 11 }}>{formatResolutionBadge(project.width, project.height, project.fps_num, project.fps_den)}</Text>
                              </View>
                              <Text style={{ color: colors.muted, fontSize: 18 }}>›</Text>
                            </View>
                          </Pressable>
                        ))}
                      </ScrollView>
                    )}
                  </View>

                  <View style={{ gap: 10 }}>
                    <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>Alat Cepat</Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                      {QUICK_TOOLS.map((tool) => (
                        <Pressable
                          key={tool.id}
                          onPress={() => launchTool(tool.id)}
                          accessibilityLabel={tool.label}
                          style={{ width: '31%', minHeight: 84, borderRadius: 16, backgroundColor: colors.panel, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 8 }}
                        >
                          <AppIcon name={tool.icon} size={22} color={colors.accent} />
                          <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '700', fontSize: 12 }}>{tool.label}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                </>
              ) : (
                <TemplatePane category={category} setCategory={setCategory} templates={templates} onUse={useTemplate} />
              )}
            </View>
          </ScrollView>
        )}
      </View>

      <Modal visible={Boolean(recoverId)} transparent animationType="fade" onRequestClose={() => setRecoverId(null)}>
        <View style={{ flex: 1, backgroundColor: '#000000aa', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <View style={{ backgroundColor: colors.panel, borderRadius: 16, padding: 16, gap: 12, width: '100%' }}>
            <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>Pulihkan proyek terakhir</Text>
            <Text style={{ color: colors.muted }}>Sesi sebelumnya berhenti sebelum ditutup. Pulihkan suntingan terakhir?</Text>
            <Pressable
              onPress={() => {
                const id = recoverId;
                setRecoverId(null);
                if (id) void openExisting(id);
              }}
              style={{ backgroundColor: colors.accent, borderRadius: 12, padding: 12, alignItems: 'center' }}
            >
              <Text style={{ color: colors.accentText, fontWeight: '800' }}>Pulihkan</Text>
            </Pressable>
            <Pressable onPress={() => setRecoverId(null)} style={{ padding: 8, alignItems: 'center' }}>
              <Text style={{ color: colors.muted }}>Nanti</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <View style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: '#0C1014', paddingBottom: safe.bottom, paddingTop: 8 }}>
        {([
          ['edit', 'Edit', 'cut'],
          ['template', 'Template', 'albums'],
          ['library', 'Pustaka', 'images'],
          ['settings', 'Pengaturan', 'settings'],
        ] as Array<[HomeTab, string, IconName]>).map(([id, label, icon]) => (
          <Pressable key={id} onPress={() => setTab(id)} accessibilityLabel={label} style={{ flex: 1, alignItems: 'center', gap: 4, paddingVertical: 4 }}>
            <AppIcon name={icon} size={22} color={tab === id ? colors.accent : colors.muted} />
            <Text style={{ color: tab === id ? colors.accent : colors.muted, fontSize: 11, fontWeight: '800' }}>{label}</Text>
          </Pressable>
        ))}
      </View>

      <Modal visible={Boolean(menuProject)} transparent animationType="fade" onRequestClose={() => setMenuId(null)}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' }} onPress={() => setMenuId(null)}>
          <Pressable style={{ backgroundColor: colors.panel, padding: 16, paddingBottom: 16 + safe.bottom, gap: 12, borderTopLeftRadius: 16, borderTopRightRadius: 16 }}>
            <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>{menuProject?.name}</Text>
            <Field value={rename} onChangeText={setRename} placeholder="Nama proyek" />
            <MenuAction label="Ubah Nama" onPress={() => void run(async () => {
              if (!session || !menuProject) return;
              await session.projects.renameProject(menuProject.id, rename || menuProject.name);
              await refreshProjects();
              setMenuId(null);
            })} />
            <MenuAction label="Duplikat" onPress={() => void run(async () => {
              if (!session || !menuProject) return;
              await session.projects.duplicateProject(menuProject.id);
              await refreshProjects();
              setMenuId(null);
            })} />
            <MenuAction label="Ekspor Cadangan .dcpz" onPress={() => void run(async () => {
              if (!session || !menuProject) return;
              await exportProjectArchive(session, menuProject.id, menuProject.name);
              setMenuId(null);
            })} />
            <MenuAction label="Hapus" danger onPress={() => Alert.alert('Hapus proyek', `Hapus ${menuProject?.name}?`, [
              { text: 'Batal', style: 'cancel' },
              { text: 'Hapus', style: 'destructive', onPress: () => void run(async () => {
                if (!session || !menuProject) return;
                await session.projects.deleteProject(menuProject.id);
                await refreshProjects();
                setMenuId(null);
              }) },
            ])} />
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

function TemplatePane({
  category,
  setCategory,
  templates,
  onUse,
}: {
  category: TemplateCategory | 'Semua';
  setCategory: (value: TemplateCategory | 'Semua') => void;
  templates: typeof OFFLINE_TEMPLATES;
  onUse: (id: string) => void;
}) {
  return (
    <View style={{ gap: 12 }}>
      <Text style={{ color: colors.text, fontWeight: '800', fontSize: 20 }}>Template</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {(['Semua', ...TEMPLATE_CATEGORIES] as Array<TemplateCategory | 'Semua'>).map((item) => (
          <Pressable key={item} onPress={() => setCategory(item)} style={{ borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: category === item ? colors.accent : colors.panel }}>
            <Text style={{ color: category === item ? colors.accentText : colors.text, fontWeight: '700', fontSize: 12 }}>{item}</Text>
          </Pressable>
        ))}
      </ScrollView>
      {templates.map((template) => (
        <View key={template.id} style={{ backgroundColor: colors.panel, borderRadius: 16, padding: 14, gap: 8 }}>
          <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>{template.name}</Text>
          <Text style={{ color: colors.muted }}>{template.aspect} · {template.slots.length} klip · {formatDuration(templateDurationUs(template))}</Text>
          <Pressable onPress={() => onUse(template.id)} style={{ backgroundColor: colors.accent, borderRadius: 12, paddingVertical: 10, alignItems: 'center' }}>
            <Text style={{ color: colors.accentText, fontWeight: '800' }}>Gunakan Template</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}

function MenuAction({ label, onPress, danger }: { label: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} style={{ paddingVertical: 10 }}>
      <Text style={{ color: danger ? colors.danger : colors.text, fontWeight: '700', fontSize: 16 }}>{label}</Text>
    </Pressable>
  );
}
