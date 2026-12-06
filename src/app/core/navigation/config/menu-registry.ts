import { AppRole } from '../../../models/role.model';
import { MenuItem } from '../menu-item.model';
import { SUPER_ADMIN_MENU } from './super-admin-menu.config';
import { ADMIN_MENU } from './admin-menu.config';
import { MANAGER_MENU } from './manager-menu.config';
import { USER_MENU } from './user-menu.config';
import { PERMISSIONS } from '../../rbac/permissions.const';

/** External authorized bid openers: the Bid Opening screen and their own account. */
const BID_OPENER_MENU: MenuItem[] = [
  { id: 'bid-opening', label: 'Bid Opening', icon: 'lock_open', route: '/bid-opening', order: 0, permission: PERMISSIONS.BID_OPENING_VIEW },
  { id: 'authorized-user-security', label: 'Account Security', icon: 'shield_lock', route: '/authorized-user/security', order: 1, permission: PERMISSIONS.AUTHORIZED_USER_SECURITY },
  { id: 'preferences', label: 'Preferences', icon: 'tune', route: '/preferences', order: 2, permission: PERMISSIONS.PREFERENCES_VIEW },
];

const MANAGER_ROLES: AppRole[] = [
  'DepartmentManager',
  'DisciplineLead',
  'ProjectManager',
  'ProcurementManager',
  'QAManager',
  'WarehouseManager',
];

export const MENU_REGISTRY: Record<AppRole, MenuItem[]> = {
  SuperAdmin: SUPER_ADMIN_MENU,
  OrganizationAdmin: ADMIN_MENU,
  DepartmentManager: MANAGER_MENU,
  DisciplineLead: MANAGER_MENU,
  ProjectManager: MANAGER_MENU,
  ProcurementManager: MANAGER_MENU,
  QAManager: MANAGER_MENU,
  WarehouseManager: MANAGER_MENU,
  User: USER_MENU,
  BidOpener: BID_OPENER_MENU,
};

export function isManagerRole(role: AppRole): boolean {
  return MANAGER_ROLES.includes(role);
}
