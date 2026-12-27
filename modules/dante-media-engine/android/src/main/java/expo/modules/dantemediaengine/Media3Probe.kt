package expo.modules.dantemediaengine

import androidx.media3.common.MediaItem
import androidx.media3.effect.Presentation
import androidx.media3.transformer.Transformer

internal object Media3Probe {
  fun info(): Media3InfoRecord {
    // Touch Media3 classes so the Phase 1 native compile proves Transformer linkage.
    val transformerClass = Transformer::class.java.name
    val effectClass = Presentation::class.java.name
    val commonClass = MediaItem::class.java.name
    return Media3InfoRecord(
      transformerClass = transformerClass,
      effectClass = effectClass,
      commonClass = commonClass,
      linked = transformerClass.isNotBlank() && effectClass.isNotBlank() && commonClass.isNotBlank()
    )
  }
}
