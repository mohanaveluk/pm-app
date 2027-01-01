import { vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { of } from 'rxjs';
import { BidDetailComponent } from './bid-detail/bid-detail.component';
import { BidService } from './services/bid.service';
import { BidRecord, BidRfqDetail, bidStageTone } from './models/bid.model';
import { RfqPdfDialogComponent } from '../request-for-quotation/components/rfq-pdf-dialog/rfq-pdf-dialog.component';

const ok = <T>(data: T) => of({ success: true, message: 'ok', data });

const bid = (over: Partial<BidRecord>): BidRecord => ({
  id: 'b', bidNumber: 'BID02-0000001-T', bidType: 'TECHNICAL', priced: false, status: 'SUBMITTED', stage: 'TECHNICAL_REVIEW_PENDING',
  stageLabel: 'Technical Review Pending', submittedAt: '2026-12-20T10:00:00Z', submissionCount: 1, sentForEvaluationAt: null,
  sentForEvaluationBy: null, rfqVendorId: 'rv1', vendorId: 'v1', vendorName: 'Gulf Steel', vendorCode: '0001',
  pricesLocked: false, needsBidOpening: false, canSendForEvaluation: true, canExportPdf: true, ...over,
});

const DETAIL: BidRfqDetail = {
  masterId: 'm1', rfqId: 'r1', rfqNumber: 'RFQ01-0000002', subject: 'Valves', projectCode: 'PRJ-1', projectName: 'Harbour', clientName: null,
  revisions: [
    {
      rfqId: 'r1', revisionNo: 1, status: 'ISSUED', current: true, ndaScope: 'TECHNICAL_AND_COMMERCIAL', sealedBid: true, issuedAt: '2026-12-10',
      bidClosingDate: '2026-12-30', vendorCount: 2, bidOpening: 'NONE',
      bids: [
        bid({ id: 't1' }),
        bid({ id: 'c1', bidNumber: 'BID02-0000001-C', bidType: 'COMMERCIAL', priced: true, stage: 'COMMERCIAL_SEALED',
          stageLabel: 'Commercial Sealed — Bid Opening Pending', pricesLocked: true, needsBidOpening: true, canSendForEvaluation: false, canExportPdf: false }),
      ],
    },
    {
      rfqId: 'r0', revisionNo: 0, status: 'SUPERSEDED', current: false, ndaScope: 'TECHNICAL', sealedBid: false, issuedAt: '2026-12-01',
      bidClosingDate: '2026-12-15', vendorCount: 1, bidOpening: null,
      bids: [bid({ id: 't0', bidNumber: 'BID02-0000000', canSendForEvaluation: false })],
    },
  ],
};

describe('Bids — revisions with their bid records', () => {
  function setup(api: Partial<BidService> = {}) {
    const navigate = vi.fn();
    const service = { detail: vi.fn(() => ok(DETAIL)), sendForEvaluation: vi.fn(() => ok(DETAIL)), downloadPdf: vi.fn(), ...api };
    TestBed.configureTestingModule({
      imports: [BidDetailComponent],
      providers: [
        provideNoopAnimations(),
        { provide: BidService, useValue: service },
        { provide: Router, useValue: { navigate } },
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ rfqId: 'r1' })) } },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of(true) }) } },
      ],
    });
    const fixture = TestBed.createComponent(BidDetailComponent);
    fixture.detectChanges();
    return { fixture, cmp: fixture.componentInstance as any, service, navigate };
  }

  async function stable(fixture: { whenStable(): Promise<unknown>; detectChanges(): void }) {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('groups the bids under each revision; the latest is expanded, the others collapse/expand', async () => {
    const { fixture, cmp } = setup();
    await stable(fixture);
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelectorAll('tr.bd-rev').length).toBe(2);
    expect(el.textContent).toContain('Latest');
    expect(el.textContent).toContain('Superseded');
    // Rev 1 open: a Technical (Unpriced) and a Commercial (Priced) record.
    let nested = el.querySelectorAll('table.bd-nested tbody tr');
    expect(nested.length).toBe(2);
    expect(nested[0].textContent).toContain('Technical');
    expect(nested[0].textContent).toContain('Unpriced');
    expect(nested[1].textContent).toContain('Commercial');
    expect(nested[1].textContent).toContain('Priced');
    // Expanding Rev 0 adds its record; collapsing all hides every nested table.
    cmp.toggle(DETAIL.revisions[1]);
    fixture.detectChanges();
    nested = el.querySelectorAll('table.bd-nested tbody tr');
    expect(nested.length).toBe(3);
    cmp.expandAll(false);
    fixture.detectChanges();
    expect(el.querySelectorAll('table.bd-nested').length).toBe(0);
  });

  it('offers Send for Evaluation on the technical bid, and Initiate Bid Opening for the sealed commercial bid', async () => {
    const { fixture, cmp, service, navigate } = setup();
    await stable(fixture);
    const el: HTMLElement = fixture.nativeElement;
    const sendButtons = [...el.querySelectorAll('table.bd-nested button')].filter((b) => b.textContent?.includes('Send for Evaluation'));
    expect(sendButtons.length).toBe(1);
    expect(el.textContent).not.toMatch(/Send for (Technical|Commercial) Evaluation/);
    expect(el.textContent).toContain('Initiate Bid Opening');
    (sendButtons[0] as HTMLButtonElement).click();
    await stable(fixture);
    expect(service.sendForEvaluation).toHaveBeenCalledWith('t1');
    cmp.initiateBidOpening(DETAIL.revisions[0]);
    expect(navigate).toHaveBeenCalledWith(['/bid-opening', 'r1']);
  });

  it('stage colours', () => {
    expect(bidStageTone('COMMERCIAL_SEALED')).toBe('locked');
    expect(bidStageTone('TECHNICAL_EVALUATION_IN_PROGRESS')).toBe('progress');
    expect(bidStageTone('COMMERCIAL_OPENED')).toBe('open');
    expect(bidStageTone('BUDGETARY_REVIEW_PENDING')).toBe('pending');
  });
});

describe('PDF download dialog', () => {
  it('offers Full RFQ Information (default) and Vendor Quotation Only', () => {
    const close = vi.fn();
    TestBed.configureTestingModule({
      imports: [RfqPdfDialogComponent],
      providers: [
        provideNoopAnimations(),
        { provide: MAT_DIALOG_DATA, useValue: { rfqNumber: 'RFQ02-0000001', revisionNo: 1 } },
        { provide: MatDialogRef, useValue: { close } },
      ],
    });
    const fixture = TestBed.createComponent(RfqPdfDialogComponent);
    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Full RFQ Information');
    expect(text).toContain('Vendor Quotation Only');
    expect(text).not.toMatch(/sealed|RFQ Type/i);
    const cmp = fixture.componentInstance as any;
    cmp.download();
    expect(close).toHaveBeenLastCalledWith('full');
    cmp.pick('quotation');
    cmp.download();
    expect(close).toHaveBeenLastCalledWith('quotation');
  });
});

describe('RFQ Revision History — bids under each revision', () => {
  const rev = (id: string, revisionNo: number, status: string) => ({
    id, code: '0001', rfqNumber: 'RFQ01-0000002', revisionNo, isLatestRevision: id === 'r1', revisionCount: 2, issueDate: null, issuedAt: null,
    status, projectId: 'p1', projectCode: 'PRJ-1', projectName: 'Harbour', clientId: null, clientName: null, subject: 'Valves',
    bidClosingDate: null, sealedBid: true, ndaScope: 'TECHNICAL_AND_COMMERCIAL', pricesRequested: true, requisitions: [], itemCount: 1,
    vendorCount: 2, respondedCount: 1, myStatus: null, myRfqVendorId: null, trackingId: null, createdBy: null, createdAt: '2026-12-01', updatedAt: null,
  });

  async function mount(canSeeBids: boolean) {
    const { RfqRevisionHistoryComponent } = await import('../request-for-quotation/rfq-revision-history/rfq-revision-history.component');
    const { RfqService } = await import('../request-for-quotation/services/rfq.service');
    const { PermissionService } = await import('../../core/rbac/permission.service');
    const { PERMISSIONS } = await import('../../core/rbac/permissions.const');
    const bidService = { detail: vi.fn(() => ok(DETAIL)), sendForEvaluation: vi.fn(() => ok(DETAIL)), downloadPdf: vi.fn() };
    TestBed.configureTestingModule({
      imports: [RfqRevisionHistoryComponent],
      providers: [
        provideNoopAnimations(),
        { provide: RfqService, useValue: { getRevisionHistory: () => ok({ masterId: 'm1', rfqNumber: 'RFQ01-0000002', code: '0001', latestRevisionId: 'r1', latestRevisionNo: 1, canCreateRevision: false, revisions: [rev('r1', 1, 'ISSUED'), rev('r0', 0, 'SUPERSEDED')] }) } },
        { provide: BidService, useValue: bidService },
        { provide: PermissionService, useValue: { hasPermission: (p: string) => p === PERMISSIONS.BIDS_VIEW ? canSeeBids : false } },
        { provide: Router, useValue: { navigate: vi.fn() } },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: 'r1' }) } } },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of(true) }) } },
      ],
    });
    const fixture = TestBed.createComponent(RfqRevisionHistoryComponent);
    fixture.detectChanges();
    for (let i = 0; i < 5; i++) {
      await new Promise((r) => setTimeout(r));
      await fixture.whenStable();
      fixture.detectChanges();
    }
    return { fixture, cmp: fixture.componentInstance as any, bidService };
  }

  it('the latest revision opens with its Technical and Commercial bids; others expand on demand', async () => {
    const { fixture, cmp } = await mount(true);
    const el: HTMLElement = fixture.nativeElement;
    let rows = el.querySelectorAll('table.bd-nested tbody tr');
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain('Unpriced');
    expect(rows[1].textContent).toContain('Priced');
    expect(el.textContent).toContain('Send for Evaluation');
    expect(el.textContent).toContain('Initiate Bid Opening');
    cmp.expandAll(true);
    fixture.detectChanges();
    rows = el.querySelectorAll('table.bd-nested tbody tr');
    expect(rows.length).toBe(3);
    cmp.expandAll(false);
    fixture.detectChanges();
    expect(el.querySelectorAll('table.bd-nested').length).toBe(0);
    // The revision rows themselves stay.
    expect(el.textContent).toContain('Rev 0');
  });

  it('without the Bids permission the revisions show as before, with no bids loaded', async () => {
    const { fixture, bidService } = await mount(false);
    expect(bidService.detail).not.toHaveBeenCalled();
    expect((fixture.nativeElement as HTMLElement).querySelectorAll('table.bd-nested').length).toBe(0);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Rev 1');
  });
});
