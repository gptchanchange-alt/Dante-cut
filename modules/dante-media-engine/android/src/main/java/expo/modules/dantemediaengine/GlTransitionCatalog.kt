package expo.modules.dantemediaengine

import android.content.Context

object GlTransitionCatalog {
  private val assets = mapOf(
    "gl-cube" to "Cube.glsl",
    "gl-doorway" to "Doorway.glsl",
    "gl-crosswarp" to "CrossWarp.glsl",
    "gl-ripple" to "Ripple.glsl",
    "gl-swirl" to "Swirl.glsl",
    "gl-bookflip" to "BookFlip.glsl",
    "gl-glitchmemories" to "GlitchMemories.glsl",
    "gl-pixelize" to "Pixelize.glsl",
    "gl-morph" to "Morph.glsl",
    "gl-wind" to "Wind.glsl",
    "gl-dreamyzoom" to "DreamyZoom.glsl",
    "gl-filmburn" to "FilmBurn.glsl",
    "gl-crosszoom" to "CrossZoom.glsl",
    "gl-polkadotscurtain" to "PolkaDotsCurtain.glsl",
    "gl-directionalwipe" to "DirectionalWipe.glsl",
    "gl-windowslices" to "WindowSlices.glsl",
    "gl-radialwipe" to "RadialWipe.glsl",
    "gl-pinwheel" to "Pinwheel.glsl",
    "gl-heartwipe" to "HeartWipe.glsl",
    "gl-bowtie" to "BowTieHorizontal.glsl",
    "gl-gridflip" to "GridFlip.glsl",
    "gl-simplezoom" to "SimpleZoom.glsl",
    "gl-bounce" to "Bounce.glsl",
    "gl-mosaic" to "Mosaic.glsl",
    "gl-kaleidoscope" to "Kaleidoscope.glsl",
    "gl-swap" to "Swap.glsl",
    "gl-squeeze" to "Squeeze.glsl",
    "gl-fade" to "Fade.glsl",
    "gl-circleopen" to "CircleOpen.glsl",
    "gl-clockwipe" to "ClockWipe.glsl",
    "gl-waterdrop" to "WaterDrop.glsl",
    "gl-defocusblur" to "DefocusBlur.glsl",
    "gl-directionalwarp" to "DirectionalWarp.glsl",
    "gl-randomsquares" to "RandomSquares.glsl",
    "gl-hexagonalize" to "Hexagonalize.glsl",
    "gl-windowblinds" to "WindowBlinds.glsl",
    "gl-rotatescalefade" to "RotateScaleFade.glsl",
    "gl-colordistance" to "ColorDistance.glsl",
    "gl-multiplyblend" to "MultiplyBlend.glsl",
    "gl-doommelt" to "DoomMelt.glsl",
    "gl-flyeye" to "FlyEye.glsl",
    "gl-colorphase" to "ColorPhase.glsl",
    "gl-fadegrayscale" to "FadeGrayscale.glsl",
    "gl-dreamy" to "Dreamy.glsl"
  )

  fun isGlKind(kind: String): Boolean = assets.containsKey(kind)

  fun load(context: Context, kind: String): String? {
    val file = assets[kind] ?: return null
    return context.assets.open("transitions/$file").bufferedReader().use { it.readText() }
  }

  fun size(): Int = assets.size
}
