import { useEffect, useMemo, useState } from 'react';
import { voiceIntent, type VoiceTargets } from '@shared/voice';
import { errorMessage } from '../lib/format';
import { useT } from '../lib/i18n';
import { store, useAppState } from '../lib/store';
import { intentText } from '../lib/voice';
import { Dialog } from './Dialog';

/** A request spoken through the dictation of the system, or typed. */
export function VoiceDialog({ onClose }: { onClose(): void }) {
  const t = useT();
  const sessions = useAppState((s) => s.sessions);
  const currentId = useAppState((s) => s.selectedId);
  const recent = useAppState((s) => s.recentFolders);
  const favorites = useAppState((s) => s.prefs.favoriteFolders);
  const agents = useAppState((s) => s.agents);
  const everywhere = useAppState((s) => s.prefs.voiceEverywhere);
  const isWindows = useAppState((s) => s.info.platform === 'win32');
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => void window.api.invoke('voice:dictate'), []);

  const targets = useMemo<VoiceTargets>(
    () => ({
      sessions: sessions.map((s) => ({ id: s.id, name: s.name, asking: Boolean(s.permission) })),
      currentId,
      folders: [...new Set([...favorites, ...recent, ...sessions.map((s) => s.cwd)])],
    }),
    [sessions, currentId, favorites, recent],
  );
  const intent = voiceIntent(text, targets);

  const run = async () => {
    if (!intent || busy) return;
    setBusy(true);
    setError('');
    try {
      if (intent.kind === 'send') {
        await window.api.invoke('voice:send', intent.sessionId, intent.text);
      } else if (intent.kind === 'new') {
        const latest = sessions.at(-1)?.profile;
        const profile = latest ?? agents.find((a) => a.usable)?.profile ?? 'claude-code';
        await window.api.invoke('voice:start', intent.folder, profile, intent.text);
      } else if (intent.kind !== 'open') {
        const ask = sessions.find((s) => s.id === intent.sessionId)?.permission;
        const outcome =
          ask &&
          (await window.api.invoke(
            'sessions:answerPermission',
            intent.sessionId,
            ask.id,
            intent.kind,
          ));
        if (outcome !== 'answered') throw new Error(t('permission.stale'));
      }
      if (intent.kind !== 'new') void store.select(intent.sessionId);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Dialog title={t('voice.title')} onClose={onClose}>
      <textarea
        data-autofocus
        className="voice-text"
        rows={4}
        aria-label={t('voice.field')}
        placeholder={t('voice.field')}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
          e.preventDefault();
          void run();
        }}
      />
      <p className="voice-intent" role="status" data-testid="voice-intent">
        {intent ? intentText(t, intent, targets) : text.trim() ? t('voice.nowhere') : ''}
        {intent && 'text' in intent && intent.text && <q>{intent.text}</q>}
      </p>
      <p className="muted">{t('voice.examples')}</p>
      <p className="muted">{t(isWindows ? 'voice.windows' : 'voice.other')}</p>
      <label className="check">
        <input
          type="checkbox"
          checked={everywhere}
          onChange={(e) =>
            void window.api.invoke('prefs:set', { voiceEverywhere: e.target.checked })
          }
        />
        <span>{t('voice.everywhere')}</span>
      </label>
      {error && (
        <p role="alert" className="error-text">
          {error}
        </p>
      )}
      <div className="dialog-actions">
        <button onClick={onClose}>{t('common.cancel')}</button>
        <button className="primary" disabled={!intent || busy} onClick={() => void run()}>
          {t('voice.confirm')}
        </button>
      </div>
    </Dialog>
  );
}
