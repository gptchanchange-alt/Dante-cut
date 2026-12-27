export const DCP_FORMAT = 'dante-cut-project';
export const DCP_SCHEMA_VERSION = 1;

export type DcpDocument = {
  format: typeof DCP_FORMAT;
  schemaVersion: number;
  savedAt: string;
  project: Record<string, unknown>;
  sequences: Record<string, unknown>[];
  tracks: Record<string, unknown>[];
  clips: Record<string, unknown>[];
  mediaAssets: Record<string, unknown>[];
  effects: Record<string, unknown>[];
  keyframes: Record<string, unknown>[];
  transitions: Record<string, unknown>[];
  textLayers: Record<string, unknown>[];
  subtitles: Record<string, unknown>[];
  audioSettings: Record<string, unknown>[];
  exportPresets: Record<string, unknown>[];
  fonts: Record<string, unknown>[];
  luts: Record<string, unknown>[];
  markers: Record<string, unknown>[];
};

export function serializeDcp(document: DcpDocument): string {
  validateDcp(document);
  return `${JSON.stringify(document, null, 2)}\n`;
}

export function parseDcp(raw: string): DcpDocument {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    const split = raw.indexOf('\n');
    if (split > 0) {
      try {
        parsed = JSON.parse(raw.slice(split + 1));
      } catch {
        throw new Error('The .dcp file is not valid JSON');
      }
    } else {
      throw new Error('The .dcp file is not valid JSON');
    }
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('The .dcp file is empty or malformed');
  }
  const document = parsed as DcpDocument;
  if (!Array.isArray(document.markers)) {
    document.markers = [];
  }
  validateDcp(document);
  return document;
}

export function validateDcp(document: DcpDocument): void {
  if (document.format !== DCP_FORMAT) {
    throw new Error('File is not a Dante Cut .dcp project');
  }
  if (document.schemaVersion !== DCP_SCHEMA_VERSION) {
    throw new Error(
      `Unsupported .dcp schema version ${document.schemaVersion}; expected ${DCP_SCHEMA_VERSION}`
    );
  }
  if (!document.project || typeof document.project !== 'object') {
    throw new Error('.dcp project metadata is missing');
  }
  const requiredArrays: Array<keyof DcpDocument> = [
    'sequences',
    'tracks',
    'clips',
    'mediaAssets',
    'effects',
    'keyframes',
    'transitions',
    'textLayers',
    'subtitles',
    'audioSettings',
    'exportPresets',
    'fonts',
    'luts',
    'markers',
  ];
  for (const key of requiredArrays) {
    if (!Array.isArray(document[key])) {
      throw new Error(`.dcp field ${String(key)} must be an array`);
    }
  }
}
