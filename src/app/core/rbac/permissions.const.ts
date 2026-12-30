/**
 * Flat permission-code catalogue. Domain-scoped as `<domain>.<action>` so
 * `PermissionService` can match a whole domain via a `<domain>.*` wildcard.
 * Extend this list as real ERP feature modules are added — nothing else
 * needs to change to introduce a new permission string.
 */
export const PERMISSIONS = {
  DASHBOARD_VIEW: 'dashboard.view',

  ORGANIZATION_VIEW: 'organization.view',
  ORGANIZATION_MANAGE: 'organization.manage',

  USERS_VIEW: 'users.view',
  USERS_MANAGE: 'users.manage',

  ROLES_MANAGE: 'roles.manage',
  // Role Master
  ROLES_VIEW: 'roles.view',
  ROLES_CREATE: 'roles.create',
  ROLES_UPDATE: 'roles.update',
  ROLES_DELETE: 'roles.delete',
  ROLES_EXPORT: 'roles.export',
  PERMISSIONS_MANAGE: 'permissions.manage',

  SERVICE_GROUPS_VIEW: 'service-groups.view',
  SERVICE_GROUPS_CREATE: 'service-groups.create',
  SERVICE_GROUPS_UPDATE: 'service-groups.update',
  SERVICE_GROUPS_DELETE: 'service-groups.delete',
  SERVICE_GROUPS_CLONE: 'service-groups.clone',
  SERVICE_GROUPS_COPY: 'service-groups.copy',
  SERVICE_GROUPS_ENABLE: 'service-groups.enable',
  SERVICE_GROUPS_DISABLE: 'service-groups.disable',
  SERVICE_GROUPS_PERMISSION_MATRIX: 'service-groups.permission-matrix',
  SERVICE_GROUPS_AUDIT_HISTORY: 'service-groups.audit-history',
  SERVICE_GROUPS_EXPORT: 'service-groups.export',

  SERVICE_GROUP_USERS_VIEW: 'service-group-users.view',
  SERVICE_GROUP_USERS_CREATE: 'service-group-users.create',
  SERVICE_GROUP_USERS_UPDATE: 'service-group-users.update',
  SERVICE_GROUP_USERS_DELETE: 'service-group-users.delete',
  SERVICE_GROUP_USERS_ENABLE: 'service-group-users.enable',
  SERVICE_GROUP_USERS_DISABLE: 'service-group-users.disable',
  SERVICE_GROUP_USERS_BULK_ENABLE: 'service-group-users.bulk-enable',
  SERVICE_GROUP_USERS_BULK_DISABLE: 'service-group-users.bulk-disable',
  SERVICE_GROUP_USERS_EXPORT: 'service-group-users.export',
  SERVICE_GROUP_USERS_AUDIT_HISTORY: 'service-group-users.audit-history',

  DEPARTMENTS_VIEW: 'departments.view',
  DEPARTMENTS_CREATE: 'departments.create',
  DEPARTMENTS_UPDATE: 'departments.update',
  DEPARTMENTS_DELETE: 'departments.delete',
  DEPARTMENTS_EXPORT: 'departments.export',

  DISCIPLINES_VIEW: 'disciplines.view',
  DISCIPLINES_CREATE: 'disciplines.create',
  DISCIPLINES_UPDATE: 'disciplines.update',
  DISCIPLINES_DELETE: 'disciplines.delete',
  DISCIPLINES_EXPORT: 'disciplines.export',

  DEPARTMENT_DISCIPLINES_VIEW: 'department-disciplines.view',
  DEPARTMENT_DISCIPLINES_CREATE: 'department-disciplines.create',
  DEPARTMENT_DISCIPLINES_UPDATE: 'department-disciplines.update',
  DEPARTMENT_DISCIPLINES_DELETE: 'department-disciplines.delete',
  DEPARTMENT_DISCIPLINES_EXPORT: 'department-disciplines.export',
  USER_PROJECT_MAPPINGS_VIEW: 'user-project-mappings.view',
  USER_PROJECT_MAPPINGS_CREATE: 'user-project-mappings.create',
  USER_PROJECT_MAPPINGS_UPDATE: 'user-project-mappings.update',
  USER_PROJECT_MAPPINGS_DELETE: 'user-project-mappings.delete',
  USER_PROJECT_MAPPINGS_EXPORT: 'user-project-mappings.export',

  INDUSTRY_CATEGORIES_VIEW: 'industry-categories.view',
  INDUSTRY_CATEGORIES_CREATE: 'industry-categories.create',
  INDUSTRY_CATEGORIES_UPDATE: 'industry-categories.update',
  INDUSTRY_CATEGORIES_DELETE: 'industry-categories.delete',
  INDUSTRY_CATEGORIES_ENABLE: 'industry-categories.enable',
  INDUSTRY_CATEGORIES_DISABLE: 'industry-categories.disable',
  INDUSTRY_CATEGORIES_EXPORT: 'industry-categories.export',

  VENDOR_TYPES_VIEW: 'vendor-types.view',
  VENDOR_TYPES_CREATE: 'vendor-types.create',
  VENDOR_TYPES_UPDATE: 'vendor-types.update',
  VENDOR_TYPES_DELETE: 'vendor-types.delete',
  VENDOR_TYPES_EXPORT: 'vendor-types.export',

  PROJECT_TYPES_VIEW: 'project-types.view',
  PROJECT_TYPES_CREATE: 'project-types.create',
  PROJECT_TYPES_UPDATE: 'project-types.update',
  PROJECT_TYPES_DELETE: 'project-types.delete',
  PROJECT_TYPES_EXPORT: 'project-types.export',

  WBS_COST_CODES_VIEW: 'wbs-cost-codes.view',
  WBS_COST_CODES_CREATE: 'wbs-cost-codes.create',
  WBS_COST_CODES_UPDATE: 'wbs-cost-codes.update',
  WBS_COST_CODES_DELETE: 'wbs-cost-codes.delete',
  WBS_COST_CODES_EXPORT: 'wbs-cost-codes.export',

  CLIENT_TYPES_VIEW: 'client-types.view',
  CLIENT_TYPES_CREATE: 'client-types.create',
  CLIENT_TYPES_UPDATE: 'client-types.update',
  CLIENT_TYPES_DELETE: 'client-types.delete',
  CLIENT_TYPES_EXPORT: 'client-types.export',

  CLIENTS_VIEW: 'clients.view',
  CLIENTS_CREATE: 'clients.create',
  CLIENTS_UPDATE: 'clients.update',
  CLIENTS_DELETE: 'clients.delete',
  CLIENTS_ENABLE: 'clients.enable',
  CLIENTS_DISABLE: 'clients.disable',
  CLIENTS_EXPORT: 'clients.export',

  MATERIAL_CATEGORIES_VIEW: 'material-categories.view',
  MATERIAL_CATEGORIES_CREATE: 'material-categories.create',
  MATERIAL_CATEGORIES_UPDATE: 'material-categories.update',
  MATERIAL_CATEGORIES_DELETE: 'material-categories.delete',
  MATERIAL_CATEGORIES_ENABLE: 'material-categories.enable',
  MATERIAL_CATEGORIES_DISABLE: 'material-categories.disable',
  MATERIAL_CATEGORIES_EXPORT: 'material-categories.export',

  MATERIAL_GROUPS_VIEW: 'material-groups.view',
  MATERIAL_GROUPS_CREATE: 'material-groups.create',
  MATERIAL_GROUPS_UPDATE: 'material-groups.update',
  MATERIAL_GROUPS_DELETE: 'material-groups.delete',
  MATERIAL_GROUPS_ENABLE: 'material-groups.enable',
  MATERIAL_GROUPS_DISABLE: 'material-groups.disable',
  MATERIAL_GROUPS_EXPORT: 'material-groups.export',

  UOM_VIEW: 'unit-of-measurements.view',
  UOM_CREATE: 'unit-of-measurements.create',
  UOM_UPDATE: 'unit-of-measurements.update',
  UOM_DELETE: 'unit-of-measurements.delete',
  UOM_EXPORT: 'unit-of-measurements.export',

  MATERIALS_CREATE: 'materials.create',
  MATERIALS_UPDATE: 'materials.update',
  MATERIALS_DELETE: 'materials.delete',
  MATERIALS_ENABLE: 'materials.enable',
  MATERIALS_DISABLE: 'materials.disable',
  MATERIALS_OBSOLETE: 'materials.obsolete',
  MATERIALS_EXPORT: 'materials.export',

  ACTIVITIES_MANAGE: 'activities.manage',

  ACTIVITIES_VIEW: 'activities.view',
  ACTIVITIES_CREATE: 'activities.create',
  ACTIVITIES_UPDATE: 'activities.update',
  ACTIVITIES_DELETE: 'activities.delete',
  ACTIVITIES_EXPORT: 'activities.export',
  ACTIVITIES_IMPORT: 'activities.import',
  ACTIVITIES_BULK_CREATE: 'activities.bulk-create',

  FEATURES_MANAGE: 'features.manage',

  PROJECTS_VIEW: 'projects.view',
  PROJECTS_MANAGE: 'projects.manage',
  PROJECTS_CREATE: 'projects.create',
  PROJECTS_UPDATE: 'projects.update',
  PROJECTS_DELETE: 'projects.delete',
  PROJECTS_STATUS: 'projects.status',
  PROJECTS_EXPORT: 'projects.export',

  // Material Requisition
  MATERIAL_REQUISITIONS_VIEW: 'material-requisitions.view',
  MATERIAL_REQUISITIONS_CREATE: 'material-requisitions.create',
  MATERIAL_REQUISITIONS_UPDATE: 'material-requisitions.update',
  MATERIAL_REQUISITIONS_DELETE: 'material-requisitions.delete',
  MATERIAL_REQUISITIONS_SUBMIT: 'material-requisitions.submit',
  MATERIAL_REQUISITIONS_EXPORT: 'material-requisitions.export',
  // Reach the reviewer / approver inboxes. Who may actually decide on a given
  // requisition is decided by the API: the users assigned to it.
  MATERIAL_REQUISITIONS_REVIEW: 'material-requisitions.review',
  MATERIAL_REQUISITIONS_APPROVE: 'material-requisitions.approve',
  ENGINEERING_VIEW: 'engineering.view',

  MATERIALS_VIEW: 'materials.view',
  MATERIALS_MANAGE: 'materials.manage',

  VENDORS_VIEW: 'vendors.view',
  VENDORS_MANAGE: 'vendors.manage',
  // Per-action grants for the Vendor Master. PermissionService matches the
  // exact string or the `vendors.*` wildcard, so the Vendor screens check each
  // of these together with the coarser VENDORS_MANAGE that predates them.
  VENDORS_CREATE: 'vendors.create',
  VENDORS_UPDATE: 'vendors.update',
  VENDORS_DELETE: 'vendors.delete',
  VENDORS_ENABLE: 'vendors.enable',
  VENDORS_DISABLE: 'vendors.disable',
  VENDORS_BLACKLIST: 'vendors.blacklist',
  VENDORS_EXPORT: 'vendors.export',

  // Vendor Evaluation & Approval is a separate business workflow from Vendor
  // Master (see features/vendor-evaluation/) — deliberately its own domain
  // rather than more `vendors.*` grants, so an organization can hand
  // evaluation/approval to different people than data entry.
  VENDOR_EVALUATION_VIEW: 'vendor-evaluation.view',
  // Recording a stage score/decision that is neither a final approve nor a
  // reject/return (SUBMITTED, ON_HOLD).
  VENDOR_EVALUATION_EVALUATE: 'vendor-evaluation.evaluate',
  VENDOR_EVALUATION_APPROVE: 'vendor-evaluation.approve',
  VENDOR_EVALUATION_REJECT: 'vendor-evaluation.reject',
  VENDOR_EVALUATION_RETURN: 'vendor-evaluation.return',

  PO_VIEW: 'po.view',
  PO_MANAGE: 'po.manage',
  PO_APPROVE: 'po.approve',

  RFQ_VIEW: 'rfq.view',
  RFQ_MANAGE: 'rfq.manage',
  /** Vendor accounts: acknowledge and respond to the RFQs issued to them. */
  RFQ_RESPOND: 'rfq.respond',
  /** Bids: the vendors' bid records per RFQ revision (company users only). */
  BIDS_VIEW: 'bids.view',

  WAREHOUSE_VIEW: 'warehouse.view',
  WAREHOUSE_MANAGE: 'warehouse.manage',

  QA_VIEW: 'qa.view',
  QA_MANAGE: 'qa.manage',

  REPORTS_VIEW: 'reports.view',
  ANALYTICS_VIEW: 'analytics.view',

  AUDIT_VIEW: 'audit.view',
  SETTINGS_MANAGE: 'settings.manage',
  SYSTEM_MANAGE: 'system.manage',

  PROFILE_VIEW: 'profile.view',

  // Bid Opening Authorizers (administrators) and the external authorized users' own account page.
  BID_OPENING_AUTHORIZERS_VIEW: 'bid-opening-authorizers.view',
  BID_OPENING_AUTHORIZERS_MANAGE: 'bid-opening-authorizers.manage',
  // Bid Opening screen of the authorized bid openers (the API decides which RFQs each one sees).
  BID_OPENING_VIEW: 'bid-opening.view',
  AUTHORIZED_USER_SECURITY: 'authorized-user.security',
  // Every signed-in user's own Preferences page.
  PREFERENCES_VIEW: 'preferences.view',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

/** Baseline permissions every authenticated user has, regardless of role. */
export const BASELINE_PERMISSIONS: Permission[] = [
  PERMISSIONS.DASHBOARD_VIEW,
  PERMISSIONS.PROFILE_VIEW,
  // Any company user can be named an authorized bid opener of a project.
  PERMISSIONS.BID_OPENING_VIEW,
];
