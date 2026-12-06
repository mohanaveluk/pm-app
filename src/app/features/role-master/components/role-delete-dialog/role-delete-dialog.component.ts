import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatDialogModule, MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Role } from '../../models/role.model';

export interface RoleDeleteDialogData {
  role: Role;
}

@Component({
  selector: 'app-role-delete-dialog',
  imports: [CommonModule, MatDialogModule, MatButtonModule, MatIconModule],
  templateUrl: './role-delete-dialog.component.html',
  styleUrl: './role-delete-dialog.component.scss',
})
export class RoleDeleteDialogComponent {
  private readonly dialogRef = inject(MatDialogRef<RoleDeleteDialogComponent, boolean>);
  protected readonly data = inject<RoleDeleteDialogData>(MAT_DIALOG_DATA);

  confirm(): void {
    this.dialogRef.close(true);
  }

  cancel(): void {
    this.dialogRef.close(false);
  }
}
