import { ChangeDetectionStrategy, Component, OnDestroy, computed, effect, inject, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatTabsModule } from '@angular/material/tabs';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { PreferencesService } from '../../core/services/preferences.service';
import {
  DateFormat, NAVIGATION_THEMES, NavigationThemePreset, UserPreferences,
} from '../../core/models/preferences.model';
import { ConfirmDialogComponent, ConfirmDialogData } from '../../shared/components/confirm-dialog/confirm-dialog.component';

type Key = keyof UserPreferences;

/** Notification switches; security and procurement emails that must be delivered are never governed by these. */
const NOTIFICATION_OPTIONS: ReadonlyArray<{ key: Key; label: string; hint: string }> = [
  { key: 'inAppNotifications', label: 'In-app notifications', hint: 'The bell and notification centre.' },
  { key: 'emailNotifications', label: 'Email notifications', hint: 'Optional, informational emails.' },
  { key: 'assignmentNotifications', label: 'Assignment notifications', hint: 'You are assigned to a project, task or role.' },
  { key: 'approvalNotifications', label: 'Approval notifications', hint: 'Items waiting for, or completing, approval.' },
  { key: 'rfqNotifications', label: 'RFQ notifications', hint: 'RFQ issue, vendor responses, revisions.' },
  { key: 'bidOpeningNotifications', label: 'Bid opening notifications', hint: 'Bid opening authorizations and sessions.' },
  { key: 'reminderNotifications', label: 'Reminder notifications', hint: 'Due dates and follow-ups.' },
];

const SAMPLE_DATE = new Date(2026, 11, 31, 14, 30);

function formatSample(f: DateFormat): string {
  const d = String(SAMPLE_DATE.getDate()).padStart(2, '0');
  const m = String(SAMPLE_DATE.getMonth() + 1).padStart(2, '0');
  const y = SAMPLE_DATE.getFullYear();
  return f === 'MM/DD/YYYY' ? `${m}/${d}/${y}` : f === 'YYYY-MM-DD' ? `${y}-${m}-${d}` : `${d}/${m}/${y}`;
}

function timeZones(): string[] {
  const intl = Intl as unknown as { supportedValuesOf?: (k: string) => string[] };
  const zones = intl.supportedValuesOf?.('timeZone') ?? [];
  return zones.includes('UTC') ? zones : ['UTC', ...zones];
}

/**
 * /preferences (and /settings/preferences) — the signed-in user's own preferences.
 * Changes preview immediately; they are saved with Save, or automatically when Auto Save is on.
 * Auto Save applies to this page only — business transactions (RFQs, requisitions, approvals…) are always saved
 * or submitted explicitly.
 */
@Component({
  selector: 'app-preferences',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatePipe, FormsModule, MatTabsModule, MatButtonModule, MatButtonToggleModule, MatFormFieldModule, MatSelectModule,
    MatSlideToggleModule, MatIconModule, MatProgressSpinnerModule, MatTooltipModule,
  ],
  templateUrl: './preferences.component.html',
  styleUrl: './preferences.component.scss',
})
export class PreferencesComponent implements OnDestroy {
  protected readonly prefs = inject(PreferencesService);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);

  protected readonly themes = NAVIGATION_THEMES;
  protected readonly notificationOptions = NOTIFICATION_OPTIONS;
  protected readonly dateFormats: DateFormat[] = ['DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD'];
  protected readonly pageSizes = [10, 25, 50, 100];
  protected readonly timeZones = timeZones();
  protected readonly formatSample = formatSample;
  protected readonly sampleDate = SAMPLE_DATE;

  /** What the page shows (and previews); differs from the saved set until saved. */
  protected readonly draft = signal<UserPreferences>({ ...this.prefs.preferences() });
  protected readonly saving = signal(false);
  protected readonly dirty = computed(() => {
    const saved = this.prefs.preferences();
    const d = this.draft();
    return (Object.keys(d) as Key[]).some((k) => d[k] !== saved[k]);
  });
  protected readonly autoSave = computed(() => this.draft().autoSaveEnabled);
  protected readonly selectedTheme = computed<NavigationThemePreset>(
    () => this.themes.find((t) => t.id === this.draft().navigationTheme) ?? this.themes[0],
  );

  constructor() {
    // Follow the saved preferences (first load, reset, auto-save round trips) while nothing is pending here.
    effect(() => {
      const saved = this.prefs.preferences();
      if (!untracked(() => this.dirty())) untracked(() => this.draft.set({ ...saved }));
    });
  }

  ngOnDestroy(): void {
    // Leaving with unsaved changes drops the preview.
    if (this.dirty() && !this.autoSave()) this.prefs.restore();
  }

  set<K extends Key>(key: K, value: UserPreferences[K]): void {
    this.draft.update((d) => ({ ...d, [key]: value }));
    if (this.autoSave()) this.prefs.queueAutoSave({ [key]: value } as Partial<UserPreferences>);
    else this.prefs.preview(this.draft());
  }

  /** Turning Auto Save on saves what is on the page at once; turning it off is saved immediately too. */
  setAutoSave(on: boolean): void {
    this.draft.update((d) => ({ ...d, autoSaveEnabled: on }));
    this.prefs.queueAutoSave(on ? { ...this.draft() } : { autoSaveEnabled: false });
  }

  async save(): Promise<void> {
    if (this.saving()) return;
    this.saving.set(true);
    try {
      await this.prefs.save(this.draft());
      this.draft.set({ ...this.prefs.preferences() });
      this.snack.open('Preferences saved', 'OK', { duration: 3000 });
    } catch {
      this.snack.open('Unable to save your preferences. Please try again.', 'OK', { duration: 5000 });
    } finally {
      this.saving.set(false);
    }
  }

  discard(): void {
    this.draft.set({ ...this.prefs.preferences() });
    this.prefs.restore();
  }

  async resetToDefault(): Promise<void> {
    const ok = await firstValueFrom(this.dialog.open<ConfirmDialogComponent, ConfirmDialogData, boolean>(ConfirmDialogComponent, {
      width: '420px',
      data: { title: 'Reset preferences?', message: 'All your preferences go back to the defaults.', confirmText: 'Reset', icon: 'restart_alt' },
    }).afterClosed());
    if (!ok) return;
    this.saving.set(true);
    try {
      await this.prefs.reset();
      this.draft.set({ ...this.prefs.preferences() });
      this.snack.open('Preferences reset to the defaults', 'OK', { duration: 3000 });
    } catch {
      this.snack.open('Unable to reset your preferences. Please try again.', 'OK', { duration: 5000 });
    } finally {
      this.saving.set(false);
    }
  }

}
