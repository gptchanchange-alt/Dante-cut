export type DrawPoint = { x: number; y: number };

export type DrawStroke = {
  id: string;
  color: string;
  size: number;
  points: DrawPoint[];
};

export type DrawingDocument = {
  strokes: DrawStroke[];
};

export const EMPTY_DRAWING: DrawingDocument = { strokes: [] };

export function parseDrawing(raw: string | null | undefined): DrawingDocument {
  if (!raw) return { strokes: [] };
  try {
    const parsed = JSON.parse(raw) as Partial<DrawingDocument>;
    const strokes = Array.isArray(parsed.strokes) ? parsed.strokes : [];
    return {
      strokes: strokes
        .filter((stroke) => stroke && Array.isArray(stroke.points) && stroke.points.length > 0)
        .map((stroke, index) => ({
          id: stroke.id || `stroke-${index}`,
          color: stroke.color || '#FFFFFF',
          size: Math.max(1, Math.min(48, Number(stroke.size) || 6)),
          points: stroke.points.map((point) => ({
            x: clamp01(point.x),
            y: clamp01(point.y),
          })),
        })),
    };
  } catch {
    return { strokes: [] };
  }
}

export function serializeDrawing(doc: DrawingDocument): string {
  return JSON.stringify({ strokes: doc.strokes });
}

export function appendStroke(doc: DrawingDocument, stroke: DrawStroke): DrawingDocument {
  return { strokes: [...doc.strokes, stroke] };
}

export function undoStroke(doc: DrawingDocument): DrawingDocument {
  return { strokes: doc.strokes.slice(0, -1) };
}

export function clearStrokes(): DrawingDocument {
  return { strokes: [] };
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}
