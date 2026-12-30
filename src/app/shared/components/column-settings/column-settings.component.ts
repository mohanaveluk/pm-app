import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDividerModule } from '@angular/material/divider';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ColumnSettings } from './column-settings';

/** The Column Settings button and menu of a list: tick the columns to show; Reset Columns restores the defaults. */
@Component({
  selector: 'app-column-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatCheckboxModule, MatDividerModule, MatIconModule, MatMenuModule, MatTooltipModule],
  template: `
    <button mat-icon-button type="button" [matMenuTriggerFor]="menu" matTooltip="Column Settings" aria-label="Column Settings">
      <mat-icon>view_column</mat-icon>
    </button>
    <mat-menu #menu="matMenu" class="column-settings-menu">
      @for (col of settings().choosable; track col.key) {
        <button mat-menu-item type="button" (click)="$event.stopPropagation(); settings().toggle(col.key)">
          <mat-checkbox [checked]="settings().isVisible(col.key)" (click)="$event.stopPropagation()" (change)="settings().toggle(col.key)">
            {{ col.label }}
          </mat-checkbox>
        </button>
      }
      <mat-divider />
      <button mat-menu-item type="button" (click)="settings().reset()">
        <mat-icon>restart_alt</mat-icon> Reset Columns
      </button>
    </mat-menu>
  `,
})
export class ColumnSettingsComponent {
  readonly settings = input.required<ColumnSettings>();
}
