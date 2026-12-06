import { ApplicationConfig, importProvidersFrom, inject, provideBrowserGlobalErrorListeners, provideEnvironmentInitializer } from '@angular/core';
import { provideRouter, withInMemoryScrolling, withViewTransitions } from '@angular/router';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { MsalModule } from '@azure/msal-angular';
import { routes } from './app.routes';
import { httpErrorInterceptor } from './core/interceptors/http-error.interceptor';
import { authInterceptor } from './interceptors/auth.interceptor';
import { projectContextInterceptor } from './core/project-context/project-context.interceptor';
import { MENU_DATA_SOURCE, StaticMenuDataSource } from './core/navigation/menu-data-source';
import { provideCharts, withDefaultRegisterables } from 'ng2-charts';
import { PreferencesService } from './core/services/preferences.service';
import { createMsalInstance, isEntraConfigured, msalGuardConfig, msalInterceptorConfig } from './core/auth/msal-config';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideAnimationsAsync(),
    provideRouter(
      routes,
      withInMemoryScrolling({ scrollPositionRestoration: 'top' }),
      withViewTransitions(),
    ),
    // projectContextInterceptor sends the active project (X-Project-Id) with every API call.
    provideHttpClient(withInterceptors([httpErrorInterceptor, authInterceptor, projectContextInterceptor])),
    { provide: MENU_DATA_SOURCE, useClass: StaticMenuDataSource },
    provideCharts(withDefaultRegisterables()),
    // Apply the signed-in user's preferences (theme, navigation colours, density, font size…) from the first page load.
    provideEnvironmentInitializer(() => { inject(PreferencesService); }),
    // Only registered once a real Azure AD app registration is configured —
    // PublicClientApplication requires a valid clientId to construct.
    ...(isEntraConfigured()
      ? [importProvidersFrom(MsalModule.forRoot(createMsalInstance(), msalGuardConfig, msalInterceptorConfig))]
      : []),
  ],
};
