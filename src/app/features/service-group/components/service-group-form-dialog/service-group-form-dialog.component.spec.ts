import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { vi } from 'vitest';
import { ServiceGroupFormDialogComponent, ServiceGroupFormDialogData } from './service-group-form-dialog.component';
import { ServiceGroupStore } from '../../store/service-group.store';
import { AvailableActivityOption, PermissionType, ServiceGroup } from '../../models/service-group.model';

const P = PermissionType;
const act = (id: string, name: string, moduleGroup = 'Procurement'): AvailableActivityOption =>
  ({ id, code: id.toUpperCase(), name, moduleGroup, displayOrder: 0 });
const ACTIVITIES = [
  act('mr', 'Material Requisition'),
  act('rfq', 'Request for Quotation'),
  act('vendor', 'Vendor Master', 'Masters'),
  act('client', 'Client Master', 'Masters'),
];

const group: ServiceGroup = {
  id: 'sg-1', dguid: 'g', organizationId: 'o', code: 'BUYER', name: 'BUYER', groupType: 'CUSTOM',
  isSystem: false, isDefault: false, isActive: true, createdAt: '2026-12-01',
  activities: [
    { id: 'a1', activityId: 'rfq', activityCode: 'RFQ', activityName: 'Request for Quotation', displayOrder: 0, isActive: true,
      permissions: [
        { id: 'p1', permissionType: P.VIEW, isAllowed: true },
        { id: 'p2', permissionType: P.EXPORT, isAllowed: true },
        { id: 'p3', permissionType: P.DELETE, isAllowed: false },
      ] },
    { id: 'a2', activityId: 'old', activityCode: 'OLD', activityName: 'Retired Screen', displayOrder: 0, isActive: false,
      permissions: [{ id: 'p4', permissionType: P.VIEW, isAllowed: true }] },
  ],
};

function setup(data: ServiceGroupFormDialogData) {
  const store = {
    availableActivities: signal(ACTIVITIES),
    saving: signal(false),
    getServiceGroupById: vi.fn().mockResolvedValue(group),
    createServiceGroup: vi.fn().mockResolvedValue(undefined),
    updateServiceGroup: vi.fn().mockResolvedValue(undefined),
  };
  const dialogRef = { close: vi.fn() };
  TestBed.configureTestingModule({
    imports: [ServiceGroupFormDialogComponent],
    providers: [
      provideNoopAnimations(),
      { provide: MAT_DIALOG_DATA, useValue: data },
      { provide: MatDialogRef, useValue: dialogRef },
    ],
  }).overrideComponent(ServiceGroupFormDialogComponent, {
    set: { providers: [] },
  });
  TestBed.overrideProvider(ServiceGroupStore, { useValue: store });
  const fixture = TestBed.createComponent(ServiceGroupFormDialogComponent);
  const c = fixture.componentInstance as any;
  const el = () => fixture.nativeElement as HTMLElement;
  const rows = () => Array.from(el().querySelectorAll('tbody tr:not(.dlg-activity-empty)'));
  const settle = async () => {
    await new Promise((r) => setTimeout(r));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  return { fixture, c, el, rows, store, dialogRef, settle };
}

describe('ServiceGroupFormDialogComponent — activity assignment table', () => {
  it('lists every activity type with View / Create / Modify / Delete / Approve and filters by search', async () => {
    const t = setup({ mode: 'create' });
    await t.settle();
    expect(t.rows().length).toBe(4);
    const head = t.el().querySelector('thead')!.textContent!;
    for (const l of ['View', 'Create', 'Modify', 'Delete', 'Approve']) expect(head).toContain(l);

    t.c.search.set('master');
    await t.settle();
    expect(t.rows().map((r) => r.querySelector('.act-name')!.textContent!.trim()))
      .toEqual(['Vendor Master', 'Client Master']);

    t.c.search.set('zzz');
    await t.settle();
    expect(t.el().textContent).toContain('No activity type matches your search.');
  });

  it('selects and deselects all actions of an activity type in one click, and saves only assigned types', async () => {
    const t = setup({ mode: 'create' });
    await t.settle();
    t.c.toggleRow('mr');
    expect(t.c.rowState('mr')).toBe('all');
    t.c.toggleRow('vendor');
    t.c.toggleRow('vendor');
    expect(t.c.rowState('vendor')).toBe('none');
    t.c.togglePermission('client', P.VIEW);
    expect(t.c.rowState('client')).toBe('some');

    t.c.form.patchValue({ code: 'BUYER', name: 'BUYER' });
    await t.c.save();
    expect(t.store.createServiceGroup).toHaveBeenCalledWith(expect.objectContaining({
      activities: [
        { activityId: 'mr', permissions: [P.VIEW, P.CREATE, P.MODIFY, P.DELETE, P.APPROVE] },
        { activityId: 'client', permissions: [P.VIEW] },
      ],
    }));
    expect(t.dialogRef.close).toHaveBeenCalledWith({ action: 'saved' });
  });

  it('requires at least one assigned activity type', async () => {
    const t = setup({ mode: 'create' });
    await t.settle();
    t.c.form.patchValue({ code: 'BUYER', name: 'BUYER' });
    await t.c.save();
    await t.settle();
    expect(t.store.createServiceGroup).not.toHaveBeenCalled();
    expect(t.el().textContent).toContain('Assign at least one action to an activity type');
  });

  it('a column header ticks that action for the listed activity types only', async () => {
    const t = setup({ mode: 'create' });
    await t.settle();
    t.c.search.set('master');
    t.c.toggleColumn(P.VIEW);
    expect(t.c.has('vendor', P.VIEW)).toBe(true);
    expect(t.c.has('client', P.VIEW)).toBe(true);
    expect(t.c.has('mr', P.VIEW)).toBe(false);
    expect(t.c.columnState(P.VIEW)).toBe('all');
    t.c.toggleColumn(P.VIEW);
    expect(t.c.has('vendor', P.VIEW)).toBe(false);
  });

  it('when editing shows all activity types, pre-ticks the granted actions and keeps extra permissions', async () => {
    const t = setup({ mode: 'edit', serviceGroupId: 'sg-1' });
    t.fixture.detectChanges();
    await t.settle();
    expect(t.rows().length).toBe(4);
    expect(t.c.has('rfq', P.VIEW)).toBe(true);
    expect(t.c.has('rfq', P.DELETE)).toBe(false);
    expect(t.c.extrasOf('rfq')).toEqual([P.EXPORT]);
    expect(t.c.assignedCount()).toBe(1);
    expect(t.el().textContent).toContain('Retired Screen');

    t.c.toggleRow('vendor');
    t.c.toggleRow('rfq'); // some → all: adds the five, keeps Export
    await t.c.save();
    expect(t.store.updateServiceGroup).toHaveBeenCalledWith('sg-1', expect.objectContaining({
      activities: [
        { activityId: 'rfq', permissions: [P.VIEW, P.CREATE, P.MODIFY, P.DELETE, P.APPROVE, P.EXPORT] },
        { activityId: 'vendor', permissions: [P.VIEW, P.CREATE, P.MODIFY, P.DELETE, P.APPROVE] },
      ],
    }));
  });

  it('the Assigned view lists only the activity types with a permission', async () => {
    const t = setup({ mode: 'edit', serviceGroupId: 'sg-1' });
    t.fixture.detectChanges();
    await t.settle();
    t.c.show.set('assigned');
    await t.settle();
    expect(t.rows().length).toBe(1);
    t.c.show.set('unassigned');
    await t.settle();
    expect(t.rows().length).toBe(3);
  });
});
