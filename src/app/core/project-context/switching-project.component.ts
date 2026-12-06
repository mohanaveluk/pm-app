import { ChangeDetectionStrategy, Component } from '@angular/core';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

/** Shown for a moment while the active project changes (see ProjectSwitchService). */
@Component({
  selector: 'app-switching-project',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatProgressSpinnerModule],
  template: `
    <div class="sp" role="status" aria-live="polite">
      <mat-spinner diameter="36" />
      <p>Switching project…</p>
    </div>
  `,
  styles: [`
    .sp { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; min-height: 40vh; }
    .sp p { margin: 0; color: #6f87a3; font-weight: 500; }
  `],
})
export class SwitchingProjectComponent {}
