import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { permissionGuard } from './core/guards/permission.guard';
import { internalUserGuard, projectContextGuard } from './core/project-context/project-context.guard';
import { PERMISSIONS } from './core/rbac/permissions.const';
import { PublicLayoutComponent } from './layout/public-layout/public-layout.component';
import { AdminLayoutComponent } from './layout/admin-layout/admin-layout.component';

const comingSoon = () =>
  import('./shared/components/feature-coming-soon/feature-coming-soon.component').then(
    (m) => m.FeatureComingSoonComponent,
  );

export const routes: Routes = [
  {
    path: '',
    component: PublicLayoutComponent,
    children: [
      { path: '', redirectTo: 'home', pathMatch: 'full' },
      {
        path: 'home',
        loadComponent: () => import('./features/home/home.component').then(m => m.HomeComponent),
      },
      {
        path: 'features',
        loadComponent: () => import('./features/features/features.component').then(m => m.FeaturesComponent),
      },
      {
        path: 'about-us',
        loadComponent: () => import('./features/about-us/about-us.component').then(m => m.AboutUsComponent),
      },
      {
        path: 'pricing',
        loadComponent: () => import('./features/pricing/pricing.component').then(m => m.PricingComponent),
      },
      {
        path: 'contact',
        loadComponent: () => import('./features/contact/contact.component').then(m => m.ContactComponent),
      },
      {
        path: 'auth',
        children: [
          { path: '', redirectTo: 'login', pathMatch: 'full' },
          {
            path: 'login',
            loadComponent: () => import('./features/auth/login/login.component').then(m => m.LoginComponent),
          },
          {
            path: 'verifyemail/:userGuid/:code',
            loadComponent: () => import('./features/auth/verify-email/verify-email.component').then(m => m.VerifyEmailComponent),
          },
          {
            path: 'register-organization',
            loadComponent: () => import('./features/auth/register-organization/register-organization.component').then(m => m.RegisterOrganizationComponent),
          },
          // Staff and external user accounts: forgot password → emailed single-use link → set a new password.
          // (Authorized bid openers have their own pages under /authorized-user.)
          {
            path: 'forgot-password',
            loadComponent: () => import('./features/authorized-user-security/public/authorized-user-forgot.component').then(m => m.AuthorizedUserForgotComponent),
            data: { audience: 'staff' },
          },
          {
            // Also the set-password link an administrator sends after resetting a password.
            path: 'reset-password',
            loadComponent: () => import('./features/authorized-user-security/public/authorized-user-token.component').then(m => m.AuthorizedUserTokenComponent),
            data: { mode: 'reset', audience: 'staff' },
          },
          // Links from the old reset emails no longer work; send people to request a new one.
          { path: 'reset', redirectTo: 'forgot-password', pathMatch: 'full' },
        ],
      },
      {
        // Public, token-based pages for external authorized bid openers (links from emails).
        path: 'authorized-user',
        children: [
          {
            path: 'activate',
            loadComponent: () => import('./features/authorized-user-security/public/authorized-user-token.component').then(m => m.AuthorizedUserTokenComponent),
            data: { mode: 'activate' },
          },
          {
            path: 'reset-password',
            loadComponent: () => import('./features/authorized-user-security/public/authorized-user-token.component').then(m => m.AuthorizedUserTokenComponent),
            data: { mode: 'reset' },
          },
          {
            path: 'forgot-password',
            loadComponent: () => import('./features/authorized-user-security/public/authorized-user-forgot.component').then(m => m.AuthorizedUserForgotComponent),
          },
        ],
      },
    ],
  },
  {
    // First screen after a company user signs in, and the target of "Switch Project".
    path: 'select-project',
    canActivate: [authGuard, internalUserGuard],
    loadComponent: () => import('./features/project-selection/project-selection.component').then(m => m.ProjectSelectionComponent),
    data: { title: 'Select Project' },
  },
  {
    path: '',
    component: AdminLayoutComponent,
    canActivate: [authGuard],
    children: [
      {
        // Brief stop while the header switches project (never in the address bar).
        path: 'switching-project',
        loadComponent: () => import('./core/project-context/switching-project.component').then(m => m.SwitchingProjectComponent),
      },
      {
        path: 'dashboard',
        loadComponent: () => import('./features/dashboard/dashboard.component').then(m => m.DashboardComponent),
        canActivate: [projectContextGuard],
        data: { breadcrumb: 'Dashboard' },
      },
      {
        path: 'profile',
        loadComponent: () => import('./features/user/edit-profile/edit-profile.component').then(m => m.EditProfileComponent),
        data: { breadcrumb: 'My Profile' },
      },
      {
        // Every signed-in user's own notifications (the API returns only theirs).
        path: 'notifications',
        loadComponent: () => import('./features/notifications/notifications.component').then(m => m.NotificationsComponent),
        data: { breadcrumb: 'Notifications', title: 'Notifications', icon: 'notifications' },
      },
      {
        // Every signed-in user's own preferences (the API reads and writes only theirs).
        path: 'preferences',
        loadComponent: () => import('./features/preferences/preferences.component').then(m => m.PreferencesComponent),
        data: { breadcrumb: 'Preferences', title: 'Preferences', icon: 'tune' },
      },
      { path: 'settings/preferences', redirectTo: 'preferences', pathMatch: 'full' },
      {
        // An external authorized bid opener's own account security (the API refuses anyone else).
        path: 'authorized-user/security',
        loadComponent: () => import('./features/authorized-user-security/security/authorized-user-security.component').then(m => m.AuthorizedUserSecurityComponent),
        canActivate: [permissionGuard],
        data: { breadcrumb: 'Account Security', title: 'Account Security', icon: 'shield_person', permission: PERMISSIONS.AUTHORIZED_USER_SECURITY },
      },
      {
        path: 'favorites',
        loadComponent: comingSoon,
        data: { breadcrumb: 'My Favorites', title: 'My Favorites', icon: 'star' },
      },
      {
        path: 'my-tasks',
        loadComponent: comingSoon,
        canActivate: [projectContextGuard],
        data: { breadcrumb: 'My Tasks', title: 'My Tasks', icon: 'task' },
      },
      {
        path: 'my-approvals',
        loadComponent: comingSoon,
        canActivate: [projectContextGuard],
        data: { breadcrumb: 'My Approvals', title: 'My Approvals', icon: 'fact_check' },
      },
      {
        path: 'support',
        loadComponent: comingSoon,
        data: { breadcrumb: 'Help Center', title: 'Help Center', icon: 'support_agent' },
      },
      {
        path: 'projects',
        loadChildren: () => import('./features/project/project.routes').then(m => m.PROJECT_ROUTES),
        canActivate: [permissionGuard],
        data: { breadcrumb: 'Projects', title: 'Project Master', icon: 'folder_open', permission: PERMISSIONS.PROJECTS_VIEW },
      },
      {
        path: 'material-requisitions',
        loadChildren: () => import('./features/material-requisition/material-requisition.routes').then(m => m.MATERIAL_REQUISITION_ROUTES),
        canActivate: [permissionGuard, projectContextGuard],
        // Reviewers and approvers reach their inboxes without the list permission.
        data: {
          breadcrumb: 'Material Requisitions', title: 'Material Requisitions', icon: 'shopping_cart',
          permission: [
            PERMISSIONS.MATERIAL_REQUISITIONS_VIEW,
            PERMISSIONS.MATERIAL_REQUISITIONS_REVIEW,
            PERMISSIONS.MATERIAL_REQUISITIONS_APPROVE,
          ],
        },
      },
      {
        path: 'materials',
        loadComponent: comingSoon,
        canActivate: [permissionGuard],
        data: { breadcrumb: 'Materials', title: 'Materials Management', icon: 'inventory_2', permission: PERMISSIONS.MATERIALS_VIEW },
      },
      {
        path: 'vendors',
        loadChildren: () => import('./features/vendor/vendor.routes').then(m => m.VENDOR_ROUTES),
        canActivate: [permissionGuard],
        data: { breadcrumb: 'Vendor Master', title: 'Vendor Management', icon: 'storefront', permission: PERMISSIONS.VENDORS_VIEW },
      },
      {
        path: 'vendor-evaluation',
        loadChildren: () => import('./features/vendor-evaluation/vendor-evaluation.routes').then(m => m.VENDOR_EVALUATION_ROUTES),
        canActivate: [permissionGuard],
        data: { breadcrumb: 'Vendor Evaluation', title: 'Vendor Evaluation & Approval', icon: 'fact_check', permission: PERMISSIONS.VENDOR_EVALUATION_VIEW },
      },
      {
        path: 'purchase-orders',
        loadComponent: comingSoon,
        canActivate: [permissionGuard],
        data: { breadcrumb: 'Purchase Orders', title: 'Purchase Orders', icon: 'receipt_long', permission: PERMISSIONS.PO_VIEW },
      },
      {
        // Older RFQ emails linked here; the vendor's form lives under /vendor-rfqs.
        path: 'rfqs/:id/acknowledge',
        redirectTo: 'vendor-rfqs/:id/acknowledge',
      },
      {
        path: 'vendor-rfqs',
        loadChildren: () => import('./features/request-for-quotation/vendor/vendor-rfq.routes').then(m => m.VENDOR_RFQ_ROUTES),
        canActivate: [permissionGuard],
        data: { breadcrumb: 'Requests for Quotation', title: 'Requests for Quotation', icon: 'request_quote', permission: PERMISSIONS.RFQ_RESPOND },
      },
      {
        path: 'submit-quotations',
        loadChildren: () => import('./features/request-for-quotation/vendor/submit-quotation.routes').then(m => m.SUBMIT_QUOTATION_ROUTES),
        canActivate: [permissionGuard],
        data: { breadcrumb: 'Submit Quotation', title: 'Submit Quotation', icon: 'edit_note', permission: PERMISSIONS.RFQ_RESPOND },
      },
      {
        path: 'rfqs',
        loadChildren: () => import('./features/request-for-quotation/rfq.routes').then(m => m.RFQ_ROUTES),
        canActivate: [permissionGuard, projectContextGuard],
        data: { breadcrumb: 'RFQ', title: 'Requests for Quotation', icon: 'request_quote', permission: PERMISSIONS.RFQ_VIEW },
      },
      {
        path: 'bids',
        loadChildren: () => import('./features/bids/bids.routes').then(m => m.BIDS_ROUTES),
        canActivate: [permissionGuard, projectContextGuard],
        data: { breadcrumb: 'Bids', title: 'Bids', icon: 'gavel', permission: PERMISSIONS.BIDS_VIEW },
      },
      {
        path: 'bid-opening',
        loadChildren: () => import('./features/bid-opening/bid-opening.routes').then(m => m.BID_OPENING_ROUTES),
        canActivate: [permissionGuard, projectContextGuard],
        data: { breadcrumb: 'Bid Opening', title: 'Bid Opening', icon: 'lock_open', permission: PERMISSIONS.BID_OPENING_VIEW },
      },
      {
        path: 'warehouse',
        loadComponent: comingSoon,
        canActivate: [permissionGuard],
        data: { breadcrumb: 'Warehouse', title: 'Warehouse Management', icon: 'warehouse', permission: PERMISSIONS.WAREHOUSE_VIEW },
      },
      {
        path: 'qa',
        loadComponent: comingSoon,
        canActivate: [permissionGuard],
        data: { breadcrumb: 'QA / QC', title: 'Quality Assurance', icon: 'fact_check', permission: PERMISSIONS.QA_VIEW },
      },
      {
        path: 'reports',
        loadComponent: comingSoon,
        canActivate: [permissionGuard],
        data: { breadcrumb: 'Reports', title: 'Reports', icon: 'summarize', permission: PERMISSIONS.REPORTS_VIEW },
      },
      {
        path: 'analytics',
        loadComponent: comingSoon,
        canActivate: [permissionGuard],
        data: { breadcrumb: 'Analytics', title: 'Analytics', icon: 'insights', permission: PERMISSIONS.ANALYTICS_VIEW },
      },
      {
        path: 'admin',
        canActivate: [permissionGuard],
        data: { roles: ['OrganizationAdmin', 'SuperAdmin'], breadcrumb: 'Administration' },
        children: [
          {
            path: 'dashboard',
            loadComponent: () => import('./features/admin/admin-dashboard/admin-dashboard.component').then(m => m.AdminDashboardComponent),
            data: { breadcrumb: 'Dashboard' },
          },
          {
            path: 'users',
            loadComponent: () => import('./features/admin/users/user-list/user-list.component').then(m => m.UserListComponent),
            data: { breadcrumb: 'Manage Users', permission: PERMISSIONS.USERS_MANAGE },
          },
          {
            path: 'users/create',
            loadComponent: () => import('./features/admin/users/create-user/create-user.component').then(m => m.CreateUserComponent),
            data: { breadcrumb: 'Create User', permission: PERMISSIONS.USERS_MANAGE, mode: 'create' },
          },
          {
            path: 'users/:uguid/reset-password',
            loadComponent: () => import('./features/admin/users/reset-password/reset-password.component').then(m => m.ResetPasswordComponent),
            data: { breadcrumb: 'Reset Password', permission: PERMISSIONS.USERS_MANAGE },
          },
          {
            path: 'users/:uguid/edit',
            loadComponent: () => import('./features/admin/users/create-user/create-user.component').then(m => m.CreateUserComponent),
            data: { breadcrumb: 'Edit User', permission: PERMISSIONS.USERS_MANAGE, mode: 'edit' },
          },
          {
            path: 'organization/profile',
            loadComponent: () => import('./features/admin/organization-profile/organization-profile.component').then(m => m.OrganizationProfileComponent),
            data: { breadcrumb: 'Organization Settings', permission: PERMISSIONS.ORGANIZATION_MANAGE },
          },
          {
            path: 'roles',
            loadComponent: () => import('./features/role-master/role.component').then(m => m.RoleComponent),
            data: { breadcrumb: 'Role Master', permission: PERMISSIONS.ROLES_VIEW },
          },
          {
            path: 'bid-opening-authorizers',
            loadComponent: () => import('./features/bid-opening-authorizers/bid-opening-authorizers.component').then(m => m.BidOpeningAuthorizersComponent),
            data: { breadcrumb: 'Bid Opening Authorizers', permission: PERMISSIONS.BID_OPENING_AUTHORIZERS_VIEW },
          },
          {
            path: 'permissions',
            loadComponent: comingSoon,
            data: { breadcrumb: 'Permission Management', title: 'Permission Management', icon: 'lock_person', permission: PERMISSIONS.PERMISSIONS_MANAGE },
          },
          {
            path: 'departments',
            loadComponent: () => import('./features/department/department.component').then(m => m.DepartmentComponent),
            data: { breadcrumb: 'Department', permission: PERMISSIONS.DEPARTMENTS_VIEW },
          },
          {
            path: 'disciplines',
            loadComponent: () => import('./features/discipline/discipline.component').then(m => m.DisciplineComponent),
            data: { breadcrumb: 'Discipline', permission: PERMISSIONS.DISCIPLINES_VIEW },
          },
          {
            path: 'department-disciplines',
            loadComponent: () => import('./features/department-discipline/department-discipline.component').then(m => m.DepartmentDisciplineComponent),
            data: { breadcrumb: 'Department-Discipline Mapping', permission: PERMISSIONS.DEPARTMENT_DISCIPLINES_VIEW },
          },
          {
            path: 'activity',
            loadComponent: () => import('./features/activity/activity.component').then(m => m.ActivityComponent),
            data: { breadcrumb: 'Activity', permission: PERMISSIONS.ACTIVITIES_VIEW },
          },
          {
            path: 'industry-categories',
            loadComponent: () => import('./features/industry-category/industry-category.component').then(m => m.IndustryCategoryComponent),
            data: { breadcrumb: 'Industry Categories', permission: PERMISSIONS.INDUSTRY_CATEGORIES_VIEW },
          },
          {
            path: 'vendor-types',
            loadComponent: () => import('./features/vendor-type/vendor-type.component').then(m => m.VendorTypeComponent),
            data: { breadcrumb: 'Vendor Types', permission: PERMISSIONS.VENDOR_TYPES_VIEW },
          },
          {
            path: 'project-types',
            loadComponent: () => import('./features/project-type/project-type.component').then(m => m.ProjectTypeComponent),
            data: { breadcrumb: 'Project Types', permission: PERMISSIONS.PROJECT_TYPES_VIEW },
          },
          {
            path: 'wbs-cost-codes',
            loadComponent: () => import('./features/wbs-cost-code/wbs-cost-code.component').then(m => m.WbsCostCodeComponent),
            data: { breadcrumb: 'WBS', permission: PERMISSIONS.WBS_COST_CODES_VIEW },
          },
          {
            path: 'client-types',
            loadComponent: () => import('./features/client-type/client-type.component').then(m => m.ClientTypeComponent),
            data: { breadcrumb: 'Client Types', permission: PERMISSIONS.CLIENT_TYPES_VIEW },
          },
          {
            path: 'clients',
            loadChildren: () => import('./features/client/client.routes').then(m => m.CLIENT_ROUTES),
            data: { breadcrumb: 'Client Master', permission: PERMISSIONS.CLIENTS_VIEW },
          },
          {
            path: 'material-categories',
            loadComponent: () => import('./features/material-category/material-category.component').then(m => m.MaterialCategoryComponent),
            data: { breadcrumb: 'Material Categories', permission: PERMISSIONS.MATERIAL_CATEGORIES_VIEW },
          },
          {
            path: 'material-group',
            loadComponent: () => import('./features/material-group/material-group.component').then(m => m.MaterialGroupComponent),
            data: { breadcrumb: 'Material Groups', permission: PERMISSIONS.MATERIAL_GROUPS_VIEW },
          },
          {
            path: 'unit-of-measurements',
            loadComponent: () => import('./features/unit-of-measurement/unit-of-measurement.component').then(m => m.UnitOfMeasurementComponent),
            data: { breadcrumb: 'Unit of Measurements', permission: PERMISSIONS.UOM_VIEW },
          },
          {
            path: 'materials',
            loadChildren: () => import('./features/material/material.routes').then(m => m.MATERIAL_ROUTES),
            data: { breadcrumb: 'Material Master', permission: PERMISSIONS.MATERIALS_VIEW },
          },
          {
            path: 'service-groups',
            loadComponent: () => import('./features/service-group/service-group.component').then(m => m.ServiceGroupComponent),
            data: { breadcrumb: 'Service Groups', permission: PERMISSIONS.SERVICE_GROUPS_VIEW },
          },
          {
            path: 'user-project-mappings',
            loadComponent: () => import('./features/user-project-mapping/user-project-mapping.component').then(m => m.UserProjectMappingComponent),
            data: { breadcrumb: 'User–Project Mapping', permission: PERMISSIONS.USER_PROJECT_MAPPINGS_VIEW },
          },
          {
            path: 'service-group-users',
            loadComponent: () => import('./features/service-group-user/service-group-user.component').then(m => m.ServiceGroupUserComponent),
            data: { breadcrumb: 'Service Group User Assignment', permission: PERMISSIONS.SERVICE_GROUP_USERS_VIEW },
          },
          {
            path: 'api-keys',
            loadComponent: comingSoon,
            data: { breadcrumb: 'API Keys', title: 'API Keys', icon: 'vpn_key', permission: PERMISSIONS.SETTINGS_MANAGE },
          },
          {
            path: 'audit-logs',
            loadComponent: comingSoon,
            data: { breadcrumb: 'Audit Logs', title: 'Audit Logs', icon: 'history', permission: PERMISSIONS.AUDIT_VIEW },
          },
          {
            path: 'access',
            data: { breadcrumb: 'Access Management' },
            children: [
              { path: 'ad-groups', loadComponent: comingSoon, data: { breadcrumb: 'Active Directory Groups', title: 'Active Directory Groups', icon: 'groups', permission: PERMISSIONS.PERMISSIONS_MANAGE } },
              { path: 'activities', loadComponent: comingSoon, data: { breadcrumb: 'Activities', title: 'Activity Mapping', icon: 'timeline', permission: PERMISSIONS.ACTIVITIES_MANAGE } },
              { path: 'features', loadComponent: comingSoon, data: { breadcrumb: 'Features', title: 'Feature Mapping', icon: 'extension', permission: PERMISSIONS.FEATURES_MANAGE } },
              // Replaced by the User–Project Mapping master.
              { path: 'projects', redirectTo: '/admin/user-project-mappings', pathMatch: 'full' },
              { path: 'permission-matrix', loadComponent: comingSoon, data: { breadcrumb: 'Permission Matrix', title: 'Permission Matrix', icon: 'grid_view', permission: PERMISSIONS.PERMISSIONS_MANAGE } },
            ],
          },
          {
            path: 'settings',
            data: { breadcrumb: 'System Configuration' },
            children: [
              { path: 'application', loadComponent: comingSoon, data: { breadcrumb: 'Application Settings', title: 'Application Settings', icon: 'tune', permission: PERMISSIONS.SETTINGS_MANAGE } },
              { path: 'notifications', loadComponent: comingSoon, data: { breadcrumb: 'Notifications', title: 'Notification Settings', icon: 'notifications', permission: PERMISSIONS.SETTINGS_MANAGE } },
              { path: 'master-data', loadComponent: comingSoon, data: { breadcrumb: 'Master Data', title: 'Master Data', icon: 'dataset', permission: PERMISSIONS.SETTINGS_MANAGE } },
            ],
          },
          {
            path: 'security',
            data: { breadcrumb: 'Security' },
            children: [
              { path: 'database', loadComponent: comingSoon, data: { breadcrumb: 'Database Settings', title: 'Database Settings', icon: 'storage', permission: PERMISSIONS.SYSTEM_MANAGE } },
              { path: 'api', loadComponent: comingSoon, data: { breadcrumb: 'API Management', title: 'API Management', icon: 'api', permission: PERMISSIONS.SYSTEM_MANAGE } },
              { path: 'integration', loadComponent: comingSoon, data: { breadcrumb: 'Integration', title: 'Integration', icon: 'hub', permission: PERMISSIONS.SYSTEM_MANAGE } },
              { path: 'license', loadComponent: comingSoon, data: { breadcrumb: 'License Management', title: 'License Management', icon: 'verified', permission: PERMISSIONS.SYSTEM_MANAGE } },
            ],
          },
        ],
      },
      {
        path: 'manager',
        canActivate: [permissionGuard],
        data: { roles: ['DepartmentManager', 'DisciplineLead', 'ProjectManager', 'ProcurementManager', 'QAManager', 'WarehouseManager'], breadcrumb: 'Manager' },
        children: [
          {
            path: 'dashboard',
            loadComponent: () => import('./features/dashboard/dashboard.component').then(m => m.DashboardComponent),
            canActivate: [projectContextGuard],
            data: { breadcrumb: 'Dashboard' },
          },
        ],
      },
    ],
  },
  {
    path: 'forbidden',
    loadComponent: comingSoon,
    data: { title: 'Access Denied', icon: 'block', description: "You don't have permission to view this page." },
  },
  { path: '**', redirectTo: 'home' },
];
