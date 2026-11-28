import { TestBed } from '@angular/core/testing';
import { RfqVendorPickerComponent } from './rfq-vendor-picker.component';
import { RfqVendorOption } from '../../models/rfq.model';

const vendors: RfqVendorOption[] = Array.from({ length: 23 }, (_, i) => ({
  id: `v${i}`, code: `V${String(i).padStart(3, '0')}`, vendorName: `Vendor ${i}`,
  email: i === 5 ? null : `v${i}@example.com`, address: i === 7 ? 'Jebel Ali, Dubai' : 'Somewhere',
}));

function setup() {
  TestBed.configureTestingModule({ imports: [RfqVendorPickerComponent] });
  const fixture = TestBed.createComponent(RfqVendorPickerComponent);
  fixture.componentRef.setInput('options', vendors);
  fixture.detectChanges();
  const cmp = fixture.componentInstance as unknown as {
    toggle(id: string, on: boolean): void; togglePage(on: boolean): void; remove(id: string): void;
    onSearch(e: Event): void; pageRows(): RfqVendorOption[]; filtered(): RfqVendorOption[]; missingEmail(): RfqVendorOption[];
  };
  return { fixture, cmp, selected: () => fixture.componentInstance.selected() };
}

describe('RfqVendorPickerComponent', () => {
  it('shows 10 vendors per page', () => {
    const { cmp } = setup();
    expect(cmp.pageRows().length).toBe(10);
  });

  it('selects several vendors, never the same one twice, and removes them', () => {
    const { cmp, selected } = setup();
    cmp.toggle('v1', true);
    cmp.toggle('v2', true);
    cmp.toggle('v1', true);
    expect(selected()).toEqual(['v1', 'v2']);
    cmp.remove('v1');
    expect(selected()).toEqual(['v2']);
  });

  it('selects every vendor on the page at once', () => {
    const { cmp, selected } = setup();
    cmp.toggle('v3', true);
    cmp.togglePage(true);
    expect(selected().length).toBe(10);
    expect(new Set(selected()).size).toBe(10);
  });

  it('searches name, code, email and address', () => {
    const { cmp } = setup();
    cmp.onSearch({ target: { value: 'jebel' } } as unknown as Event);
    expect(cmp.filtered().map((v) => v.id)).toEqual(['v7']);
    cmp.onSearch({ target: { value: 'V012' } } as unknown as Event);
    expect(cmp.filtered().map((v) => v.id)).toEqual(['v12']);
  });

  it('flags selected vendors without an email address', () => {
    const { cmp } = setup();
    cmp.toggle('v5', true);
    expect(cmp.missingEmail().map((v) => v.id)).toEqual(['v5']);
  });
});
