import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { firstValueFrom } from 'rxjs';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ConfirmDialogComponent, ConfirmDialogData } from '../../../../shared/components/confirm-dialog/confirm-dialog.component';
import { BidOpeningAuthorizersStore } from '../../store/bid-opening-authorizers.store';
import {
  AuthorizedUser, BidOpeningAuthorization, INVITATION_LABELS, USER_STATUS_LABELS, initialsOf,
} from '../../models/bid-opening.model';

export interface AuthorizerViewDialogData {
  authorizationId: string;
  canManage: boolean;
}

/** Read-only details of a project's authorization — its users, invitations and settings; resend / revoke for administrators. */
@Component({
  selector: 'app-authorizer-view-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, MatDialogModule, MatButtonModule, MatIconModule, MatProgressSpinnerModule, MatTooltipModule],
  templateUrl: './authorizer-view-dialog.component.html',
  styleUrl: './authorizer-view-dialog.component.scss',
})
export class AuthorizerViewDialogComponent implements OnInit {
  private readonly store = inject(BidOpeningAuthorizersStore);
  private readonly dialog = inject(MatDialog);
  private readonly ref = inject(MatDialogRef<AuthorizerViewDialogComponent, 'edit' | undefined>);
  protected readonly data = inject<AuthorizerViewDialogData>(MAT_DIALOG_DATA);
  protected readonly initialsOf = initialsOf;
  protected readonly statusLabels = USER_STATUS_LABELS;
  protected readonly invitationLabels = INVITATION_LABELS;

  protected readonly a = signal<BidOpeningAuthorization | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal<string | null>(null);

  async ngOnInit(): Promise<void> {
    try {
      this.a.set(await this.store.get(this.data.authorizationId));
    } catch {
      this.error.set('Unable to load the authorization.');
    }
  }

  edit(): void { this.ref.close('edit'); }

  /** Resend is useful for a failed email, or an external account still waiting for activation. */
  canResend(u: AuthorizedUser): boolean {
    return this.data.canManage && u.status === 'ACTIVE' && (u.invitationStatus === 'FAILED' || (u.userType === 'EXTERNAL' && !u.accountActive) || u.userType === 'INTERNAL');
  }

  async resend(u: AuthorizedUser): Promise<void> {
    const a = this.a();
    if (!a) return;
    this.busy.set(u.id);
    try { this.a.set(await this.store.resend(a, u.id)); } catch { /* surfaced by the store */ } finally { this.busy.set(null); }
  }

  async revoke(u: AuthorizedUser): Promise<void> {
    const a = this.a();
    if (!a) return;
    const ok = await firstValueFrom(this.dialog.open<ConfirmDialogComponent, ConfirmDialogData, boolean>(ConfirmDialogComponent, {
      width: '440px', data: {
        title: `Revoke ${u.name}?`, message: `${u.name} will no longer be able to take part in opening the sealed bids of ${a.projectCode}. The history is kept.`,
        confirmText: 'Revoke', color: 'warn', icon: 'person_remove',
      },
    }).afterClosed());
    if (!ok) return;
    this.busy.set(u.id);
    try { this.a.set(await this.store.revoke(a, u.id)); } catch { /* surfaced by the store */ } finally { this.busy.set(null); }
  }
}
