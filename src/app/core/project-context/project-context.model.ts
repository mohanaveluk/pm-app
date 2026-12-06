/** Active Project Context — mirrors pm-api `project-context`. */

export type ProjectContextStatus = 'PLANNED' | 'ACTIVE' | 'ON_HOLD' | 'COMPLETED' | 'CANCELLED';
export type ProjectAssignment = 'PROJECT_MANAGER' | 'ASSIGNED' | 'CREATOR' | 'ORGANIZATION';

/** The validated project the user works in (POST /project-context/select, GET /project-context/current). */
export interface ActiveProject {
  organizationId: string;
  userId: string;
  projectId: string;
  projectCode: string;
  projectName: string;
  projectStatus: ProjectContextStatus;
  /** Optional: contexts stored before this field existed lack it (the RFQ then leaves the client empty). */
  clientId?: string | null;
  clientName: string | null;
  clientCode: string | null;
}

export interface ProjectCard {
  id: string;
  code: string;
  projectName: string;
  clientName: string | null;
  location: string | null;
  projectManagerName: string | null;
  startDate: string | null;
  plannedCompletionDate: string | null;
  actualCompletionDate: string | null;
  status: ProjectContextStatus;
  /** null = no reliable progress data yet ("Progress not available"). */
  progressPercent: number | null;
  assignment: ProjectAssignment;
  canEnter: boolean;
}

export interface ProjectSelection {
  items: ProjectCard[];
  summary: { total: number; active: number; planned: number; onHold: number; completed: number; cancelled: number };
}

/** Header sent with every API request once a project is chosen. The API validates it on every call. */
export const PROJECT_CONTEXT_HEADER = 'X-Project-Id';

/** `errorCode` values meaning "choose a project (again)". */
export const PROJECT_CONTEXT_ERRORS = ['PROJECT_CONTEXT_REQUIRED', 'PROJECT_CONTEXT_INVALID'] as const;

/** `errorCode` when a record belongs to another of the user's projects (the answer carries `project {id,name,code}`). */
export const RECORD_IN_OTHER_PROJECT = 'RECORD_IN_OTHER_PROJECT';

export const PROJECT_STATUS_META: Readonly<Record<ProjectContextStatus, { label: string; icon: string }>> = {
  PLANNED:   { label: 'Not Started', icon: 'event' },
  ACTIVE:    { label: 'In Progress', icon: 'play_circle' },
  ON_HOLD:   { label: 'On Hold', icon: 'pause_circle' },
  COMPLETED: { label: 'Completed', icon: 'check_circle' },
  CANCELLED: { label: 'Cancelled', icon: 'cancel' },
};

export const ASSIGNMENT_LABELS: Readonly<Record<ProjectAssignment, string>> = {
  PROJECT_MANAGER: 'Project Manager',
  ASSIGNED: 'Project Team',
  CREATOR: 'Project Creator',
  ORGANIZATION: 'Organization Administrator',
};

export type ProjectSortField = 'name' | 'startDate' | 'progress';

/** "Anthur Pharma (0001)". */
export function projectLabel(p: Pick<ActiveProject, 'projectName' | 'projectCode'> | null | undefined): string {
  return p ? `${p.projectName} (${p.projectCode})` : '';
}
