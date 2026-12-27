export type JournalOp = {
  seq: number;
  label: string;
  timelineJson: string;
};

export function appendJournal(ops: JournalOp[], label: string, timelineJson: string): JournalOp[] {
  const seq = (ops[ops.length - 1]?.seq ?? 0) + 1;
  return [...ops, { seq, label, timelineJson }];
}

export function replayJournal<T>(snapshot: T, ops: JournalOp[], parse: (json: string) => T): T {
  let state = snapshot;
  for (const op of [...ops].sort((a, b) => a.seq - b.seq)) {
    state = parse(op.timelineJson);
  }
  return state;
}

export function compactJournal(): JournalOp[] {
  return [];
}
