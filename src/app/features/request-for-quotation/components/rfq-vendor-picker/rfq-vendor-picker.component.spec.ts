import { TestBed } from '@angular/core/testing';
import { RfqVendorPickerComponent } from './rfq-vendor-picker.component';

describe('Vendor picker on an issued RFQ', () => {
  function mount(selected: string[], locked: string[]) {
    TestBed.configureTestingModule({ imports: [RfqVendorPickerComponent] });
    const fixture = TestBed.createComponent(RfqVendorPickerComponent);
    fixture.componentRef.setInput('options', [
      { id: 'v1', vendorName: 'Acme', code: '0001', email: 'a@x.test' },
      { id: 'v2', vendorName: 'Beta', code: '0002', email: 'b@x.test' },
      { id: 'v3', vendorName: 'Gamma', code: '0003', email: 'g@x.test' },
    ]);
    fixture.componentRef.setInput('selected', selected);
    fixture.componentRef.setInput('locked', locked);
    fixture.detectChanges();
    return { fixture, cmp: fixture.componentInstance as any };
  }

  it('vendors already sent the RFQ cannot be removed; new ones can be added and removed', () => {
    const { fixture, cmp } = mount(['v1'], ['v1']);
    cmp.toggle('v1', false);
    cmp.remove('v1');
    expect(fixture.componentInstance.selected()).toEqual(['v1']);
    cmp.toggle('v2', true);
    expect(fixture.componentInstance.selected()).toEqual(['v1', 'v2']);
    cmp.clear();
    expect(fixture.componentInstance.selected()).toEqual(['v1']);
  });
});
