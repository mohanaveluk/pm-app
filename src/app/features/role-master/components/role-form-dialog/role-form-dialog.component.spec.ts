import { vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { RoleFormDialogComponent, RoleFormDialogData } from './role-form-dialog.component';
import { RoleStore } from '../../store/role.store';
import { Role } from '../../models/role.model';

const ROLE: Role = {
  id: 21, guid: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', organizationId: 'org-1', code: '0003', name: 'Site Buyer', roleType: 'INTERNAL', description: 'Buys', remarks: null,
  isActive: true, isSystem: false, userCount: 0,
};

async function setup(data: RoleFormDialogData, role: Role = ROLE) {
  const store = {
    saving: signal(false),
    createRole: vi.fn(async (r: unknown) => ({ ...ROLE, ...(r as object) })),
    updateRole: vi.fn(async (_guid: string, r: unknown) => ({ ...role, ...(r as object) })),
    getRoleByGuid: vi.fn(async () => role),
  };
  const close = vi.fn();
  TestBed.configureTestingModule({
    imports: [RoleFormDialogComponent],
    providers: [
      provideNoopAnimations(),
      { provide: RoleStore, useValue: store },
      { provide: MatDialogRef, useValue: { close } },
      { provide: MAT_DIALOG_DATA, useValue: data },
    ],
  });
  const fixture = TestBed.createComponent(RoleFormDialogComponent);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, cmp: fixture.componentInstance as any, store, close };
}

describe('RoleFormDialogComponent', () => {
  it('creates a role with its type — no code, no status, no organization or display order', async () => {
    const { fixture, cmp, store, close } = await setup({ mode: 'create' });
    const text = fixture.nativeElement.textContent as string;
    expect(text).not.toContain('Display Order');
    expect(text).not.toContain('Organization');
    expect(text).not.toContain('Status');
    cmp.form.patchValue({ name: '  Vendor QA ', roleType: 'EXTERNAL', description: '' });
    await cmp.save(false);
    expect(store.createRole).toHaveBeenCalledWith({ name: 'Vendor QA', roleType: 'EXTERNAL', description: null, remarks: null });
    expect(close).toHaveBeenCalledWith(expect.objectContaining({ action: 'saved' }));
  });

  it('requires a valid name', async () => {
    const { cmp, store } = await setup({ mode: 'create' });
    cmp.form.patchValue({ name: 'Bad<name>' });
    await cmp.save(false);
    expect(store.createRole).not.toHaveBeenCalled();
    expect(cmp.err('name')).toContain('letters, digits');
  });

  it('edits a role: code in the title, status shown, type locked while users have the role', async () => {
    const { fixture, cmp, store } = await setup({ mode: 'edit', roleGuid: ROLE.guid }, { ...ROLE, userCount: 2 });
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('0003');
    expect(text).toContain('Status');
    expect(text).toContain('2 users have this role');
    expect(cmp.form.controls.roleType.disabled).toBe(true);
    cmp.form.patchValue({ isActive: false });
    await cmp.save(false);
    expect(store.updateRole).toHaveBeenCalledWith(ROLE.guid, expect.objectContaining({ isActive: false, roleType: 'INTERNAL' }));
    expect(store.getRoleByGuid).toHaveBeenCalledWith(ROLE.guid);
  });

  it('a built-in role: name, type and status are locked; only description and remarks are sent', async () => {
    const { fixture, cmp, store } = await setup({ mode: 'edit', roleGuid: ROLE.guid }, { ...ROLE, name: 'ProcurementManager', isSystem: true });
    expect(fixture.nativeElement.textContent).toContain('Built-in role');
    expect(cmp.form.controls.name.disabled).toBe(true);
    expect(cmp.form.controls.roleType.disabled).toBe(true);
    expect(cmp.form.controls.isActive.disabled).toBe(true);
    cmp.form.patchValue({ description: 'Runs procurement' });
    await cmp.save(false);
    expect(store.updateRole).toHaveBeenCalledWith(ROLE.guid, { description: 'Runs procurement', remarks: null });
  });
});
