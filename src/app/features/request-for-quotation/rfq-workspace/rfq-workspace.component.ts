import {
  ChangeDetectionStrategy, Component, DestroyRef, HostListener, OnInit, ViewContainerRef, computed, inject, signal,
} from '@angular/core';
import { DatePipe, DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { lastValueFrom } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatChipsModule } from '@angular/material/chips';
import { provideNativeDateAdapter } from '@angular/material/core';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatDividerModule } from '@angular/material/divider';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatRadioGroup, MatRadioModule } from '@angular/material/radio';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTabsModule } from '@angular/material/tabs';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ConfirmDialogComponent, ConfirmDialogData } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { PermissionService } from '../../../core/rbac/permission.service';
import { PERMISSIONS } from '../../../core/rbac/permissions.const';
import { RequisitionHistoryComponent } from '../../material-requisition/components/requisition-history/requisition-history.component';
import { ProjectContextService } from '../../../core/project-context/project-context.service';
import { HasUnsavedChanges } from '../../../core/guards/unsaved-changes.guard';
import { RfqPdfDialogComponent } from '../components/rfq-pdf-dialog/rfq-pdf-dialog.component';
import { RfqService } from '../services/rfq.service';
import { RfqDocumentsComponent, RfqPickableDocument } from '../components/rfq-documents/rfq-documents.component';
import { RfqVendorDocumentsComponent } from '../components/rfq-vendor-documents/rfq-vendor-documents.component';
import { RfqDeviationTableComponent } from '../components/rfq-deviation-table/rfq-deviation-table.component';
import { RfqVendorPickerComponent } from '../components/rfq-vendor-picker/rfq-vendor-picker.component';
import { RfqShareDrawerComponent, RfqShareDrawerData } from '../components/rfq-share-drawer/rfq-share-drawer.component';
import { RfqExtendClosingDialogComponent, RfqExtendClosingDialogData } from '../components/rfq-extend-closing-dialog/rfq-extend-closing-dialog.component';
import { RfqMaterialSelectionDialogComponent } from '../components/material-selection/rfq-material-selection-dialog.component';
import { RfqMaterialSelection, RfqMaterialSelectionData, RfqMaterialSourceTab } from '../components/material-selection/material-selection.model';
import {
  COMMERCIAL_FIELDS, VENDOR_COMMERCIAL_FIELDS, RFQ_ADDITIONAL_QUALIFICATION_HINT, RFQ_DEFAULT_CHECKLIST, RFQ_EMAIL_STATUS_LABELS, RFQ_NDA_LABELS,
  RFQ_NO_BALANCE_MESSAGE, RFQ_NUMBER_PATTERN, RFQ_STATUS_HINTS,
  RFQ_CHECKLIST_MAX_ITEMS, RFQ_ITEM_SOURCE_LABELS, RfqItemSource, RfqMaterialListRow, RfqMaterialOption,
  RFQ_VENDOR_STATUS_LABELS, Rfq, RfqChecklistItem, RfqCompliance, RfqDeviation, RfqDocument, RfqDocumentSection,
  RfqEmailStatus, RfqNdaScope, RfqPermissions, RfqRequisitionOption, RfqSaveRequest, RfqShareResult, RfqSourceDeviation,
  RfqSourceDocument, RfqSourceItem, RfqStatus, RfqTextField, RfqTextFields, RfqVendorOption, RfqVendorResponse,
  RfqVendorStatus, SCOPE_FIELDS, TECHNICAL_FIELDS, fromIsoDay, rfqStatusLabel, toIsoDay, today,
} from '../models/rfq.model';
import { canDownloadRfqPdf, pdfErrorMessage } from '../models/rfq-pdf';
import { AuthService } from '../../../services';
import { RfqAccessHistoryDialogComponent, RfqAccessHistoryDialogData } from '../components/rfq-access-history-dialog/rfq-access-history-dialog.component';

type Mode = 'create' | 'edit' | 'view';

/** The buyer's header (RFQ Letter tab) plus every free-text field. */
interface HeaderState extends RfqTextFields {
  rfqNumber: string;
  projectId: string | null;
  clientId: string | null;
  bidClosingDate: string | null;
  sealedBid: boolean;
  ndaScope: RfqNdaScope | null;
}

/**
 * One price-schedule line: a requisition line (quantities from the requisition)
 * or a material picked from the Material Master (no requisition, no balance).
 */
interface ScheduleRow {
  /** requisitionItemId, or "M:" + materialId for a Material Master line. */
  key: string;
  id: string | null;
  source: RfqItemSource;
  requisitionItemId: string | null;
  materialId: string | null;
  requisitionId: string | null;
  mrNumber: string | null;
  lineNumber: number | null;
  itemCode: string;
  description: string;
  uom: string | null;
  mrQuantity: number | null;
  /** Stock / in progress (other issued RFQs) / ordered / balance — known while the buyer edits. */
  stockOnHand: number | null;
  quotedElsewhere: number | null;
  ordered: number | null;
  draftQty: number | null;
  balance: number | null;
  rfqQuantity: number | null;
  /** Uploaded line: the material list file (document URL) it was read from — removing the file removes the line. */
  listUrl?: string | null;
}

const masterKey = (materialId: string): string => `M:${materialId}`;
/** An uploaded material list line has no material: a key of its own. */
let uploadSeq = 0;
const uploadKey = (id?: string | null): string => `U:${id ?? `new-${++uploadSeq}`}`;
/** Lines whose quantity the buyer types (no requisition balance). */
const isFreeLine = (source: RfqItemSource): boolean => source !== 'MATERIAL_REQUISITION';
/** Who may read the RFQ access history (mirrors pm-api RFQ_AUDIT_READER_ROLES). */
const AUDIT_READER_ROLES = ['OrganizationAdmin', 'SuperAdmin'];
const PDF_LUMP_SUM_UOM = 'LOT';

/** Tab order (indexes used to jump between tabs). */
export const RFQ_TABS = {
  letter: 0, instructions: 1, scope: 2, technical: 3, drawings: 4, schedule: 5, commercial: 6, vendors: 7,
  qualification: 8, technicalDocuments: 9, compliance: 10, deviation: 11, checklist: 12, review: 13,
} as const;
export type RfqTabKey = keyof typeof RFQ_TABS;

/**
 * Tabs hidden on the internal (buyer) RFQ screen. They stay in the template and
 * in RFQ_TABS — remove a key from this set to show the tab again.
 */
export const HIDDEN_BUYER_TABS: ReadonlySet<RfqTabKey> = new Set<RfqTabKey>(['commercial', 'qualification', 'technicalDocuments']);

/** The tabs shown, in order; a tab's position here is its index in the tab group. */
export const VISIBLE_BUYER_TABS: readonly RfqTabKey[] = (Object.keys(RFQ_TABS) as RfqTabKey[]).filter((k) => !HIDDEN_BUYER_TABS.has(k));

const BUYER_SECTIONS: RfqDocumentSection[] = [
  'TERMS_AND_CONDITIONS', 'NON_DISCLOSURE_AGREEMENT', 'INSTRUCTIONS_TO_BIDDERS', 'SCOPE_ASSOCIATED',
  'TECHNICAL_SPECIFICATION', 'DRAWING_DATASHEET',
];

const COMMERCIAL_KEYS = new Set<RfqTextField>(COMMERCIAL_FIELDS.map((f) => f.key));
const TEXT_KEYS: RfqTextField[] = [
  'subject', 'content', 'instructionsToBidders', 'scopeQuantityNotes', 'additionalQualificationRequirements',
  ...SCOPE_FIELDS.map((f) => f.key), ...TECHNICAL_FIELDS.map((f) => f.key), ...COMMERCIAL_FIELDS.map((f) => f.key),
];

const emptyHeader = (): HeaderState => ({
  rfqNumber: '', projectId: null, clientId: null, bidClosingDate: null, sealedBid: false, ndaScope: null,
  ...(Object.fromEntries(TEXT_KEYS.map((k) => [k, null])) as unknown as RfqTextFields),
});

const BUYER_PERMISSIONS: RfqPermissions = {
  viewer: 'BUYER', canEditBuyer: true, canEditCompliance: true, canEditVendor: false, canAcknowledge: false, canIssue: true,
  canCreateRevision: false, canShare: false, canResendEmail: false, allowedStatuses: [], canDelete: false, rfqVendorId: null,
};

const READER_PERMISSIONS: RfqPermissions = {
  ...BUYER_PERMISSIONS, viewer: 'READER', canEditBuyer: false, canEditCompliance: false, canIssue: false,
};

const num = (v: string): number | null => {
  const t = v.trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};

/**
 * The buyer's Request for Quotation workspace — create, edit and view share it.
 *
 * A revision is written while it is a draft (only the latest revision can be
 * edited) and issued to one or more vendors, each emailed separately. Each
 * vendor answers with its own response; the response tabs show one vendor at a
 * time (chosen at the top of the tab). New Version copies the issued revision
 * into the next one. Vendors answer on their own screen (/vendor-rfqs).
 */
@Component({
  selector: 'app-rfq-workspace',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatePipe, DecimalPipe, NgTemplateOutlet, MatButtonModule, MatCheckboxModule, MatChipsModule, MatDatepickerModule,
    MatDividerModule, MatFormFieldModule, MatIconModule, MatInputModule, MatMenuModule, MatProgressSpinnerModule, MatRadioModule,
    MatSelectModule, MatSlideToggleModule, MatTabsModule, MatTooltipModule, RouterLink,
    RfqDocumentsComponent, RfqVendorDocumentsComponent, RfqDeviationTableComponent, RfqVendorPickerComponent, RequisitionHistoryComponent,
  ],
  providers: [provideNativeDateAdapter()],
  templateUrl: './rfq-workspace.component.html',
  styleUrls: ['../components/rfq-grid.shared.scss', './rfq-workspace.component.scss'],
})
export class RfqWorkspaceComponent implements OnInit, HasUnsavedChanges {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly service = inject(RfqService);
  private readonly projectContext = inject(ProjectContextService);
  private readonly snack = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  private readonly viewContainerRef = inject(ViewContainerRef);

  protected readonly tabCount = VISIBLE_BUYER_TABS.length;
  /** False for a tab hidden on this screen (HIDDEN_BUYER_TABS). */
  protected tabShown(tab: RfqTabKey): boolean { return !HIDDEN_BUYER_TABS.has(tab); }
  /** The tab group index of a tab; a hidden tab falls back to the first. */
  private indexOf(tab: RfqTabKey): number { return Math.max(VISIBLE_BUYER_TABS.indexOf(tab), 0); }
  protected readonly scopeFields = SCOPE_FIELDS;
  protected readonly technicalFields = TECHNICAL_FIELDS;
  protected readonly commercialFields = COMMERCIAL_FIELDS;
  protected readonly vendorCommercialFields = VENDOR_COMMERCIAL_FIELDS;
  /** An RFQ written before vendors entered the Commercial Terms may still carry the buyer's. */
  protected readonly hasLegacyCommercial = computed(() => COMMERCIAL_FIELDS.some((f) => !!this.header()[f.key]?.trim()));
  /** Sealed-bid banner link: the Bid Opening screen (the API decides what the user may do there). */
  protected readonly canBidOpen = inject(PermissionService).hasPermission(PERMISSIONS.BID_OPENING_VIEW);
  protected readonly ndaOptions = Object.entries(RFQ_NDA_LABELS).map(([value, label]) => ({ value: value as RfqNdaScope, label }));
  protected readonly minDate = today();
  protected readonly minDay = fromIsoDay(today());
  /** The issue date shown until the revision is issued (it is fixed then). */
  protected readonly now = signal(new Date());

  protected readonly mode = signal<Mode>('view');
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly downloading = signal(false);
  protected readonly resending = signal<string | null>(null);
  protected readonly tabIndex = signal(0);

  protected readonly rfq = signal<Rfq | null>(null);
  protected readonly header = signal<HeaderState>(emptyHeader());
  protected readonly requisitionIds = signal<string[]>([]);
  protected readonly vendorIds = signal<string[]>([]);
  protected readonly schedule = signal<ScheduleRow[]>([]);
  protected readonly compliances = signal<RfqCompliance[]>([]);
  /** The bid checklist being edited (drafts): kept items carry their key, new ones none yet. */
  protected readonly checklistItems = signal<ChecklistDraft[]>(defaultChecklist());
  protected readonly documents = signal<RfqDocument[]>([]);
  protected readonly contact = signal<{ name: string | null; email: string | null; phone: string | null }>({ name: null, email: null, phone: null });

  // Editor sources
  /** The project chosen in the header: a new RFQ belongs to it (read-only here). */
  protected readonly activeProject = this.projectContext.active;
  protected readonly vendorOptions = signal<RfqVendorOption[]>([]);
  protected readonly vendorsLoading = signal(false);
  protected readonly requisitionOptions = signal<RfqRequisitionOption[]>([]);
  protected readonly sourceDocuments = signal<RfqSourceDocument[]>([]);
  protected readonly sourceDeviations = signal<RfqSourceDeviation[]>([]);
  protected readonly contentLoading = signal(false);
  protected readonly requisitionSearch = signal('');
  protected readonly qualificationHint = RFQ_ADDITIONAL_QUALIFICATION_HINT;
  /** The generated number shown in RFQ No. on a new RFQ (sent as "use the generated number" while unchanged). */
  private readonly suggestedRfqNumber = signal<string | null>(null);
  /** Next (or a tab click) was tried with RFQ Letter fields missing: their errors show. */
  protected readonly letterAttempted = signal(false);

  /** The buyer tried to save or issue: every error shows. */
  protected readonly attempted = signal(false);
  protected readonly showVendorColumns = signal(false);
  /** The vendor response the response tabs show. */
  protected readonly selectedResponseId = signal<string | null>(null);

  // ── RFQ Letter: mandatory fields ─────────────────────────────────

  /** RFQ Number, Project, Bid Closing Date and To — Vendors, by field (empty when complete). */
  protected readonly letterErrors = computed<Partial<Record<'rfqNumber' | 'project' | 'bidClosingDate' | 'vendors', string>>>(() => {
    if (!this.buyerEditable()) return {};
    const h = this.header();
    const errors: Partial<Record<'rfqNumber' | 'project' | 'bidClosingDate' | 'vendors', string>> = {};
    const number = h.rfqNumber.trim();
    if (!number) errors.rfqNumber = 'Enter the RFQ number';
    else if (!RFQ_NUMBER_PATTERN.test(number)) errors.rfqNumber = 'Start with a letter or digit; then letters, digits, spaces, - _ / . (max 50)';
    if (!h.projectId) errors.project = 'Choose the project';
    if (!h.bidClosingDate) errors.bidClosingDate = 'Set the bid closing date';
    else if (h.bidClosingDate < today()) errors.bidClosingDate = 'Must be today or later';
    if (!this.vendorIds().length) errors.vendors = 'Select at least one vendor';
    return errors;
  });
  protected readonly letterValid = computed(() => !Object.keys(this.letterErrors()).length);
  /** Show the RFQ Letter errors (after Next / a tab click / save / issue was tried). */
  protected readonly showLetterErrors = computed(() => this.letterAttempted() || this.attempted());
  protected readonly visibleLetterErrors = computed(() => (this.showLetterErrors() ? this.letterErrors() : {}) as ReturnType<typeof this.letterErrors>);

  // ── Who may do what ──────────────────────────────────────────────

  protected readonly permissions = computed<RfqPermissions>(() =>
    this.mode() === 'create' ? BUYER_PERMISSIONS : this.rfq()?.permissions ?? READER_PERMISSIONS);
  protected readonly buyerEditable = computed(() => this.mode() !== 'view' && this.permissions().canEditBuyer);
  protected readonly complianceEditable = computed(() => this.mode() !== 'view' && this.permissions().canEditCompliance);
  protected readonly isLatest = computed(() => this.rfq()?.isLatestRevision !== false);
  protected readonly revisionNo = computed(() => this.rfq()?.revisionNo ?? 0);
  /** The RFQ number is typed on the first revision only. */
  protected readonly rfqNumberEditable = computed(() => this.buyerEditable() && this.revisionNo() === 0 && !this.issuedEdit());
  /**
   * Editing an issued revision (until its bid closing date): saved in place and
   * the vendors are emailed what changed. Project, RFQ number, Sealed Bid, RFQ
   * Type and material source stay fixed; vendors already sent it stay on it.
   */
  protected readonly issuedEdit = computed(() => this.buyerEditable() && this.rfq()?.status === 'ISSUED');
  /** Vendors already sent this revision (they cannot be taken off). */
  protected readonly sentVendorIds = computed(() =>
    this.rfq()?.status === 'ISSUED' ? (this.rfq()?.vendors ?? []).filter((v) => v.status !== 'INVITED').map((v) => v.vendorId) : []);

  // ── Derived ──────────────────────────────────────────────────────

  /** A saved RFQ shows its own project; a new one the active project's. */
  protected readonly projectCodeText = computed(() => this.rfq()?.projectCode ?? this.activeProject()?.projectCode ?? '—');
  protected readonly projectNameText = computed(() => this.rfq()?.projectName ?? this.activeProject()?.projectName ?? '—');
  protected readonly clientText = computed(() => {
    const r = this.rfq();
    return (r ? r.clientName : this.activeProject()?.clientName) || '—';
  });

  /** Approved requisitions of the RFQ's project (the API returns the active project's only). */
  protected readonly visibleRequisitions = computed(() => {
    const term = this.requisitionSearch().trim().toLowerCase();
    const projectId = this.header().projectId;
    const list = this.requisitionOptions().map((o) => ({ ...o, otherProject: !!projectId && o.projectId !== projectId }));
    const filtered = term
      ? list.filter((r) => `${r.mrNumber} ${r.shortDescription ?? ''} ${r.projectCode ?? ''} ${r.projectName ?? ''}`.toLowerCase().includes(term))
      : list;
    return filtered.sort((a, b) => Number(a.otherProject) - Number(b.otherProject));
  });

  protected readonly selectedRequisitions = computed(() => {
    const options = new Map(this.requisitionOptions().map((o) => [o.id, o]));
    const saved = new Map((this.rfq()?.requisitions ?? []).map((r) => [r.requisitionId, r]));
    return this.requisitionIds().map((id) => {
      const o = options.get(id);
      const s = saved.get(id);
      return {
        id, mrNumber: o?.mrNumber ?? s?.mrNumber ?? id, shortDescription: o?.shortDescription ?? s?.shortDescription ?? null,
        itemCount: o?.itemCount ?? null, balanceQty: o?.balanceQty ?? null, requestedQty: o?.requestedQty ?? null,
      };
    });
  });

  /** Requisition documents, offered as "MR title | document name". */
  protected readonly pickableMrDocuments = computed<RfqPickableDocument[]>(() =>
    this.sourceDocuments().map((d) => ({
      id: d.id, label: `${d.shortDescription || d.mrNumber} | ${d.documentName}`, documentName: d.documentName,
      documentUrl: d.documentUrl, fileName: d.fileName, mimeType: d.mimeType, fileSizeBytes: d.fileSizeBytes,
      sourceRequisitionId: d.requisitionId,
    })));

  /**
   * The price schedule: lines from every source together. Selected lines are
   * always on top — requisition lines left out (no RFQ quantity) come last.
   */
  protected readonly scheduleRows = computed(() => this.schedule().map((r) => ({
    ...r,
    over: r.source === 'MATERIAL_REQUISITION' && r.balance != null && r.rfqQuantity != null && r.rfqQuantity > r.balance + 1e-9,
    missingQty: isFreeLine(r.source) && !(r.rfqQuantity != null && r.rfqQuantity > 0),
    off: r.source === 'MATERIAL_REQUISITION' && !((r.rfqQuantity ?? 0) > 0),
  })).sort((a, b) => Number(a.off) - Number(b.off)));
  /** Requisition lines are on the price schedule: the include column and Quote all balances show. */
  protected readonly hasMrLines = computed(() => this.schedule().some((r) => r.source === 'MATERIAL_REQUISITION'));
  protected readonly masterLineCount = computed(() => this.schedule().filter((r) => r.source === 'MATERIAL_MASTER').length);
  protected readonly uploadLineCount = computed(() => this.schedule().filter((r) => r.source === 'FILE_UPLOAD').length);
  protected readonly materialListCount = computed(() => this.documents().filter((d) => d.section === 'MATERIAL_LIST').length);
  protected readonly sourceLabels = RFQ_ITEM_SOURCE_LABELS;
  /** The Select Materials selection is being applied (files uploaded, requisition lines loaded). */
  protected readonly applyingSelection = signal(false);
  /** Access history: administrators of the organization (the API checks again). */
  protected readonly canSeeAccessHistory = AUDIT_READER_ROLES.includes(inject(AuthService).role());
  /** Requisition lines hidden because nothing is left to quote (and they are not on this RFQ). */
  protected readonly hiddenClosedLines = signal(0);
  protected readonly includedLines = computed(() => this.scheduleRows().filter((r) => (r.rfqQuantity ?? 0) > 0));
  /** Requisition lines being quoted (with an RFQ quantity). */
  protected readonly mrIncludedCount = computed(() => this.includedLines().filter((r) => r.source === 'MATERIAL_REQUISITION').length);

  // ── Vendors & responses ──────────────────────────────────────────

  /** Responses that exist (vendors the revision was sent to). */
  protected readonly responses = computed<RfqVendorResponse[]>(() =>
    (this.rfq()?.responses ?? []).filter((r) => r.status !== 'INVITED'));
  protected readonly selectedResponse = computed<RfqVendorResponse | null>(() => {
    const list = this.responses();
    return list.find((r) => r.id === this.selectedResponseId()) ?? list.find((r) => r.status === 'RESPONDED') ?? list[0] ?? null;
  });
  /** After a partial opening: the vendors whose bids were left sealed on this revision. */
  protected readonly leftSealed = computed(() => {
    const r = this.rfq();
    if (!r || r.bidsSealed || !r.sealedVendorIds?.length) return [];
    return r.vendors.filter((v) => r.sealedVendorIds!.includes(v.id) && v.status === 'RESPONDED').map((v) => v.vendorName);
  });
  protected readonly quoteFor = computed(() => new Map((this.selectedResponse()?.quotes ?? []).map((q) => [q.rfqItemId, q])));
  protected readonly answerFor = computed(() => new Map((this.selectedResponse()?.complianceAnswers ?? []).map((a) => [a.rfqComplianceId, a])));

  /** The checklist as a vendor answers it: the selected vendor's answers, or the RFQ's items (not answered yet). */
  protected readonly checklistView = computed<RfqChecklistItem[]>(() => {
    const own = this.selectedResponse()?.checklist ?? [];
    if (own.length && !this.buyerEditable()) return own;
    return this.checklistItems().map((c, i) => ({
      id: c.uid, section: c.section, key: c.key ?? c.uid, label: c.label, sequence: i + 1, provided: null, reason: null,
    }));
  });
  protected readonly checklistDraftTechnical = computed(() => this.checklistItems().filter((c) => c.section === 'TECHNICAL'));
  protected readonly checklistDraftCommercial = computed(() => this.checklistItems().filter((c) => c.section === 'COMMERCIAL'));
  protected readonly checklistFull = computed(() => this.checklistItems().length >= RFQ_CHECKLIST_MAX_ITEMS);
  protected readonly checklistTechnical = computed(() => this.checklistView().filter((c) => c.section === 'TECHNICAL'));
  protected readonly checklistCommercial = computed(() => this.checklistView().filter((c) => c.section === 'COMMERCIAL'));
  protected readonly technicalDeviations = computed<RfqDeviation[]>(() =>
    (this.selectedResponse()?.deviations ?? []).filter((d) => d.category !== 'COMMERCIAL'));
  protected readonly commercialDeviations = computed<RfqDeviation[]>(() =>
    (this.selectedResponse()?.deviations ?? []).filter((d) => d.category === 'COMMERCIAL'));
  /** Before issue: what the requisitions bring as the vendors' starting technical deviations. */
  protected readonly deviationPreview = computed<RfqDeviation[]>(() => this.sourceDeviations().map((d) => ({
    clauseNo: d.clauseNo, rfqRequirement: d.rfqRequirement, vendorDeviation: d.vendorDeviation, justification: d.justification,
  })));

  protected readonly vendorCounts = computed(() => {
    const v = this.rfq()?.vendors ?? [];
    return {
      total: v.length,
      responded: v.filter((x) => x.status === 'RESPONDED').length,
      failed: v.filter((x) => x.emailStatus === 'FAILED').length,
    };
  });

  /** What still stops the buyer from issuing (shown on the last tab). Documents are optional. */
  protected readonly issueBlockers = computed(() => {
    const h = this.header();
    const out: string[] = [];
    if (!h.rfqNumber.trim()) out.push('Enter the RFQ number (RFQ Letter)');
    if (!h.projectId) out.push('Choose the project (RFQ Letter)');
    if (!this.vendorIds().length) out.push('Select at least one vendor (RFQ Letter → To)');
    const noEmail = this.vendorIds().map((id) => this.vendorOptions().find((v) => v.id === id)).filter((v) => v && !v.email);
    if (noEmail.length) out.push(`Add an email address in the Vendor Master for ${noEmail.map((v) => v!.vendorName).join(', ')}`);
    if (!h.ndaScope) out.push('Choose the RFQ Type (RFQ Letter)');
    if (!h.bidClosingDate) out.push('Set the bid closing date (RFQ Letter)');
    else if (h.bidClosingDate < today()) out.push('Move the bid closing date to today or later (RFQ Letter)');
    if (!h.subject?.trim()) out.push('Enter the subject (RFQ Letter)');
    if (!this.includedLines().length) out.push('Add at least one item with an RFQ quantity — use Select Materials (Price Schedule)');
    return [...out, ...this.buyerIssues()];
  });
  protected readonly canIssueNow = computed(() => !this.issueBlockers().length);

  protected readonly buyerIssues = computed(() => {
    const out: string[] = [];
    const h = this.header();
    if (h.bidClosingDate && h.bidClosingDate < today()) out.push('The bid closing date must be today or later.');
    for (const r of this.scheduleRows()) {
      const label = r.source === 'MATERIAL_REQUISITION' ? `${r.mrNumber} line ${r.lineNumber}` : `${RFQ_ITEM_SOURCE_LABELS[r.source]} ${r.itemCode || r.description}`;
      if (r.over) out.push(`${label}: the RFQ quantity is more than the balance of ${r.balance}.`);
      if (r.rfqQuantity != null && r.rfqQuantity < 0) out.push(`${label}: the RFQ quantity cannot be negative.`);
      if (r.missingQty) out.push(`${label}: enter the RFQ quantity, or remove the line.`);
    }
    this.compliances().forEach((c, i) => { if (!c.requirement.trim()) out.push(`Compliance item ${i + 1}: enter the requirement.`); });
    if (this.buyerEditable()) out.push(...checklistIssues(this.checklistItems()));
    return out;
  });

  protected readonly bidClosingDay = computed(() => fromIsoDay(this.header().bidClosingDate));
  protected readonly canAddCompliance = computed(() => {
    const list = this.compliances();
    return !list.length || !!list[list.length - 1].requirement.trim();
  });

  // ── Lifecycle ────────────────────────────────────────────────────

  ngOnInit(): void {
    const clock = setInterval(() => this.now.set(new Date()), 30_000);
    this.destroyRef.onDestroy(() => clearInterval(clock));
    const mode = (this.route.snapshot.data['mode'] as Mode | undefined) ?? 'view';
    this.mode.set(mode);
    const tab = this.route.snapshot.queryParamMap.get('tab');
    if (tab && tab in RFQ_TABS) this.tabIndex.set(this.indexOf(tab as RfqTabKey));
    const id = this.route.snapshot.paramMap.get('id');
    void (mode === 'create' || !id ? this.startNew() : this.load(id));
  }

  private async startNew(): Promise<void> {
    try {
      const [defaults] = await Promise.all([lastValueFrom(this.service.getDefaults()), this.loadBuyerSources()]);
      const d = defaults.data;
      const project = this.activeProject();
      this.header.update((h) => ({
        ...h, projectId: project?.projectId ?? null, clientId: project?.clientId ?? null, subject: d.subject, content: d.content, instructionsToBidders: d.instructionsToBidders, rfqNumber: d.nextRfqNumber ?? '',
      }));
      this.suggestedRfqNumber.set(d.nextRfqNumber || null);
      this.contact.set({ name: d.contactName, email: d.contactEmail, phone: d.contactPhone });
      await this.loadRequisitionOptions();
      this.markClean();
    } catch (err) {
      this.loadError.set(this.messageOf(err, 'Unable to start a new RFQ.'));
    } finally {
      this.loading.set(false);
    }
  }

  private async load(id: string): Promise<void> {
    this.loading.set(true);
    try {
      const rfq = (await lastValueFrom(this.service.getRfq(id))).data;
      if (rfq.permissions?.viewer === 'VENDOR') {
        void this.router.navigate(['/vendor-rfqs', rfq.id], { replaceUrl: true });
        return;
      }
      this.applyRfq(rfq);
      if (this.mode() === 'edit' && !rfq.permissions?.canEditBuyer && !rfq.permissions?.canEditCompliance) this.mode.set('view');
      if (this.buyerEditable()) {
        await this.loadBuyerSources();
        await this.loadRequisitionOptions();
        await this.loadContent(true);
      }
      this.markClean();
    } catch (err) {
      this.loadError.set(this.messageOf(err, 'Unable to load the RFQ.'));
    } finally {
      this.loading.set(false);
    }
  }

  private applyRfq(rfq: Rfq): void {
    this.rfq.set(rfq);
    const h = emptyHeader();
    for (const k of TEXT_KEYS) (h as unknown as Record<string, string | null>)[k] = rfq[k] ?? null;
    this.header.set({
      ...h, rfqNumber: rfq.rfqNumber, projectId: rfq.projectId, clientId: rfq.clientId, bidClosingDate: rfq.bidClosingDate,
      sealedBid: !!rfq.sealedBid, ndaScope: rfq.ndaScope,
    });
    this.contact.set({ name: rfq.contactName, email: rfq.contactEmail, phone: rfq.contactPhone });
    this.requisitionIds.set(rfq.requisitions.map((r) => r.requisitionId));
    this.vendorIds.set(rfq.vendors.slice().sort((a, b) => a.sequence - b.sequence).map((v) => v.vendorId));
    // Vendors already on the RFQ show by name even before the full list loads.
    const known = new Map(this.vendorOptions().map((v) => [v.id, v]));
    for (const v of rfq.vendors) {
      if (!known.has(v.vendorId)) known.set(v.vendorId, { id: v.vendorId, code: v.vendorCode ?? '', vendorName: v.vendorName, email: v.vendorEmail, address: v.vendorAddress });
    }
    this.vendorOptions.set([...known.values()]);
    this.schedule.set(rfq.items.map((i): ScheduleRow => {
      const source: RfqItemSource = i.source ?? (i.requisitionItemId ? 'MATERIAL_REQUISITION' : 'MATERIAL_MASTER');
      return {
        key: source === 'MATERIAL_MASTER' ? masterKey(i.materialId ?? i.id) : source === 'FILE_UPLOAD' ? uploadKey(i.id) : i.requisitionItemId!, id: i.id, source,
        requisitionItemId: i.requisitionItemId, materialId: i.materialId, requisitionId: i.requisitionId, mrNumber: i.mrNumber,
        lineNumber: source === 'MATERIAL_MASTER' ? null : i.lineNumber,
        itemCode: i.itemCode, description: i.description, uom: i.uom, mrQuantity: i.mrQuantity,
        stockOnHand: null, quotedElsewhere: null, ordered: null, draftQty: null, balance: null, rfqQuantity: i.rfqQuantity,
        listUrl: i.materialListUrl ?? null,
      };
    }));
    this.suggestedRfqNumber.set(null);
    this.compliances.set(rfq.compliances.map((c) => ({ ...c })));
    this.checklistItems.set(rfq.checklistItems?.length
      ? rfq.checklistItems.map((c) => ({ uid: newUid(), key: c.key, section: c.section, label: c.label }))
      : defaultChecklist());
    this.documents.set(rfq.documents.map((d) => ({ ...d })));
    this.showVendorColumns.set(rfq.status !== 'DRAFT' && rfq.responses.some((r) => r.status === 'RESPONDED'));
  }

  private async loadBuyerSources(): Promise<void> {
    this.vendorsLoading.set(true);
    try {
      const vendors = await lastValueFrom(this.service.getVendorOptions());
      const fresh = new Map((vendors.data ?? []).map((v) => [v.id, v]));
      for (const v of this.vendorOptions()) if (!fresh.has(v.id)) fresh.set(v.id, v);
      this.vendorOptions.set([...fresh.values()].sort((a, b) => a.vendorName.localeCompare(b.vendorName)));
    } finally {
      this.vendorsLoading.set(false);
    }
  }

  /** The approved requisitions of the active project. */
  private async loadRequisitionOptions(): Promise<void> {
    try {
      this.requisitionOptions.set((await lastValueFrom(this.service.getRequisitionOptions(null, undefined, this.rfq()?.id ?? null))).data ?? []);
    } catch (err) {
      this.toast(this.messageOf(err, 'Unable to load the approved requisitions.'), true);
    }
  }

  /**
   * Brings in the selected requisitions' lines, compliance items, deviations
   * and documents. `initial` keeps the saved RFQ as it is (only the open
   * quantities are filled in); otherwise lines, compliance items and picked
   * documents follow the selection.
   */
  private async loadContent(initial = false): Promise<void> {
    const ids = this.requisitionIds();
    this.contentLoading.set(true);
    try {
      const content = ids.length
        ? (await lastValueFrom(this.service.getRequisitionContent(ids, this.rfq()?.id ?? null))).data
        : { items: [], compliances: [], deviations: [], documents: [] };
      this.sourceDocuments.set(content.documents);
      this.sourceDeviations.set(content.deviations);
      this.mergeSchedule(content.items, initial);
      if (!initial) {
        this.syncCompliances(content.compliances);
        const keep = new Set(ids);
        this.documents.update((list) => list.filter((d) => !d.sourceRequisitionId || keep.has(d.sourceRequisitionId)));
      }
    } catch (err) {
      this.toast(this.messageOf(err, 'Unable to load the requisitions\' content.'), true);
    } finally {
      this.contentLoading.set(false);
    }
  }

  /**
   * Requisition lines follow the selected requisitions; Material Master lines
   * stay. A requisition line with no balance left is hidden unless it is
   * already on this RFQ (a revision keeps its lines and quantities).
   */
  private mergeSchedule(items: RfqSourceItem[], initial: boolean): void {
    const current = new Map(this.schedule().map((r) => [r.key, r]));
    let hidden = 0;
    const fromRequisitions = items.flatMap((i): ScheduleRow[] => {
      const had = current.get(i.requisitionItemId);
      if (!had && i.balance <= 0) { hidden += 1; return []; }
      return [{
        key: i.requisitionItemId, id: had?.id ?? null, source: 'MATERIAL_REQUISITION', requisitionItemId: i.requisitionItemId,
        materialId: i.materialId, requisitionId: i.requisitionId, mrNumber: i.mrNumber,
        lineNumber: i.lineNumber, itemCode: i.itemCode, description: i.description, uom: i.uom, mrQuantity: i.mrQuantity,
        stockOnHand: i.stockOnHand ?? 0, quotedElsewhere: i.quotedElsewhere, ordered: i.ordered ?? 0, draftQty: i.draftQty ?? 0,
        balance: i.balance,
        // A line already on the RFQ keeps its quantity; a new one starts at its balance.
        rfqQuantity: had ? had.rfqQuantity : initial ? null : (i.balance > 0 ? i.balance : null),
      }];
    });
    this.hiddenClosedLines.set(hidden);
    const fromMaster = this.schedule().filter((r) => isFreeLine(r.source));
    // A requisition now brings a material that was picked from the master: the master line goes.
    const mrMaterials = new Set(fromRequisitions.map((r) => r.materialId).filter(Boolean));
    const clashing = fromMaster.filter((r) => r.materialId && mrMaterials.has(r.materialId));
    if (clashing.length) {
      this.toast(`${clashing.map((r) => r.itemCode).join(', ')}: now brought in by a Material Requisition — the Material Master line was removed.`, true);
    }
    this.schedule.set([...fromRequisitions, ...fromMaster.filter((r) => !clashing.includes(r))]);
  }

  // ── Select Materials (every source, collected) ──────────────────

  /**
   * Opens Select Materials: requisitions (all or some lines), the Material
   * Master, Purchase Orders (once available) and uploaded lists, in one popup.
   * The selection from every tab is added to the price schedule together —
   * no source excludes another.
   */
  protected async openMaterialSelection(tab: RfqMaterialSourceTab = 'MATERIAL_REQUISITION'): Promise<void> {
    if (this.applyingSelection()) return;
    const ref = this.dialog.open<RfqMaterialSelectionDialogComponent, RfqMaterialSelectionData, RfqMaterialSelection | null>(RfqMaterialSelectionDialogComponent, {
      data: {
        rfqId: this.rfq()?.id ?? null,
        projectId: this.header().projectId,
        requisitionOptions: this.requisitionOptions(),
        requisitionIds: this.requisitionIds(),
        includedLineIds: this.schedule().filter((r) => r.source === 'MATERIAL_REQUISITION' && (r.rfqQuantity ?? 0) > 0).map((r) => r.requisitionItemId!),
        existing: this.schedule().filter((r) => r.materialId).map((r) => ({ materialId: r.materialId!, source: r.source })),
        // Editing: what each source already put on the RFQ starts selected in its tab.
        masterMaterials: this.schedule().filter((r) => r.source === 'MATERIAL_MASTER' && r.materialId).map((r) => ({
          materialId: r.materialId!, code: r.itemCode, description: r.description, uom: r.uom,
          groupName: null, categoryName: null, manufacturerName: null, manufacturerPartNumber: null,
        })),
        uploadLines: this.schedule().filter((r) => r.source === 'FILE_UPLOAD').map((r) => ({
          key: r.key, listName: this.listNameOf(r.listUrl), itemCode: r.itemCode || null, description: r.description, uom: r.uom, quantity: r.rfqQuantity,
        })),
        tab,
      },
      // A side panel from the right, three quarters of the screen wide.
      position: { right: '0', top: '0' }, width: '75vw', maxWidth: '100vw', height: '100vh', maxHeight: '100vh',
      panelClass: 'rfq-side-panel', autoFocus: false,
      viewContainerRef: this.viewContainerRef,
    });
    const selection = await lastValueFrom(ref.afterClosed(), { defaultValue: null });
    if (selection) await this.applyMaterialSelection(selection);
  }

  /** Adds what Select Materials collected: requisition lines, Material Master materials, uploaded lists. */
  private async applyMaterialSelection(selection: RfqMaterialSelection): Promise<void> {
    this.applyingSelection.set(true);
    try {
      // 1. Requisitions: the chosen ones, and which of their lines are quoted.
      const ids = selection.requisitions.requisitionIds;
      const same = ids.length === this.requisitionIds().length && ids.every((id) => this.requisitionIds().includes(id));
      if (!same) await this.onRequisitionsChange(ids);
      const lines = new Set(selection.requisitions.lineIds);
      this.schedule.update((rows) => rows.map((r) => {
        if (r.source !== 'MATERIAL_REQUISITION') return r;
        if (!lines.has(r.requisitionItemId!)) return { ...r, rfqQuantity: null };
        return { ...r, rfqQuantity: r.rfqQuantity && r.rfqQuantity > 0 ? r.rfqQuantity : (r.balance && r.balance > 0 ? r.balance : null) };
      }));
      // 2. Material Master: exactly the materials ticked (unticked ones leave the RFQ).
      const keepMaster = new Set(selection.materials.map((m) => m.materialId));
      const droppedMaster = this.schedule().filter((r) => r.source === 'MATERIAL_MASTER' && !keepMaster.has(r.materialId!)).length;
      if (droppedMaster) this.schedule.update((rows) => rows.filter((r) => r.source !== 'MATERIAL_MASTER' || keepMaster.has(r.materialId!)));
      this.addMasterMaterials(selection.materials);
      // 3. Uploaded lines already on the RFQ: the unticked ones leave it (and a list left with no line).
      this.dropUploadLines(new Set(selection.keptUploadKeys));
      if (droppedMaster) this.toast(`${droppedMaster} Material Master line${droppedMaster === 1 ? '' : 's'} removed from the Price Schedule.`);
      // 4. Uploaded lists (attached now).
      for (const u of selection.uploads) await this.attachMaterialList(u.file, u.pdf ? null : u.rows);
    } finally {
      this.applyingSelection.set(false);
    }
  }

  /** The list a line was read from, by its file name. */
  private listNameOf(url: string | null | undefined): string {
    const doc = url ? this.documents().find((d) => d.section === 'MATERIAL_LIST' && d.documentUrl === url) : null;
    return doc ? (doc.fileName || doc.documentName) : 'Uploaded material list';
  }

  /** Removes the uploaded lines not kept; a material list left with no line is detached. */
  private dropUploadLines(kept: ReadonlySet<string>): void {
    const dropped = this.schedule().filter((r) => r.source === 'FILE_UPLOAD' && !kept.has(r.key));
    if (!dropped.length) return;
    const rest = this.schedule().filter((r) => r.source !== 'FILE_UPLOAD' || kept.has(r.key));
    this.schedule.set(rest);
    const used = new Set(rest.filter((r) => r.source === 'FILE_UPLOAD').map((r) => r.listUrl).filter(Boolean));
    const emptied = new Set(dropped.map((r) => r.listUrl).filter((u): u is string => !!u && !used.has(u)));
    if (emptied.size) this.documents.update((docs) => docs.filter((doc) => doc.section !== 'MATERIAL_LIST' || !emptied.has(doc.documentUrl)));
    this.toast(`${dropped.length} uploaded line${dropped.length === 1 ? '' : 's'} removed from the Price Schedule${emptied.size ? ` (${emptied.size} material list${emptied.size === 1 ? '' : 's'} detached)` : ''}.`);
  }

  private addMasterMaterials(picked: RfqMaterialOption[]): void {
    if (!picked.length) return;
    const have = new Set(this.schedule().map((r) => r.materialId).filter(Boolean));
    const rows = picked.filter((m) => !have.has(m.materialId)).map((m): ScheduleRow => ({
      key: masterKey(m.materialId), id: null, source: 'MATERIAL_MASTER', requisitionItemId: null, materialId: m.materialId,
      requisitionId: null, mrNumber: null, lineNumber: null, itemCode: m.code, description: m.description, uom: m.uom,
      mrQuantity: null, stockOnHand: null, quotedElsewhere: null, ordered: null, draftQty: null, balance: null, rfqQuantity: null,
    }));
    const skipped = picked.length - rows.length;
    this.schedule.update((list) => [...list, ...rows]);
    if (rows.length) {
      this.toast(`${rows.length} material${rows.length === 1 ? '' : 's'} added from the Material Master — enter the RFQ quantities on the Price Schedule.${skipped ? ` ${skipped} already on the RFQ.` : ''}`);
    }
  }

  protected removeScheduleRow(key: string): void {
    this.schedule.update((list) => list.filter((r) => r.key !== key));
  }

  /** Keeps typed items and those of requisitions still selected; adds the newly selected requisitions' items. */
  private syncCompliances(source: Array<{ id: string; requisitionId: string; mrNumber: string; requirement: string }>): void {
    const sourceIds = new Set(source.map((s) => s.id));
    const kept = this.compliances().filter((c) => !c.sourceComplianceId || sourceIds.has(c.sourceComplianceId));
    const have = new Set(kept.map((c) => c.sourceComplianceId).filter(Boolean));
    const added: RfqCompliance[] = source.filter((s) => !have.has(s.id)).map((s) => ({
      id: null, sequence: 0, sourceComplianceId: s.id, sourceRequisitionId: s.requisitionId, sourceMrNumber: s.mrNumber, requirement: s.requirement,
    }));
    this.compliances.set([...kept, ...added]);
  }

  // ── Buyer edits ──────────────────────────────────────────────────

  protected patch(p: Partial<HeaderState>): void { this.header.update((h) => ({ ...h, ...p })); }

  protected readonly sealedBidRule = 'Sealed Bid is allowed only for Commercial or Technical and Commercial RFQs.';
  /** Mirrors pm-api SEALED_BID_TYPES (the API enforces it on save and issue). */
  protected sealedAllowed(type: RfqNdaScope | null): boolean { return !type || type === 'COMMERCIAL' || type === 'TECHNICAL_AND_COMMERCIAL'; }

  /** A sealed bid offers only the priced types (the others are disabled). */
  protected typeDisabled(type: RfqNdaScope): boolean { return this.header().sealedBid && !this.sealedAllowed(type); }

  /** Ticking Sealed bid on a Technical / Budgetary RFQ clears the type (choose Commercial or Technical and Commercial). */
  protected onSealedBid(checked: boolean): void {
    const h = this.header();
    if (checked && h.ndaScope && !this.sealedAllowed(h.ndaScope)) {
      this.patch({ sealedBid: true, ndaScope: null });
      this.toast(`${RFQ_NDA_LABELS[h.ndaScope]} cannot be a sealed bid — choose Commercial or Technical and Commercial.`);
      return;
    }
    this.patch({ sealedBid: checked });
  }

  /** Choosing a type: a sealed bid keeps to the priced types (every material source works with every type). */
  protected async onRfqType(type: RfqNdaScope, group: MatRadioGroup): Promise<void> {
    const h = this.header();
    if (!h.sealedBid || this.sealedAllowed(type)) {
      this.patch({ ndaScope: type });
      if (!h.sealedBid) await this.suggestSealedBid(type, h.ndaScope);
      return;
    }
    const ok = await this.confirm({
      title: 'Turn off Sealed Bid?', icon: 'lock_open', color: 'primary', confirmText: 'Turn off Sealed Bid', cancelText: 'Keep current type',
      message: `${this.sealedBidRule} Choosing ${RFQ_NDA_LABELS[type]} turns Sealed Bid off for this RFQ.`,
    });
    if (ok) this.patch({ ndaScope: type, sealedBid: false });
    else group.value = h.ndaScope;
  }
  /**
   * A priced RFQ (Commercial / Technical and Commercial) that is not sealed: suggest a sealed bid.
   * Only a suggestion — No keeps a regular RFQ. Asked once per switch to a priced type
   * (moving between the two priced types does not ask again).
   */
  private async suggestSealedBid(type: RfqNdaScope, previous: RfqNdaScope | null): Promise<void> {
    if (type !== 'COMMERCIAL' && type !== 'TECHNICAL_AND_COMMERCIAL') return;
    if (previous === 'COMMERCIAL' || previous === 'TECHNICAL_AND_COMMERCIAL') return;
    const yes = await this.confirm({
      title: 'Make this a sealed bid?', icon: 'lock', color: 'primary', confirmText: 'Yes, sealed bid', cancelText: 'No, keep regular RFQ',
      message: `${RFQ_NDA_LABELS[type]} RFQs are usually sealed: vendors' prices stay hidden until the authorized users open the bids together. Would you like to make this a sealed bid?`,
    });
    if (yes && !this.header().sealedBid) this.patch({ sealedBid: true });
  }

  protected text(key: RfqTextField): string { return this.header()[key] ?? ''; }
  protected setText(key: RfqTextField, value: string): void { this.patch({ [key]: value } as Partial<HeaderState>); }
  protected onBidClosing(date: Date | null): void { this.patch({ bidClosingDate: toIsoDay(date) }); }

  protected async onRequisitionsChange(ids: Array<string | null | undefined>): Promise<void> {
    const options = new Map(this.requisitionOptions().map((o) => [o.id, o]));
    let clean = ids.filter((v): v is string => !!v && options.has(v));
    // One project per RFQ: the RFQ's own (the active project for a new one).
    const projectId = this.header().projectId;
    const before = clean.length;
    clean = clean.filter((id) => options.get(id)!.projectId === projectId);
    if (clean.length < before) this.toast('Requisitions of another project cannot be added — an RFQ is for one project.', true);
    // A requisition with no balance left cannot be added (one already on the RFQ stays).
    const current = new Set(this.requisitionIds());
    const closed = clean.filter((id) => !current.has(id) && options.get(id)!.fullyAllocated);
    if (closed.length) {
      clean = clean.filter((id) => !closed.includes(id));
      this.alertNoBalance(closed.map((id) => options.get(id)!.mrNumber));
    }
    this.requisitionIds.set(clean);
    await this.loadContent();
  }

  protected async removeRequisition(id: string): Promise<void> {
    await this.onRequisitionsChange(this.requisitionIds().filter((x) => x !== id));
  }

  protected setScheduleQty(key: string, value: string): void {
    const qty = num(value);
    this.schedule.update((rows) => rows.map((r) => (r.key === key ? { ...r, rfqQuantity: qty } : r)));
  }

  protected fillOpenQuantities(): void {
    this.schedule.update((rows) => rows.map((r) => (r.source === 'MATERIAL_MASTER'
      ? r
      : { ...r, rfqQuantity: r.balance && r.balance > 0 ? r.balance : null })));
  }

  private alertNoBalance(mrNumbers: string[]): void {
    this.dialog.open<ConfirmDialogComponent, ConfirmDialogData>(ConfirmDialogComponent, {
      width: '460px',
      data: {
        title: `Material Requisition ${mrNumbers.join(', ')}`,
        message: RFQ_NO_BALANCE_MESSAGE,
        confirmText: 'OK',
        cancelText: 'Close',
        icon: 'inventory',
      },
    });
  }

  protected addCompliance(): void {
    this.compliances.update((list) => [...list, {
      id: null, sequence: 0, sourceComplianceId: null, sourceRequisitionId: null, sourceMrNumber: null, requirement: '',
    }]);
  }

  protected setCompliance(index: number, requirement: string): void {
    this.compliances.update((list) => list.map((c, i) => (i === index ? { ...c, requirement } : c)));
  }

  protected removeCompliance(index: number): void {
    this.compliances.update((list) => list.filter((_, i) => i !== index));
  }

  // ── Checklist (drafts) ───────────────────────────────────────────

  /** Adds an empty item to a section and puts the cursor in it. */
  protected addChecklistItem(section: ChecklistDraft['section']): void {
    if (this.checklistFull()) return;
    const uid = newUid();
    this.checklistItems.update((list) => [...list, { uid, key: null, section, label: '' }]);
    setTimeout(() => document.getElementById(`cl-${uid}`)?.focus());
  }

  protected setChecklistLabel(uid: string, label: string): void {
    this.checklistItems.update((list) => list.map((c) => (c.uid === uid ? { ...c, label } : c)));
  }

  protected removeChecklistItem(uid: string): void {
    this.checklistItems.update((list) => list.filter((c) => c.uid !== uid));
  }

  /** Puts the default checklist back (after confirming when the buyer changed it). */
  protected async resetChecklist(): Promise<void> {
    const ok = await this.confirm({
      title: 'Restore the default checklist?',
      message: 'The items you added are removed and the default items come back.',
      confirmText: 'Restore', cancelText: 'Keep my list', icon: 'restart_alt',
    });
    if (ok) this.checklistItems.set(defaultChecklist());
  }

  protected valueOf(event: Event): string { return (event.target as HTMLInputElement).value; }

  // ── Saving ───────────────────────────────────────────────────────

  private buyerRequest(): RfqSaveRequest {
    const h = this.header();
    // Commercial Terms are the vendors' (RFQ-COM-001): the buyer never sends them (the API refuses them).
    const texts = Object.fromEntries(TEXT_KEYS.filter((k) => !COMMERCIAL_KEYS.has(k)).map((k) => [k, h[k]?.trim() ? h[k] : null])) as Partial<RfqTextFields>;
    return {
      ...texts,
      // Unchanged generated number → null: the server hands out the next number (normally the same one).
      ...(this.rfqNumberEditable()
        ? { rfqNumber: h.rfqNumber.trim() && h.rfqNumber.trim() !== this.suggestedRfqNumber() ? h.rfqNumber.trim() : null }
        : {}),
      projectId: h.projectId ?? undefined,
      clientId: h.clientId,
      bidClosingDate: h.bidClosingDate || null,
      sealedBid: h.sealedBid,
      ndaScope: h.ndaScope,
      vendorIds: this.vendorIds(),
      requisitionIds: this.requisitionIds(),
      // Every source together: requisition lines, Material Master and uploaded lines.
      items: this.includedLines().map((r) => (r.source === 'FILE_UPLOAD'
        ? { source: r.source, itemCode: r.itemCode || null, description: r.description, uom: r.uom, rfqQuantity: r.rfqQuantity!, materialListUrl: r.listUrl ?? null }
        : r.source === 'MATERIAL_MASTER'
        ? { source: r.source, materialId: r.materialId, rfqQuantity: r.rfqQuantity! }
        : { source: r.source, requisitionItemId: r.requisitionItemId, rfqQuantity: r.rfqQuantity! })),
      compliances: this.complianceRequest(),
      checklist: [...this.checklistDraftTechnical(), ...this.checklistDraftCommercial()].map((c) => ({
        ...(c.key ? { key: c.key } : {}), section: c.section, label: c.label.trim(),
      })),
      documents: this.documents().filter((d) => BUYER_SECTIONS.includes(d.section)).map((d) => ({
        section: d.section, documentName: d.documentName, documentUrl: d.documentUrl, fileName: d.fileName,
        mimeType: d.mimeType, fileSizeBytes: d.fileSizeBytes, sourceRequisitionId: d.sourceRequisitionId,
        sourceDocumentId: d.sourceDocumentId,
      })),
    };
  }

  private complianceRequest(): RfqSaveRequest['compliances'] {
    return this.compliances().map((c) => ({
      ...(c.id ? { id: c.id } : {}), requirement: c.requirement.trim(), sourceComplianceId: c.sourceComplianceId,
    }));
  }

  /** Issued revision: confirm, then save in place — the vendors are emailed what changed. */
  protected async saveIssued(): Promise<void> {
    const r = this.rfq();
    if (!r) return;
    const sent = this.sentVendorIds().length;
    const added = this.vendorIds().filter((id) => !this.sentVendorIds().includes(id)).length;
    const ok = await this.confirm({
      title: 'Save changes to the issued RFQ?', icon: 'send', color: 'primary', confirmText: 'Save Changes', cancelText: 'Keep editing',
      message: `RFQ ${r.rfqNumber} Rev ${r.revisionNo} is changed in place. The ${sent} vendor${sent === 1 ? '' : 's'} already sent it `
        + 'are emailed what changed; quotations already submitted stay valid and can be updated until the bid closing date.'
        + (added ? ` The ${added} new vendor${added === 1 ? ' receives' : 's receive'} the RFQ.` : ''),
    });
    if (!ok) return;
    if (await this.save(true)) this.toast('RFQ updated — the vendors have been emailed what changed');
  }

  /** Extend Closing Date (BID-001): the dialog saves it; the RFQ shown is refreshed. */
  protected extendClosing(): void {
    const r = this.rfq();
    if (!r) return;
    this.dialog.open<RfqExtendClosingDialogComponent, RfqExtendClosingDialogData, Rfq | undefined>(RfqExtendClosingDialogComponent, {
      width: '520px', maxWidth: '95vw', autoFocus: false,
      data: { rfqId: r.id, rfqNumber: r.rfqNumber, revisionNo: r.revisionNo, bidClosingDate: r.bidClosingDate },
    }).afterClosed().subscribe((updated) => {
      if (!updated) return;
      this.applyRfq(updated);
      this.markClean();
      this.toast(`Bid closing date extended to ${updated.bidClosingDate} — the vendors have been emailed`);
    });
  }

  /** Saves the draft (or the issued revision, until its bid closing date). Returns the saved revision. */
  protected async save(quiet = false): Promise<Rfq | null> {
    this.attempted.set(true);
    if (!this.letterValid()) {
      this.blockOnLetter();
      return null;
    }
    const issues = this.buyerIssues();
    if (issues.length) {
      this.toast(issues[0], true);
      return null;
    }
    this.saving.set(true);
    try {
      const current = this.rfq();
      const request = this.buyerEditable() ? this.buyerRequest() : { compliances: this.complianceRequest() };
      const saved = current
        ? (await lastValueFrom(this.service.update(current.id, request))).data
        : (await lastValueFrom(this.service.create(request))).data;
      this.applyRfq(saved);
      this.attempted.set(false);
      this.markClean();
      if (!current) {
        this.mode.set('edit');
        void this.router.navigate(['/rfqs', saved.id, 'edit'], { replaceUrl: true });
      }
      if (this.buyerEditable()) await this.loadContent(true);
      this.markClean();
      if (!quiet) this.toast(current ? 'RFQ saved' : `RFQ ${saved.rfqNumber} saved as a draft`);
      return saved;
    } catch (err) {
      this.toast(this.messageOf(err, 'Unable to save the RFQ.'), true);
      return null;
    } finally {
      this.saving.set(false);
    }
  }

  protected async issue(): Promise<void> {
    this.attempted.set(true);
    if (!this.letterValid()) {
      this.blockOnLetter();
      return;
    }
    const blockers = this.issueBlockers();
    if (blockers.length) {
      this.tabIndex.set(this.indexOf('review'));
      this.toast(blockers[0], true);
      return;
    }
    const n = this.vendorIds().length;
    const superseding = this.revisionNo() > 0;
    const ok = await this.confirm({
      title: `Issue Rev ${this.revisionNo()} to ${n} vendor${n === 1 ? '' : 's'}?`,
      message: `Each vendor is emailed separately (none sees the others) with links to acknowledge and view the RFQ.`
        + (superseding ? ` Rev ${this.revisionNo() - 1} becomes read-only history, with its quotations.` : '')
        + ' After issuing, only the compliance requirements can still change.',
      confirmText: 'Issue RFQ',
      icon: 'send',
    });
    if (!ok) return;
    const saved = await this.save(true);
    if (!saved) return;
    this.saving.set(true);
    try {
      const issued = (await lastValueFrom(this.service.issue(saved.id))).data;
      this.release();
      this.toast(`RFQ ${issued.rfqNumber} Rev ${issued.revisionNo} issued — emailing ${n} vendor${n === 1 ? '' : 's'}`);
      void this.router.navigate(['/rfqs', issued.id], { queryParams: { tab: 'vendors' } });
    } catch (err) {
      this.toast(this.messageOf(err, 'Unable to issue the RFQ.'), true);
    } finally {
      this.saving.set(false);
    }
  }

  protected async changeStatus(status: RfqStatus): Promise<void> {
    const rfq = this.rfq();
    if (!rfq) return;
    const label = rfqStatusLabel(status);
    const ok = await this.confirm({
      title: `${status === 'CANCELLED' ? 'Cancel' : `Mark as ${label}`} — RFQ ${rfq.rfqNumber} Rev ${rfq.revisionNo}?`,
      message: status === 'CANCELLED'
        ? 'The revision is cancelled and its quantities are open again for another RFQ. This cannot be undone.'
        : `${RFQ_STATUS_HINTS[status]}.`,
      confirmText: status === 'CANCELLED' ? 'Cancel RFQ' : `Mark ${label}`,
      cancelText: 'Keep as is',
      color: status === 'CANCELLED' ? 'warn' : 'primary',
      icon: status === 'CANCELLED' ? 'cancel' : 'task_alt',
    });
    if (!ok) return;
    this.saving.set(true);
    try {
      this.applyRfq((await lastValueFrom(this.service.changeStatus(rfq.id, status))).data);
      this.toast(`RFQ ${rfq.rfqNumber} is now ${label}`);
    } catch (err) {
      this.toast(this.messageOf(err, 'Unable to change the status.'), true);
    } finally {
      this.saving.set(false);
    }
  }

  /** New Version: the next revision (draft) from this issued one. */
  protected async newVersion(): Promise<void> {
    const rfq = this.rfq();
    if (!rfq) return;
    const ok = await this.confirm({
      title: `Create Rev ${rfq.revisionNo + 1} of RFQ ${rfq.rfqNumber}?`,
      message: `A draft copy of Rev ${rfq.revisionNo} is created — package, items, documents and vendors — for you to change and issue. ` +
        `Rev ${rfq.revisionNo} stays as it is (vendors can still answer it) until Rev ${rfq.revisionNo + 1} is issued.`,
      confirmText: 'Create New Version',
      icon: 'library_add',
    });
    if (!ok) return;
    this.saving.set(true);
    try {
      const created = (await lastValueFrom(this.service.createRevision(rfq.id))).data;
      this.release();
      this.toast(`Rev ${created.revisionNo} created as a draft`);
      await this.router.navigate(['/rfqs', created.id, 'edit']);
      this.mode.set('edit');
      this.tabIndex.set(this.indexOf('letter'));
      await this.load(created.id);
    } catch (err) {
      this.toast(this.messageOf(err, 'Unable to create the new version.'), true);
    } finally {
      this.saving.set(false);
    }
  }

  protected async resend(vendorRowId: string): Promise<void> {
    const rfq = this.rfq();
    if (!rfq) return;
    this.resending.set(vendorRowId);
    try {
      const res = await lastValueFrom(this.service.resendVendorEmail(rfq.id, vendorRowId));
      this.toast(res.message, res.data.emailStatus !== 'SENT');
      await this.refresh();
    } catch (err) {
      this.toast(this.messageOf(err, 'Unable to send the email again.'), true);
    } finally {
      this.resending.set(null);
    }
  }

  /** Reloads the revision (e.g. to see email delivery and vendor progress). */
  protected async refresh(): Promise<void> {
    const rfq = this.rfq();
    if (!rfq) return;
    try {
      const fresh = (await lastValueFrom(this.service.getRfq(rfq.id))).data;
      this.applyRfq(fresh);
    } catch (err) {
      this.toast(this.messageOf(err, 'Unable to refresh the RFQ.'), true);
    }
  }

  protected openShare(response: RfqVendorResponse): void {
    const rfq = this.rfq();
    if (!rfq) return;
    const phone = window.matchMedia?.('(max-width: 600px)').matches ?? false;
    this.dialog.open<RfqShareDrawerComponent, RfqShareDrawerData, RfqShareResult | null>(RfqShareDrawerComponent, {
      data: { rfq, response },
      viewContainerRef: this.viewContainerRef,
      panelClass: ['upm-drawer-panel'],
      position: { right: '0', top: '0' },
      width: phone ? '100vw' : '620px',
      maxWidth: '100vw',
      height: '100%',
      maxHeight: '100vh',
      autoFocus: false,
    });
  }

  /** Shows one vendor's response on a response tab. */
  protected viewResponse(response: RfqVendorResponse, tab: RfqTabKey = 'schedule'): void {
    this.selectedResponseId.set(response.id);
    if (tab === 'schedule') this.showVendorColumns.set(true);
    this.tabIndex.set(this.indexOf(this.tabShown(tab) ? tab : 'schedule'));
  }

  /**
   * The RFQ as a PDF. The company downloads one vendor's copy — the vendor
   * picked on the Price Schedule (or in the menu) — with its response or the
   * RFQ alone; "all vendors" stays available as the complete package.
   */
  protected async downloadPdf(target: { rfqVendorId: string; withResponse: boolean } | null = null): Promise<void> {
    const rfq = this.rfq();
    if (!rfq || this.downloading()) return;
    const vendor = target ? rfq.vendors.find((v) => v.id === target.rfqVendorId) : null;
    // The RFQ alone for a vendor has no quotation to choose; otherwise Full RFQ or Vendor Quotation Only.
    const content = target && !target.withResponse ? 'full'
      : await RfqPdfDialogComponent.choose(this.dialog, { rfqNumber: rfq.rfqNumber, revisionNo: rfq.revisionNo, vendorName: vendor?.vendorName ?? null });
    if (!content) return;
    this.downloading.set(true);
    try {
      await this.service.downloadPdf(rfq, target && vendor ? { ...target, vendorName: vendor.vendorName } : null, content);
    } catch (err) {
      this.snack.open(await pdfErrorMessage(err), 'Close', { duration: 5000, panelClass: ['error-snackbar'] });
    } finally {
      this.downloading.set(false);
    }
  }

  // ── Navigation ───────────────────────────────────────────────────

  protected next(): void {
    if (this.tabIndex() === this.indexOf('letter') && !this.letterValid()) {
      this.blockOnLetter();
      return;
    }
    this.tabIndex.update((i) => Math.min(i + 1, this.tabCount - 1));
  }

  /**
   * Tab headers: while the RFQ Letter's mandatory fields are missing, the
   * other tabs cannot be reached (the group is sent back to the Letter).
   */
  protected onTabChange(index: number): void {
    this.tabIndex.set(index);
    if (index !== this.indexOf('letter') && !this.letterValid()) {
      // The tab group already moved: move it back once this change has rendered.
      setTimeout(() => this.blockOnLetter());
    }
  }

  private blockOnLetter(): void {
    this.letterAttempted.set(true);
    this.tabIndex.set(this.indexOf('letter'));
    const labels: Record<string, string> = { rfqNumber: 'RFQ Number', project: 'Project', bidClosingDate: 'Bid Closing Date', vendors: 'To — Vendors' };
    const missing = Object.keys(this.letterErrors()).map((k) => labels[k]);
    this.toast(`Complete the mandatory RFQ Letter fields: ${missing.join(', ')}.`, true);
  }

  // ── Uploaded material lists ──────────────────────────────────────

  /**
   * Attaches an uploaded material list and adds its lines: the rows picked in
   * Select Materials (Excel / CSV, read there), or one lump-sum line for a PDF.
   * The same file again replaces the attached one and its lines.
   */
  private async attachMaterialList(file: File, rows: RfqMaterialListRow[] | null): Promise<void> {
    const pdf = rows === null;
    const same = this.documents().find((d) => d.section === 'MATERIAL_LIST' && d.fileName?.toLowerCase() === file.name.toLowerCase());
    if (same) {
      const ok = await this.confirm({
        title: `Replace ${file.name}?`,
        message: `${file.name} is already attached. Replace it — its lines on the Price Schedule are replaced by the ones selected now?`,
        confirmText: 'Replace', cancelText: 'Keep the attached one', icon: 'find_replace',
      });
      if (!ok) return;
      this.dropMaterialLists([same.documentUrl]);
    }
    try {
      const url = (await lastValueFrom(this.service.uploadDocument(file))).url;
      this.documents.update((docs) => [...docs, {
        section: 'MATERIAL_LIST' as RfqDocumentSection, documentName: file.name.replace(/\.[^.]+$/, ''), documentUrl: url, fileName: file.name,
        mimeType: file.type || null, fileSizeBytes: file.size, sourceRequisitionId: null, sourceDocumentId: null,
        sourceMrNumber: null, vendorDocumentId: null,
      }]);
      const candidates = pdf
        ? [{ itemCode: null, description: `Quotation as per the attached material list (${file.name})`, uom: PDF_LUMP_SUM_UOM, quantity: 1 }]
        : rows;
      // A material already on the Price Schedule (from another list, or twice in this one) is not added again.
      const have = new Set(this.schedule().filter((r) => r.source === 'FILE_UPLOAD').flatMap((r) => uploadedLineKeys(r.itemCode, r.description)));
      const lines = candidates.filter((r) => {
        const keys = uploadedLineKeys(r.itemCode, r.description);
        if (keys.some((k) => have.has(k))) return false;
        keys.forEach((k) => have.add(k));
        return true;
      });
      const duplicates = candidates.length - lines.length;
      this.schedule.update((list) => [...list, ...lines.map((r): ScheduleRow => ({
        key: uploadKey(), id: null, source: 'FILE_UPLOAD', requisitionItemId: null, materialId: null, requisitionId: null,
        mrNumber: null, lineNumber: null, itemCode: r.itemCode ?? '', description: r.description, uom: r.uom, mrQuantity: null,
        stockOnHand: null, quotedElsewhere: null, ordered: null, draftQty: null, balance: null, rfqQuantity: r.quantity,
        listUrl: url,
      }))]);
      this.toast(`${file.name} attached${lines.length ? ` — ${lines.length} line${lines.length === 1 ? '' : 's'} added to the Price Schedule` : ''}${duplicates ? ` (${duplicates} already listed, not added again)` : ''}.`);
    } catch (err) {
      this.toast(this.messageOf(err, `Unable to attach ${file.name}.`), true);
    }
  }

  /** The Material List documents changed (one removed): its lines leave the Price Schedule with it. */
  protected onListDocumentsChange(next: RfqDocument[]): void {
    const keep = new Set(next.filter((d) => d.section === 'MATERIAL_LIST').map((d) => d.documentUrl));
    const removed = this.documents().filter((d) => d.section === 'MATERIAL_LIST' && !keep.has(d.documentUrl));
    this.documents.set(next);
    if (removed.length) {
      const count = this.dropMaterialLists(removed.map((d) => d.documentUrl), false);
      if (count) this.toast(`${removed.map((d) => d.fileName || d.documentName).join(', ')} removed — ${count} line${count === 1 ? '' : 's'} removed from the Price Schedule.`);
    }
  }

  /**
   * Removes material list files and the Price Schedule lines read from them.
   * With no list left, every uploaded line goes (lines saved before they
   * remembered their file included). Returns the number of lines removed.
   */
  private dropMaterialLists(urls: string[], removeDocuments = true): number {
    const gone = new Set(urls);
    if (removeDocuments) this.documents.update((docs) => docs.filter((d) => !(d.section === 'MATERIAL_LIST' && gone.has(d.documentUrl))));
    const listsLeft = this.documents().some((d) => d.section === 'MATERIAL_LIST');
    const before = this.schedule().length;
    this.schedule.update((rows) => rows.filter((r) => r.source !== 'FILE_UPLOAD'
      || (r.listUrl ? !gone.has(r.listUrl) : listsLeft)));
    return before - this.schedule().length;
  }

  protected setUploadText(key: string, field: 'itemCode' | 'description' | 'uom', value: string): void {
    this.schedule.update((rows) => rows.map((r) => (r.key === key ? { ...r, [field]: value } : r)));
  }

  // ── Access history (administrators) ──────────────────────────────

  protected openAccessHistory(): void {
    const rfq = this.rfq();
    if (!rfq) return;
    this.dialog.open<RfqAccessHistoryDialogComponent, RfqAccessHistoryDialogData>(RfqAccessHistoryDialogComponent, {
      data: { rfqId: rfq.id, rfqNumber: rfq.rfqNumber, sealedBid: !!rfq.sealedBid },
      width: '1100px', maxWidth: '96vw', autoFocus: false,
    });
  }

  // ── Price schedule: requisition line selection ───────────────────

  /** A requisition line is on the RFQ when it has an RFQ quantity. */
  protected isLineIncluded(row: ScheduleRow): boolean { return (row.rfqQuantity ?? 0) > 0; }

  protected toggleLine(key: string, on: boolean): void {
    this.schedule.update((rows) => rows.map((r) => (r.key !== key ? r : {
      ...r, rfqQuantity: on ? (r.rfqQuantity && r.rfqQuantity > 0 ? r.rfqQuantity : (r.balance && r.balance > 0 ? r.balance : null)) : null,
    })));
  }

  protected readonly mrLines = computed(() => this.scheduleRows().filter((r) => r.source === 'MATERIAL_REQUISITION'));
  protected readonly allMrLinesIncluded = computed(() => {
    const lines = this.mrLines().filter((r) => (r.balance ?? 0) > 0 || this.isLineIncluded(r));
    return lines.length > 0 && lines.every((r) => this.isLineIncluded(r));
  });
  protected readonly someMrLinesIncluded = computed(() => !this.allMrLinesIncluded() && this.mrLines().some((r) => this.isLineIncluded(r)));

  /** Includes every requisition line with a balance (a typed quantity is kept), or none. */
  protected toggleAllLines(on: boolean): void {
    this.schedule.update((rows) => rows.map((r) => (r.source !== 'MATERIAL_REQUISITION' ? r : {
      ...r, rfqQuantity: on ? (r.rfqQuantity && r.rfqQuantity > 0 ? r.rfqQuantity : (r.balance && r.balance > 0 ? r.balance : null)) : null,
    })));
  }
  protected previous(): void { this.tabIndex.update((i) => Math.max(i - 1, 0)); }
  protected backToList(): void { void this.router.navigate(['/rfqs']); }
  protected history(): void {
    const rfq = this.rfq();
    if (rfq) void this.router.navigate(['/rfqs', rfq.id, 'history']);
  }
  protected openLatest(): void {
    const id = this.rfq()?.latestRevisionId;
    if (id) void this.router.navigate(['/rfqs', id]).then(() => this.load(id));
  }
  protected edit(): void {
    const rfq = this.rfq();
    if (rfq) void this.router.navigate(['/rfqs', rfq.id, 'edit']).then(() => { this.mode.set('edit'); void this.load(rfq.id); });
  }

  // ── Unsaved changes ──────────────────────────────────────────────

  /** What a save would send, as text; null when nothing here can be edited. */
  private snapshot(): string | null {
    if (this.buyerEditable()) return JSON.stringify(this.buyerRequest());
    if (this.complianceEditable()) return JSON.stringify(this.complianceRequest());
    return null;
  }

  /** The editor now matches what is saved (or what was loaded). */
  private markClean(): void { this.baseline = this.snapshot(); }

  /** Stops protecting the editor (the work was handed to the server, e.g. issued). */
  private release(): void { this.baseline = null; }

  private baseline: string | null = null;

  hasUnsavedChanges(): boolean {
    if (this.baseline === null || this.saving()) return false;
    const now = this.snapshot();
    return now !== null && now !== this.baseline;
  }

  /** Leaving the editor (another page, or switching project in the header) with unsaved work asks first. */
  async canDeactivate(): Promise<boolean> {
    if (!this.hasUnsavedChanges()) return true;
    const leave = await this.confirm({
      title: 'Discard unsaved changes?',
      message: 'This RFQ has changes that are not saved. If you leave now they are lost.',
      confirmText: 'Discard changes', cancelText: 'Stay on this RFQ', color: 'warn', icon: 'warning',
    });
    if (leave) this.release();
    return leave;
  }

  @HostListener('window:beforeunload', ['$event'])
  protected onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) event.preventDefault();
  }

  // ── Helpers ──────────────────────────────────────────────────────

  protected statusText(s: RfqStatus): string { return rfqStatusLabel(s); }
  protected statusHint(s: RfqStatus): string { return RFQ_STATUS_HINTS[s]; }
  protected statusClass(s: RfqStatus): string { return `status-chip rfq-status rfq-status--${s.toLowerCase()}`; }
  protected vendorStatusText(s: RfqVendorStatus): string { return RFQ_VENDOR_STATUS_LABELS[s] ?? s; }
  protected vendorStatusClass(s: RfqVendorStatus): string { return `rw-vs rw-vs--${s.toLowerCase()}`; }
  protected emailText(s: RfqEmailStatus): string { return RFQ_EMAIL_STATUS_LABELS[s] ?? s; }
  protected ndaLabel(v: RfqNdaScope | null): string { return v ? RFQ_NDA_LABELS[v] : '—'; }
  protected canDownload(): boolean { return canDownloadRfqPdf(this.rfq()?.status); }
  protected stop(event: Event): void { event.stopPropagation(); }

  /** '0002 - Short description - 3 items' */
  protected requisitionLabel(mrNumber: string, shortDescription: string | null, itemCount: number | null): string {
    const items = itemCount == null ? '' : ` - ${itemCount} item${itemCount === 1 ? '' : 's'}`;
    return `${mrNumber} - ${shortDescription?.trim() || 'No short description'}${items}`;
  }

  private async confirm(data: ConfirmDialogData): Promise<boolean> {
    const ref = this.dialog.open(ConfirmDialogComponent, { data, width: '480px' });
    return !!(await lastValueFrom(ref.afterClosed()));
  }

  private toast(message: string, error = false): void {
    this.snack.open(message, error ? 'Close' : 'OK', { duration: error ? 6000 : 3500, ...(error ? { panelClass: ['error-snackbar'] } : {}) });
  }

  private messageOf(err: unknown, fallback: string): string {
    const e = err as HttpErrorResponse;
    const m = e?.error?.message;
    if (Array.isArray(m)) return m.join(' ');
    if (typeof m === 'string' && m) return m;
    if (e?.status === 403) return 'You do not have access to this RFQ.';
    if (e?.status === 404) return 'The RFQ could not be found.';
    if (e?.status === 0) return 'Cannot reach the server. Check your connection and try again.';
    return fallback;
  }
}

/** A checklist item while the buyer edits it (uid: the row's identity in the editor). */
interface ChecklistDraft {
  uid: string;
  key: string | null;
  section: 'TECHNICAL' | 'COMMERCIAL';
  label: string;
}

let uidSeq = 0;
const newUid = (): string => `c${++uidSeq}`;

function defaultChecklist(): ChecklistDraft[] {
  return RFQ_DEFAULT_CHECKLIST.map((c) => ({ uid: newUid(), key: c.key, section: c.section, label: c.label }));
}

/** What keeps the checklist from being saved (mirrors the server's checks). */
export function checklistIssues(items: ReadonlyArray<Pick<ChecklistDraft, 'section' | 'label'>>): string[] {
  const out: string[] = [];
  if (!items.length) out.push('Checklist: keep at least one item.');
  const seen = new Set<string>();
  for (const section of ['TECHNICAL', 'COMMERCIAL'] as const) {
    const title = section === 'TECHNICAL' ? 'Technical' : 'Commercial';
    items.filter((c) => c.section === section).forEach((c, i) => {
      const label = c.label.trim();
      if (!label) { out.push(`Checklist (${title}) item ${i + 1}: enter the item, or delete it.`); return; }
      const id = `${section}|${label.toLowerCase()}`;
      if (seen.has(id)) out.push(`Checklist (${title}): "${label}" is listed twice.`);
      seen.add(id);
    });
  }
  return out;
}

/**
 * What identifies an uploaded material: its name, and its code when there is one
 * (case and spacing ignored). Two lines are the same material when any key matches —
 * a saved line carries its Material Master code, a re-uploaded sheet maybe none.
 */
export function uploadedLineKeys(itemCode: string | null | undefined, description: string): string[] {
  const code = (itemCode ?? '').trim().toLowerCase();
  const name = description.trim().replace(/\s+/g, ' ').toLowerCase();
  return [...(code ? [`code:${code}`] : []), `name:${name}`];
}
