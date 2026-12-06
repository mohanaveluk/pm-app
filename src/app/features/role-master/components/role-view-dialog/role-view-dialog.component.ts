import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatDialogModule, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatChipsModule } from '@angular/material/chips';
import { MatDividerModule } from '@angular/material/divider';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Role, roleTypeLabel } from '../../models/role.model';

export interface RoleViewDialogData {
  role: Role;
}

/** Read-only details of a role (re-fetched by id by the list page). */
@Component({
  selector: 'app-role-view-dialog',
  imports: [
    CommonModule, MatDialogModule, MatButtonModule, MatIconModule, MatChipsModule,
    MatDividerModule, MatTooltipModule,
  ],
  templateUrl: './role-view-dialog.component.html',
  styleUrl: './role-view-dialog.component.scss',
})
export class RoleViewDialogComponent {
  protected readonly data = inject<RoleViewDialogData>(MAT_DIALOG_DATA);
  protected readonly role = this.data.role;
  protected readonly typeLabel = roleTypeLabel;
}
