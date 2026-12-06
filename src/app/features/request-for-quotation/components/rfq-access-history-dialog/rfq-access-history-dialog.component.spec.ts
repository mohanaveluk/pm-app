import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';
import { environment } from '../../../../../environments/environment';
import { RfqAccessHistoryDialogComponent } from './rfq-access-history-dialog.component';

const URL = `${environment.apiUrl}/v1/rfq-access-audit/rfq/r-1/history`;
const row = (over: Record<string, unknown>) => ({
  id: Math.random().toString(36).slice(2), accessedAt: '2026-12-05T10:00:00Z', eventType: 'RFQ_OPENED', revisionNo: 0,
  userEmail: 'buyer@x.test', userType: 'INTERNAL', resourceType: 'RFQ', sealedBid: false, bidOpeningStatus: null,
  pricesVisible: true, accessGranted: true, denialReason: null, ipAddress: '10.0.0.1', ...over,
});

function setup() {
  TestBed.configureTestingModule({
    imports: [RfqAccessHistoryDialogComponent],
    providers: [
      provideNoopAnimations(), provideHttpClient(), provideHttpClientTesting(),
      { provide: MAT_DIALOG_DATA, useValue: { rfqId: 'r-1', rfqNumber: 'ANT0000001', sealedBid: true } },
    ],
  });
  const fixture = TestBed.createComponent(RfqAccessHistoryDialogComponent);
  return { fixture, http: TestBed.inject(HttpTestingController), el: () => fixture.nativeElement as HTMLElement };
}

const settle = async (f: { detectChanges(): void; whenStable(): Promise<unknown> }) => {
  await new Promise((r) => setTimeout(r));
  f.detectChanges();
  await f.whenStable();
  f.detectChanges();
};

describe('RfqAccessHistoryDialogComponent', () => {
  it('lists who viewed the RFQ, sealed or not and with prices visible or not, with the totals', async () => {
    const t = setup();
    t.fixture.detectChanges();
    const req = t.http.expectOne((r) => r.url === URL);
    expect(req.request.params.get('page')).toBe('1');
    req.flush({ data: {
      items: [
        row({ eventType: 'PRICES_RESTRICTED', sealedBid: true, bidOpeningStatus: 'SEALED', pricesVisible: false, userEmail: 'lead@x.test' }),
        row({ eventType: 'UNAUTHORIZED_ACCESS', sealedBid: true, accessGranted: false, denialReason: 'Not an authorized bid opener', userEmail: 'eve@x.test' }),
        row({}),
      ],
      total: 3, page: 1, limit: 50,
      summary: { views: 2, viewers: 2, sealedViews: 1, priceViews: 0, refused: 1, downloads: 0 },
    } });
    await settle(t.fixture);
    const text = t.el().textContent!;
    expect(text).toContain('ANT0000001');
    expect(text).toContain('lead@x.test');
    expect(text).toContain('Viewed — prices restricted');
    expect(text).toContain('Restricted');
    expect(text).toContain('Not an authorized bid opener');
    expect(t.el().querySelectorAll('tbody tr').length).toBe(3);

    // Filter the page: sealed-bid rows only, then refused only.
    (t.fixture.componentInstance as any).filter.set('sealed');
    await settle(t.fixture);
    expect(t.el().querySelectorAll('tbody tr').length).toBe(2);
    (t.fixture.componentInstance as any).filter.set('refused');
    await settle(t.fixture);
    expect(t.el().querySelectorAll('tbody tr').length).toBe(1);
  });

  it('explains a refusal (administrators only)', async () => {
    const t = setup();
    t.fixture.detectChanges();
    t.http.expectOne((r) => r.url === URL).flush({ message: 'Forbidden' }, { status: 403, statusText: 'Forbidden' });
    await settle(t.fixture);
    expect(t.el().textContent).toContain('Only administrators can see the access history.');
  });
});
