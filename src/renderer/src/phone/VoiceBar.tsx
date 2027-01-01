import { useState } from 'react';
import { voiceIntent, type VoiceTargets } from '@shared/voice';
import { intentText } from '../lib/voice';
import { post } from './api';
import { Composer } from './Composer';
import { usePhone } from './context';

/** A request for any session, spoken or typed: what was understood shows before it is done. */
export function VoiceBar() {
  const { state, t } = usePhone();
  const [text, setText] = useState('');
  const [problem, setProblem] = useState('');
  const targets: VoiceTargets = {
    sessions: state.sessions.map((s) => ({
      id: s.id,
      name: s.name,
      asking: Boolean(s.permission),
    })),
    // With one session there is no doubt about whom the text is for.
    currentId: state.sessions.length === 1 ? state.sessions[0]!.id : null,
    folders: state.folders,
  };
  const intent = voiceIntent(text, targets);

  const run = async () => {
    if (!intent) return;
    setProblem('');
    try {
      if (intent.kind === 'new') {
        const profile = state.sessions.at(-1)?.profile ?? state.agents[0];
        const { id } = await post<{ id: string }>('sessions', {
          folder: intent.folder,
          profile,
          ...(intent.text && { prompt: intent.text }),
        });
        location.hash = `s=${id}`;
        return;
      }
      const session = state.sessions.find((s) => s.id === intent.sessionId)!;
      if (intent.kind === 'send') {
        await post(`sessions/${session.id}/text`, { text: intent.text });
      } else if (intent.kind !== 'open') {
        await post(`sessions/${session.id}/answer`, {
          askId: session.permission?.id,
          choice: intent.kind,
        });
      }
      setText('');
      if (intent.kind === 'open' || intent.kind === 'send') location.hash = `s=${session.id}`;
    } catch (err) {
      setProblem((err as Error).message || t('phoneApp.failed'));
    }
  };

  return (
    <footer className="voice-bar">
      {(text.trim() || problem) && (
        <small className="note" role="status">
          {problem || (intent ? intentText(t, intent, targets) : t('voice.nowhere'))}
        </small>
      )}
      <Composer value={text} onChange={setText} label={t('voice.field')} rows={1} onSend={run} />
    </footer>
  );
}
