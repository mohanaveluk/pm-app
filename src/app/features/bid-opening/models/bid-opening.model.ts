import { HttpErrorResponse } from '@angular/common/http';

/** Mirrors pm-api BidOpeningSessionService (no prices ever travel on these endpoints). */
export type BidOpeningStage = 'AWAITING_CLOSING' | 'PENDING' | 'IN_PROGRESS' | 'OPENED';
export type BidOpeningSortField = 'bidClosingDate' | 'rfqNumber' | 'projectName' | 'stage';

export interface BidOpeningItem {
  rfqId: string;
  rfqNumber: string;
  revisionNo: number;
  subject: string | null;
  projectId: string;
  projectCode: string | null;
  projectName: string | null;
  rfqStatus: string;
  bidClosingDate: string | null;
  issuedAt: string | null;
  vendorCount: number;
  responseCount: number;
  stage: BidOpeningStage;
  authorizedCount: number;
  requiredCount: number;
  authorizedByMe: boolean;
  canAuthorize: boolean;
  openedAt: string | null;
}

/** One vendor submission (never a price). selected: in the opening (null while none has started). */
export interface BidOpeningSubmission {
  rfqVendorId: string;
  vendorName: string;
  vendorCode: string | null;
  respondedAt: string | null;
  selected: boolean | null;
}

export interface BidOpeningDetail extends BidOpeningItem {
  authorizations: Array<{ userId: string; name: string; userType: string; authorizedAt: string }>;
  authorizers: Array<{ userId: string; name: string; userType: string; authorized: boolean; isMe: boolean }>;
  /** Validate User done (once) — the user authorizes with their sign-in password. */
  validated: boolean;
  submissions: BidOpeningSubmission[];
  /** The first authorizer's choice of submissions (null while no opening has started). */
  selectedVendorIds: string[] | null;
  blockedReason: string | null;
}

/** Validate User status (GET /bid-opening/password). */
export interface BidPasswordStatus {
  validated: boolean;
  validatedAt: string | null;
  locked: boolean;
  lockedUntil: string | null;
  resendAvailableAt: string | null;
  maskedEmail: string;
}

export interface BidOpeningQuery {
  page: number;
  limit: number;
  sortBy: BidOpeningSortField;
  sortOrder: 'ASC' | 'DESC';
  search?: string;
  stage?: BidOpeningStage | 'ALL';
  closingFrom?: string;
  closingTo?: string;
}

export interface ApiEnvelope<T> { success?: boolean; message?: string; data: T }
export interface Paged<T> { items: T[]; total: number; page: number; limit: number }

export const STAGE_LABELS: Record<BidOpeningStage, string> = {
  AWAITING_CLOSING: 'Bidding open',
  PENDING: 'Awaiting authorization',
  IN_PROGRESS: 'Authorization in progress',
  OPENED: 'Bids Opened',
};

export const STAGE_OPTIONS: Array<{ value: BidOpeningStage | 'ALL'; label: string }> = [
  { value: 'ALL', label: 'All' },
  { value: 'PENDING', label: STAGE_LABELS.PENDING },
  { value: 'IN_PROGRESS', label: STAGE_LABELS.IN_PROGRESS },
  { value: 'AWAITING_CLOSING', label: STAGE_LABELS.AWAITING_CLOSING },
  { value: 'OPENED', label: STAGE_LABELS.OPENED },
];

export const rfqLabel = (r: Pick<BidOpeningItem, 'rfqNumber' | 'revisionNo'>): string =>
  r.revisionNo ? `${r.rfqNumber} Rev ${r.revisionNo}` : r.rfqNumber;

/** Friendly text for an API failure; the API's own message for deliberate 4xx answers. */
export function bidOpeningError(err: unknown, fallback: string): string {
  const e = err as HttpErrorResponse;
  const api = e?.error?.message;
  const text = Array.isArray(api) ? api.join('; ') : api;
  switch (e?.status) {
    case 0: return 'Cannot reach the server. Check your connection and try again.';
    case 401: return 'Your session has expired. Please sign in again.';
    case 403: return text || 'You are not an authorized bid opener of this project.';
    case 404: return text || 'The RFQ was not found.';
    case 400: case 409: case 422: case 429: return text || fallback;
    case 500: return text || 'Something went wrong. Please try again.';
    default: return text || fallback;
  }
}
