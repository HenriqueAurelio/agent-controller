// Asking by voice (ADR 0040): the dictation of the system writes in the box of the app, and a key
// that works with the app behind other windows. Started by startApp.
import { execFile } from 'node:child_process';
import { globalShortcut } from 'electron';
import type { AppData } from '@core/store/appStore';

// Windows + H, as if the user pressed it: there is no other way to open the dictation of Windows.
const PRESS_WIN_H = `
$k = Add-Type -Name K -PassThru -MemberDefinition '[DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);'
$k::keybd_event(0x5B, 0, 1, [UIntPtr]::Zero); $k::keybd_event(0x48, 0, 0, [UIntPtr]::Zero)
$k::keybd_event(0x48, 0, 2, [UIntPtr]::Zero); $k::keybd_event(0x5B, 0, 3, [UIntPtr]::Zero)
`;

/** Opens the dictation of the system over the field that has the keyboard. False where there is none. */
export function startDictation(testMode: boolean): Promise<boolean> {
  if (process.platform !== 'win32' || testMode) return Promise.resolve(false);
  const encoded = Buffer.from(PRESS_WIN_H, 'utf16le').toString('base64');
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
      { windowsHide: true, timeout: 10_000 },
      (err) => resolve(!err),
    );
  });
}

/** Keeps the system-wide key as the preferences say. Returns what to call when they change. */
export function voiceKey(data: AppData, testMode: boolean, onPress: () => void): () => void {
  let current: string | null = null;
  return () => {
    const wanted = data.prefs.voiceEverywhere ? (data.prefs.shortcuts.voice[0] ?? null) : null;
    if (wanted === current || testMode) return;
    if (current) globalShortcut.unregister(current);
    current = null;
    try {
      if (wanted && globalShortcut.register(wanted, onPress)) current = wanted;
    } catch {
      // Not a key the system takes: it still works inside the app.
    }
  };
}
