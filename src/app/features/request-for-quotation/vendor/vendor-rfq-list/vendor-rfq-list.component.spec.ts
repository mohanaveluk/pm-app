import { vi } from 'vitest';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { RfqService } from '../../services/rfq.service';
import { RfqListItem } from '../../models/rfq.model';
import { VendorRfqAccessService } from '../../../../core/rbac/vendor-rfq-access.service';
import { VendorRfqListComponent, bidActionOf, bidRowsOf } from './vendor-rfq-list.component';

const rfq = (id: string, extra: Partial<RfqListItem> = {}): RfqListItem => ({
  id, rfqNumber: `RFQ02-000000${id}`, revisionNo: 0, subject: `Subject ${id}`, status: 'ISSUED', myStatus: 'ISSUED',
  bidClosingDate: null, issueDate: '2027-01-01', itemCount: 3, projectName: 'Plant', clientName: null, bidParts: [],
  ...extra,
} as unknown as RfqListItem);

function setup(mode: 'rfqs' | 'submit', items: RfqListItem[]) {
  const navigate = vi.fn();
  TestBed.configureTestingModule({
    imports: [VendorRfqListComponent],
    providers: [
      provideNoopAnimations(),
      { provide: RfqService, useValue: { getRfqs: () => of({ success: true, data: { items, total: items.length } }) } },
      { provide: VendorRfqAccessService, useValue: { summary: signal(null), refresh: vi.fn() } },
      { provide: Router, useValue: { navigate } },
      { provide: ActivatedRoute, useValue: { snapshot: { data: mode === 'submit' ? { vendorListMode: 'submit' } : {} } } },
    ],
  });
  const fixture = TestBed.createComponent(VendorRfqListComponent);
  fixture.detectChanges();
  return { fixture, cmp: fixture.componentInstance as any, navigate, el: fixture.nativeElement as HTMLElement };
}

describe('Vendor RFQ lists — Individual / Grouped views', () => {
  beforeEach(() => localStorage.clear());

  it('splits a two-part RFQ into its Technical and Commercial Bid; a one-part RFQ is one quotation', () => {
    expect(bidRowsOf(rfq('1', { bidParts: ['TECHNICAL', 'COMMERCIAL'] })).map((b) => b.part)).toEqual(['TECHNICAL', 'COMMERCIAL']);
    expect(bidRowsOf(rfq('2')).map((b) => b.part)).toEqual([null]);
  });

  it('the bid button says where the quotation stands', () => {
    const now = new Date('2027-01-10T12:00:00Z');
    const label = (x: Partial<RfqListItem>) => bidActionOf({ status: 'ISSUED', myStatus: 'ISSUED', bidClosingDate: '2027-01-20', ...x } as RfqListItem, now).label;
    expect(label({})).toBe('Submit Quotation');
    expect(label({ myStatus: 'ACKNOWLEDGED' })).toBe('Submit Quotation');
    expect(label({ myStatus: 'RESPONDED' })).toBe('Update Quotation');
    expect(label({ myStatus: 'RESPONDED', bidClosingDate: '2027-01-05' })).toBe('View Quotation');
    expect(label({ myStatus: 'RESPONDED', status: 'CLOSED' as RfqListItem['status'] })).toBe('View Quotation');
    expect(label({ myStatus: 'DECLINED' })).toBe('View RFQ');
    expect(label({ status: 'SUPERSEDED' as RfqListItem['status'] })).toBe('View RFQ');
  });

  it('individual view: one row per bid, Acknowledge separate from Submit Quotation', () => {
    const { cmp, el } = setup('rfqs', [rfq('1', { bidParts: ['TECHNICAL', 'COMMERCIAL'] }), rfq('2')]);
    expect(cmp.displayRows().length).toBe(3);
    expect(el.querySelectorAll('tr.pl-row').length).toBe(3);
    const text = el.textContent ?? '';
    expect(text).toContain('Technical Bid');
    expect(text).toContain('Acknowledge');
    expect(text).toContain('Submit Quotation');
  });

  it('grouped view: one row per RFQ, expanding shows its bids with Submit Quotation and a PDF each; the view is remembered per menu', () => {
    const { fixture, cmp, el, navigate } = setup('rfqs', [rfq('1', { bidParts: ['TECHNICAL', 'COMMERCIAL'] })]);
    cmp.setView('grouped');
    fixture.detectChanges();
    expect(el.querySelectorAll('tr.pl-row').length).toBe(1);
    expect(el.querySelector('.vl-child-table')).toBeNull();
    cmp.toggleExpand('1');
    fixture.detectChanges();
    const child = el.querySelector('.vl-child-table')!;
    expect(child.querySelectorAll(':scope > tbody > tr').length).toBe(2);
    expect(child.querySelectorAll('button').length).toBe(4); // Submit Quotation + PDF per bid
    cmp.openBid({ rfq: cmp.rows()[0], part: 'COMMERCIAL' });
    expect(navigate).toHaveBeenCalledWith(['/submit-quotations', '1'], { queryParams: { part: 'commercial' } });
    expect(localStorage.getItem('pm_vendor_rfqs_view')).toBe('grouped');
    expect(localStorage.getItem('pm_vendor_submit_quotation_view')).toBeNull();
  });

  it('Submit Quotation menu: no Acknowledge; its own column settings; Bid Type only in the individual view', () => {
    const { fixture, cmp, el } = setup('submit', [rfq('1', { bidParts: ['TECHNICAL', 'COMMERCIAL'] })]);
    expect(el.textContent).not.toContain('Acknowledge');
    expect(cmp.columns.displayed()).toContain('part');
    expect(cmp.columns.displayed()).not.toContain('issueDate'); // hidden by default
    cmp.columns.toggle('subject');
    expect(localStorage.getItem('pm_vendor_submit_quotation_columns')).toContain('subject');
    expect(localStorage.getItem('pm_vendor_rfqs_columns')).toBeNull();
    cmp.setView('grouped');
    fixture.detectChanges();
    expect(cmp.groupedColumns()).not.toContain('part');
    expect(cmp.groupedColumns()[0]).toBe('expand');
  });
});
