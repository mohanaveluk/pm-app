/** Mirrors pm-api bid-opening-authorizers DTOs. */
export type AuthorizedUserType = 'INTERNAL' | 'EXTERNAL';
export type AuthorizationStatus = 'ACTIVE' | 'INACTIVE';
export type AuthorizedUserStatus = 'ACTIVE' | 'INACTIVE' | 'EXPIRED';
export type InvitationStatus = 'PENDING' | 'SENT' | 'ACTIVATED' | 'FAILED' | 'NOT_REQUIRED';

export interface ApiEnvelope<T> {
  status: boolean;
  message: string;
  data: T;
  timestamp: string;
}

export interface AuthorizedUser {
  id: string;
  userId: string;
  userType: AuthorizedUserType;
  name: string;
  email: string;
  designation: string | null;
  /** Internal: role; external: company. */
  organizationOrRole: string | null;
  companyName: string | null;
  roleName: string | null;
  status: AuthorizedUserStatus;
  invitationStatus: InvitationStatus;
  invitationError: string | null;
  /** External account activated (always true for internal users). */
  accountActive: boolean;
  assignedBy: string;
  assignedAt: string;
  activatedAt: string | null;
  validFrom: string;
  validUntil: string | null;
  deactivatedBy: string | null;
  deactivatedAt: string | null;
}

export interface BidOpeningAuthorization {
  id: string;
  projectId: string;
  projectCode: string;
  projectName: string;
  clientId: string | null;
  clientCode: string | null;
  clientName: string | null;
  minimumRequiredParticipants: number;
  requireMinimumParticipants: boolean;
  requireAllAssignedUsers: boolean;
  validFrom: string;
  validUntil: string | null;
  status: AuthorizationStatus;
  remarks: string | null;
  users: AuthorizedUser[];
  activeUserCount: number;
  internalUserCount: number;
  externalUserCount: number;
  /** Participants an opening needs (the minimum, or every assigned user). */
  requiredParticipants: number;
  /** Enough eligible users (active, activated, in validity) to reach the quorum. */
  quorumReachable: boolean;
  createdBy: string | null;
  createdAt: string;
  updatedBy: string | null;
  updatedAt: string;
}

export interface PagedAuthorizations {
  items: BidOpeningAuthorization[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface AuthorizationProjectOption {
  id: string;
  code: string;
  projectName: string;
  status: string;
  clientId: string | null;
  clientCode: string | null;
  clientName: string | null;
  /** Already authorized — edit that authorization instead. */
  authorizationId: string | null;
}

export interface EligibleInternalUser {
  id: string;
  name: string;
  email: string;
  position: string | null;
  roleName: string | null;
  /** ProcurementManager — recommended bid opener. */
  recommended: boolean;
  alreadyAssigned: boolean;
}

export interface EligibleExternalUser {
  id: string;
  name: string;
  email: string;
  companyName: string | null;
  designation: string | null;
  /** Role of the account (e.g. BidOpener, Vendor). */
  roleName: string | null;
  /** Can sign in to an opening now (active and verified, or activated invitation). */
  accountActive: boolean;
  alreadyAssigned: boolean;
}

export interface EligibleUsers {
  internal: EligibleInternalUser[];
  external: EligibleExternalUser[];
}

export interface AuthorizationRequest {
  projectId?: string;
  internalUserIds?: string[];
  externalUserIds?: string[];
  minimumRequiredParticipants?: number;
  requireMinimumParticipants?: boolean;
  requireAllAssignedUsers?: boolean;
  validFrom?: string;
  validUntil?: string | null;
  status?: AuthorizationStatus;
  remarks?: string | null;
}

export type AuthorizationSortField = 'projectCode' | 'projectName' | 'clientName' | 'status' | 'createdAt';

export interface AuthorizationFilter {
  search: string;
  client: string;
  userType: 'all' | AuthorizedUserType;
  status: 'all' | AuthorizationStatus;
}

export const DEFAULT_AUTHORIZATION_FILTER: AuthorizationFilter = { search: '', client: '', userType: 'all', status: 'all' };

export const USER_STATUS_LABELS: Record<AuthorizedUserStatus, string> = { ACTIVE: 'Active', INACTIVE: 'Revoked', EXPIRED: 'Expired' };
export const INVITATION_LABELS: Record<InvitationStatus, string> = {
  PENDING: 'Activation pending', SENT: 'Invitation sent', ACTIVATED: 'Activated', FAILED: 'Email failed', NOT_REQUIRED: 'Existing account',
};

export function initialsOf(name: string): string {
  const parts = (name || '?').trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?';
}

export function matchesTerm(term: string, ...values: Array<string | null | undefined>): boolean {
  const t = term.trim().toLowerCase();
  return !t || values.some((v) => (v ?? '').toLowerCase().includes(t));
}

/** Same rule as the API: 3 by default, 1 when not required, everyone when all are required. */
export function requiredParticipants(min: number, requireMin: boolean, requireAll: boolean, activeUsers: number): number {
  const minimum = requireMin ? min : 1;
  return requireAll ? Math.max(minimum, activeUsers) : minimum;
}
