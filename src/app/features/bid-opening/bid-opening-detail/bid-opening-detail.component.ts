import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { PermissionService } from '../../../core/rbac/permission.service';
import { PERMISSIONS } from '../../../core/rbac/permissions.const';
import { BidOpeningService } from '../services/bid-opening.service';
import { BidOpeningDetail, STAGE_LABELS, bidOpeningError, rfqLabel } from '../models/bid-opening.model';
import { AuthorizeDialogComponent, AuthorizeDialogData, AuthorizeDialogResult } from '../components/authorize-dialog/authorize-dialog.component';
import { BidPasswordDialogComponent, BidPasswordDialogData } from '../components/bid-password-dialog/bid-password-dialog.component';

/**
 * One sealed-bid RFQ on the Bid Opening screen: who has authorized, who still
 * can, and the signed-in user's own Authorize action. Prices never appear
 * here — once released they are on the RFQ itself (for buyers).
 */
@Component({
  selector: 'app-bid-opening-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, RouterLink, MatButtonModule, MatIconModule, MatTooltipModule, MatProgressBarModule],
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
      this.detail.set((await firstValueFrom(this.api.get(this.rfqId()))).data);
    } catch (err) {
      this.error.set(bidOpeningError(err, 'Unable to load this bid opening.'));
    } finally {
      this.loading.set(false);
    }
  }

  protected authorize(): void {
    const d = this.detail();
    if (!d) return;
    if (!d.hasPassword) { this.setPassword(true); return; }
    const data: AuthorizeDialogData = { detail: d };
    this.dialog.open<AuthorizeDialogComponent, AuthorizeDialogData, AuthorizeDialogResult>(AuthorizeDialogComponent, {
      data, width: '500px', maxWidth: '95vw', disableClose: true,
    }).afterClosed().subscribe((result) => {
      if (result === 'forgot') { this.setPassword(false); return; }
      if (!result) return;
      this.detail.set(result);
      this.snack.open(result.stage === 'OPENED'
        ? 'Quorum met — the bid prices are released.'
        : `Your authorization was recorded (${result.authorizedCount} of ${result.requiredCount}).`, 'Close', { duration: 6000 });
    });
  }

  protected setPassword(firstTime: boolean): void {
    const data: BidPasswordDialogData = { firstTime };
    this.dialog.open(BidPasswordDialogComponent, { data, width: '520px', maxWidth: '95vw', disableClose: true })
      .afterClosed().subscribe((saved) => { if (saved) void this.load(); });
  }
}
