export type WebSampleAsset = {
  id: string;
  displayName: string;
  uri: string;
  thumbnailUri: string | null;
  mimeType: string;
  kind: 'video' | 'audio' | 'image';
  durationUs: number;
  width: number | null;
  height: number | null;
  frameRate: number | null;
  codec: string;
  audioChannels: number;
  sampleRate: number;
  fileSize: number;
};

export const WEB_SAMPLE_ASSETS: WebSampleAsset[] = [
  {
    id: 'sample-pantai',
    displayName: 'Pantai Senja.mp4',
    uri: '/samples/pantai-senja.mp4',
    thumbnailUri: '/samples/pantai-senja.jpg',
    mimeType: 'video/mp4',
    kind: 'video',
    durationUs: 5_000_000,
    width: 1280,
    height: 720,
    frameRate: 30,
    codec: 'h264',
    audioChannels: 1,
    sampleRate: 44100,
    fileSize: 895000,
  },
  {
    id: 'sample-kota',
    displayName: 'Kota Malam.webm',
    uri: '/samples/kota-malam.webm',
    thumbnailUri: '/samples/kota-malam.jpg',
    mimeType: 'video/webm',
    kind: 'video',
    durationUs: 5_000_000,
    width: 1280,
    height: 720,
    frameRate: 30,
    codec: 'vp9',
    audioChannels: 1,
    sampleRate: 48000,
    fileSize: 57000,
  },
  {
    id: 'sample-studio',
    displayName: 'Studio Gerak.mp4',
    uri: '/samples/studio-gerak.mp4',
    thumbnailUri: '/samples/studio-gerak.jpg',
    mimeType: 'video/mp4',
    kind: 'video',
    durationUs: 5_000_000,
    width: 1280,
    height: 720,
    frameRate: 30,
    codec: 'h264',
    audioChannels: 1,
    sampleRate: 44100,
    fileSize: 97000,
  },
  {
    id: 'sample-beat',
    displayName: 'Beat Demo.wav',
    uri: '/samples/beat-demo.wav',
    thumbnailUri: null,
    mimeType: 'audio/wav',
    kind: 'audio',
    durationUs: 8_000_000,
    width: null,
    height: null,
    frameRate: null,
    codec: 'pcm_s16le',
    audioChannels: 1,
    sampleRate: 44100,
    fileSize: 706000,
  },
];

export function findWebSample(uri: string): WebSampleAsset | undefined {
  return WEB_SAMPLE_ASSETS.find((item) => item.uri === uri || uri.endsWith(item.uri));
}
