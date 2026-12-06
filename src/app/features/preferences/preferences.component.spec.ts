import { vi } from 'vitest';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { of } from 'rxjs';
import { PreferencesComponent } from './preferences.component';
import { PreferencesService } from '../../core/services/preferences.service';
import { DEFAULT_PREFERENCES, UserPreferences } from '../../core/models/preferences.model';

function prefsMock(initial: Partial<UserPreferences> = {}) {
  const preferences = signal<UserPreferences>({ ...DEFAULT_PREFERENCES, ...initial });
  return {
    preferences,
    updatedAt: signal<string | null>(null),
    autoSaveState: signal('idle'),
    preview: vi.fn(),
    restore: vi.fn(),
    save: vi.fn(async (v: UserPreferences) => preferences.set({ ...v })),
    reset: vi.fn(async () => preferences.set({ ...DEFAULT_PREFERENCES })),
    queueAutoSave: vi.fn((v: Partial<UserPreferences>) => preferences.update((p) => ({ ...p, ...v }))),
  };
}

async function setup(prefs = prefsMock(), confirm = true) {
  TestBed.configureTestingModule({
    providers: [
      provideNoopAnimations(),
      { provide: PreferencesService, useValue: prefs },
      { provide: MatDialog, useValue: { open: vi.fn(() => ({ afterClosed: () => of(confirm) })) } },
      { provide: MatSnackBar, useValue: { open: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(PreferencesComponent);
  fixture.detectChanges();
  await fixture.whenStable();
  return { fixture, cmp: fixture.componentInstance, prefs };
}

describe('PreferencesComponent', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('previews a change without saving, then saves it', async () => {
    const { cmp, prefs } = await setup();
    cmp.set('navigationTheme', 'emerald');
    expect(prefs.preview).toHaveBeenCalledWith(expect.objectContaining({ navigationTheme: 'emerald' }));
    expect(prefs.queueAutoSave).not.toHaveBeenCalled();
    expect(cmp['dirty']()).toBe(true);
    await cmp.save();
    expect(prefs.save).toHaveBeenCalledWith(expect.objectContaining({ navigationTheme: 'emerald' }));
    expect(cmp['dirty']()).toBe(false);
  }, 20_000); // first test pays for compiling the tabbed page

  it('discards a preview, and restores it when leaving unsaved', async () => {
    const { fixture, cmp, prefs } = await setup();
    cmp.set('fontSize', 'large');
    cmp.discard();
    expect(prefs.restore).toHaveBeenCalledTimes(1);
    expect(cmp['draft']().fontSize).toBe('medium');
    cmp.set('highContrast', true);
    fixture.destroy();
    expect(prefs.restore).toHaveBeenCalledTimes(2);
  });

  it('auto-saves each change when Auto Save is on', async () => {
    const { cmp, prefs } = await setup(prefsMock({ autoSaveEnabled: true }));
    cmp.set('tableDensity', 'compact');
    expect(prefs.queueAutoSave).toHaveBeenCalledWith({ tableDensity: 'compact' });
    expect(prefs.preview).not.toHaveBeenCalled();
    expect(cmp['dirty']()).toBe(false);
  });

  it('turning Auto Save on saves what is on the page', async () => {
    const { cmp, prefs } = await setup();
    cmp.set('applicationTheme', 'dark');
    cmp.setAutoSave(true);
    expect(prefs.queueAutoSave).toHaveBeenCalledWith(expect.objectContaining({ autoSaveEnabled: true, applicationTheme: 'dark' }));
  });

  it('offers only the approved navigation themes (no colour picker)', async () => {
    const { fixture } = await setup();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('input[type="color"]')).toBeNull();
    expect(el.textContent).toContain('Auto save');
  });

  it('resets to the defaults after confirmation', async () => {
    const { cmp, prefs } = await setup(prefsMock({ navigationTheme: 'burgundy' }));
    await cmp.resetToDefault();
    expect(prefs.reset).toHaveBeenCalled();
    expect(cmp['draft']().navigationTheme).toBe('default');
    TestBed.resetTestingModule();
    const declined = await setup(prefsMock(), false);
    await declined.cmp.resetToDefault();
    expect(declined.prefs.reset).not.toHaveBeenCalled();
  });
});
