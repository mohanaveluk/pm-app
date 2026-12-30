import { ApiEnvelope, RfqNdaScope, RfqStatus } from '../../request-for-quotation/models/rfq.model';

export type { ApiEnvelope };

/** A vendor's bid record: Technical (unpriced), Commercial (priced) or Budgetary (priced). */
export type BidType = 'TECHNICAL' | 'COMMERCIAL' | 'BUDGETARY';
export type BidRecordStatus = 'SUBMITTED' | 'IN_EVALUATION';
export type BidOpeningState = 'NONE' | 'IN_PROGRESS' | 'OPENED';

/** Where a bid record is, as the API classifies it. */
export type BidStage =
  | 'TECHNICAL_REVIEW_PENDING' | 'TECHNICAL_EVALUATION_IN_PROGRESS'
  | 'COMMERCIAL_SEALED' | 'BID_OPENING_IN_PROGRESS' | 'COMMERCIAL_OPENED'
  | 'COMMERCIAL_EVALUATION_PENDING' | 'COMMERCIAL_EVALUATION_IN_PROGRESS'
  | 'BUDGETARY_REVIEW_PENDING' | 'BUDGETARY_REVIEW_IN_PROGRESS';

export const BID_TYPE_LABELS: Record<BidType, string> = {
  TECHNICAL: 'Technical',
  COMMERCIAL: 'Commercial',
  BUDGETARY: 'Budgetary',
};

/** The action that sends a bid on, by type. */
export const SEND_LABELS: Record<BidType, string> = {
  TECHNICAL: 'Send for Evaluation',
  COMMERCIAL: 'Send for Evaluation',
  BUDGETARY: 'Send for Budgetary Review',
};

export interface BidListItem {
  masterId: string;
  rfqId: string;
  rfqNumber: string;
  revisionNo: number;
  revisionCount: number;
  subject: string | null;
  projectId: string | null;
  projectCode: string | null;
  projectName: string | null;
  ndaScope: RfqNdaScope | null;
  sealedBid: boolean;
  status: RfqStatus;
  bidClosingDate: string | null;
  vendorCount: number;
  vendorNames: string[];
  /** Bid records on the latest revision (Technical and Commercial: two per vendor). */
  bidCount: number;
  vendorSubmissionCount: number;
  totalBidCount: number;
  lastSubmittedAt: string | null;
}

export interface BidListPage {
  items: BidListItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface BidRecord {
  id: string;
  bidNumber: string;
  bidType: BidType;
  priced: boolean;
  status: BidRecordStatus;
  stage: BidStage;
  stageLabel: string;
  submittedAt: string;
  submissionCount: number;
  sentForEvaluationAt: string | null;
  sentForEvaluationBy: string | null;
  rfqVendorId: string;
  vendorId: string;
  vendorName: string;
  vendorCode: string | null;
  pricesLocked: boolean;
  needsBidOpening: boolean;
  canSendForEvaluation: boolean;
  canExportPdf: boolean;
}

export interface BidRevision {
  rfqId: string;
  revisionNo: number;
  status: RfqStatus;
  current: boolean;
  ndaScope: RfqNdaScope | null;
  sealedBid: boolean;
  issuedAt: string | null;
  bidClosingDate: string | null;
  vendorCount: number;
  bidOpening: BidOpeningState | null;
  bids: BidRecord[];
}

export interface BidRfqDetail {
  masterId: string;
  rfqId: string;
  rfqNumber: string;
  subject: string | null;
  projectCode: string | null;
  projectName: string | null;
  clientName: string | null;
  revisions: BidRevision[];
}

export interface BidListQuery {
  page: number;
  limit: number;
  search?: string;
  bidType?: BidType;
}

/** Chip colour of a stage. */
export function bidStageTone(stage: BidStage): 'pending' | 'progress' | 'locked' | 'open' {
  if (stage === 'COMMERCIAL_SEALED' || stage === 'BID_OPENING_IN_PROGRESS') return 'locked';
  if (stage.endsWith('IN_PROGRESS')) return 'progress';
  if (stage === 'COMMERCIAL_OPENED') return 'open';
  return 'pending';
}
