import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { catchError, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { PROJECT_CONTEXT_ERRORS, PROJECT_CONTEXT_HEADER, RECORD_IN_OTHER_PROJECT } from './project-context.model';
import { ProjectContextService } from './project-context.service';
import { ProjectSwitchService } from './project-switch.service';

/**
 * Sends the active project with every call to our API, and handles the API's
 * project answers:
 * - the project is missing or no longer allowed (unassigned, closed): forget
 *   it and return the user to project selection;
 * - the record opened belongs to another of the user's projects: offer to
 *   switch to it (and stay on the record).
 */
export const projectContextInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(environment.apiUrl)) return next(req);
  const context = inject(ProjectContextService);
  const router = inject(Router);
  const snack = inject(MatSnackBar);
  const switcher = inject(ProjectSwitchService);

  const projectId = context.projectId();
  const outgoing = projectId && !req.headers.has(PROJECT_CONTEXT_HEADER)
    ? req.clone({ setHeaders: { [PROJECT_CONTEXT_HEADER]: projectId } })
    : req;

  return next(outgoing).pipe(
    catchError((error: unknown) => {
      if (!(error instanceof HttpErrorResponse) || error.status !== 403) return throwError(() => error);
      const code = error.error?.errorCode;
      if ((PROJECT_CONTEXT_ERRORS as readonly string[]).includes(code)) {
        context.clear();
        if (!router.url.startsWith('/select-project')) {
          void router.navigate(['/select-project'], { queryParams: { reason: 'unavailable' } });
        }
      } else if (code === RECORD_IN_OTHER_PROJECT && error.error?.project?.id) {
        const project = error.error.project as { id: string; name: string; code: string };
        // After the page's own error message, so this one (with its action) is the one left on screen.
        setTimeout(() => {
          snack.open(`This record belongs to ${project.name} (${project.code}).`, 'Switch project', {
            duration: 10000, panelClass: ['error-snackbar'],
          }).onAction().subscribe(() => void switcher.switchTo(project.id, { keepUrl: true }));
        });
      }
      return throwError(() => error);
    }),
  );
};
