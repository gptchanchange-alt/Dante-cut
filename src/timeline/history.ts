import { cloneTimeline } from './engine';
import { TimelineState } from '../domain/types';

export type HistoryEntry = {
  label: string;
  before: TimelineState;
  after: TimelineState;
};

export class TimelineHistory {
  private undoStack: HistoryEntry[] = [];
  private redoStack: HistoryEntry[] = [];

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  get undoCount(): number {
    return this.undoStack.length;
  }

  get redoCount(): number {
    return this.redoStack.length;
  }

  push(label: string, before: TimelineState, after: TimelineState): void {
    this.undoStack.push({
      label,
      before: cloneTimeline(before),
      after: cloneTimeline(after),
    });
    this.redoStack = [];
  }

  undo(current: TimelineState): TimelineState {
    const entry = this.undoStack.pop();
    if (!entry) {
      return current;
    }
    this.redoStack.push(entry);
    return cloneTimeline(entry.before);
  }

  redo(current: TimelineState): TimelineState {
    const entry = this.redoStack.pop();
    if (!entry) {
      return current;
    }
    this.undoStack.push(entry);
    return cloneTimeline(entry.after);
  }

  clear(): void {
    this.undoStack = [];
    this.redoStack = [];
  }

  serialize(): string {
    return JSON.stringify({
      undoStack: this.undoStack,
      redoStack: this.redoStack,
    });
  }

  restore(raw: string): void {
    const parsed = JSON.parse(raw) as {
      undoStack?: HistoryEntry[];
      redoStack?: HistoryEntry[];
    };
    this.undoStack = Array.isArray(parsed.undoStack) ? parsed.undoStack : [];
    this.redoStack = Array.isArray(parsed.redoStack) ? parsed.redoStack : [];
  }
}
