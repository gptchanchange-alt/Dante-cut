export type AppRoute =
  | 'home'
  | 'projects'
  | 'media'
  | 'editor'
  | 'timeline'
  | 'studio'
  | 'export'
  | 'recovery'
  | 'portability'
  | 'settings'
  | 'das';

export const ROUTES: Array<{ id: AppRoute; label: string }> = [
  { id: 'home', label: 'Home' },
  { id: 'projects', label: 'Projects' },
  { id: 'media', label: 'Media' },
  { id: 'editor', label: 'Editor' },
  { id: 'timeline', label: 'Timeline' },
  { id: 'studio', label: 'Studio' },
  { id: 'export', label: 'Export' },
  { id: 'recovery', label: 'Recovery' },
  { id: 'portability', label: 'Portability' },
  { id: 'settings', label: 'Settings' },
  { id: 'das', label: 'DAS' },
];
