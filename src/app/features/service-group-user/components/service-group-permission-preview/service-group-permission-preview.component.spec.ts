import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ServiceGroupPermissionPreviewComponent } from './service-group-permission-preview.component';
import { PermissionPreview } from '../../services/service-group-user.service';

const PREVIEW: PermissionPreview = {
  serviceGroupId: 'sg-1',
  serviceGroupName: 'Buyers',
  activities: [
    { activityName: 'RFQ', moduleGroup: 'Procurement', permissions: [
      { permissionType: 'View', isAllowed: true }, { permissionType: 'Create', isAllowed: true }, { permissionType: 'Delete', isAllowed: false },
    ] },
    { activityName: 'Material Requisition', moduleGroup: 'Procurement', permissions: [{ permissionType: 'View', isAllowed: true }] },
  ],
} as PermissionPreview;

function setup(expanded?: boolean) {
  TestBed.configureTestingModule({ imports: [ServiceGroupPermissionPreviewComponent], providers: [provideNoopAnimations()] });
  const fixture = TestBed.createComponent(ServiceGroupPermissionPreviewComponent);
  fixture.componentRef.setInput('preview', PREVIEW);
  if (expanded !== undefined) fixture.componentRef.setInput('expanded', expanded);
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

describe('ServiceGroupPermissionPreviewComponent', () => {
  it('starts collapsed, with the group and the counts in the header', () => {
    const { el } = setup();
    const panel = el.querySelector('mat-expansion-panel')!;
    expect(panel.classList).not.toContain('mat-expanded');
    const header = el.querySelector('mat-expansion-panel-header')!.textContent!;
    expect(header).toContain('Buyers');
    expect(header).toContain('2 activities');
    expect(header).toContain('3 permissions');
    expect(header).toContain('Show');
  });

  it('can start open (view dialog)', () => {
    const { el } = setup(true);
    expect(el.querySelector('mat-expansion-panel')!.classList).toContain('mat-expanded');
    expect(el.querySelector('mat-expansion-panel-header')!.textContent).toContain('Hide');
  });

  it('lists only the allowed permissions per activity', () => {
    const { el } = setup(true);
    const rows = el.querySelectorAll('.perm-preview__row');
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain('Create');
    expect(rows[0].textContent).not.toContain('Delete');
  });
});
