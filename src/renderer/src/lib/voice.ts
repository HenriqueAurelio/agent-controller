import type { Translate } from '@shared/i18n';
import type { VoiceIntent, VoiceTargets } from '@shared/voice';
import { baseName } from './format';

/** What is about to be done, in words: nothing heard is done without being shown. */
export function intentText(t: Translate, intent: VoiceIntent, targets: VoiceTargets): string {
  if (intent.kind === 'new') return t('voice.do.new', { folder: baseName(intent.folder) });
  const name = targets.sessions.find((s) => s.id === intent.sessionId)?.name ?? '';
  return t(`voice.do.${intent.kind}`, { name });
}
