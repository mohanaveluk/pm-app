import { additionalTermIssues } from './rfq-vendor-response.component';

describe('Additional Terms', () => {
  it('both the term label and the actual terms are required, numbered by position', () => {
    expect(additionalTermIssues([{ label: 'Delivery', terms: 'Within 30 days' }, { label: ' ', terms: 'x' }]))
      .toEqual(['Commercial Terms: enter the term title and the actual terms of additional term 2.']);
    expect(additionalTermIssues([])).toEqual([]);
  });
});
