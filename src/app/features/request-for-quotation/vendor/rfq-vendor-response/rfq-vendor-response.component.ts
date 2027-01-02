import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { lastValueFrom } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatChipsModule } from '@angular/material/chips';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatRadioModule } from '@angular/material/radio';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTabsModule } from '@angular/material/tabs';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ConfirmDialogComponent, ConfirmDialogData } from '../../../../shared/components/confirm-dialog/confirm-dialog.component';
import { RfqPdfDialogComponent } from '../../components/rfq-pdf-dialog/rfq-pdf-dialog.component';
import { RfqService } from '../../services/rfq.service';
import { RfqVendorDocumentsComponent, vendorDocumentIssues } from '../../components/rfq-vendor-documents/rfq-vendor-documents.component';
import { RfqDeviationTableComponent, deviationIssues } from '../../components/rfq-deviation-table/rfq-deviation-table.component';
import {
  COMMERCIAL_FIELDS, VENDOR_COMMERCIAL_FIELDS, RFQ_MAX_ADDITIONAL_TERMS, RfqVendorCommercialKey, RfqVendorCommercialTerms, OTHER_CHARGE_SUGGESTIONS, RFQ_STATUS_HINTS, RFQ_VENDOR_STATUS_LABELS, Rfq, RfqBidStatus,
  RfqChecklistItem, RfqDeviation, RfqDocument, RfqOtherCharge, RfqStatus, RfqTextFieldDef, RfqVendorDocument,
  RfqVendorResponse, RfqVendorResponseRequest, RfqBidPart, RFQ_BID_PART_LABELS, RfqVendorStatus, SCOPE_FIELDS, TECHNICAL_FIELDS, rfqStatusLabel,
} from '../../models/rfq.model';
import { canDownloadRfqPdf, pdfErrorMessage } from '../../models/rfq-pdf';

/** One price-schedule line with the vendor's answer. */
interface PriceRow {
  id: string;
  lineNumber: number;
  mrNumber: string | null;
  itemCode: string;
  description: string;
  uom: string | null;
  rfqQuantity: number;
  bidStatus: RfqBidStatus | null;
  unitPrice: number | null;
  exchangeRate: number | null;
  deliveryDuration: string | null;
  remarks: string | null;
}

/** One compliance requirement with the vendor's answer. */
interface ComplianceRow {
  id: string;
  sequence: number;
  requirement: string;
  sourceMrNumber: string | null;
  vendorResponse: string | null;
  compliant: boolean | null;
  remarks: string | null;
}

/** A Vendor Master document and the version in this response. */
interface MasterRow {
  master: RfqVendorDocument;
  linked: RfqDocument | null;
  /** included: as in the Vendor Master · updated: a newer file for this RFQ. */
  state: 'included' | 'updated';
}

const num = (v: string): number | null => {
  const t = v.trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};
const round = (v: number, places = 4) => Math.round(v * 10 ** places) / 10 ** places;
const humanize = (v: string) => v.toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

/**
 * The vendor's view of an RFQ revision and its own response (external users).
 * The buyer's package is read-only. The vendor edits only its own response —
 * Price Schedule (Bid / No Bid per line), Vendor Qualification (every
 * Vendor Master document is included automatically), Checklist, Compliance
 * answers and Technical / Commercial Deviations — and submits it, which emails
 * the buyer. It can revise the response until the revision is closed or a
 * newer revision is issued.
 */
/** Every tab of the vendor's RFQ screen, in template order. */
export const VENDOR_TAB_ORDER = [
  'letter', 'instructions', 'scope', 'technical', 'drawings', 'schedule', 'commercial',
  'qualification', 'technicalDocuments', 'compliance', 'deviation', 'checklist', 'review',
] as const;
export type VendorTabKey = (typeof VENDOR_TAB_ORDER)[number];

/**
 * Tabs hidden on the vendor's RFQ screen. They stay in the template — remove a
 * key from this set to show the tab again.
 */
export const HIDDEN_VENDOR_TABS: ReadonlySet<VendorTabKey> = new Set<VendorTabKey>(['letter', 'instructions', 'scope', 'technical', 'drawings']);

/** The tabs shown, in order; a tab's position here is its index in the tab group. */
export const VISIBLE_VENDOR_TABS: readonly VendorTabKey[] = VENDOR_TAB_ORDER.filter((k) => !HIDDEN_VENDOR_TABS.has(k));

/** One Additional Term being edited (uid keeps the row while its position changes). */
interface AdditionalTermRow { uid: number; label: string; terms: string }

/** Both parts of every Additional Term are required. */
export function additionalTermIssues(terms: Array<{ label: string; terms: string }>): string[] {
  return terms.flatMap((t, i) => (t.label.trim() && t.terms.trim()
    ? [] : [`Commercial Terms: enter the term title and the actual terms of additional term ${i + 1}.`]));
}

@Component({
  selector: 'app-rfq-vendor-response',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatePipe, DecimalPipe, NgTemplateOutlet, MatButtonModule, MatButtonToggleModule, MatChipsModule, MatFormFieldModule,
    MatIconModule, MatInputModule, MatProgressSpinnerModule, MatRadioModule, MatTabsModule, MatTooltipModule,
    RfqVendorDocumentsComponent, RfqDeviationTableComponent,
  ],
  templateUrl: './rfq-vendor-response.component.html',
  styleUrls: [
    '../../components/rfq-grid.shared.scss',
    '../../rfq-workspace/rfq-workspace.component.scss',
    './rfq-vendor-response.component.scss',
  ],
})
export class RfqVendorResponseComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly service = inject(RfqService);
  private readonly snack = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);

  protected readonly scopeFields = SCOPE_FIELDS;
  protected readonly technicalFields = TECHNICAL_FIELDS;
  protected readonly commercialFields = VENDOR_COMMERCIAL_FIELDS;
  /** Commercial Terms of RFQs written before vendors entered them (the buyer's, read-only). */
  protected readonly legacyCommercialFields = COMMERCIAL_FIELDS;
  protected readonly chargeSuggestions = OTHER_CHARGE_SUGGESTIONS;
  protected readonly humanize = humanize;
  /**
   * Which bid the vendor is working on. A two-part RFQ is split, as in the
   * buyer's Bids: the Technical Bid (no prices) and the Commercial Bid (prices
   * for every item, no Vendor Technical Documents). Null for a one-part RFQ
   * with nothing to split (Budgetary).
   */
  protected readonly part = signal<RfqBidPart | null>(null);
  protected readonly twoPart = computed(() => {
    const parts = this.rfq()?.bidParts ?? [];
    return parts.includes('TECHNICAL') && parts.includes('COMMERCIAL');
  });
  protected readonly partLabels = RFQ_BID_PART_LABELS;
  /** The tabs shown for the current bid; a tab's position here is its index in the tab group. */
  protected readonly visibleTabs = computed<readonly VendorTabKey[]>(() =>
    VISIBLE_VENDOR_TABS.filter((k) => !(k === 'technicalDocuments' && this.part() === 'COMMERCIAL')));
  protected readonly tabCount = computed(() => this.visibleTabs().length);
  /** False for a tab hidden on this screen (HIDDEN_VENDOR_TABS, or Vendor Technical Documents on a Commercial Bid). */
  protected tabShown(tab: VendorTabKey): boolean { return this.visibleTabs().includes(tab); }
  protected readonly maxAdditionalTerms = RFQ_MAX_ADDITIONAL_TERMS;

  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly downloading = signal(false);
  protected readonly uploading = signal<string | null>(null);
  protected readonly tabIndex = signal(0);
  protected readonly attempted = signal(false);
  protected readonly submitAttempted = signal(false);

  protected readonly rfq = signal<Rfq | null>(null);
  protected readonly own = signal<RfqVendorResponse | null>(null);
  protected readonly prices = signal<PriceRow[]>([]);
  protected readonly otherCharges = signal<RfqOtherCharge[]>([]);
  /** Optional charges: quoted on their own, never added to the quotation total. */
  protected readonly optionalCharges = signal<RfqOtherCharge[]>([]);
  protected readonly checklist = signal<RfqChecklistItem[]>([]);
  protected readonly compliances = signal<ComplianceRow[]>([]);
  protected readonly technicalDeviations = signal<RfqDeviation[]>([]);
  protected readonly commercialDeviations = signal<RfqDeviation[]>([]);
  protected readonly qualification = signal<RfqDocument[]>([]);
  /** The vendor's Commercial Terms (RFQ-COM-001). */
  protected readonly commercialTerms = signal<RfqVendorCommercialTerms>({});
  /** Additional Terms (Sr. No. is the position, so it renumbers when one is removed). */
  protected readonly additionalTerms = signal<AdditionalTermRow[]>([]);
  protected readonly technicalDocuments = signal<RfqDocument[]>([]);
  private termUid = 1;
  protected readonly hasLegacyCommercial = computed(() => COMMERCIAL_FIELDS.some((f) => !!this.rfq()?.[f.key]));
  protected readonly quotedCurrency = signal('');
  protected readonly vendorDocuments = signal<RfqVendorDocument[]>([]);

  protected readonly editable = computed(() => !!this.rfq()?.permissions?.canEditVendor);
  protected readonly myStatus = computed<RfqVendorStatus | null>(() => this.own()?.status ?? null);
  protected readonly currencyLabel = computed(() => this.quotedCurrency().trim() || 'quoted currency');
  /** Technical RFQ: the vendor quotes no prices (the API refuses any). */
  // The API tells the vendor whether prices are requested — never the RFQ Type itself.
  protected readonly priceFree = computed(() => this.rfq()?.pricesRequested === false);
  /** Prices are not entered here: a price-free RFQ, or the Technical Bid of a two-part RFQ (they go on the Commercial Bid). */
  protected readonly pricesHidden = computed(() => this.priceFree() || this.part() === 'TECHNICAL');
  protected readonly quotationReference = signal('');

  // ── Price schedule ───────────────────────────────────────────────

  protected readonly priceRows = computed(() => this.prices().map((r) => {
    const bid = r.bidStatus === 'BID';
    const total = bid && r.unitPrice != null ? round(r.unitPrice * r.rfqQuantity) : null;
    const usd = total != null && r.exchangeRate != null ? round(total * r.exchangeRate) : null;
    return { ...r, total, usd };
  }));

  /** Totals of the lines bid for (No Bid lines are left out). */
  protected readonly totals = computed(() => {
    const rows = this.priceRows().filter((r) => r.bidStatus === 'BID');
    const items = rows.reduce((s, r) => s + (r.total ?? 0), 0);
    const usd = rows.reduce((s, r) => s + (r.usd ?? 0), 0);
    const charges = this.otherCharges().reduce((s, c) => s + (c.amount ?? 0), 0);
    const optional = this.optionalCharges().reduce((s, c) => s + (c.amount ?? 0), 0);
    return { items: round(items), usd: round(usd), charges: round(charges), grand: round(items + charges), optional: round(optional) };
  });

  // ── Qualification ────────────────────────────────────────────────

  /** Every active Vendor Master document is part of the response (as is, or an updated file for this RFQ). */
  protected readonly masterRows = computed<MasterRow[]>(() => this.vendorDocuments().map((m) => {
    const linked = this.qualification().find((d) => d.vendorDocumentId === m.id) ?? null;
    return { master: m, linked, state: linked && linked.documentUrl !== m.documentUrl ? 'updated' : 'included' };
  }));
  /** Documents uploaded in addition (not linked to the Vendor Master). */
  protected readonly additionalOnly = (d: RfqDocument): boolean => !d.vendorDocumentId;

  // ── Checklist ────────────────────────────────────────────────────

  protected readonly checklistTechnical = computed(() => this.checklist().filter((c) => c.section === 'TECHNICAL'));
  protected readonly checklistCommercial = computed(() => this.checklist().filter((c) => c.section === 'COMMERCIAL'));

  // ── Progress ─────────────────────────────────────────────────────

  protected readonly progress = computed(() => {
    const items = this.prices();
    return {
      decided: items.filter((r) => r.bidStatus).length,
      bid: items.filter((r) => r.bidStatus === 'BID').length,
      notToBid: items.filter((r) => r.bidStatus === 'NOT_TO_BID').length,
      items: items.length,
      documents: this.vendorDocuments().length + this.qualification().filter((d) => !d.vendorDocumentId).length,
      checklist: this.checklist().filter((c) => c.provided != null).length,
      checklistTotal: this.checklist().length,
      compliance: this.compliances().filter((c) => c.compliant != null).length,
      complianceTotal: this.compliances().length,
      technical: this.technicalDeviations().length,
      commercial: this.commercialDeviations().length,
    };
  });

  protected readonly submitIssues = computed(() => this.issues(true));

  // ── Lifecycle ────────────────────────────────────────────────────

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    // "Submit Quotation" opens on the vendor's own part (Commercial Terms); other tabs stay one click away.
    if (id) void this.load(id);
  }

  private async load(id: string): Promise<void> {
    this.loading.set(true);
    try {
      const rfq = (await lastValueFrom(this.service.getRfq(id))).data;
      if (rfq.permissions?.viewer !== 'VENDOR') {
        // Company users use the buyer's screen.
        void this.router.navigate(['/rfqs', rfq.id], { replaceUrl: true });
        return;
      }
      this.apply(rfq);
      this.applyPart(rfq);
      this.service.getVendorDocuments(rfq.id).subscribe({
        next: (res) => this.vendorDocuments.set(res.data ?? []),
        error: () => this.vendorDocuments.set([]),
      });
    } catch (err) {
      const e = err as HttpErrorResponse;
      this.loadError.set(e?.status === 403 || e?.status === 404
        ? 'This RFQ was not found, or it was not issued to your company.'
        : this.messageOf(err, 'Unable to load the RFQ.'));
    } finally {
      this.loading.set(false);
    }
  }

  /** The bid to show: ?part=technical|commercial on a two-part RFQ (Technical first), the one part otherwise. */
  private applyPart(rfq: Rfq): void {
    const parts = rfq.bidParts ?? [];
    const asked = (this.route.snapshot.queryParamMap.get('part') ?? '').toUpperCase();
    // A one-part RFQ names no part (that would be its RFQ Type): it is priced, or it is not.
    let part: RfqBidPart | null = rfq.pricesRequested === false ? 'TECHNICAL' : 'COMMERCIAL';
    if (parts.includes('TECHNICAL') && parts.includes('COMMERCIAL')) part = asked === 'COMMERCIAL' ? 'COMMERCIAL' : 'TECHNICAL';
    this.part.set(part);
    // "Submit Quotation" opens on the vendor's own part (the Price Schedule); other tabs stay one click away.
    const initial = this.route.snapshot.data['initialTab'] as VendorTabKey | undefined;
    this.tabIndex.set(initial && this.tabShown(initial) ? this.visibleTabs().indexOf(initial) : 0);
  }

  /** Switches between the Technical and the Commercial Bid (the same tab stays open when it exists on both). */
  protected switchPart(part: RfqBidPart): void {
    if (part === this.part()) return;
    const tab = this.visibleTabs()[this.tabIndex()];
    this.part.set(part);
    this.tabIndex.set(Math.max(this.visibleTabs().indexOf(tab), 0));
    void this.router.navigate([], { relativeTo: this.route, queryParams: { part: part.toLowerCase() }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  private apply(rfq: Rfq): void {
    this.rfq.set(rfq);
    const own = rfq.responses[0] ?? null;
    this.own.set(own);
    const quotes = new Map((own?.quotes ?? []).map((q) => [q.rfqItemId, q]));
    // A line the vendor has not decided on starts as Bid (they switch the ones they skip to No Bid).
    // Only while they can edit: a read-only response shows what was actually sent.
    const defaultBid: RfqBidStatus | null = rfq.permissions?.canEditVendor ? 'BID' : null;
    this.prices.set(rfq.items.slice().sort((a, b) => a.lineNumber - b.lineNumber).map((i) => {
      const q = quotes.get(i.id);
      return {
        id: i.id, lineNumber: i.lineNumber, mrNumber: i.mrNumber, itemCode: i.itemCode, description: i.description, uom: i.uom,
        rfqQuantity: i.rfqQuantity, bidStatus: q?.bidStatus ?? defaultBid, unitPrice: q?.unitPrice ?? null, exchangeRate: q?.exchangeRate ?? null,
        deliveryDuration: q?.deliveryDuration ?? null, remarks: q?.remarks ?? null,
      };
    }));
    const answers = new Map((own?.complianceAnswers ?? []).map((a) => [a.rfqComplianceId, a]));
    this.compliances.set(rfq.compliances.filter((c) => !!c.id).map((c) => {
      const a = answers.get(c.id!);
      return {
        id: c.id!, sequence: c.sequence, requirement: c.requirement, sourceMrNumber: c.sourceMrNumber,
        vendorResponse: a?.vendorResponse ?? null, compliant: a?.compliant ?? null, remarks: a?.remarks ?? null,
      };
    }));
    this.otherCharges.set((own?.otherCharges ?? []).map((c) => ({ ...c })));
    this.optionalCharges.set((own?.optionalCharges ?? []).map((c) => ({ ...c })));
    this.checklist.set((own?.checklist ?? []).map((c) => ({ ...c })));
    this.technicalDeviations.set((own?.deviations ?? []).filter((d) => d.category !== 'COMMERCIAL').map((d) => ({ ...d })));
    this.commercialDeviations.set((own?.deviations ?? []).filter((d) => d.category === 'COMMERCIAL').map((d) => ({ ...d })));
    this.qualification.set((own?.qualificationDocuments ?? []).map((d) => ({ ...d })));
    this.commercialTerms.set({ ...(own?.commercialTerms ?? {}) });
    this.additionalTerms.set((own?.additionalTerms ?? []).map((t) => ({ uid: this.termUid++, label: t.label, terms: t.terms })));
    this.technicalDocuments.set((own?.technicalDocuments ?? []).map((d) => ({ ...d })));
    this.quotationReference.set(own?.quotationReference ?? '');
    this.quotedCurrency.set(own?.quotedCurrency ?? '');
  }

  // ── Read-only package helpers ────────────────────────────────────

  protected text(key: RfqTextFieldDef['key']): string { return this.rfq()?.[key] ?? ''; }
  protected term(key: RfqVendorCommercialKey): string { return this.commercialTerms()[key] ?? ''; }
  protected setTerm(key: RfqVendorCommercialKey, value: string): void { this.commercialTerms.update((t) => ({ ...t, [key]: value })); }

  // ── Additional Terms ─────────────────────────────────────────────

  protected addAdditionalTerm(): void {
    if (this.additionalTerms().length >= RFQ_MAX_ADDITIONAL_TERMS) return;
    this.additionalTerms.update((list) => [...list, { uid: this.termUid++, label: '', terms: '' }]);
  }
  protected setAdditionalTerm(uid: number, patch: Partial<AdditionalTermRow>): void {
    this.additionalTerms.update((list) => list.map((t) => (t.uid === uid ? { ...t, ...patch } : t)));
  }
  protected removeAdditionalTerm(uid: number): void {
    this.additionalTerms.update((list) => list.filter((t) => t.uid !== uid));
  }
  protected termMissing(value: string): boolean { return this.attempted() && !value.trim(); }
  protected docsOf(...sections: RfqDocument['section'][]): RfqDocument[] {
    return (this.rfq()?.documents ?? []).filter((d) => sections.includes(d.section));
  }

  // ── Vendor edits ─────────────────────────────────────────────────

  protected valueOf(event: Event): string { return (event.target as HTMLInputElement).value; }
  protected numberOf(event: Event): number | null { return num(this.valueOf(event)); }

  protected setPrice(id: string, patch: Partial<PriceRow>): void {
    this.prices.update((rows) => rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }

  /** Bid or No Bid clears the price (it needs none). */
  protected setBid(id: string, bidStatus: RfqBidStatus): void {
    this.setPrice(id, bidStatus === 'NOT_TO_BID'
      ? { bidStatus, unitPrice: null, exchangeRate: null, deliveryDuration: null }
      : { bidStatus });
  }

  protected setAllBid(bidStatus: RfqBidStatus): void {
    for (const r of this.prices()) this.setBid(r.id, bidStatus);
  }

  /** One exchange rate for every line bid for (typed once at the top). */
  protected applyRateToAll(value: string): void {
    const rate = num(value);
    if (rate == null) return;
    this.prices.update((rows) => rows.map((r) => (r.bidStatus === 'NOT_TO_BID' ? r : { ...r, exchangeRate: rate })));
  }

  protected addCharge(): void { this.otherCharges.update((l) => [...l, { title: '', amount: null }]); }
  protected setCharge(i: number, patch: Partial<RfqOtherCharge>): void {
    this.otherCharges.update((l) => l.map((c, x) => (x === i ? { ...c, ...patch } : c)));
  }
  protected removeCharge(i: number): void { this.otherCharges.update((l) => l.filter((_, x) => x !== i)); }

  protected addOptional(): void { this.optionalCharges.update((l) => [...l, { title: '', amount: null }]); }
  protected setOptional(i: number, patch: Partial<RfqOtherCharge>): void {
    this.optionalCharges.update((l) => l.map((c, x) => (x === i ? { ...c, ...patch } : c)));
  }
  protected removeOptional(i: number): void { this.optionalCharges.update((l) => l.filter((_, x) => x !== i)); }

  protected setChecklist(key: string, patch: Partial<RfqChecklistItem>): void {
    this.checklist.update((l) => l.map((c) => (c.key === key ? { ...c, ...patch } : c)));
  }

  protected setCompliance(index: number, patch: Partial<ComplianceRow>): void {
    this.compliances.update((l) => l.map((c, i) => (i === index ? { ...c, ...patch } : c)));
  }

  /** Upload a newer version of a Vendor Master document for this RFQ. */
  protected async updateMaster(row: MasterRow, event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.uploading.set(row.master.id);
    try {
      const url = (await lastValueFrom(this.service.uploadDocument(file))).url;
      const doc: RfqDocument = {
        section: 'VENDOR_QUALIFICATION', documentName: `${humanize(row.master.documentType)} (updated)`, documentUrl: url,
        fileName: file.name, mimeType: file.type || null, fileSizeBytes: file.size, sourceRequisitionId: null,
        sourceDocumentId: null, sourceMrNumber: null, vendorDocumentId: row.master.id,
      };
      this.qualification.update((list) => [...list.filter((d) => d.vendorDocumentId !== row.master.id), doc]);
      this.snack.open(`${humanize(row.master.documentType)} updated with ${file.name}`, 'OK', { duration: 3000 });
    } catch (err) {
      this.snack.open(this.messageOf(err, `${file.name}: upload failed`), 'Close', { duration: 5000, panelClass: ['error-snackbar'] });
    } finally {
      this.uploading.set(null);
    }
  }

  /** Back to the Vendor Master version of a document. */
  protected revertMaster(row: MasterRow): void {
    this.qualification.update((list) => list.filter((d) => d.vendorDocumentId !== row.master.id));
  }

  // ── Validation & saving ──────────────────────────────────────────

  private issues(submit: boolean): string[] {
    const out: string[] = [];
    if (submit) {
      const undecided = this.prices().filter((r) => !r.bidStatus).length;
      if (undecided) out.push(`Price Schedule: choose Bid or No Bid for ${undecided} line${undecided === 1 ? '' : 's'}.`);
      const bids = this.prices().filter((r) => r.bidStatus === 'BID');
      if (!bids.length && !undecided) out.push('Price Schedule: bid for at least one line — or decline the RFQ.');
      if (!this.priceFree()) {
        const where = this.twoPart() ? 'Commercial Bid — Price Schedule' : 'Price Schedule';
        const unpriced = bids.filter((r) => r.unitPrice == null).length;
        if (unpriced) out.push(`${where}: enter the unit price of ${unpriced} line${unpriced === 1 ? '' : 's'} you bid for.`);
        if (bids.length && !this.quotedCurrency().trim()) out.push(`${where}: enter the quoted currency.`);
      }
    }
    if (!this.priceFree()) this.otherCharges().forEach((c, i) => {
      if (!c.title.trim() || c.amount == null) out.push(`Other charge ${i + 1}: enter the title and the amount.`);
    });
    if (!this.priceFree()) this.optionalCharges().forEach((c, i) => {
      if (!c.title.trim() || c.amount == null) out.push(`Optional charge ${i + 1}: enter the title and the amount.`);
    });
    for (const c of this.checklist()) {
      if (c.provided === false && !c.reason?.trim()) out.push(`Checklist — ${c.label}: give the reason it is not included.`);
      else if (submit && c.provided == null) out.push(`Checklist — ${c.label}: answer Yes or No.`);
    }
    this.compliances().forEach((c, i) => {
      if (c.compliant === false && !c.remarks?.trim()) out.push(`Compliance item ${i + 1}: say why it is not compliant in the remarks.`);
      else if (submit && c.compliant == null) out.push(`Compliance item ${i + 1}: answer Compliant Yes or No.`);
    });
    return [
      ...out,
      ...additionalTermIssues(this.additionalTerms()),
      ...vendorDocumentIssues(this.qualification().filter(this.additionalOnly)),
      ...deviationIssues(this.technicalDeviations()).map((m) => m.replace('Deviation item', 'Technical deviation')),
      ...deviationIssues(this.commercialDeviations(), 'Terms and Conditions').map((m) => m.replace('Deviation item', 'Commercial deviation')),
    ];
  }

  protected answerMissing(value: boolean | null): boolean {
    return this.attempted() && this.submitAttempted() && value == null;
  }

  protected async save(submit: boolean): Promise<void> {
    const rfq = this.rfq();
    if (!rfq) return;
    this.attempted.set(true);
    this.submitAttempted.set(submit);
    const issues = this.issues(submit);
    if (issues.length) {
      if (submit) this.tabIndex.set(this.tabCount() - 1);
      this.snack.open(issues[0], 'Close', { duration: 6000, panelClass: ['error-snackbar'] });
      return;
    }
    if (submit) {
      const p = this.progress();
      const data: ConfirmDialogData = {
        title: this.myStatus() === 'RESPONDED' ? 'Submit the updated quotation?' : 'Submit your quotation?',
        message: `You bid for ${p.bid} of ${p.items} line${p.items === 1 ? '' : 's'}${p.notToBid ? ` (${p.notToBid} not to bid)` : ''}. ` +
          `Your quotation for RFQ ${rfq.rfqNumber} Rev ${rfq.revisionNo} is sent to the buyer, who is emailed. ` +
          'You can still update it until the buyer closes the RFQ or issues a new revision.',
        confirmText: 'Submit Quotation',
        icon: 'send',
      };
      if (!(await lastValueFrom(this.dialog.open(ConfirmDialogComponent, { data, width: '480px' }).afterClosed()))) return;
    }
    const deviation = (category: 'TECHNICAL' | 'COMMERCIAL', d: RfqDeviation) => ({
      category, clauseNo: d.clauseNo.trim(), rfqRequirement: d.rfqRequirement.trim(), vendorDeviation: d.vendorDeviation,
      justification: d.justification?.trim() || null,
    });
    const request: RfqVendorResponseRequest = {
      quotationReference: this.quotationReference().trim() || null,
      quotedCurrency: this.priceFree() ? null : this.quotedCurrency().trim().toUpperCase() || null,
      items: this.prices().map((r) => ({
        id: r.id, bidStatus: r.bidStatus,
        unitPrice: r.bidStatus === 'NOT_TO_BID' || this.priceFree() ? null : r.unitPrice,
        exchangeRate: r.bidStatus === 'NOT_TO_BID' || this.priceFree() ? null : r.exchangeRate,
        deliveryDuration: r.deliveryDuration?.trim() || null, remarks: r.remarks?.trim() || null,
      })),
      otherCharges: this.priceFree() ? [] : this.otherCharges().map((c) => ({ title: c.title.trim(), description: c.description?.trim() || null, amount: c.amount ?? 0 })),
      optionalCharges: this.priceFree() ? [] : this.optionalCharges().map((c) => ({ title: c.title.trim(), description: c.description?.trim() || null, amount: c.amount ?? 0 })),
      checklist: this.checklist().map((c) => ({ key: c.key, provided: c.provided, reason: c.reason?.trim() || null })),
      compliances: this.compliances().map((c) => ({
        id: c.id, vendorResponse: c.vendorResponse?.trim() || null, compliant: c.compliant, remarks: c.remarks?.trim() || null,
      })),
      deviations: [
        ...this.technicalDeviations().map((d) => deviation('TECHNICAL', d)),
        ...this.commercialDeviations().map((d) => deviation('COMMERCIAL', d)),
      ],
      // Updated Vendor Master documents and extra uploads; the Vendor Master ones are always added by the API.
      qualificationDocuments: this.qualification().filter((d) => !d.vendorDocumentId || this.masterRows().some((m) => m.linked === d && m.state === 'updated'))
        .map((d) => ({
          section: d.section, documentName: d.documentName, documentUrl: d.documentUrl, fileName: d.fileName,
          mimeType: d.mimeType, fileSizeBytes: d.fileSizeBytes, vendorDocumentId: d.vendorDocumentId,
        })),
      additionalTerms: this.additionalTerms().map((t) => ({ label: t.label.trim(), terms: t.terms.trim() })),
      technicalDocuments: this.technicalDocuments().map((d) => ({
        section: 'VENDOR_TECHNICAL' as const, documentName: d.documentName, documentUrl: d.documentUrl, fileName: d.fileName,
        mimeType: d.mimeType, fileSizeBytes: d.fileSizeBytes, shortDescription: d.shortDescription?.trim() || null,
      })),
      commercialTerms: Object.fromEntries(VENDOR_COMMERCIAL_FIELDS.map((f) => [f.key, this.term(f.key).trim() || null])),
      submit,
    };
    this.saving.set(true);
    try {
      const saved = (await lastValueFrom(this.service.saveVendorResponse(rfq.id, request))).data;
      this.apply(saved);
      this.attempted.set(false);
      this.snack.open(submit ? 'Quotation submitted — the buyer has been notified' : 'Quotation saved as draft', 'OK', { duration: 4000 });
    } catch (err) {
      this.snack.open(this.messageOf(err, 'Unable to save your quotation.'), 'Close', { duration: 6000, panelClass: ['error-snackbar'] });
    } finally {
      this.saving.set(false);
    }
  }

  // ── Navigation & helpers ─────────────────────────────────────────

  protected next(): void { this.tabIndex.update((i) => Math.min(i + 1, this.tabCount() - 1)); }
  protected previous(): void { this.tabIndex.update((i) => Math.max(i - 1, 0)); }
  /** Back to the list this RFQ was opened from (Requests for Quotation or Submit Quotation). */
  protected backToList(): void { void this.router.navigate([this.route.snapshot.data['backTo'] ?? '/vendor-rfqs']); }
  protected acknowledge(): void {
    const r = this.rfq();
    if (r) void this.router.navigate(['/vendor-rfqs', r.id, 'acknowledge']);
  }

  protected canDownload(status: RfqStatus | null | undefined): boolean { return canDownloadRfqPdf(status); }

  protected async downloadPdf(): Promise<void> {
    const rfq = this.rfq();
    if (!rfq || this.downloading()) return;
    const content = await RfqPdfDialogComponent.choose(this.dialog, { rfqNumber: rfq.rfqNumber, revisionNo: rfq.revisionNo });
    if (!content) return;
    this.downloading.set(true);
    try {
      await this.service.downloadPdf(rfq, null, content);
    } catch (err) {
      this.snack.open(await pdfErrorMessage(err), 'Close', { duration: 5000, panelClass: ['error-snackbar'] });
    } finally {
      this.downloading.set(false);
    }
  }

  protected statusText(s: RfqStatus): string { return rfqStatusLabel(s); }
  protected statusHint(s: RfqStatus): string { return RFQ_STATUS_HINTS[s]; }
  protected statusClass(s: RfqStatus): string { return `status-chip rfq-status rfq-status--${s.toLowerCase()}`; }
  protected myStatusText(s: RfqVendorStatus | null): string { return s ? RFQ_VENDOR_STATUS_LABELS[s] : '—'; }

  private messageOf(err: unknown, fallback: string): string {
    const m = (err as HttpErrorResponse)?.error?.message;
    if (Array.isArray(m)) return m.join(' ');
    return typeof m === 'string' && m ? m : fallback;
  }
}
