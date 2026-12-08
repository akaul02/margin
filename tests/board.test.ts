import { expect, it } from 'vitest';
import { demoProject } from '../src/demo';
import {
  addBoardNote,
  addCode,
  boardCSV,
  commentsCSV,
  copy,
  editBoardNote,
  exportProject,
  importProject,
  moveBoardNote,
  moveCard,
  quoteCSV,
  removeBoardNote,
  removeQuote,
  saveQuoteCard,
  setRole,
  validateProject,
} from '../src/model';
function board() {
  const p = demoProject(),
    t = p.transcripts[0],
    turn = t.turns[1];
  const q = saveQuoteCard(p, t.id, turn.id, turn.start, turn.end, t.text.slice(turn.start, turn.end));
  p.boardGroups.push({ id: 'group-1', title: 'My grouping', color: 1, quoteIds: [], createdAt: p.createdAt, updatedAt: p.updatedAt });
  p.comments.push({
    id: 'note-1',
    quoteId: q.id,
    by: 'Test researcher',
    body: 'My own question.\n🌱',
    author: 'user',
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  });
  return { p, q, t, turn };
}
it('collects uncoded participant cards and retains them in all evidence exports', () => {
  const { p, q, t, turn } = board();
  expect(q.codeIds).toEqual([]);
  expect(quoteCSV(p)).toContain(q.text);
  expect(boardCSV(p)).toContain('Ungrouped');
  expect(commentsCSV(p)).toContain('My own question.');
  expect(importProject(exportProject(p))).toEqual(p);
  expect(() => setRole(p, t.id, turn.id, 'interviewer')).toThrow(/coded quotes/);
  const x = t.turns[0];
  expect(() => saveQuoteCard(p, t.id, x.id, x.start, x.end, t.text.slice(x.start, x.end))).toThrow(/participant/);
});
it('exports readable board columns and preserves the detailed format', () => {
  const { p, q, t, turn } = board();
  const header = '\uFEFF"Quote","Group","Speaker","Interview"';
  expect(boardCSV(demoProject(), 'spreadsheet')).toBe(header);
  t.name = '=example';
  p.boardGroups[0].title = 'Access, "after work"';
  moveCard(p, q.id, 'group-1');
  expect(boardCSV(p, 'spreadsheet')).toBe(header + '\r\n' + `"${q.text}","Access, ""after work""","${turn.label}","'=example"`);
  expect(boardCSV(p).split('\r\n')[0]).toBe(
    '\uFEFF"quote_id","group_id","group_name","source_id","source_name","speaker","start_utf16","end_utf16_exclusive","exact_quote","comment_count","synthetic"',
  );
  expect(boardCSV(p)).toContain(`"${q.start}","${q.end}","${q.text}","1","true"`);
});
it('moves board cards without changing codes, themes, comments or quote provenance', () => {
  const { p, q } = board();
  const c = addCode(p, 'My label');
  q.codeIds = [c.id];
  p.themes.push({
    id: 'theme-x',
    title: 'Existing theme',
    body: 'My note',
    kind: 'theme',
    author: 'user',
    quoteIds: [q.id],
    codeIds: [c.id],
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  });
  const before = copy(p);
  moveCard(p, q.id, 'group-1');
  expect(p.boardGroups[0].quoteIds).toEqual([q.id]);
  expect(p.quotes).toEqual(before.quotes);
  expect(p.comments).toEqual(before.comments);
  expect(p.themes).toEqual(before.themes);
  moveCard(p, q.id, null);
  expect(p.boardGroups[0].quoteIds).toEqual([]);
  expect(validateProject(p)).toEqual(p);
});
it('orders cards consistently and rejects duplicate or missing memberships', () => {
  const { p, q, t } = board();
  const turn = t.turns[3],
    second = saveQuoteCard(p, t.id, turn.id, turn.start, turn.end, t.text.slice(turn.start, turn.end));
  moveCard(p, q.id, 'group-1');
  moveCard(p, second.id, 'group-1', q.id);
  expect(p.boardGroups[0].quoteIds).toEqual([second.id, q.id]);
  p.boardGroups.push({ ...copy(p.boardGroups[0]), id: 'group-2' });
  expect(() => validateProject(p)).toThrow(/two board groups/);
  p.boardGroups.pop();
  p.boardGroups[0].quoteIds = ['missing'];
  expect(() => validateProject(p)).toThrow(/malformed board group/);
});
it('removes quote-dependent comments and memberships in one restorable project change', () => {
  const { p, q } = board();
  moveCard(p, q.id, 'group-1');
  const before = copy(p);
  removeQuote(p, q.id);
  expect(p.comments).toEqual([]);
  expect(p.boardGroups[0].quoteIds).toEqual([]);
  expect(validateProject(p)).toEqual(p);
  expect(importProject(exportProject(before)).comments).toHaveLength(1);
});
it('migrates pre-board v2 without rewriting existing features and rejects malformed current board data', () => {
  const { p } = board();
  const legacy: any = copy(p);
  legacy.version = 2;
  delete legacy.boardGroups;
  delete legacy.comments;
  const upgraded = importProject(JSON.stringify(legacy));
  expect(upgraded.version).toBe(3);
  expect(upgraded.boardGroups).toEqual([]);
  expect(upgraded.quotes).toEqual(p.quotes);
  const bad: any = copy(p);
  bad.boardGroups = null;
  expect(() => validateProject(bad)).toThrow();
  delete bad.boardGroups;
  expect(() => validateProject(bad)).toThrow();
});
it('keeps researcher notes beside quotes: added on top, edited, moved and removed, never as evidence', () => {
  const { p, q } = board();
  const a = addBoardNote(p, 'group-1', '  First thought  ', 'Test researcher'),
    b = addBoardNote(p, 'group-1', 'Second thought');
  expect(p.boardGroups[0].noteIds).toEqual([b.id, a.id]);
  expect([a.text, a.by, a.author]).toEqual(['First thought', 'Test researcher', 'user']);
  editBoardNote(p, a.id, 'First thought, revised');
  expect(p.boardNotes.find(n => n.id === a.id)!.text).toBe('First thought, revised');
  expect(() => editBoardNote(p, a.id, '   ')).toThrow(/Write something/);
  moveBoardNote(p, a.id, 'group-1', b.id);
  expect(p.boardGroups[0].noteIds).toEqual([a.id, b.id]);
  moveBoardNote(p, b.id, null);
  expect(p.boardGroups[0].noteIds).toEqual([a.id]);
  moveBoardNote(p, a.id, null);
  expect(p.boardGroups[0].noteIds).toBeUndefined();
  expect(p.quotes.map(x => x.id)).toEqual([q.id]);
  expect(importProject(exportProject(p))).toEqual(p);
  removeBoardNote(p, b.id);
  expect(p.boardNotes.map(n => n.id)).toEqual([a.id]);
  expect(() => addBoardNote(p, 'missing', 'x')).toThrow(/no longer exists/);
  expect(() => addBoardNote(p, 'group-1', 'x'.repeat(5001))).toThrow(/up to/);
});
it('rejects notes filed twice or missing, and opens projects saved before notes existed', () => {
  const { p } = board();
  const n = addBoardNote(p, 'group-1', 'A thought');
  p.boardGroups.push({ ...copy(p.boardGroups[0]), id: 'group-2' });
  expect(() => validateProject(p)).toThrow(/two board groups/);
  p.boardGroups.pop();
  p.boardGroups[0].noteIds = ['missing'];
  expect(() => validateProject(p)).toThrow(/malformed board group/);
  p.boardGroups[0].noteIds = [n.id];
  const legacy: any = copy(p);
  delete legacy.boardNotes;
  delete legacy.boardGroups[0].noteIds;
  expect(validateProject(legacy).boardNotes).toEqual([]);
  const blank: any = copy(p);
  blank.boardNotes[0].text = '  ';
  expect(() => validateProject(blank)).toThrow(/board note/);
});
