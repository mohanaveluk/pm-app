import { ColumnSettings } from './column-settings';

const DEFS = [
  { key: 'rfq', label: 'RFQ', alwaysVisible: true },
  { key: 'project', label: 'Project' },
  { key: 'client', label: 'Client' },
  { key: 'status', label: 'Status', alwaysVisible: true },
];

describe('ColumnSettings', () => {
  beforeEach(() => localStorage.removeItem('test_cols'));

  it('starts with the defaults, toggles columns any time and remembers the choice', () => {
    const a = new ColumnSettings(DEFS, 'test_cols', ['client']);
    expect(a.displayed()).toEqual(['rfq', 'project', 'status']);
    a.toggle('client');
    a.toggle('project');
    expect(a.displayed()).toEqual(['rfq', 'client', 'status']);
    a.toggle('rfq'); // always shown
    expect(a.displayed()).toContain('rfq');
    // A new visit of the list keeps the choice.
    expect(new ColumnSettings(DEFS, 'test_cols', ['client']).displayed()).toEqual(['rfq', 'client', 'status']);
  });

  it('Reset Columns restores the defaults; a column added later follows its default', () => {
    const a = new ColumnSettings(DEFS, 'test_cols', ['client']);
    a.toggle('project');
    const later = new ColumnSettings([...DEFS, { key: 'trackingId', label: 'Tracking ID' }], 'test_cols', ['client', 'trackingId']);
    expect(later.displayed()).toEqual(['rfq', 'status']);
    later.reset();
    expect(later.displayed()).toEqual(['rfq', 'project', 'status']);
    expect(localStorage.getItem('test_cols')).toBeNull();
  });
});
