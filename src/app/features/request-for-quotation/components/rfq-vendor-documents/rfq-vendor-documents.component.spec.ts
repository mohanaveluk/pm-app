import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { MatSnackBar } from '@angular/material/snack-bar';
import { RfqService } from '../../services/rfq.service';
import { RfqDocument } from '../../models/rfq.model';
import { RfqVendorDocumentsComponent, vendorDocumentIssues } from './rfq-vendor-documents.component';

const doc = (documentName: string, url: string, fileName = 'a.pdf'): RfqDocument => ({
  section: 'VENDOR_QUALIFICATION', documentName, documentUrl: url, fileName, mimeType: null, fileSizeBytes: null,
  sourceRequisitionId: null, sourceDocumentId: null, sourceMrNumber: null, vendorDocumentId: null,
});

describe('Vendor Documents (RFQ-DOC-001)', () => {
  function mount(docs: RfqDocument[]) {
    const upload = vi.fn((f: File) => of({ message: 'ok', url: `u/${f.name}` }));
    TestBed.configureTestingModule({
      imports: [RfqVendorDocumentsComponent],
      providers: [{ provide: RfqService, useValue: { uploadDocument: upload } }, { provide: MatSnackBar, useValue: { open: vi.fn() } }],
    });
    const fixture = TestBed.createComponent(RfqVendorDocumentsComponent);
    fixture.componentRef.setInput('documents', docs);
    fixture.componentRef.setInput('editable', true);
    fixture.detectChanges();
    return { fixture, cmp: fixture.componentInstance as any, upload };
  }

  it('every document needs its own title', () => {
    expect(vendorDocumentIssues([doc('Registration', 'u/1'), doc('  ', 'u/2', 'cap.pdf')]))
      .toEqual(['Pre-qualification Documents: enter a title for document 2 (cap.pdf).']);
  });

  it('adding documents keeps the existing ones; each new one starts without a title', async () => {
    const { cmp, fixture, upload } = mount([doc('Technical Capability Statement', 'u/cap.pdf')]);
    const files = [new File(['x'], 'reg.pdf'), new File(['y'], 'iso.pdf')];
    await cmp.onFiles({ target: { files, value: 'x' } } as unknown as Event);
    const list = fixture.componentInstance.documents();
    expect(upload).toHaveBeenCalledTimes(2);
    expect(list.map((d) => [d.documentName, d.documentUrl])).toEqual([
      ['Technical Capability Statement', 'u/cap.pdf'], ['', 'u/reg.pdf'], ['', 'u/iso.pdf'],
    ]);
  });

  it('a title is typed per document and one document can be removed', () => {
    const { cmp, fixture } = mount([doc('', 'u/1'), doc('Old', 'u/2')]);
    cmp.setTitle(0, 'Company Registration Certificate');
    cmp.remove(1);
    expect(fixture.componentInstance.documents().map((d) => d.documentName)).toEqual(['Company Registration Certificate']);
  });
});

describe('Vendor Technical Documents', () => {
  function mount() {
    const upload = vi.fn((f: File) => of({ message: 'ok', url: `u/${f.name}` }));
    TestBed.configureTestingModule({
      imports: [RfqVendorDocumentsComponent],
      providers: [{ provide: RfqService, useValue: { uploadDocument: upload } }, { provide: MatSnackBar, useValue: { open: vi.fn() } }],
    });
    const fixture = TestBed.createComponent(RfqVendorDocumentsComponent);
    fixture.componentRef.setInput('kind', 'technical');
    fixture.componentRef.setInput('editable', true);
    fixture.detectChanges();
    return { fixture, cmp: fixture.componentInstance as any };
  }

  it('Add Document opens an entry; its file uploads with the optional short description', async () => {
    const { cmp, fixture } = mount();
    cmp.addEntry();
    cmp.addEntry();
    const [a, b] = cmp.pending();
    cmp.setPendingDescription(a.uid, 'GA drawing');
    await cmp.onEntryFile(a, { target: { files: [new File(['x'], 'ga.pdf')], value: 'x' } } as unknown as Event);
    await cmp.onEntryFile(b, { target: { files: [new File(['y'], 'ds.pdf')], value: 'y' } } as unknown as Event);
    const docs = fixture.componentInstance.documents();
    expect(docs.map((d) => [d.section, d.shortDescription, d.fileName])).toEqual([
      ['VENDOR_TECHNICAL', 'GA drawing', 'ga.pdf'], ['VENDOR_TECHNICAL', null, 'ds.pdf'],
    ]);
    expect(cmp.pending()).toEqual([]);
    // No title is required for technical documents.
    expect(cmp.missing(docs[1])).toBe(false);
  });
});
