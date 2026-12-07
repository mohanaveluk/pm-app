import { vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { Subject, of } from 'rxjs';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { RfqMaterialPickerComponent, RfqMaterialPickerData } from './rfq-material-picker.component';
import { RfqService } from '../../services/rfq.service';
import { RFQ_DUPLICATE_MATERIAL_MESSAGE, RfqMaterialOption } from '../../models/rfq.model';

const material = (i: number): RfqMaterialOption => ({
  materialId: `m${i}`, code: `MAT${String(i).padStart(3, '0')}`, description: `Material ${i}`, groupName: 'Pipes',
  categoryName: 'Piping', uom: 'M', manufacturerName: null, manufacturerPartNumber: null,
});

function setup(existing: RfqMaterialPickerData['existing'] = [], confirmAnswer = false) {
  const all = Array.from({ length: 23 }, (_, i) => material(i));
  const getMaterialOptions = vi.fn((search: string, page: number, limit: number) => {
    const rows = all.filter((m) => !search || m.code.toLowerCase().includes(search.toLowerCase()));
    return of({ success: true, data: { items: rows.slice((page - 1) * limit, page * limit), total: rows.length, page, limit, totalPages: Math.ceil(rows.length / limit) } });
  });
  const close = vi.fn();
  const backdrop = new Subject<MouseEvent>();
  const keys = new Subject<KeyboardEvent>();
  const ref = { close, disableClose: false, backdropClick: () => backdrop.asObservable(), keydownEvents: () => keys.asObservable() };
  const confirmOpen = vi.fn(() => ({ afterClosed: () => of(confirmAnswer) }));
  TestBed.configureTestingModule({
    imports: [RfqMaterialPickerComponent],
    providers: [
      provideNoopAnimations(),
      { provide: RfqService, useValue: { getMaterialOptions } },
      { provide: MatDialogRef, useValue: ref },
      { provide: MAT_DIALOG_DATA, useValue: { existing } satisfies RfqMaterialPickerData },
    ],
  });
  TestBed.overrideProvider(MatDialog, { useValue: { open: confirmOpen } });
  const fixture = TestBed.createComponent(RfqMaterialPickerComponent);
  fixture.detectChanges();
  const cmp = fixture.componentInstance as unknown as {
    rows(): RfqMaterialOption[]; total(): number; alert(): string | null; pickedCount(): number;
    toggle(m: RfqMaterialOption, on: boolean): void; toggleAll(on: boolean): void; add(): void; cancel(): Promise<void>;
    onPage(e: { pageIndex: number; pageSize: number; length: number }): void;
  };
  return { fixture, cmp, getMaterialOptions, close, ref, backdrop, keys, confirmOpen };
}

describe('RfqMaterialPickerComponent', () => {
  it('Esc with nothing ticked closes at once', async () => {
    const { fixture, ref, keys, close, confirmOpen } = setup();
    await fixture.whenStable();
    expect(ref.disableClose).toBe(true);
    keys.next(new KeyboardEvent('keydown', { key: 'Escape' }));
    await fixture.whenStable();
    expect(confirmOpen).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledWith([]);
  });

  it('Esc / click outside with materials ticked asks first and stays open on "Keep selecting"', async () => {
    const { fixture, cmp, keys, backdrop, close, confirmOpen } = setup([], false);
    await fixture.whenStable();
    cmp.toggle(cmp.rows()[0], true);
    keys.next(new KeyboardEvent('keydown', { key: 'Escape' }));
    await fixture.whenStable();
    expect(confirmOpen).toHaveBeenCalledTimes(1);
    expect(close).not.toHaveBeenCalled();
    backdrop.next(new MouseEvent('click'));
    await fixture.whenStable();
    expect(confirmOpen).toHaveBeenCalledTimes(2);
    expect(close).not.toHaveBeenCalled();
    expect(cmp.pickedCount()).toBe(1);
  });

  it('Cancel with materials ticked closes without them once confirmed', async () => {
    const { fixture, cmp, close } = setup([], true);
    await fixture.whenStable();
    cmp.toggle(cmp.rows()[0], true);
    await cmp.cancel();
    expect(close).toHaveBeenCalledWith([]);
  });

  it('loads the first page of 10 materials', async () => {
    const { fixture, cmp, getMaterialOptions } = setup();
    await fixture.whenStable();
    expect(getMaterialOptions).toHaveBeenCalledWith('', 1, 10);
    expect(cmp.rows().length).toBe(10);
    expect(cmp.total()).toBe(23);
  });

  it('keeps the selection across pages and returns it', async () => {
    const { fixture, cmp, close } = setup();
    await fixture.whenStable();
    cmp.toggle(cmp.rows()[0], true);
    cmp.onPage({ pageIndex: 1, pageSize: 10, length: 23 });
    await fixture.whenStable();
    cmp.toggle(cmp.rows()[0], true);
    expect(cmp.pickedCount()).toBe(2);
    cmp.add();
    expect(close).toHaveBeenCalledWith([expect.objectContaining({ materialId: 'm0' }), expect.objectContaining({ materialId: 'm10' })]);
  });

  it('refuses a material a requisition already brings, with the duplicate alert', async () => {
    const { fixture, cmp } = setup([{ materialId: 'm1', source: 'MATERIAL_REQUISITION' }]);
    await fixture.whenStable();
    cmp.toggle(cmp.rows()[1], true);
    expect(cmp.pickedCount()).toBe(0);
    expect(cmp.alert()).toBe(RFQ_DUPLICATE_MATERIAL_MESSAGE);
  });

  it('select-all skips materials already on the RFQ', async () => {
    const { fixture, cmp } = setup([{ materialId: 'm2', source: 'MATERIAL_MASTER' }]);
    await fixture.whenStable();
    cmp.toggleAll(true);
    expect(cmp.pickedCount()).toBe(9);
  });
});
