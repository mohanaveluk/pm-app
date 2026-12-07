import { checklistIssues } from './rfq-workspace.component';

describe('RFQ checklist (draft) validation', () => {
  it('accepts the default-style list with an added item', () => {
    expect(checklistIssues([
      { section: 'TECHNICAL', label: 'Datasheets' },
      { section: 'TECHNICAL', label: 'Test certificates' },
      { section: 'COMMERCIAL', label: 'Payment terms' },
    ])).toEqual([]);
  });

  it('needs at least one item', () => {
    expect(checklistIssues([])).toEqual(['Checklist: keep at least one item.']);
  });

  it('flags an empty item by section and position', () => {
    expect(checklistIssues([
      { section: 'TECHNICAL', label: 'Datasheets' },
      { section: 'COMMERCIAL', label: '  ' },
    ])).toEqual(['Checklist (Commercial) item 1: enter the item, or delete it.']);
  });

  it('flags the same item twice in a section (case-insensitive), but allows it in the other section', () => {
    expect(checklistIssues([
      { section: 'TECHNICAL', label: 'Warranty' },
      { section: 'TECHNICAL', label: 'warranty ' },
      { section: 'COMMERCIAL', label: 'Warranty' },
    ])).toEqual(['Checklist (Technical): "warranty" is listed twice.']);
  });
});
