/**
 * Request for Quotation — mirrors pm-api/src/modules/request-for-quotation
 * (dto/rfq-request.dto.ts, dto/rfq-response.dto.ts, enums/rfq.enums.ts).
 *
 * An RFQ (master) has revisions (Rev 0, 1, 2, …); each revision is sent to one
 * or more vendors, and each vendor answers with its own response.
 */

import { WorkflowEvent } from '../../material-requisition/models/material-requisition.model';

export interface ApiEnvelope<T> {
  status: boolean;
  message: string;
  data: T;
}

/** A revision's status. ACKNOWLEDGED / DECLINED / QUOTED belong to older single-vendor RFQs only. */
export type RfqStatus =
  | 'DRAFT' | 'ISSUED' | 'ACKNOWLEDGED' | 'DECLINED' | 'QUOTED' | 'COMPLETED' | 'APPROVED' | 'CANCELLED' | 'SUPERSEDED';
/** One vendor's progress on a revision. */
export type RfqVendorStatus = 'INVITED' | 'ISSUED' | 'ACKNOWLEDGED' | 'DECLINED' | 'RESPONDED';
export type RfqEmailStatus = 'NOT_SENT' | 'PENDING' | 'SENT' | 'FAILED';
export type RfqBidStatus = 'BID' | 'NOT_TO_BID';
export type RfqDeviationCategory = 'TECHNICAL' | 'COMMERCIAL';
/** RFQ Type (stored as ndaScope). */
export type RfqNdaScope = 'TECHNICAL' | 'COMMERCIAL' | 'TECHNICAL_AND_COMMERCIAL' | 'BUDGETARY';
export type RfqDocumentSection =
  | 'TERMS_AND_CONDITIONS' | 'NON_DISCLOSURE_AGREEMENT' | 'INSTRUCTIONS_TO_BIDDERS' | 'SCOPE_ASSOCIATED'
  | 'TECHNICAL_SPECIFICATION' | 'DRAWING_DATASHEET' | 'MATERIAL_LIST' | 'VENDOR_QUALIFICATION' | 'ACKNOWLEDGEMENT' | 'VENDOR_TECHNICAL';
export type RfqViewer = 'BUYER' | 'VENDOR' | 'READER';
export type RfqSortField = 'rfqNumber' | 'issueDate' | 'bidClosingDate' | 'status' | 'createdAt' | 'updatedAt';

export const RFQ_STATUS_LABELS: Record<RfqStatus, string> = {
  DRAFT: 'Draft',
  ISSUED: 'Issued',
  ACKNOWLEDGED: 'Acknowledged',
  DECLINED: 'Declined',
  QUOTED: 'Quotation Submitted',
  COMPLETED: 'Completed',
  APPROVED: 'Approved',
  CANCELLED: 'Cancelled',
  SUPERSEDED: 'Superseded',
};

export const RFQ_STATUS_HINTS: Record<RfqStatus, string> = {
  DRAFT: 'Being prepared by the buyer — not yet sent to the vendors',
  ISSUED: 'Sent to the vendors — they acknowledge and submit their quotations',
  ACKNOWLEDGED: 'The vendor will participate and quote — its quotation is in progress',
  DECLINED: 'The vendor will not participate or quote',
  QUOTED: 'The vendor has submitted its quotation',
  COMPLETED: 'Evaluation completed',
  APPROVED: 'Approved — no further changes',
  CANCELLED: 'Cancelled — its quantities are open again for another RFQ',
  SUPERSEDED: 'A newer revision has been issued — this one is read-only history',
};

export const RFQ_VENDOR_STATUS_LABELS: Record<RfqVendorStatus, string> = {
  INVITED: 'Not sent yet',
  ISSUED: 'Awaiting acknowledgement',
  ACKNOWLEDGED: 'Acknowledged',
  DECLINED: 'Declined',
  RESPONDED: 'Quotation submitted',
};

export const RFQ_EMAIL_STATUS_LABELS: Record<RfqEmailStatus, string> = {
  NOT_SENT: 'Not sent',
  PENDING: 'Sending…',
  SENT: 'Sent',
  FAILED: 'Failed',
};

/** RFQ Type options (shown as "RFQ Type"). */
export const RFQ_NDA_LABELS: Record<RfqNdaScope, string> = {
  TECHNICAL: 'Technical',
  COMMERCIAL: 'Commercial',
  TECHNICAL_AND_COMMERCIAL: 'Technical and Commercial',
  BUDGETARY: 'Budgetary',
};

export const rfqStatusLabel = (s: RfqStatus): string => RFQ_STATUS_LABELS[s] ?? s;

export interface RfqRequisitionRef {
  requisitionId: string;
  mrNumber: string;
  shortDescription: string | null;
}

/** RFQ numbers: letters / digits first, then letters, digits, spaces, - _ / . (max 50) — as the API checks. */
export const RFQ_NUMBER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 \-_/.]{0,49}$/;

/** Tooltip of the buyer's "Additional Qualification Documents" field. */
export const RFQ_ADDITIONAL_QUALIFICATION_HINT = 'Specify any additional qualification documents that vendors must submit along with their quotation. '
  + 'These requirements will be communicated to all selected vendors. Vendors should upload the requested documents as part of their quotation.';

/** Where a price-schedule line came from. */
export type RfqItemSource = 'MATERIAL_REQUISITION' | 'MATERIAL_MASTER' | 'PURCHASE_ORDER' | 'FILE_UPLOAD';

export const RFQ_ITEM_SOURCE_LABELS: Record<RfqItemSource, string> = {
  MATERIAL_REQUISITION: 'Material Requisition',
  MATERIAL_MASTER: 'Material Master',
  PURCHASE_ORDER: 'Purchase Order',
  FILE_UPLOAD: 'Upload File',
};

/** Shown on the disabled Purchase Order source (there is no Purchase Order module yet). */
export const PURCHASE_ORDER_SOURCE_HINT = 'Available once Purchase Orders are live — materials of earlier Purchase Orders will be listed here.';

/** A material source card ("Select Material Source", as on the Material Requisition). */
export interface RfqSourceOption {
  value: RfqItemSource;
  label: string;
  icon: string;
  description: string;
  available: boolean;
  unavailableReason?: string;
}

export const RFQ_SOURCE_OPTIONS: readonly RfqSourceOption[] = [
  { value: 'MATERIAL_REQUISITION', label: 'Material Requisition', icon: 'assignment', description: 'Approved requisitions of the project, within their balance', available: true },
  { value: 'MATERIAL_MASTER', label: 'Material Master', icon: 'inventory_2', description: 'Pick from every active material', available: true },
  { value: 'FILE_UPLOAD', label: 'Upload File', icon: 'upload_file', description: 'A material list in Excel (.xlsx / .csv) or PDF', available: true },
  { value: 'PURCHASE_ORDER', label: 'Purchase Order', icon: 'receipt_long', description: 'Materials of earlier Purchase Orders', available: false, unavailableReason: PURCHASE_ORDER_SOURCE_HINT },
];
/** Mirrors pm-api FILE_UPLOAD_TYPE_MESSAGE. */

/** One line read from an uploaded material list (POST /rfqs/material-list/parse). */
export interface RfqMaterialListRow {
  row: number;
  itemCode: string | null;
  description: string;
  uom: string;
  quantity: number;
}
export interface RfqMaterialListResult { items: RfqMaterialListRow[]; errors: string[] }

/** Shown when a material is picked from the Material Master that a requisition line already brings. */
export const RFQ_DUPLICATE_MATERIAL_MESSAGE = 'This material is already selected in the RFQ through a Material Requisition.';
/** Shown when a requisition with no balance left is picked for a new RFQ. */
export const RFQ_NO_BALANCE_MESSAGE = 'This Material Requisition is already In Progress / Closed. No balance quantity is available for a new RFQ.';

/** A price-schedule line as the buyer wrote it (each vendor's prices are in its response). */
export interface RfqItem {
  id: string;
  lineNumber: number;
  /** Absent on RFQs saved before Material Master lines existed (= MATERIAL_REQUISITION). */
  source?: RfqItemSource;
  /** Null for a Material Master line. */
  requisitionId: string | null;
  mrNumber: string | null;
  requisitionItemId: string | null;
  /** The Material Master material (uploaded lines are linked — or added — when the RFQ is saved). */
  materialId: string | null;
  itemCode: string;
  description: string;
  uom: string | null;
  mrQuantity: number | null;
  rfqQuantity: number;
  /** Uploaded line: the material list file (document URL) it was read from. */
  materialListUrl?: string | null;
}

export interface RfqDocument {
  id?: string;
  section: RfqDocumentSection;
  documentName: string;
  documentUrl: string;
  fileName: string | null;
  mimeType: string | null;
  fileSizeBytes: number | null;
  sourceRequisitionId: string | null;
  sourceDocumentId: string | null;
  sourceMrNumber: string | null;
  vendorDocumentId: string | null;
  rfqVendorId?: string | null;
  uploadedBy?: string | null;
  uploadedAt?: string | null;
  /** Optional short description (the vendor's technical documents). */
  shortDescription?: string | null;
}

export interface RfqOtherCharge {
  id?: string;
  sequence?: number;
  title: string;
  /** Optional — what the charge covers. */
  description?: string | null;
  amount: number | null;
}

/** An item of the RFQ's bid checklist (the buyer edits it until the revision is issued). */
export interface RfqChecklistTemplateItem {
  id: string;
  section: 'TECHNICAL' | 'COMMERCIAL';
  key: string;
  label: string;
  sequence: number;
}

/** Most checklist items one RFQ may carry (mirrors pm-api RFQ_CHECKLIST_MAX_ITEMS). */
export const RFQ_CHECKLIST_MAX_ITEMS = 100;

export interface RfqChecklistItem {
  id: string;
  section: 'TECHNICAL' | 'COMMERCIAL';
  key: string;
  label: string;
  sequence: number;
  provided: boolean | null;
  reason: string | null;
}

/** A compliance requirement of the revision (each vendor's answer is in its response). */
export interface RfqCompliance {
  id: string | null;
  sequence: number;
  sourceComplianceId: string | null;
  sourceRequisitionId: string | null;
  sourceMrNumber: string | null;
  requirement: string;
}

export interface RfqDeviation {
  id?: string;
  category?: RfqDeviationCategory;
  sequence?: number;
  sourceDeviationId?: string | null;
  clauseNo: string;
  rfqRequirement: string;
  vendorDeviation: boolean;
  justification: string | null;
}

export interface RfqItemQuote {
  rfqItemId: string;
  bidStatus: RfqBidStatus | null;
  unitPrice: number | null;
  totalPrice: number | null;
  exchangeRate: number | null;
  totalPriceUsd: number | null;
  deliveryDuration: string | null;
  remarks: string | null;
}

export interface RfqComplianceAnswer {
  rfqComplianceId: string;
  vendorResponse: string | null;
  compliant: boolean | null;
  remarks: string | null;
}

/** The vendor's RFQ Acknowledgement Form, as submitted. */
export interface RfqAcknowledgement {
  participate: boolean;
  willSubmitQuotation: boolean;
  vendorName: string;
  contactPerson: string;
  email: string;
  phone: string | null;
  acknowledgedBy: string;
  acknowledgedAt: string;
  documents: RfqDocument[];
}

/** One vendor on a revision: its status, email delivery and totals. */
export interface RfqVendorEntry {
  id: string;
  vendorId: string;
  vendorCode: string | null;
  vendorName: string;
  vendorEmail: string | null;
  vendorAddress: string | null;
  sequence: number;
  status: RfqVendorStatus;
  emailStatus: RfqEmailStatus;
  emailTo: string | null;
  emailAttempts: number;
  emailSentAt: string | null;
  emailError: string | null;
  acknowledgedAt: string | null;
  respondedAt: string | null;
  /** The vendor's own reference number for its quotation. */
  quotationReference?: string | null;
  quotedCurrency: string | null;
  quotedTotal: number | null;
  quotedTotalUsd: number | null;
  bidCount: number;
  notToBidCount: number;
}

/** One vendor's full response. */
export interface RfqVendorResponse extends RfqVendorEntry {
  acknowledgement: RfqAcknowledgement | null;
  quotes: RfqItemQuote[];
  otherCharges: RfqOtherCharge[];
  /** Optional charges — quoted on their own, never part of the quotation total. */
  optionalCharges?: RfqOtherCharge[];
  optionalChargesTotal?: number | null;
  checklist: RfqChecklistItem[];
  complianceAnswers: RfqComplianceAnswer[];
  deviations: RfqDeviation[];
  /** Vendor Documents (section VENDOR_QUALIFICATION), each with its own title. */
  qualificationDocuments: RfqDocument[];
  /** Commercial Terms the vendor entered; null while a sealed bid is unopened. */
  commercialTerms?: RfqVendorCommercialTerms | null;
  /** Additional Terms the vendor added, in order (empty while a sealed bid is unopened). */
  additionalTerms?: RfqAdditionalTerm[];
  /** Vendor Technical Documents (section VENDOR_TECHNICAL). */
  technicalDocuments?: RfqDocument[];
}

export interface RfqAdditionalTerm { label: string; terms: string }
export const RFQ_MAX_ADDITIONAL_TERMS = 100;

export interface RfqPermissions {
  viewer: RfqViewer;
  canEditBuyer: boolean;
  canEditCompliance: boolean;
  /** Extend the bid closing date (issued, latest revision, bids not opened). */
  canExtendClosing?: boolean;
  canEditVendor: boolean;
  /** Why the vendor can no longer submit or change its quotation (bid closing / bid opening). */
  quotationLock?: string | null;
  canAcknowledge: boolean;
  canIssue: boolean;
  canCreateRevision: boolean;
  canShare: boolean;
  canResendEmail: boolean;
  allowedStatuses: RfqStatus[];
  canDelete: boolean;
  /** The signed-in user: documents they uploaded are theirs to change. */
  viewerEmail?: string;
  /** The vendor's own rfq_vendors row (vendor viewer). */
  rfqVendorId: string | null;
}

/** A workflow step (same shape as the requisition timeline). */
export type RfqHistoryEntry = WorkflowEvent;

export interface RfqListItem {
  id: string;
  masterId: string | null;
  code: string;
  rfqNumber: string;
  revisionNo: number;
  isLatestRevision: boolean;
  revisionCount: number;
  issueDate: string | null;
  issuedAt: string | null;
  status: RfqStatus;
  projectId: string;
  projectCode: string | null;
  projectName: string | null;
  clientId: string | null;
  clientName: string | null;
  subject: string | null;
  bidClosingDate: string | null;
  /** Company users only — null for a vendor account. */
  sealedBid: boolean | null;
  /** RFQ Type — company users only, null for a vendor account. */
  ndaScope: RfqNdaScope | null;
  /** Whether the vendor quotes prices (false for a Technical RFQ): what a vendor gets instead of the RFQ Type. */
  pricesRequested: boolean;
  /** The bids the vendor submits: Technical and Commercial for a two-part RFQ, otherwise one. */
  bidParts?: RfqBidPart[];
  requisitions: RfqRequisitionRef[];
  itemCount: number;
  vendorCount: number;
  /** Names of the invited vendors (buyer list only). */
  vendorNames?: string[];
  respondedCount: number;
  /** Vendor list: the signed-in vendor's own status and row. */
  myStatus: RfqVendorStatus | null;
  myRfqVendorId: string | null;
  trackingId: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string | null;
}

/** The buyer's free-text fields, in the order the tabs show them. */
export interface RfqTextFields {
  subject: string | null;
  content: string | null;
  instructionsToBidders: string | null;
  scopeDescription: string | null;
  scopeQuantityNotes: string | null;
  deliveryLocation: string | null;
  deliverySchedule: string | null;
  materialGradeStandards: string | null;
  designConditions: string | null;
  dimensionalRequirements: string | null;
  applicableCodes: string | null;
  qualityRequirements: string | null;
  regulatoryCompliance: string | null;
  inspectionTesting: string | null;
  documentationRequirements: string | null;
  pricingFormat: string | null;
  incoterms: string | null;
  paymentTerms: string | null;
  taxesDuties: string | null;
  warranty: string | null;
  liquidatedDamages: string | null;
  performanceGuarantee: string | null;
  insuranceRequirements: string | null;
  packingMarking: string | null;
  commercialDocumentation: string | null;
  /** Vendor Qualification: additional documents the buyer asks every vendor for. */
  additionalQualificationRequirements: string | null;
}

export type RfqTextField = keyof RfqTextFields;

export interface RfqRevisionRef {
  id: string;
  revisionNo: number;
  status: RfqStatus;
  issuedAt: string | null;
}

export interface Rfq extends RfqListItem, RfqTextFields {
  /** Where the price-schedule materials come from (RFQ Letter). Absent on older API responses. */
  materialSource?: RfqItemSource;
  /** Sealed bid whose prices stay hidden until a bid opening session is completed (internal readers only). */
  bidsSealed?: boolean;
  /** Vendors (rfq_vendors ids) whose prices are withheld: all while sealed; after the opening, the ones it left out. */
  sealedVendorIds?: string[];
  latestRevisionId: string | null;
  latestRevisionNo: number;
  previousRevisionId: string | null;
  supersededAt: string | null;
  /** Every revision of this RFQ, newest first (buyer and readers). */
  revisions: RfqRevisionRef[];
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  issuedBy: string | null;
  items: RfqItem[];
  /** The buyer's package documents. */
  documents: RfqDocument[];
  compliances: RfqCompliance[];
  /** The bid checklist (items only — each vendor's answers are in its response). */
  checklistItems?: RfqChecklistTemplateItem[];
  /** The vendors (a vendor sees only itself). */
  vendors: RfqVendorEntry[];
  /** The responses (a vendor sees only its own). */
  responses: RfqVendorResponse[];
  history: RfqHistoryEntry[];
  permissions: RfqPermissions | null;
  updatedBy: string | null;
}

export interface RfqListPage {
  items: RfqListItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  /** With groupBy: each group's totals across every page. */
  groups?: RfqGroupSummary[];
}

export type RfqGroupBy = 'project';

export interface RfqGroupSummary {
  key: string | null;
  total: number;
  open: number;
}

/** An RFQ and all its revisions (Revision History). */
export interface RfqRevisionHistory {
  masterId: string;
  rfqNumber: string;
  code: string;
  latestRevisionId: string;
  latestRevisionNo: number;
  revisions: RfqListItem[];
  canCreateRevision: boolean;
}

// ── Share Response ─────────────────────────────────────────────────

export interface RfqShareRecipient {
  userId: string;
  name: string;
  email: string;
  roles: string[];
}

export interface RfqShareRequest {
  userIds: string[];
  includePrices: boolean;
  message: string | null;
}

export interface RfqShareResult {
  shareId: string;
  includePrices: boolean;
  sent: string[];
  failed: string[];
}

// ── RFQ Acknowledgement Form ─────────────────────────────────────

export interface RfqAcknowledgementForm {
  rfqId: string;
  rfqVendorId: string | null;
  vendorStatus: RfqVendorStatus | null;
  /** Always null for vendors (the RFQ Type is internal). */
  ndaScope: RfqNdaScope | null;
  /** Whether prices are requested (false for a Technical RFQ). */
  pricesRequested: boolean;
  rfqNumber: string;
  revisionNo: number;
  subject: string | null;
  status: RfqStatus;
  issueDate: string | null;
  issuedAt: string | null;
  bidClosingDate: string | null;
  /** Always null for vendors. */
  sealedBid: boolean | null;
  projectCode: string | null;
  projectName: string | null;
  clientName: string | null;
  buyerName: string | null;
  buyerEmail: string | null;
  buyerPhone: string | null;
  vendorName: string | null;
  canAcknowledge: boolean;
  defaults: { vendorName: string; contactPerson: string; email: string; phone: string | null };
  acknowledgement: RfqAcknowledgement | null;
}

export interface RfqAcknowledgementRequest {
  participate: boolean;
  willSubmitQuotation: boolean | null;
  vendorName: string;
  contactPerson: string;
  email: string;
  phone: string | null;
  documents: RfqDocumentRequest[];
}

// ── Editor sources ─────────────────────────────────────────────────

export interface RfqRequisitionOption {
  id: string;
  mrNumber: string;
  shortDescription: string | null;
  projectId: string;
  projectCode: string | null;
  projectName: string | null;
  clientName: string | null;
  itemCount: number;
  documentCount: number;
  approvedAt: string | null;
  /** Requested quantity over all lines. */
  requestedQty?: number;
  /** Reserved by issued RFQs. */
  inProgressQty?: number;
  /** Still open for a new RFQ (this RFQ's own reservation excluded). */
  balanceQty?: number;
  openItemCount?: number;
  /** No line has a balance left. */
  fullyAllocated?: boolean;
}

/** A Material Master row offered for the price schedule. */
export interface RfqMaterialOption {
  materialId: string;
  code: string;
  description: string;
  groupName: string | null;
  /** Material category, shown as Commodity. */
  categoryName: string | null;
  uom: string | null;
  manufacturerName: string | null;
  manufacturerPartNumber: string | null;
}

export interface RfqMaterialOptionPage {
  items: RfqMaterialOption[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface RfqSourceItem {
  requisitionId: string;
  mrNumber: string;
  requisitionItemId: string;
  lineNumber: number;
  materialId: string | null;
  itemCode: string;
  description: string;
  uom: string | null;
  mrQuantity: number;
  /** Stock on hand (not tracked yet: 0). */
  stockOnHand?: number;
  /** In Progress: reserved by other issued RFQs (drafts reserve nothing). */
  quotedElsewhere: number;
  /** On purchase orders (no PO module yet: 0). */
  ordered?: number;
  /** In other draft RFQs — informational. */
  draftQty?: number;
  /** Still open: requested − stock − in progress − ordered. */
  balance: number;
}

export interface RfqSourceCompliance {
  id: string;
  requisitionId: string;
  mrNumber: string;
  sequence: number;
  requirement: string;
}

export interface RfqSourceDeviation {
  id: string;
  requisitionId: string;
  mrNumber: string;
  clauseNo: string;
  rfqRequirement: string;
  vendorDeviation: boolean;
  justification: string | null;
}

export interface RfqSourceDocument {
  id: string;
  requisitionId: string;
  mrNumber: string;
  shortDescription: string | null;
  documentType: string;
  documentName: string;
  documentUrl: string;
  fileName: string | null;
  mimeType: string | null;
  fileSizeBytes: number | null;
}

export interface RfqRequisitionContent {
  items: RfqSourceItem[];
  compliances: RfqSourceCompliance[];
  deviations: RfqSourceDeviation[];
  documents: RfqSourceDocument[];
}

export interface RfqVendorOption {
  id: string;
  code: string;
  vendorName: string;
  email: string | null;
  address: string | null;
}

export interface RfqVendorDocument {
  id: string;
  documentType: string;
  documentUrl: string;
  fileName: string | null;
  mimeType: string | null;
  fileSizeBytes: number | null;
  expiryDate: string | null;
}

export interface RfqDefaults {
  subject: string;
  content: string;
  instructionsToBidders: string;
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  otherChargeTypes: string[];
  /** The number a new RFQ will most likely get (not reserved). */
  nextRfqNumber?: string;
}

// ── Requests ───────────────────────────────────────────────────────

export interface RfqDocumentRequest {
  section: RfqDocumentSection;
  documentName: string;
  documentUrl: string;
  fileName?: string | null;
  mimeType?: string | null;
  fileSizeBytes?: number | null;
  sourceRequisitionId?: string | null;
  sourceDocumentId?: string | null;
  vendorDocumentId?: string | null;
  shortDescription?: string | null;
}

export interface RfqSaveRequest extends Partial<RfqTextFields> {
  rfqNumber?: string | null;
  projectId?: string;
  clientId?: string | null;
  bidClosingDate?: string | null;
  sealedBid?: boolean;
  ndaScope?: RfqNdaScope | null;
  materialSource?: RfqItemSource;
  /** The selected vendors, in order. */
  vendorIds?: string[];
  requisitionIds?: string[];
  items?: Array<{
    source: RfqItemSource; requisitionItemId?: string | null; materialId?: string | null; rfqQuantity: number;
    /** Uploaded material list lines (FILE_UPLOAD) carry their own text, and the file they came from. */
    itemCode?: string | null; description?: string | null; uom?: string | null; materialListUrl?: string | null;
  }>;
  compliances?: Array<{ id?: string; requirement: string; sourceComplianceId?: string | null }>;
  documents?: RfqDocumentRequest[];
  /** The complete bid checklist, in order (drafts only). */
  checklist?: Array<{ key?: string; section: 'TECHNICAL' | 'COMMERCIAL'; label: string }>;
}

export interface RfqVendorResponseRequest {
  quotationReference?: string | null;
  quotedCurrency?: string | null;
  items?: Array<{
    id: string; bidStatus: RfqBidStatus | null; unitPrice: number | null; exchangeRate: number | null;
    deliveryDuration: string | null; remarks: string | null;
  }>;
  otherCharges?: Array<{ title: string; description?: string | null; amount: number }>;
  optionalCharges?: Array<{ title: string; description?: string | null; amount: number }>;
  checklist?: Array<{ key: string; provided: boolean | null; reason: string | null }>;
  compliances?: Array<{ id: string; vendorResponse: string | null; compliant: boolean | null; remarks: string | null }>;
  deviations?: Array<{
    category: RfqDeviationCategory; clauseNo: string; rfqRequirement: string; vendorDeviation: boolean; justification: string | null;
  }>;
  qualificationDocuments?: RfqDocumentRequest[];
  commercialTerms?: RfqVendorCommercialTerms;
  additionalTerms?: RfqAdditionalTerm[];
  technicalDocuments?: RfqDocumentRequest[];
  submit?: boolean;
}

export interface RfqQueryParams {
  page: number;
  limit: number;
  sortBy: RfqSortField;
  sortOrder: 'ASC' | 'DESC';
  search?: string;
  status?: RfqStatus;
  projectId?: string;
  groupBy?: RfqGroupBy;
  /** Vendor list: only RFQs where my own status is one of these. */
  vendorStatus?: RfqVendorStatus[];
  /** Vendor list ("Submit Quotation"): issued (acknowledgement is optional), acknowledged or submitted — not declined. */
  forQuotation?: boolean;
  /** Also list superseded revisions (default hidden). */
  includeSuperseded?: boolean;
}

// ── Tab field metadata ─────────────────────────────────────────────

export interface RfqTextFieldDef {
  key: RfqTextField;
  label: string;
  /** Shown as a placeholder only — never saved. */
  placeholder: string;
  rows?: number;
}

export const SCOPE_FIELDS: RfqTextFieldDef[] = [
  { key: 'scopeDescription', label: 'Description of Items / Services', placeholder: 'Describe the items or services to be supplied', rows: 4 },
  // Quantity and UOM are on the Price Schedule, not here.
  { key: 'deliveryLocation', label: 'Delivery Location', placeholder: 'e.g. Project site, Plot 12, Jebel Ali Industrial Area', rows: 2 },
  { key: 'deliverySchedule', label: 'Delivery Schedule', placeholder: 'e.g. Within 8 weeks from purchase order', rows: 2 },
];

export const TECHNICAL_FIELDS: RfqTextFieldDef[] = [
  { key: 'materialGradeStandards', label: 'Material Grade & Standards', placeholder: 'e.g. ASTM, ASME, IS, EN', rows: 3 },
  { key: 'designConditions', label: 'Design Conditions', placeholder: 'Pressure, temperature, load, etc.', rows: 3 },
  { key: 'dimensionalRequirements', label: 'Dimensional Requirements', placeholder: 'Sizes, tolerances, schedules', rows: 3 },
  { key: 'applicableCodes', label: 'Applicable Codes', placeholder: 'e.g. ASME B31.3, API 650, IS 2062', rows: 3 },
  { key: 'qualityRequirements', label: 'Quality Requirements', placeholder: 'e.g. ISO 9001, QAP, ITP', rows: 3 },
  { key: 'regulatoryCompliance', label: 'Regulatory Compliance', placeholder: 'e.g. IBR, PESO, CE marking', rows: 3 },
  { key: 'inspectionTesting', label: 'Inspection & Testing', placeholder: 'e.g. TPI, FAT, hydrotest, NDT', rows: 3 },
  { key: 'documentationRequirements', label: 'Documentation Requirements', placeholder: 'e.g. MTCs, test reports, manuals', rows: 3 },
];

export const COMMERCIAL_FIELDS: RfqTextFieldDef[] = [
  { key: 'pricingFormat', label: 'Pricing Format', placeholder: 'e.g. Lump sum / unit rate, currency to be quoted', rows: 3 },
  { key: 'incoterms', label: 'Incoterms', placeholder: 'e.g. EXW, FOB, CIF, DDP', rows: 2 },
  { key: 'paymentTerms', label: 'Payment Terms', placeholder: 'e.g. 30 days from invoice, milestones', rows: 3 },
  { key: 'taxesDuties', label: 'Taxes & Duties', placeholder: 'e.g. Prices exclusive of VAT; duties by the buyer', rows: 3 },
  { key: 'warranty', label: 'Warranty Terms', placeholder: 'e.g. 12 months from commissioning or 18 months from delivery', rows: 3 },
  { key: 'liquidatedDamages', label: 'Liquidated Damages (LD)', placeholder: 'e.g. 0.5% per week, capped at 10%', rows: 2 },
  { key: 'performanceGuarantee', label: 'Performance Guarantee', placeholder: 'e.g. 10% of the order value', rows: 2 },
  { key: 'insuranceRequirements', label: 'Insurance Requirements', placeholder: 'e.g. Transit insurance by the vendor', rows: 2 },
  { key: 'packingMarking', label: 'Packing & Marking', placeholder: 'e.g. Seaworthy packing, marking as per specification', rows: 2 },
  { key: 'commercialDocumentation', label: 'Documentation', placeholder: 'e.g. Invoice, packing list, certificate of origin', rows: 2 },
];

/**
 * Commercial Terms (RFQ-COM-001): entered by each vendor in its response — the
 * buyer never enters them. The former buyer fields plus the vendor's remarks.
 */
export type RfqVendorCommercialKey = RfqTextField | 'remarks';
export type RfqVendorCommercialTerms = Partial<Record<RfqVendorCommercialKey, string | null>>;
export interface RfqVendorCommercialFieldDef { key: RfqVendorCommercialKey; label: string; placeholder: string; rows?: number }
export const VENDOR_COMMERCIAL_FIELDS: RfqVendorCommercialFieldDef[] = [
  ...COMMERCIAL_FIELDS,
  { key: 'remarks', label: 'Remarks', placeholder: 'Commercial remarks or clarifications on your offer', rows: 4 },
];

/** The checklist every RFQ starts with (mirrors RFQ_DEFAULT_CHECKLIST on the server). */
export const RFQ_DEFAULT_CHECKLIST: ReadonlyArray<Pick<RfqChecklistItem, 'section' | 'key' | 'label'>> = [
  { section: 'TECHNICAL', key: 'DATASHEETS', label: 'Datasheets' },
  { section: 'TECHNICAL', key: 'COMPLIANCE_MATRIX', label: 'Compliance matrix' },
  { section: 'TECHNICAL', key: 'QAP_ITP', label: 'QAP / ITP' },
  { section: 'TECHNICAL', key: 'DELIVERY_SCHEDULE', label: 'Delivery schedule' },
  { section: 'TECHNICAL', key: 'DEVIATIONS_LIST', label: 'Deviations list' },
  { section: 'TECHNICAL', key: 'WARRANTY_DETAILS', label: 'Warranty details' },
  { section: 'COMMERCIAL', key: 'PRICE_SCHEDULE', label: 'Price schedule' },
  { section: 'COMMERCIAL', key: 'TAXES_DUTIES', label: 'Taxes & duties' },
  { section: 'COMMERCIAL', key: 'PAYMENT_TERMS', label: 'Payment terms' },
  { section: 'COMMERCIAL', key: 'DELIVERY_TERMS', label: 'Delivery terms' },
  { section: 'COMMERCIAL', key: 'VALIDITY_PERIOD', label: 'Validity period' },
  { section: 'COMMERCIAL', key: 'COMMERCIAL_DEVIATIONS', label: 'Commercial deviations' },
];

/** "2026-11-25" ↔ a local Date (calendar days, no time-zone shift). */
export function toIsoDay(d: Date | null | undefined): string | null {
  if (!d || Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function fromIsoDay(v: string | null | undefined): Date | null {
  if (!v) return null;
  const [y, m, d] = v.slice(0, 10).split('-').map(Number);
  return y && m && d ? new Date(y, m - 1, d) : null;
}

export const OTHER_CHARGE_SUGGESTIONS = [
  'Testing charges', 'Packing charges', 'Documentation charges', 'FCA charges', 'FOB charges', 'Freight charges',
];

/** Document sections and how the tabs name them. */
export const DOCUMENT_SECTION_LABELS: Record<RfqDocumentSection, string> = {
  TERMS_AND_CONDITIONS: 'Terms and Conditions',
  NON_DISCLOSURE_AGREEMENT: 'Non-Disclosure Agreement',
  INSTRUCTIONS_TO_BIDDERS: 'Instructions to Bidders',
  SCOPE_ASSOCIATED: 'Associated Documents',
  TECHNICAL_SPECIFICATION: 'Technical Specification Documents',
  DRAWING_DATASHEET: 'Drawings & Datasheets',
  MATERIAL_LIST: 'Material List',
  VENDOR_QUALIFICATION: 'Pre-qualification Documents',
  VENDOR_TECHNICAL: 'Vendor Technical Documents',
  ACKNOWLEDGEMENT: 'Acknowledgement Documents',
};

export const today = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** A bid a vendor submits on an RFQ (mirrors pm-api RfqBidType). */
export type RfqBidPart = 'TECHNICAL' | 'COMMERCIAL' | 'BUDGETARY';
export const RFQ_BID_PART_LABELS: Record<RfqBidPart, string> = { TECHNICAL: 'Technical Bid', COMMERCIAL: 'Commercial Bid', BUDGETARY: 'Budgetary Quotation' };
