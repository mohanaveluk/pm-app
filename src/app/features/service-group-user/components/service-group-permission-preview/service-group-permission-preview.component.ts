import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatChipsModule } from '@angular/material/chips';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { PermissionPreview } from '../../services/service-group-user.service';

/**
 * Reusable, embeddable "what will this grant?" panel — a Service Group's
 * Activities and their granted Permissions as one expandable panel (a compact
 * row per activity with chips). The header always shows the group and the
 * counts; the list opens on demand. Used inside the Assign/Edit form dialog
 * (collapsed, to keep the form short) and the read-only View dialog.
 */
@Component({
  selector: 'app-service-group-permission-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, MatIconModule, MatChipsModule, MatExpansionModule, MatProgressSpinnerModule],
  templateUrl: './service-group-permission-preview.component.html',
  styleUrl: './service-group-permission-preview.component.scss',
})
export class ServiceGroupPermissionPreviewComponent {
  readonly preview = input<PermissionPreview | null>(null);
  readonly loading = input(false);
  /** Open the list initially (default: collapsed). */
  readonly expanded = input(false);

  /** Whether the panel is open now (follows the input, then the user's clicks). */
  protected readonly open = linkedSignal(() => this.expanded());

  protected readonly summary = computed(() => {
    const activities = this.preview()?.activities ?? [];
    return {
      activities: activities.length,
      permissions: activities.reduce((n, a) => n + a.permissions.filter((p) => p.isAllowed).length, 0),
    };
  });
}
