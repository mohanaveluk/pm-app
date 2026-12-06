import { vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { HttpErrorResponse } from '@angular/common/http';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { of, throwError } from 'rxjs';
import { BidOpeningService } from './services/bid-opening.service';
import { BidOpeningDetail, STAGE_LABELS, bidOpeningError, rfqLabel } from './models/bid-opening.model';
import { AuthorizeDialogComponent } from './components/authorize-dialog/authorize-dialog.component';
import { ValidateUserDialogComponent } from './components/validate-user-dialog/validate-user-dialog.component';

const ok = <T>(data: T) => of({ success: true, message: 'ok', data });
const httpError = (status: number, message: string) => throwError(() => new HttpErrorResponse({ status, error: { message } }));

const DETAIL: BidOpeningDetail = {
  rfqId: 'r-1', rfqNumber: 'RFQ-0007', revisionNo: 1, subject: 'Valves', projectId: 'p-1', projectCode: 'PRJ-1', projectName: 'Harbour',
  rfqStatus: 'ISSUED', bidClosingDate: '2026-12-01', issuedAt: null, vendorCount: 3, responseCount: 2, stage: 'IN_PROGRESS',
  authorizedCount: 2, requiredCount: 3, authorizedByMe: false, canAuthorize: true, openedAt: null,
  authorizations: [], authorizers: [], validated: true, blockedReason: null,
  submissions: [
    { rfqVendorId: 'v-1', vendorName: 'Acme', vendorCode: 'V1', respondedAt: '2026-11-20', selected: true },
    { rfqVendorId: 'v-2', vendorName: 'Globex', vendorCode: 'V2', respondedAt: '2026-11-21', selected: false },
  ],
  selectedVendorIds: ['v-1'],
};

describe('bid opening model', () => {
  it('labels revisions and maps API errors', () => {
    expect(rfqLabel({ rfqNumber: 'RFQ-1', revisionNo: 0 })).toBe('RFQ-1');
    expect(rfqLabel({ rfqNumber: 'RFQ-1', revisionNo: 2 })).toBe('RFQ-1 Rev 2');
    expect(bidOpeningError(new HttpErrorResponse({ status: 0 }), 'x')).toMatch(/Cannot reach/);
    expect(bidOpeningError(new HttpErrorResponse({ status: 409, error: { message: 'Already opened' } }), 'x')).toBe('Already opened');
    expect(bidOpeningError(new HttpErrorResponse({ status: 403, error: {} }), 'x')).toMatch(/not an authorized bid opener/);
  });

  it('calls an opened RFQ "Bids Opened"', () => {
    expect(STAGE_LABELS.OPENED).toBe('Bids Opened');
  });
});

describe('AuthorizeDialogComponent', () => {
  function setup(api: Partial<BidOpeningService>) {
    const close = vi.fn();
    TestBed.configureTestingModule({
      imports: [AuthorizeDialogComponent],
      providers: [
        provideNoopAnimations(),
        { provide: MAT_DIALOG_DATA, useValue: { detail: DETAIL, vendorIds: ['v-1'] } },
        { provide: MatDialogRef, useValue: { close } },
        { provide: BidOpeningService, useValue: api },
      ],
    });
    const fixture = TestBed.createComponent(AuthorizeDialogComponent);
    fixture.detectChanges();
    return { fixture, cmp: fixture.componentInstance as any, close, el: fixture.nativeElement as HTMLElement };
  }

  it('says when the authorization completes the quorum, lists the chosen vendors and warns about the rest', () => {
    const { el } = setup({});
    expect(el.textContent).toContain('completes the quorum');
    expect(el.textContent).toContain('Acme');
    expect(el.textContent).not.toContain('Globex');
    expect(el.textContent).toContain('1 submission will stay sealed');
    expect(el.textContent).toContain('sign-in password');
  });

  it('sends the sign-in password with the chosen vendors, clears it and closes with the updated opening', async () => {
    const authorize = vi.fn(() => ok({ ...DETAIL, stage: 'OPENED' as const, authorizedCount: 3 }));
    const { cmp, close } = setup({ authorize } as any);
    cmp.password.setValue('test-password');
    await cmp.submit();
    expect(authorize).toHaveBeenCalledWith('r-1', 'test-password', ['v-1']);
    expect(cmp.password.value).toBe('');
    expect(close).toHaveBeenCalledWith(expect.objectContaining({ stage: 'OPENED' }));
  });

  it('shows the server refusal and clears the password', async () => {
    const { cmp, close } = setup({ authorize: vi.fn(() => httpError(400, 'The password is incorrect.')) } as any);
    cmp.password.setValue('wrong');
    await cmp.submit();
    expect(cmp.error()).toMatch(/incorrect/);
    expect(cmp.password.value).toBe('');
    expect(close).not.toHaveBeenCalled();
  });

  it('does not call the API without a password', async () => {
    const authorize = vi.fn();
    const { cmp } = setup({ authorize } as any);
    await cmp.submit();
    expect(authorize).not.toHaveBeenCalled();
  });
});

describe('ValidateUserDialogComponent', () => {
  function setup(api: Partial<BidOpeningService>) {
    const close = vi.fn();
    TestBed.configureTestingModule({
      imports: [ValidateUserDialogComponent],
      providers: [
        provideNoopAnimations(),
        { provide: MatDialogRef, useValue: { close } },
        { provide: MatSnackBar, useValue: { open: vi.fn() } },
        { provide: BidOpeningService, useValue: api },
      ],
    });
    const fixture = TestBed.createComponent(ValidateUserDialogComponent);
    fixture.detectChanges();
    return { fixture, cmp: fixture.componentInstance as any, close };
  }

  it('sends a code → verifies → closes validated (no new password)', async () => {
    const api = {
      requestOtp: vi.fn(() => ok({ maskedEmail: 'o***@x.test', expiresInSeconds: 600, resendAfterSeconds: 60 })),
      verifyOtp: vi.fn(() => ok({ validated: true, validatedAt: '2026-12-06', locked: false, lockedUntil: null, resendAvailableAt: null, maskedEmail: 'o***@x.test' })),
    };
    const { fixture, cmp, close } = setup(api as any);
    await cmp.send();
    expect(cmp.step()).toBe('verify');
    expect(cmp.sentTo()).toBe('o***@x.test');
    expect(cmp.resendIn()).toBe(60);

    cmp.code.setValue('12345');
    await cmp.verify();
    expect(api.verifyOtp).not.toHaveBeenCalled(); // 6 digits needed
    cmp.code.setValue('123456');
    await cmp.verify();
    expect(api.verifyOtp).toHaveBeenCalledWith('123456');
    expect(close).toHaveBeenCalledWith(true);
    fixture.destroy();
  });

  it('shows a wrong code from the server', async () => {
    const { cmp } = setup({
      requestOtp: vi.fn(() => ok({ maskedEmail: 'm', expiresInSeconds: 600, resendAfterSeconds: 0 })),
      verifyOtp: vi.fn(() => httpError(400, 'The code is incorrect.')),
    } as any);
    await cmp.send();
    cmp.code.setValue('000000');
    await cmp.verify();
    expect(cmp.step()).toBe('verify');
    expect(cmp.error()).toBe('The code is incorrect.');
  });

  it('shows the resend limit', async () => {
    const { cmp } = setup({ requestOtp: vi.fn(() => httpError(429, 'Please wait 40 seconds before requesting another code.')) } as any);
    await cmp.send();
    expect(cmp.step()).toBe('send');
    expect(cmp.error()).toMatch(/wait 40 seconds/);
  });
});
