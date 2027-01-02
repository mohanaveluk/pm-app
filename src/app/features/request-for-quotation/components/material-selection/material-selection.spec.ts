import { vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { Subject, of } from 'rxjs';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { RfqService } from '../../services/rfq.service';
import { RfqMaterialOption, RfqRequisitionOption, RfqSourceItem } from '../../models/rfq.model';
import { RfqMasterSourceComponent } from './master-source/rfq-master-source.component';
import { RfqMrSourceComponent } from './mr-source/rfq-mr-source.component';
import { RfqUploadSourceComponent } from './upload-source/rfq-upload-source.component';
import { RfqMaterialSelectionDialogComponent } from './rfq-material-selection-dialog.component';
import { RfqMaterialSelectionData, RfqMrSelection, RfqUploadSelection } from './material-selection.model';

const material = (i: number): RfqMaterialOption => ({
  materialId: `m${i}`, code: `MAT${String(i).padStart(3, '0')}`, description: `Material ${i}`, groupName: 'Pipes',
  categoryName: 'Piping', uom: 'M', manufacturerName: null, manufacturerPartNumber: null,
});
const mrOption = (id: string, extra: Partial<RfqRequisitionOption> = {}): RfqRequisitionOption => ({
  id, mrNumber: id.toUpperCase(), shortDescription: `Req ${id}`, projectId: 'p1', projectCode: 'P1', projectName: 'Harbour',
  clientName: null, itemCount: 2, documentCount: 0, approvedAt: null, ...extra,
});
const line = (mr: string, n: number, balance: number, materialId: string | null = null): RfqSourceItem => ({
  requisitionId: mr, mrNumber: mr.toUpperCase(), requisitionItemId: `${mr}-l${n}`, lineNumber: n, materialId, itemCode: `C${n}`,
  description: `Line ${n}`, uom: 'EA', mrQuantity: 10, quotedElsewhere: 0, balance,
});
const page = (items: RfqMaterialOption[], total = items.length) => of({ success: true, data: { items, total, page: 1, limit: 10, totalPages: 1 } });
const settle = async (fixture: { whenStable(): Promise<unknown>; detectChanges(): void }) => {
  for (let i = 0; i < 3; i++) { await new Promise((r) => setTimeout(r)); await fixture.whenStable(); fixture.detectChanges(); }
};

describe('Select Materials — Material Requisitions source', () => {
  function mount(initialIds: string[] = [], initialLineIds: string[] = []) {
    const content: Record<string, RfqSourceItem[]> = { mr1: [line('mr1', 1, 5), line('mr1', 2, 0)], mr2: [line('mr2', 1, 3), line('mr2', 2, 4)] };
    const getRequisitionContent = vi.fn((ids: string[]) => of({ success: true, data: { items: content[ids[0]], compliances: [], deviations: [], documents: [] } }));
    TestBed.configureTestingModule({ imports: [RfqMrSourceComponent], providers: [provideNoopAnimations(), { provide: RfqService, useValue: { getRequisitionContent } }] });
    const fixture = TestBed.createComponent(RfqMrSourceComponent);
    fixture.componentRef.setInput('options', [mrOption('mr1'), mrOption('mr2'), mrOption('mr3', { fullyAllocated: true }), mrOption('mr4', { projectId: 'p2' })]);
    fixture.componentRef.setInput('projectId', 'p1');
    fixture.componentRef.setInput('initialIds', initialIds);
    fixture.componentRef.setInput('initialLineIds', initialLineIds);
    const emitted: RfqMrSelection[] = [];
    fixture.componentInstance.selectionChange.subscribe((s) => emitted.push(s));
    fixture.detectChanges();
    return { fixture, cmp: fixture.componentInstance as any, emitted, getRequisitionContent };
  }

  it('ticks several requisitions: all lines with a balance first, then some can be left out', async () => {
    const { fixture, cmp, emitted } = mount();
    cmp.toggleMr('mr1', true);
    cmp.toggleMr('mr2', true);
    await settle(fixture);
    expect(emitted.at(-1)!.requisitionIds).toEqual(['mr1', 'mr2']);
    // mr1 line 2 has no balance: not picked, and cannot be.
    expect(emitted.at(-1)!.lineIds.sort()).toEqual(['mr1-l1', 'mr2-l1', 'mr2-l2']);
    cmp.toggleLine(line('mr2', 2, 4), false);
    expect(emitted.at(-1)!.lineIds.sort()).toEqual(['mr1-l1', 'mr2-l1']);
    cmp.toggleLine(line('mr1', 2, 0), true);
    expect(emitted.at(-1)!.lineIds).not.toContain('mr1-l2');
    // Ticked requisitions are listed first; another project's and closed ones cannot be ticked.
    const list = cmp.visibleOptions();
    expect(list.slice(0, 2).map((o: any) => o.id)).toEqual(['mr1', 'mr2']);
    expect(cmp.isLocked(list.find((o: any) => o.id === 'mr3'))).toBe(true);
    expect(cmp.isLocked(list.find((o: any) => o.id === 'mr4'))).toBe(true);
  });

  it('keeps the lines already on the RFQ; unticking a requisition drops its lines', async () => {
    const { fixture, cmp, emitted } = mount(['mr1'], ['mr1-l2']);
    await settle(fixture);
    // A line already on the RFQ stays ticked even with no balance; a new tick does not pick the rest.
    expect(emitted.at(-1)!.lineIds).toEqual(['mr1-l2']);
    cmp.toggleAllLines('mr1', true);
    expect(emitted.at(-1)!.lineIds.sort()).toEqual(['mr1-l1', 'mr1-l2']);
    cmp.toggleMr('mr1', false);
    expect(emitted.at(-1)).toMatchObject({ requisitionIds: [], lineIds: [] });
  });
});

describe('Select Materials — Material Master source', () => {
  function mount(existing = [{ materialId: 'm1', source: 'MATERIAL_REQUISITION' as const }]) {
    const getMaterialOptions = vi.fn(() => page([material(1), material(2), material(3)]));
    TestBed.configureTestingModule({ imports: [RfqMasterSourceComponent], providers: [provideNoopAnimations(), { provide: RfqService, useValue: { getMaterialOptions } }] });
    const fixture = TestBed.createComponent(RfqMasterSourceComponent);
    fixture.componentRef.setInput('existing', existing);
    const emitted: RfqMaterialOption[][] = [];
    fixture.componentInstance.selectionChange.subscribe((s) => emitted.push(s));
    fixture.detectChanges();
    return { fixture, cmp: fixture.componentInstance as any, emitted };
  }

  it('picked materials move to the top; a material already on the RFQ cannot be picked', async () => {
    const { fixture, cmp, emitted } = mount();
    await settle(fixture);
    cmp.toggle(material(3), true);
    expect(cmp.pickedList().map((m: RfqMaterialOption) => m.code)).toEqual(['MAT003']);
    expect(cmp.pageRows().map((m: RfqMaterialOption) => m.code)).toEqual(['MAT001', 'MAT002']);
    cmp.toggle(material(1), true);
    expect(cmp.alert()).toContain('already selected in the RFQ through a Material Requisition');
    cmp.addPage();
    expect(emitted.at(-1)!.map((m) => m.code).sort()).toEqual(['MAT002', 'MAT003']);
    fixture.detectChanges();
    const rows = [...(fixture.nativeElement as HTMLElement).querySelectorAll('tbody tr')].map((r) => r.textContent ?? '');
    expect(rows[0]).toContain('MAT003');
  });
});

describe('Select Materials — Upload File source', () => {
  it('reads an Excel list, lets rows be left out, and takes a PDF as one lump-sum list', async () => {
    const parseMaterialList = vi.fn(() => of({ success: true, data: {
      items: [{ row: 2, itemCode: 'P-1', description: 'Pipe', uom: 'M', quantity: 5 }, { row: 3, itemCode: null, description: 'Valve', uom: 'EA', quantity: 2 }], errors: [],
    } }));
    TestBed.configureTestingModule({ imports: [RfqUploadSourceComponent], providers: [provideNoopAnimations(), { provide: RfqService, useValue: { parseMaterialList } }] });
    const fixture = TestBed.createComponent(RfqUploadSourceComponent);
    const emitted: RfqUploadSelection[][] = [];
    fixture.componentInstance.selectionChange.subscribe((s) => emitted.push(s));
    fixture.detectChanges();
    const cmp = fixture.componentInstance as any;
    const files = [new File(['x'], 'list.xlsx'), new File(['%PDF'], 'drawing-list.pdf')];
    await cmp.onFiles({ target: { files, value: 'x' } } as unknown as Event);
    expect(emitted.at(-1)!.map((u) => [u.file.name, u.pdf, u.rows.length])).toEqual([['list.xlsx', false, 2], ['drawing-list.pdf', true, 0]]);
    const uid = cmp.lists()[0].uid;
    cmp.toggleRow(uid, 2, false);
    expect(emitted.at(-1)![0].rows.map((r: { description: string }) => r.description)).toEqual(['Valve']);
    // Ticked rows first.
    expect(cmp.view()[0].sorted.map((r: { row: number }) => r.row)).toEqual([3, 2]);
  });
});

describe('Select Materials — popup', () => {
  it('collects every source together on Apply, and asks before discarding a selection', async () => {
    const close = vi.fn();
    const ref = { close, disableClose: false, backdropClick: () => new Subject<MouseEvent>(), keydownEvents: () => new Subject<KeyboardEvent>() };
    const confirmOpen = vi.fn(() => ({ afterClosed: () => of(false) }));
    const data: RfqMaterialSelectionData = {
      rfqId: null, projectId: 'p1', requisitionOptions: [mrOption('mr1')], requisitionIds: [], includedLineIds: [], existing: [],
      masterMaterials: [], uploadLines: [],
    };
    TestBed.configureTestingModule({
      imports: [RfqMaterialSelectionDialogComponent],
      providers: [
        provideNoopAnimations(),
        { provide: RfqService, useValue: { getMaterialOptions: () => page([material(1)]), getRequisitionContent: () => of({ success: true, data: { items: [line('mr1', 1, 5, 'm9')], compliances: [], deviations: [], documents: [] } }) } },
        { provide: MatDialogRef, useValue: ref },
        { provide: MAT_DIALOG_DATA, useValue: data },
      ],
    });
    TestBed.overrideProvider(MatDialog, { useValue: { open: confirmOpen } });
    const fixture = TestBed.createComponent(RfqMaterialSelectionDialogComponent);
    fixture.detectChanges();
    const cmp = fixture.componentInstance as any;
    cmp.onRequisitions({ requisitionIds: ['mr1'], lineIds: ['mr1-l1'], lines: [line('mr1', 1, 5, 'm9')] });
    cmp.onMaterials([material(1)]);
    cmp.onUploads([{ file: new File(['x'], 'a.pdf'), pdf: true, rows: [] }]);
    expect(cmp.total()).toBe(3);
    expect(cmp.selected().map((s: { source: string }) => s.source)).toEqual(['MR1', 'Material Master', 'Upload File']);
    // The material of a ticked requisition line cannot be picked from the master as well.
    expect(cmp.masterExisting()).toEqual([{ materialId: 'm9', source: 'MATERIAL_REQUISITION' }]);
    await cmp.cancel();
    expect(confirmOpen).toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
    cmp.apply();
    expect(close).toHaveBeenCalledWith(expect.objectContaining({
      requisitions: expect.objectContaining({ lineIds: ['mr1-l1'] }), materials: [material(1)], uploads: [expect.objectContaining({ pdf: true })], keptUploadKeys: [],
    }));
  });

  it('editing: what is already on the RFQ starts selected in each source tab, with its count', () => {
    const close = vi.fn();
    const ref = { close, disableClose: false, backdropClick: () => new Subject<MouseEvent>(), keydownEvents: () => new Subject<KeyboardEvent>() };
    const data: RfqMaterialSelectionData = {
      rfqId: 'r1', projectId: 'p1', requisitionOptions: [], requisitionIds: [], includedLineIds: [],
      existing: [{ materialId: 'm1', source: 'MATERIAL_MASTER' }],
      masterMaterials: [material(1)],
      uploadLines: [
        { key: 'U:1', listName: 'list.xlsx', itemCode: 'A1', description: 'Bolt', uom: 'EA', quantity: 4 },
        { key: 'U:2', listName: 'list.xlsx', itemCode: 'A2', description: 'Nut', uom: 'EA', quantity: 8 },
      ],
    };
    TestBed.configureTestingModule({
      imports: [RfqMaterialSelectionDialogComponent],
      providers: [
        provideNoopAnimations(),
        { provide: RfqService, useValue: { getMaterialOptions: () => page([material(1), material(2)]), getRequisitionContent: () => of({ success: true, data: { items: [], compliances: [], deviations: [], documents: [] } }) } },
        { provide: MatDialogRef, useValue: ref },
        { provide: MAT_DIALOG_DATA, useValue: data },
      ],
    });
    const fixture = TestBed.createComponent(RfqMaterialSelectionDialogComponent);
    fixture.detectChanges();
    const cmp = fixture.componentInstance as any;
    expect(cmp.materials().length).toBe(1);
    expect(cmp.uploadLineCount()).toBe(2);
    expect(cmp.total()).toBe(3);
    expect(cmp.dirty()).toBe(false);
    // The master material on the RFQ is ticked there, not blocked as "already on the RFQ".
    expect(cmp.masterExisting()).toEqual([]);
    cmp.onKeptUploads(['U:2']);
    cmp.onMaterials([]);
    expect(cmp.dirty()).toBe(true);
    cmp.apply();
    expect(close).toHaveBeenCalledWith(expect.objectContaining({ materials: [], keptUploadKeys: ['U:2'] }));
  });

  it('master source: materials already on the RFQ start ticked', () => {
    TestBed.configureTestingModule({
      imports: [RfqMasterSourceComponent],
      providers: [provideNoopAnimations(), { provide: RfqService, useValue: { getMaterialOptions: () => page([material(1), material(2)]) } }],
    });
    const fixture = TestBed.createComponent(RfqMasterSourceComponent);
    fixture.componentRef.setInput('initialPicked', [material(2)]);
    fixture.detectChanges();
    const cmp = fixture.componentInstance as any;
    expect(cmp.pickedList().map((m: RfqMaterialOption) => m.materialId)).toEqual([material(2).materialId]);
  });
});

describe('Hidden RFQ tabs (kept in the template, re-enabled by editing the sets)', () => {
  it('buyer: Commercial Terms, Pre-qualification Documents and Vendor Technical Documents are hidden; vendor: the five RFQ document tabs', async () => {
    const { HIDDEN_BUYER_TABS, VISIBLE_BUYER_TABS, RFQ_TABS } = await import('../../rfq-workspace/rfq-workspace.component');
    const { HIDDEN_VENDOR_TABS, VISIBLE_VENDOR_TABS, VENDOR_TAB_ORDER } = await import('../../vendor/rfq-vendor-response/rfq-vendor-response.component');
    expect([...HIDDEN_BUYER_TABS].sort()).toEqual(['commercial', 'qualification', 'technicalDocuments']);
    expect(VISIBLE_BUYER_TABS.length).toBe(Object.keys(RFQ_TABS).length - 3);
    expect(VISIBLE_BUYER_TABS[0]).toBe('letter');
    expect([...HIDDEN_VENDOR_TABS].sort()).toEqual(['drawings', 'instructions', 'letter', 'scope', 'technical']);
    expect(VISIBLE_VENDOR_TABS).toEqual(VENDOR_TAB_ORDER.filter((k) => !HIDDEN_VENDOR_TABS.has(k)));
    // Commercial Terms follows the Price Schedule (buyer and vendor).
    expect(VISIBLE_VENDOR_TABS.slice(0, 2)).toEqual(['schedule', 'commercial']);
    expect(RFQ_TABS.commercial).toBe(RFQ_TABS.schedule + 1);
  });
});
