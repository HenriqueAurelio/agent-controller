// The window of the app: opening it, what closing it means, and the icon that stays when the
// sessions go on without it (ADR 0038). Used by startApp.
import { app, dialog, Menu, Tray, nativeImage, type BrowserWindow } from 'electron';
import { getProfile } from '@core/agents';
import type { SessionManager } from '@core/sessions/SessionManager';
import type { AppData } from '@core/store/appStore';
import { translate, type MessageKey, type MessageParams } from '@shared/i18n';
import { showNotice } from './notifications';
import { applicationIcon, createMainWindow, saveWindowState } from './window';

export interface MainWindowOptions {
  data: AppData;
  manager: SessionManager;
  testMode: boolean;
  /** A file of the panel with edits that are not saved. */
  unsavedFile(): string | null;
  /** Ends every agent and the app. */
  shutdown(): void;
  /** The page of a window that just opened. */
  onOpened(window: BrowserWindow): void;
}

export class MainWindow {
  private window: BrowserWindow | null = null;
  private tray: Tray | null = null;
  private closing = false;
  /** Told once per run: who chose it knows, who forgot finds out. */
  private told = false;

  constructor(private readonly options: MainWindowOptions) {}

  private readonly t = (key: MessageKey, params?: MessageParams) =>
    translate(this.options.data.prefs.language, key, params);

  get(): BrowserWindow | null {
    return this.window && !this.window.isDestroyed() ? this.window : null;
  }

  get isFocused(): boolean {
    return this.get()?.isFocused() === true;
  }

  /** In front, opened again if it was closed with the sessions going on. */
  show(): void {
    if (this.closing) return;
    const window = this.get();
    if (!window) {
      this.open();
      return;
    }
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
  }

  open(): void {
    const { data, manager } = this.options;
    const window = createMainWindow(data.window);
    this.window = window;
    window.on('focus', () => manager.setWindowFocused(true));
    window.on('blur', () => manager.setWindowFocused(false));
    manager.setWindowFocused(window.isFocused());
    window.on('close', (event) => this.onClose(event, window));
    window.on('closed', () => {
      if (this.window === window) this.window = null;
    });
    this.options.onOpened(window);
    this.updateTray();
  }

  private onClose(event: Electron.Event, window: BrowserWindow): void {
    if (this.closing) return;
    const { data, manager } = this.options;
    if (!this.mayLeaveEdits()) {
      event.preventDefault();
      return;
    }
    if (data.prefs.keepRunning) {
      // The page goes, and its memory with it; the sessions stay in this process.
      saveWindowState(window, data.window);
      manager.setWindowFocused(false);
      manager.detachAll();
      this.tell();
      return;
    }
    event.preventDefault();
    this.quit(false);
  }

  private mayLeaveEdits(): boolean {
    const file = this.options.unsavedFile();
    return (
      !file ||
      this.confirm(
        this.t('main.close.unsaved'),
        this.t('main.close.unsavedDetail', { file }),
        this.t('main.close.discard'),
      )
    );
  }

  /** Ends the app, asking first when agents are running. */
  quit(checkEdits = true): void {
    if (this.closing || (checkEdits && !this.mayLeaveEdits())) return;
    const running = this.options.manager.runningSessions();
    if (
      running.length > 0 &&
      !this.confirm(
        running.length === 1
          ? this.t('main.close.runningOne')
          : this.t('main.close.runningMany', { count: running.length }),
        running.map((s) => `• ${s.name} (${getProfile(s.profile).displayName})`).join('\n'),
        this.t('app.closeSession.confirm'),
      )
    ) {
      return;
    }
    this.closing = true;
    this.get()?.hide();
    this.tray?.destroy();
    this.tray = null;
    this.options.shutdown();
  }

  /**
   * A yes/no question before closing. In test mode there is nobody to answer a native dialog:
   * the answer comes from AGENT_CONTROLLER_TEST_DIALOGS (default: yes) and the question is
   * recorded, so the tests can check that it was asked.
   */
  private confirm(message: string, detail: string, yes: string): boolean {
    if (this.options.testMode) {
      const asked = ((globalThis as Record<string, unknown>).__closeQuestions ??= []) as string[];
      asked.push(`${message}\n${detail}`);
      return process.env.AGENT_CONTROLLER_TEST_DIALOGS !== 'cancel';
    }
    const question = {
      type: 'warning' as const,
      buttons: [yes, this.t('common.cancel')],
      defaultId: 1,
      cancelId: 1,
      title: this.t('main.close.title'),
      message,
      detail,
    };
    const window = this.get();
    const choice = window
      ? dialog.showMessageBoxSync(window, question)
      : dialog.showMessageBoxSync(question);
    return choice === 0;
  }

  private tell(): void {
    if (this.told || this.options.testMode) return;
    this.told = true;
    showNotice(
      'background-mode',
      { title: app.getName(), body: this.t('main.background.notice'), silent: true },
      () => this.show(),
    );
  }

  /** The icon by the clock, there while closing the window does not end the app. */
  updateTray(): void {
    // The tests run with no desktop to hold an icon.
    if (this.options.testMode || this.closing) return;
    if (!this.options.data.prefs.keepRunning) {
      this.tray?.destroy();
      this.tray = null;
      return;
    }
    if (!this.tray) {
      const image = nativeImage.createFromPath(applicationIcon());
      try {
        this.tray = new Tray(image.resize({ width: 32, height: 32 }));
      } catch (err) {
        // Some Linux desktops have no place for it: opening the app again brings the window.
        console.error('Sem ícone na bandeja:', err);
        return;
      }
      this.tray.on('click', () => this.show());
    }
    this.tray.setToolTip(app.getName());
    this.tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: this.t('main.background.open'), click: () => this.show() },
        { type: 'separator' },
        { label: this.t('main.background.quit'), click: () => this.quit() },
      ]),
    );
  }
}
