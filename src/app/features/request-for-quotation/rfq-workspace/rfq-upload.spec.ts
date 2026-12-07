import { uploadedLineKeys } from './rfq-workspace.component';

const same = (a: string[], b: string[]) => a.some((k) => b.includes(k));

describe('uploaded material list: the same material', () => {
  it('is matched by name, ignoring case and spacing', () => {
    expect(same(uploadedLineKeys(null, 'Gate  Valve 4"'), uploadedLineKeys('', ' gate valve 4" '))).toBe(true);
  });

  it('is matched by code', () => {
    expect(same(uploadedLineKeys('pip-01', 'Pipe A'), uploadedLineKeys('PIP-01', 'Pipe B'))).toBe(true);
  });

  it('a saved line (Material Master code) still matches the same sheet uploaded again (no code)', () => {
    expect(same(uploadedLineKeys('GEN0001', 'Flange 4" RF'), uploadedLineKeys(null, 'Flange 4" RF'))).toBe(true);
  });

  it('different materials do not match', () => {
    expect(same(uploadedLineKeys('A1', 'Bolt'), uploadedLineKeys('A2', 'Nut'))).toBe(false);
  });
});
