import { vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { HttpErrorResponse } from '@angular/common/http';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { of, throwError } from 'rxjs';
import { BidOpeningService } from './services/bid-opening.service';
import { BID_PASSWORD_PATTERN, BidOpeningDetail, bidOpeningError, rfqLabel } from './models/bid-opening.model';
import { AuthorizeDialogComponent } from './components/authorize-dialog/authorize-dialog.component';
import { BidPasswordDialogComponent } from './components/bid-password-dialog/bid-password-dialog.component';

const ok = <T>(data: T) => of({ success: true, message: 'ok', data });
const httpError = (status: number, message: string) => throwError(() => new HttpErrorResponse({ status, error: { message } }));

const DETAIL: BidOpeningDetail = {
  rfqId: 'r-1', rfqNumber: 'RFQ-0007', revisionNo: 1, subject: 'Valves', projectId: 'p-1', projectCode: 'PRJ-1', projectName: 'Harbour',
  rfqStatus: 'ISSUED', bidClosingDate: '2026-12-01', issuedAt: null, vendorCount: 3, responseCount: 2, stage: 'IN_PROGRESS',
  authorizedCount: 2, requiredCount: 3, authorizedByMe: false, canAuthorize: true, openedAt: null,
  authorizations: [], authorizers: [], hasPassword: true, blockedReason: null,
};

describe('bid opening model', () => {
  it('labels revisions and maps API errors', () => {
    expect(rfqLabel({ rfqNumber: 'RFQ-1', revisionNo: 0 })).toBe('RFQ-1');
    expect(rfqLabel({ rfqNumber: 'RFQ-1', revisionNo: 2 })).toBe('RFQ-1 Rev 2');
    expect(bidOpeningError(new HttpErrorResponse({ status: 0 }), 'x')).toMatch(/Cannot reach/);
    expect(bidOpeningError(new HttpErrorResponse({ status: 409, error: { message: 'Already opened' } }), 'x')).toBe('Already opened');
    expect(bidOpeningError(new HttpErrorResponse({ status: 403, error: {} }), 'x')).toMatch(/not an authorized bid opener/);
  });

  it('mirrors the API password rule', () => {
    expect(BID_PASSWORD_PATTERN.test('Bid@Opening123')).toBe(true);
    expect(BID_PASSWORD_PATTERN.test('short@1A')).toBe(false);
  });
});

describe('AuthorizeDialogComponent', () => {
  function setup(api: Partial<BidOpeningService>) {
    const close = vi.fn();
    TestBed.configureTestingModule({
      imports: [AuthorizeDialogComponent],
      providers: [
        provideNoopAnimations(),
        { provide: MAT_DIALOG_DATA, useValue: { detail: DETAIL } },
        { provide: MatDialogRef, useValue: { close } },
        { provide: BidOpeningService, useValue: api },
      ],
    });
    const fixture = TestBed.createComponent(AuthorizeDialogComponent);
    fixture.detectChanges();
    return { fixture, cmp: fixture.componentInstance as any, close, el: fixture.nativeElement as HTMLElement };
  }

  it('says when the authorization completes the quorum', () => {
    const { el } = setup({});
    expect(el.textContent).toContain('completes the quorum');
  });

  it('sends the password, clears it and closes with the updated opening', async () => {
    const authorize = vi.fn(() => ok({ ...DETAIL, stage: 'OPENED' as const, authorizedCount: 3 }));
    const { cmp, close } = setup({ authorize } as any);
    cmp.password.setValue('Bid@Opening123');
    await cmp.submit();
    expect(authorize).toHaveBeenCalledWith('r-1', 'Bid@Opening123');
    expect(cmp.password.value).toBe('');
    expect(close).toHaveBeenCalledWith(expect.objectContaining({ stage: 'OPENED' }));
  });

  it('shows the server refusal and clears the password', async () => {
    const { cmp, close } = setup({ authorize: vi.fn(() => httpError(400, 'The Bid Opening Authorization Password is incorrect.')) } as any);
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

describe('BidPasswordDialogComponent', () => {
  function setup(api: Partial<BidOpeningService>) {
    const close = vi.fn();
    TestBed.configureTestingModule({
      imports: [BidPasswordDialogComponent],
      providers: [
        provideNoopAnimations(),
        { provide: MAT_DIALOG_DATA, useValue: { firstTime: true } },
        { provide: MatDialogRef, useValue: { close } },
        { provide: MatSnackBar, useValue: { open: vi.fn() } },
        { provide: BidOpeningService, useValue: api },
      ],
    });
    const fixture = TestBed.createComponent(BidPasswordDialogComponent);
    fixture.detectChanges();
    return { cmp: fixture.componentInstance as any, close };
  }

  it('sends a code → verifies → sets the password with the ticket', async () => {
    const api = {
      requestOtp: vi.fn(() => ok({ maskedEmail: 'o***@x.test', expiresInSeconds: 600, resendAfterSeconds: 60 })),
      verifyOtp: vi.fn(() => ok({ resetTicket: 'ticket-1', expiresInSeconds: 600 })),
      setPassword: vi.fn(() => ok({ hasPassword: true })),
    };
    const { cmp, close } = setup(api as any);
    await cmp.send();
    expect(cmp.step()).toBe('verify');
    expect(cmp.sentTo()).toBe('o***@x.test');
    expect(cmp.resendIn()).toBe(60);

    cmp.code.setValue('12345');
    await cmp.verify();
    expect(api.verifyOtp).not.toHaveBeenCalled(); // 6 digits needed
    cmp.code.setValue('123456');
    await cmp.verify();
    expect(cmp.step()).toBe('set');

    cmp.form.setValue({ password: 'Bid@Opening123', confirm: 'Different@123' });
    await cmp.save();
    expect(api.setPassword).not.toHaveBeenCalled();
    cmp.form.setValue({ password: 'Bid@Opening123', confirm: 'Bid@Opening123' });
    await cmp.save();
    expect(api.setPassword).toHaveBeenCalledWith('ticket-1', 'Bid@Opening123');
    expect(close).toHaveBeenCalledWith(true);
    cmp.ngOnDestroy?.();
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
