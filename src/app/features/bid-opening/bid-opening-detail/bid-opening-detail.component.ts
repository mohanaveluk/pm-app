import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { PermissionService } from '../../../core/rbac/permission.service';
import { PERMISSIONS } from '../../../core/rbac/permissions.const';
import { BidOpeningService } from '../services/bid-opening.service';
import { BidOpeningDetail, STAGE_LABELS, bidOpeningError, rfqLabel } from '../models/bid-opening.model';
import { AuthorizeDialogComponent, AuthorizeDialogData, AuthorizeDialogResult } from '../components/authorize-dialog/authorize-dialog.component';
import { ValidateUserDialogComponent } from '../components/validate-user-dialog/validate-user-dialog.component';

/**
 * One sealed-bid RFQ on the Bid Opening screen: the vendor submissions (the
 * first authorizer ticks the ones to open; the others authorize that choice),
 * who has authorized, who still can, and the signed-in user's own Authorize
 * action. Prices never appear here — once released they are on the RFQ itself.
 */
@Component({
  selector: 'app-bid-opening-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, RouterLink, MatButtonModule, MatCheckboxModule, MatIconModule, MatTooltipModule, MatProgressBarModule],
  templateUrl: './bid-opening-detail.component.html',
  styleUrl: './bid-opening-detail.component.scss',
})
export class BidOpeningDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly rfqId = (): string => this.route.snapshot.paramMap.get('rfqId') ?? '';

  private readonly api = inject(BidOpeningService);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);
  private readonly permissions = inject(PermissionService);

  protected readonly STAGE_LABELS = STAGE_LABELS;
  protected readonly detail = signal<BidOpeningDetail | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly label = computed(() => { const d = this.detail(); return d ? rfqLabel(d) : ''; });
  protected readonly percent = computed(() => {
    const d = this.detail();
    return d && d.requiredCount ? Math.min(100, Math.round((d.authorizedCount / d.requiredCount) * 100)) : 0;
  });
  /** The submissions ticked by this user (before any opening has started). */
  protected readonly chosen = signal<string[]>([]);
  /** The choice is the user's only while no opening is in progress; afterwards it is fixed. */
  protected readonly choosing = computed(() => {
    const d = this.detail();
    return !!d && d.canAuthorize && !d.selectedVendorIds && d.stage === 'PENDING';
  });
  protected readonly selection = computed(() => this.detail()?.selectedVendorIds ?? this.chosen());
  protected readonly allChosen = computed(() => {
    const d = this.detail();
    return !!d && d.submissions.length > 0 && this.chosen().length === d.submissions.length;
  });
  /** Buyers open the RFQ itself to compare the released prices. */
  protected readonly canOpenRfq = computed(() => this.permissions.hasPermission(PERMISSIONS.RFQ_VIEW));

  private readonly destroyRef = inject(DestroyRef);

  /** Reloads when the route moves to another RFQ (e.g. from a notification). */
  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => void this.load());
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const d = (await firstValueFrom(this.api.get(this.rfqId()))).data;
      this.detail.set(d);
      // Keep what the user ticked if the submissions are still there; nothing is ticked by default.
      this.chosen.update((ids) => ids.filter((id) => d.submissions.some((s) => s.rfqVendorId === id)));
    } catch (err) {
      this.error.set(bidOpeningError(err, 'Unable to load this bid opening.'));
    } finally {
      this.loading.set(false);
    }
  }

  protected toggle(id: string, checked: boolean): void {
    this.chosen.update((ids) => (checked ? [...new Set([...ids, id])] : ids.filter((x) => x !== id)));
  }

  protected toggleAll(checked: boolean): void {
    this.chosen.set(checked ? (this.detail()?.submissions ?? []).map((s) => s.rfqVendorId) : []);
  }

  protected authorize(): void {
    const d = this.detail();
    if (!d) return;
    if (!d.validated) { this.validateUser(); return; }
    const vendorIds = this.selection();
    if (!vendorIds.length) {
      this.snack.open('Tick the vendor submissions to open first.', 'Close', { duration: 4000 });
      return;
    }
    const data: AuthorizeDialogData = { detail: d, vendorIds };
    this.dialog.open<AuthorizeDialogComponent, AuthorizeDialogData, AuthorizeDialogResult>(AuthorizeDialogComponent, {
      data, width: '520px', maxWidth: '95vw', disableClose: true,
    }).afterClosed().subscribe((result) => {
      if (!result) return;
      this.detail.set(result);
      this.snack.open(result.stage === 'OPENED'
        ? 'Bids opened — the prices of the selected vendors are released.'
        : `Your authorization was recorded (${result.authorizedCount} of ${result.requiredCount}).`, 'Close', { duration: 6000 });
    });
  }

  /** Validate User (once): a code sent to the user's own email. */
  protected validateUser(): void {
    this.dialog.open(ValidateUserDialogComponent, { width: '520px', maxWidth: '95vw', disableClose: true })
      .afterClosed().subscribe((done) => { if (done) void this.load(); });
  }
}
