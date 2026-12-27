export type IconName =
  | 'home'
  | 'folder-open'
  | 'folder'
  | 'images'
  | 'film'
  | 'film-outline'
  | 'videocam'
  | 'play'
  | 'pause'
  | 'play-skip-back'
  | 'play-skip-forward'
  | 'play-back'
  | 'play-forward'
  | 'arrow-undo'
  | 'arrow-redo'
  | 'cut'
  | 'crop'
  | 'trash'
  | 'copy'
  | 'clipboard'
  | 'duplicate'
  | 'search'
  | 'star'
  | 'star-outline'
  | 'warning'
  | 'link'
  | 'mic'
  | 'mic-off'
  | 'musical-notes'
  | 'musical-note'
  | 'text'
  | 'chatbox'
  | 'settings'
  | 'download'
  | 'cloud-download'
  | 'cloud-upload'
  | 'refresh'
  | 'archive'
  | 'shield-checkmark'
  | 'lock-closed'
  | 'lock-open'
  | 'eye'
  | 'eye-off'
  | 'volume-mute'
  | 'volume-high'
  | 'magnet'
  | 'scan'
  | 'add'
  | 'remove'
  | 'chevron-up'
  | 'chevron-down'
  | 'color-wand'
  | 'color-palette'
  | 'color-filter'
  | 'moon'
  | 'speedometer'
  | 'swap-horizontal'
  | 'swap-vertical'
  | 'layers'
  | 'git-branch'
  | 'analytics'
  | 'save'
  | 'create'
  | 'open'
  | 'close'
  | 'checkmark-circle'
  | 'close-circle'
  | 'ban'
  | 'flask'
  | 'construct'
  | 'hourglass'
  | 'ellipse-outline'
  | 'apps'
  | 'resize'
  | 'contract'
  | 'expand'
  | 'sync'
  | 'repeat'
  | 'camera'
  | 'image'
  | 'document'
  | 'document-text'
  | 'reader'
  | 'options'
  | 'funnel'
  | 'time'
  | 'timer'
  | 'flash'
  | 'snow'
  | 'contrast'
  | 'sunny'
  | 'thermometer'
  | 'water'
  | 'eyedrop'
  | 'brush'
  | 'shapes'
  | 'square'
  | 'ellipse'
  | 'triangle'
  | 'grid'
  | 'move'
  | 'resize-outline'
  | 'return-down-forward'
  | 'enter'
  | 'exit'
  | 'share'
  | 'push'
  | 'pulse'
  | 'stats-chart'
  | 'bar-chart'
  | 'headset'
  | 'volume-low'
  | 'volume-medium'
  | 'radio-button-on'
  | 'radio-button-off'
  | 'checkmark'
  | 'alert-circle'
  | 'information-circle'
  | 'build'
  | 'hardware-chip'
  | 'phone-portrait'
  | 'logo-youtube'
  | 'logo-instagram'
  | 'logo-tiktok'
  | 'albums'
  | 'bookmark'
  | 'flag'
  | 'pin'
  | 'locate'
  | 'navigate'
  | 'caret-forward'
  | 'caret-back'
  | 'arrow-forward'
  | 'arrow-back'
  | 'arrow-up'
  | 'arrow-down'
  | 'reorder-three'
  | 'menu'
  | 'list'
  | 'code-slash'
  | 'bug'
  | 'checkbox'
  | 'square-outline'
  | 'stop'
  | 'recording'
  | 'aperture'
  | 'color-fill'
  | 'invert-mode'
  | 'sparkles'
  | 'prism'
  | 'glasses'
  | 'tv'
  | 'phone-landscape';

const EXACT: Record<string, IconName> = {
  home: 'home',
  projects: 'folder-open',
  media: 'images',
  editor: 'film',
  timeline: 'reorder-three',
  studio: 'color-wand',
  export: 'download',
  recovery: 'refresh',
  portability: 'archive',
  settings: 'settings',
  das: 'shield-checkmark',
  video: 'videocam',
  photo: 'image',
  audio: 'musical-notes',
  text: 'text',
  subtitle: 'chatbox',
  effects: 'sparkles',
  transition: 'swap-horizontal',
  motion: 'move',
  color: 'color-palette',
  play: 'play',
  pause: 'pause',
  undo: 'arrow-undo',
  redo: 'arrow-redo',
  split: 'cut',
  delete: 'trash',
  copy: 'copy',
  paste: 'clipboard',
  duplicate: 'duplicate',
  group: 'albums',
  ungroup: 'albums',
  lock: 'lock-closed',
  unlock: 'lock-open',
  hide: 'eye-off',
  show: 'eye',
  mute: 'volume-mute',
  unmute: 'volume-high',
  solo: 'headset',
  unsolo: 'headset',
  search: 'search',
  save: 'save',
  open: 'open',
  rename: 'create',
  recent: 'time',
  terbaru: 'time',
  name: 'text',
  nama: 'text',
  duration: 'timer',
  durasi: 'timer',
  size: 'resize',
  ukuran: 'resize',
  favorites: 'star-outline',
  'favorites on': 'star',
  favorite: 'star-outline',
  favorit: 'star-outline',
  'favorit aktif': 'star',
  'hapus favorit': 'star',
  unfavorite: 'star',
  'all kinds': 'apps',
  'semua jenis': 'apps',
  ganti: 'swap-horizontal',
  font: 'text',
  lut: 'color-filter',
  image: 'image',
  gambar: 'image',
  '16:9': 'phone-landscape',
  '9:16': 'phone-portrait',
  '1:1': 'square-outline',
  '4:5': 'phone-portrait',
  custom: 'options',
  mp4: 'film',
  mov: 'film-outline',
  'h.264': 'hardware-chip',
  'h.265': 'hardware-chip',
  normal: 'square',
  multiply: 'contrast',
  screen: 'sunny',
  overlay: 'layers',
  darken: 'moon',
  lighten: 'sunny',
  add: 'add',
  none: 'ban',
  rectangle: 'square-outline',
  circle: 'ellipse',
  linear: 'remove',
  fade: 'contrast',
  pop: 'flash',
  typewriter: 'text',
  'sans-serif': 'text',
  serif: 'text',
  monospace: 'code-slash',
  white: 'sunny',
  accent: 'color-fill',
  stroke: 'brush',
  shadow: 'contrast',
  enabled: 'checkmark-circle',
  disabled: 'close-circle',
  up: 'chevron-up',
  down: 'chevron-down',
  '480p': 'resize',
  '720p': 'resize',
  '1080p': 'resize',
  '1440p': 'resize',
  '4k': 'resize',
};

const RULES: Array<[RegExp, IconName]> = [
  [/step\s*-|previous frame|frame back|jump to start/i, 'play-skip-back'],
  [/step\s*\+|next frame|frame forward/i, 'play-skip-forward'],
  [/\bplay\b/i, 'play'],
  [/\bpause\b/i, 'pause'],
  [/\bundo\b/i, 'arrow-undo'],
  [/\bredo\b/i, 'arrow-redo'],
  [/ripple delete/i, 'trash'],
  [/\bdelete\b|\bremove\b/i, 'trash'],
  [/\bsplit\b/i, 'cut'],
  [/trim in|trim out|\btrim\b/i, 'crop'],
  [/\bcrop\b/i, 'crop'],
  [/rotate|fine \+|x \+|y \+/i, 'sync'],
  [/flip h/i, 'swap-horizontal'],
  [/flip v/i, 'swap-vertical'],
  [/\bscale\b/i, 'resize'],
  [/pos left|align left/i, 'arrow-back'],
  [/pos right|align right/i, 'arrow-forward'],
  [/pos up|layer up|move up|\bup\b/i, 'chevron-up'],
  [/pos down|layer down|move down|\bdown\b/i, 'chevron-down'],
  [/opacity/i, 'contrast'],
  [/\bspeed\b|\d+(\.\d+)?x$/i, 'speedometer'],
  [/reverse/i, 'play-back'],
  [/freeze/i, 'snow'],
  [/extract png|extract jpeg|extract frame/i, 'camera'],
  [/proxy/i, 'copy'],
  [/keyframe|curve|bezier|move -1f|move \+1f/i, 'git-branch'],
  [/chroma|key green|key blue|similarity|smoothness|spill/i, 'color-wand'],
  [/\bmask\b|feather|invert/i, 'shapes'],
  [/\bpip\b/i, 'albums'],
  [/blend|adjustment/i, 'layers'],
  [/waveform/i, 'pulse'],
  [/voice-over|record/i, 'mic'],
  [/stop voice/i, 'stop'],
  [/\beq\d|\beq\b/i, 'options'],
  [/compressor/i, 'contract'],
  [/limiter/i, 'remove'],
  [/noise gate|gate/i, 'funnel'],
  [/duck/i, 'volume-low'],
  [/gain|volume|normalize/i, 'volume-high'],
  [/\bpan\b|mono|stereo/i, 'swap-horizontal'],
  [/fade|crossfade/i, 'contrast'],
  [/pitch/i, 'musical-note'],
  [/sync \+/i, 'time'],
  [/background music|bgm/i, 'musical-notes'],
  [/import ttf|import font|\bfont\b/i, 'text'],
  [/import srt|import vtt|subtitle|cue/i, 'chatbox'],
  [/export srt|export vtt/i, 'download'],
  [/align center/i, 'menu'],
  [/background box|highlight style/i, 'color-fill'],
  [/start -|end \+/i, 'time'],
  [/tracking|leading|size \+|weight/i, 'text'],
  [/animation|\bin |\bout /i, 'sparkles'],
  [/template|title|lower third/i, 'text'],
  [/zoom in/i, 'expand'],
  [/zoom out/i, 'contract'],
  [/effect|blur|glow|vhs|glitch|pixel|sharpen|vignette|grain|barrel|wave/i, 'sparkles'],
  [/transition|dissolve|wipe|slide/i, 'swap-horizontal'],
  [/value \+/i, 'add'],
  [/hsl|sat \+|brightness|exposure|contrast|saturation|temperature|tint|highlights|shadows|whites|blacks|wb /i, 'color-palette'],
  [/lift|gamma|gain \+|curve|wheel/i, 'contrast'],
  [/lut|cube/i, 'color-fill'],
  [/scope|histogram|sample frame/i, 'analytics'],
  [/before\/after|graded view/i, 'eye'],
  [/bt\.?709|bt\.?601|srgb|source /i, 'prism'],
  [/preset|youtube|shorts|tiktok|reels|feed/i, 'bookmark'],
  [/archive|\.dcpz/i, 'archive'],
  [/start export|export \.dcp$/i, 'download'],
  [/cancel export/i, 'close-circle'],
  [/retry/i, 'refresh'],
  [/checkpoint/i, 'flag'],
  [/import \.dcp/i, 'cloud-download'],
  [/backup/i, 'save'],
  [/restore/i, 'refresh'],
  [/relink|missing/i, 'link'],
  [/integrity/i, 'shield-checkmark'],
  [/create project|new project/i, 'add'],
  [/open project|open editor|open media/i, 'open'],
  [/manual save|save settings|save custom/i, 'save'],
  [/rename/i, 'create'],
  [/duplicate/i, 'duplicate'],
  [/import video/i, 'videocam'],
  [/import audio/i, 'musical-notes'],
  [/import photo|import image/i, 'image'],
  [/import lut/i, 'color-fill'],
  [/replace/i, 'swap-horizontal'],
  [/search/i, 'search'],
  [/favorite|favorit/i, 'star'],
  [/impor video|import video/i, 'videocam'],
  [/impor audio|import audio/i, 'musical-notes'],
  [/impor gambar|import image/i, 'image'],
  [/impor font|import font/i, 'text'],
  [/impor lut|import lut/i, 'color-filter'],
  [/sort|recent|duration|size/i, 'funnel'],
  [/add marker|marker/i, 'pin'],
  [/add selected media|insert at playhead|add video|add audio|add text|add image|add overlay|add track/i, 'add'],
  [/snap/i, 'scan'],
  [/magnetic/i, 'magnet'],
  [/lock/i, 'lock-closed'],
  [/unlock/i, 'lock-open'],
  [/hide/i, 'eye-off'],
  [/show/i, 'eye'],
  [/mute/i, 'volume-mute'],
  [/unmute/i, 'volume-high'],
  [/solo/i, 'headset'],
  [/copy/i, 'copy'],
  [/paste/i, 'clipboard'],
  [/group/i, 'albums'],
  [/move to playhead/i, 'locate'],
  [/diagnostics|probe/i, 'hardware-chip'],
  [/performance|thermal/i, 'speedometer'],
  [/cache|evict/i, 'archive'],
  [/crash|persist|session/i, 'save'],
  [/checker|re-run/i, 'shield-checkmark'],
  [/bug/i, 'bug'],
  [/fps$/i, 'timer'],
  [/border|radius|drop shadow/i, 'square-outline'],
  [/include media/i, 'images'],
  [/apply resolution/i, 'resize'],
];

export function iconForLabel(label: string): IconName {
  const key = label.trim().toLowerCase();
  if (EXACT[key]) return EXACT[key];
  for (const [pattern, icon] of RULES) {
    if (pattern.test(label)) return icon;
  }
  return 'ellipse-outline';
}

export const ROUTE_ICONS: Record<string, IconName> = {
  home: 'home',
  projects: 'folder-open',
  media: 'images',
  editor: 'film',
  timeline: 'reorder-three',
  studio: 'color-wand',
  export: 'download',
  recovery: 'refresh',
  portability: 'archive',
  settings: 'settings',
  das: 'shield-checkmark',
};

export const STUDIO_TAB_ICONS: Record<string, IconName> = {
  video: 'videocam',
  photo: 'image',
  audio: 'musical-notes',
  text: 'text',
  subtitle: 'chatbox',
  effects: 'sparkles',
  transition: 'swap-horizontal',
  motion: 'move',
  color: 'color-palette',
};

export function statusIcon(status: string): IconName {
  switch (status) {
    case 'VERIFIED':
      return 'checkmark-circle';
    case 'FUNCTIONALLY TESTED':
      return 'flask';
    case 'BUILD PASSED':
      return 'construct';
    case 'CODE COMPLETE':
      return 'checkmark';
    case 'UI COMPLETE':
      return 'phone-portrait';
    case 'IN PROGRESS':
      return 'hourglass';
    case 'BLOCKED':
      return 'ban';
    case 'NOT STARTED':
      return 'ellipse-outline';
    case 'failed':
    case 'fail':
      return 'close-circle';
    case 'passed':
    case 'pass':
    case 'done':
      return 'checkmark-circle';
    case 'open':
      return 'alert-circle';
    default:
      return 'information-circle';
  }
}
