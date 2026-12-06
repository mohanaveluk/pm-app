import { CanDeactivateFn } from '@angular/router';
import { Observable } from 'rxjs';

/** Editors guarded by `unsavedChangesGuard` own their confirmation prompt. */
export interface HasUnsavedChanges {
  /** False when the component wants to block navigation. */
  canDeactivate(): boolean | Observable<boolean> | Promise<boolean>;
}

/**
 * Asks before leaving an editor with unsaved work — another page, or a project
 * switch from the header (which leaves the page before it changes project).
 */
export const unsavedChangesGuard: CanDeactivateFn<HasUnsavedChanges> = (component) =>
  component?.canDeactivate ? component.canDeactivate() : true;
