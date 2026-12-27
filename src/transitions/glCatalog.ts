export type GlTransitionEntry = {
  id: string;
  name: string;
  asset: string;
  license: 'MIT' | 'BSD';
  category: string;
};

export const GL_TRANSITIONS: GlTransitionEntry[] = [
  { id: 'gl-cube', name: 'Cube', asset: 'Cube.glsl', license: 'MIT', category: '3D' },
  { id: 'gl-doorway', name: 'Doorway', asset: 'Doorway.glsl', license: 'MIT', category: '3D' },
  { id: 'gl-crosswarp', name: 'CrossWarp', asset: 'CrossWarp.glsl', license: 'MIT', category: 'Warp' },
  { id: 'gl-ripple', name: 'Ripple', asset: 'Ripple.glsl', license: 'MIT', category: 'Warp' },
  { id: 'gl-swirl', name: 'Swirl', asset: 'Swirl.glsl', license: 'MIT', category: 'Warp' },
  { id: 'gl-bookflip', name: 'BookFlip', asset: 'BookFlip.glsl', license: 'MIT', category: '3D' },
  { id: 'gl-glitchmemories', name: 'GlitchMemories', asset: 'GlitchMemories.glsl', license: 'MIT', category: 'Glitch' },
  { id: 'gl-pixelize', name: 'Pixelize', asset: 'Pixelize.glsl', license: 'MIT', category: 'Pixel' },
  { id: 'gl-morph', name: 'Morph', asset: 'Morph.glsl', license: 'MIT', category: 'Warp' },
  { id: 'gl-wind', name: 'Wind', asset: 'Wind.glsl', license: 'MIT', category: 'Wipe' },
  { id: 'gl-dreamyzoom', name: 'DreamyZoom', asset: 'DreamyZoom.glsl', license: 'MIT', category: 'Zoom' },
  { id: 'gl-filmburn', name: 'FilmBurn', asset: 'FilmBurn.glsl', license: 'MIT', category: 'Film' },
  { id: 'gl-crosszoom', name: 'CrossZoom', asset: 'CrossZoom.glsl', license: 'MIT', category: 'Zoom' },
  { id: 'gl-polkadotscurtain', name: 'PolkaDotsCurtain', asset: 'PolkaDotsCurtain.glsl', license: 'MIT', category: 'Wipe' },
  { id: 'gl-directionalwipe', name: 'DirectionalWipe', asset: 'DirectionalWipe.glsl', license: 'MIT', category: 'Wipe' },
  { id: 'gl-windowslices', name: 'WindowSlices', asset: 'WindowSlices.glsl', license: 'MIT', category: 'Wipe' },
  { id: 'gl-radialwipe', name: 'RadialWipe', asset: 'RadialWipe.glsl', license: 'MIT', category: 'Wipe' },
  { id: 'gl-pinwheel', name: 'Pinwheel', asset: 'Pinwheel.glsl', license: 'MIT', category: 'Wipe' },
  { id: 'gl-heartwipe', name: 'HeartWipe', asset: 'HeartWipe.glsl', license: 'MIT', category: 'Wipe' },
  { id: 'gl-bowtie', name: 'BowTie', asset: 'BowTieHorizontal.glsl', license: 'MIT', category: 'Wipe' },
  { id: 'gl-gridflip', name: 'GridFlip', asset: 'GridFlip.glsl', license: 'MIT', category: '3D' },
  { id: 'gl-simplezoom', name: 'SimpleZoom', asset: 'SimpleZoom.glsl', license: 'MIT', category: 'Zoom' },
  { id: 'gl-bounce', name: 'Bounce', asset: 'Bounce.glsl', license: 'MIT', category: 'Motion' },
  { id: 'gl-mosaic', name: 'Mosaic', asset: 'Mosaic.glsl', license: 'MIT', category: 'Pixel' },
  { id: 'gl-kaleidoscope', name: 'Kaleidoscope', asset: 'Kaleidoscope.glsl', license: 'MIT', category: 'Warp' },
  { id: 'gl-swap', name: 'Swap', asset: 'Swap.glsl', license: 'MIT', category: '3D' },
  { id: 'gl-squeeze', name: 'Squeeze', asset: 'Squeeze.glsl', license: 'MIT', category: 'Warp' },
  { id: 'gl-fade', name: 'Fade GL', asset: 'Fade.glsl', license: 'MIT', category: 'Fade' },
  { id: 'gl-circleopen', name: 'CircleOpen', asset: 'CircleOpen.glsl', license: 'MIT', category: 'Wipe' },
  { id: 'gl-clockwipe', name: 'ClockWipe', asset: 'ClockWipe.glsl', license: 'MIT', category: 'Wipe' },
  { id: 'gl-waterdrop', name: 'WaterDrop', asset: 'WaterDrop.glsl', license: 'MIT', category: 'Warp' },
  { id: 'gl-defocusblur', name: 'DefocusBlur', asset: 'DefocusBlur.glsl', license: 'MIT', category: 'Blur' },
  { id: 'gl-directionalwarp', name: 'DirectionalWarp', asset: 'DirectionalWarp.glsl', license: 'MIT', category: 'Warp' },
  { id: 'gl-randomsquares', name: 'RandomSquares', asset: 'RandomSquares.glsl', license: 'MIT', category: 'Pixel' },
  { id: 'gl-hexagonalize', name: 'Hexagonalize', asset: 'Hexagonalize.glsl', license: 'MIT', category: 'Pixel' },
  { id: 'gl-windowblinds', name: 'WindowBlinds', asset: 'WindowBlinds.glsl', license: 'MIT', category: 'Wipe' },
  { id: 'gl-rotatescalefade', name: 'RotateScaleFade', asset: 'RotateScaleFade.glsl', license: 'MIT', category: 'Motion' },
  { id: 'gl-colordistance', name: 'ColorDistance', asset: 'ColorDistance.glsl', license: 'MIT', category: 'Fade' },
  { id: 'gl-multiplyblend', name: 'MultiplyBlend', asset: 'MultiplyBlend.glsl', license: 'MIT', category: 'Fade' },
  { id: 'gl-doommelt', name: 'DoomMelt', asset: 'DoomMelt.glsl', license: 'MIT', category: 'Film' },
  { id: 'gl-flyeye', name: 'FlyEye', asset: 'FlyEye.glsl', license: 'MIT', category: 'Warp' },
  { id: 'gl-colorphase', name: 'ColorPhase', asset: 'ColorPhase.glsl', license: 'MIT', category: 'Fade' },
  { id: 'gl-fadegrayscale', name: 'FadeGrayscale', asset: 'FadeGrayscale.glsl', license: 'MIT', category: 'Fade' },
  { id: 'gl-dreamy', name: 'Dreamy', asset: 'Dreamy.glsl', license: 'MIT', category: 'Warp' },
];

export function isGlTransitionKind(kind: string): boolean {
  return GL_TRANSITIONS.some((item) => item.id === kind);
}

export function glTransitionAsset(kind: string): string | null {
  return GL_TRANSITIONS.find((item) => item.id === kind)?.asset ?? null;
}
