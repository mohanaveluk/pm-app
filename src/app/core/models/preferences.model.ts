/** Mirrors pm-api user-preferences (approved values only). */
export type NavigationThemeId =
  | 'default' | 'classic-navy' | 'royal-blue' | 'ocean-blue' | 'slate' | 'emerald' | 'burgundy' | 'charcoal' | 'indigo';
export type ApplicationTheme = 'light' | 'dark' | 'system';
export type DateFormat = 'MM/DD/YYYY' | 'DD/MM/YYYY' | 'YYYY-MM-DD';
export type TimeFormat = '12h' | '24h';
export type LandingPage = 'dashboard' | 'projects' | 'my-projects';
export type TableDensity = 'compact' | 'comfortable' | 'spacious';
export type SidebarBehavior = 'expanded' | 'collapsed' | 'remember';
export type FontSize = 'small' | 'medium' | 'large';

export interface UserPreferences {
  autoSaveEnabled: boolean;
  navigationTheme: NavigationThemeId;
  applicationTheme: ApplicationTheme;
  language: string;
  dateFormat: DateFormat;
  timeFormat: TimeFormat;
  timeZone: string;
  defaultLandingPage: LandingPage;
  defaultPageSize: number;
  tableDensity: TableDensity;
  sidebarBehavior: SidebarBehavior;
  inAppNotifications: boolean;
  emailNotifications: boolean;
  assignmentNotifications: boolean;
  approvalNotifications: boolean;
  rfqNotifications: boolean;
  bidOpeningNotifications: boolean;
  reminderNotifications: boolean;
  fontSize: FontSize;
  reducedMotion: boolean;
  highContrast: boolean;
}

export interface UserPreferencesResponse extends UserPreferences {
  updatedAt: string | null;
  isDefault: boolean;
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  autoSaveEnabled: false,
  navigationTheme: 'default',
  applicationTheme: 'system',
  language: 'en',
  dateFormat: 'DD/MM/YYYY',
  timeFormat: '12h',
  timeZone: 'UTC',
  defaultLandingPage: 'dashboard',
  defaultPageSize: 25,
  tableDensity: 'comfortable',
  sidebarBehavior: 'remember',
  inAppNotifications: true,
  emailNotifications: true,
  assignmentNotifications: true,
  approvalNotifications: true,
  rfqNotifications: true,
  bidOpeningNotifications: true,
  reminderNotifications: true,
  fontSize: 'medium',
  reducedMotion: false,
  highContrast: false,
};

/**
 * The named colour themes — the only choices (no colour picker). A theme
 * colours the navigation, the header and the application's accent (buttons,
 * links, tabs, selections, page banners and a tint of the page background).
 * The colours here are for the picker preview; the theme itself is the
 * `.nav-theme-<id>` CSS variables in styles.scss — keep the two in step.
 */
export interface NavigationThemePreset {
  id: NavigationThemeId;
  name: string;
  navBackground: string;
  navText: string;
  headerBackground: string;
  /** Accent of buttons, links and selections across the application. */
  accent: string;
}

export const NAVIGATION_THEMES: readonly NavigationThemePreset[] = [
  { id: 'default', name: 'Default', navBackground: '#FFFFFF', navText: '#1F2937', headerBackground: '#FFFFFF', accent: '#1976D2' },
  { id: 'classic-navy', name: 'Classic Navy', navBackground: '#0F2747', navText: '#FFFFFF', headerBackground: '#FFFFFF', accent: '#1D4E89' },
  { id: 'royal-blue', name: 'Royal Blue', navBackground: '#1E40AF', navText: '#FFFFFF', headerBackground: '#FFFFFF', accent: '#1E40AF' },
  { id: 'ocean-blue', name: 'Ocean Blue', navBackground: '#075985', navText: '#FFFFFF', headerBackground: '#F8FAFC', accent: '#0369A1' },
  { id: 'slate', name: 'Slate', navBackground: '#334155', navText: '#FFFFFF', headerBackground: '#FFFFFF', accent: '#475569' },
  { id: 'emerald', name: 'Emerald', navBackground: '#065F46', navText: '#FFFFFF', headerBackground: '#FFFFFF', accent: '#047857' },
  { id: 'burgundy', name: 'Burgundy', navBackground: '#800020', navText: '#FFFFFF', headerBackground: '#FFFFFF', accent: '#9B1B30' },
  { id: 'charcoal', name: 'Charcoal', navBackground: '#27272A', navText: '#FFFFFF', headerBackground: '#FFFFFF', accent: '#3F3F46' },
  { id: 'indigo', name: 'Indigo', navBackground: '#3730A3', navText: '#FFFFFF', headerBackground: '#FFFFFF', accent: '#4338CA' },
];

export const LANDING_ROUTES: Record<LandingPage, string> = {
  dashboard: '',
  projects: '/projects',
  'my-projects': '/projects',
};
