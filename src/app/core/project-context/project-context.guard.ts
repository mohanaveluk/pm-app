import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../../services';
import { ProjectContextService } from './project-context.service';

/**
 * Project-scoped pages (requisitions, RFQs, bid opening, dashboards…): a
 * company user needs a confirmed active project, otherwise they go to project
 * selection and come back here afterwards. Vendors and external bid openers
 * keep their own flow and are let through (the API decides what they see).
 */
/** Project selection is for company users: vendors and external bid openers keep their own start page. */
export const internalUserGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  if (!auth.isExternal()) return true;
  return inject(Router).createUrlTree([auth.role() === 'BidOpener' ? '/authorized-user/security' : '/vendor-rfqs']);
};

export const projectContextGuard: CanActivateFn = async (_route, state) => {
  // Everything injected before the first await: inject() only works synchronously.
  const auth = inject(AuthService);
  const router = inject(Router);
  const context = inject(ProjectContextService);
  if (auth.isExternal()) return true;
  if (await context.ensure()) return true;
  return router.createUrlTree(['/select-project'], { queryParams: { returnUrl: state.url } });
};
