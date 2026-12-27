import { useRef } from 'react';
import { PanResponder, View } from 'react-native';

import { DrawPoint, DrawStroke, DrawingDocument } from '../drawing/strokes';

export function DrawingLayer({
  drawing,
  enabled,
  color,
  size,
  canvas,
  onStroke,
}: {
  drawing: DrawingDocument;
  enabled: boolean;
  color: string;
  size: number;
  canvas: { width: number; height: number };
  onStroke: (stroke: DrawStroke) => void;
}) {
  const points = useRef<DrawPoint[]>([]);
  const canvasRef = useRef(canvas);
  canvasRef.current = canvas;
  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => enabled,
      onMoveShouldSetPanResponder: () => enabled,
      onPanResponderGrant: (event) => {
        points.current = [toPoint(event.nativeEvent.locationX, event.nativeEvent.locationY, canvasRef.current)];
      },
      onPanResponderMove: (event) => {
        points.current = [...points.current, toPoint(event.nativeEvent.locationX, event.nativeEvent.locationY, canvasRef.current)];
      },
      onPanResponderRelease: () => {
        if (points.current.length < 2) return;
        onStroke({
          id: `stroke-${Date.now()}`,
          color,
          size,
          points: points.current,
        });
        points.current = [];
      },
    })
  ).current;

  return (
    <View pointerEvents={enabled ? 'auto' : 'none'} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }} {...(enabled ? responder.panHandlers : {})}>
      {drawing.strokes.map((stroke) =>
        stroke.points.slice(1).map((point, index) => {
          const prev = stroke.points[index];
          const x1 = prev.x * canvas.width;
          const y1 = prev.y * canvas.height;
          const x2 = point.x * canvas.width;
          const y2 = point.y * canvas.height;
          const length = Math.max(1, Math.hypot(x2 - x1, y2 - y1));
          const angle = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
          return (
            <View
              key={`${stroke.id}-${index}`}
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: x1,
                top: y1 - stroke.size / 2,
                width: length,
                height: stroke.size,
                borderRadius: stroke.size / 2,
                backgroundColor: stroke.color,
                transform: [{ rotate: `${angle}deg` }],
              }}
            />
          );
        })
      )}
    </View>
  );
}

function toPoint(x: number, y: number, canvas: { width: number; height: number }): DrawPoint {
  return {
    x: Math.min(1, Math.max(0, x / Math.max(1, canvas.width))),
    y: Math.min(1, Math.max(0, y / Math.max(1, canvas.height))),
  };
}
