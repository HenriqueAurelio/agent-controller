import { describe, expect, it } from 'vitest';
import { voiceIntent, type VoiceTargets } from '../../src/shared/voice';

const targets: VoiceTargets = {
  sessions: [
    { id: 'loja', name: 'Loja', asking: false },
    { id: 'api', name: 'Loja API', asking: true },
    { id: 'rel', name: 'Relatório', asking: false },
  ],
  currentId: 'loja',
  folders: ['C:\\w\\agent-controller', '/w/loja'],
};
const hear = (text: string, extra: Partial<VoiceTargets> = {}) =>
  voiceIntent(text, { ...targets, ...extra });

describe('voiceIntent', () => {
  it('sends to the session it names, in the words as they were said', () => {
    expect(hear('Manda para o relatório: rode os testes, por favor.')).toEqual({
      kind: 'send',
      sessionId: 'rel',
      text: 'rode os testes, por favor.',
    });
    expect(hear('responde pro Relatório que está ótimo')).toMatchObject({
      sessionId: 'rel',
      text: 'está ótimo',
    });
    expect(hear('tell Loja to run the tests')).toMatchObject({
      sessionId: 'loja',
      text: 'run the tests',
    });
  });

  it('takes the longest name', () => {
    expect(hear('manda para loja api, corrija o login')).toMatchObject({
      sessionId: 'api',
      text: 'corrija o login',
    });
  });

  it('opens a session', () => {
    expect(hear('Abre a sessão Relatório.')).toEqual({ kind: 'open', sessionId: 'rel' });
    expect(hear('open loja')).toEqual({ kind: 'open', sessionId: 'loja' });
  });

  it('answers the one that asks, and only when the phrase is an answer', () => {
    expect(hear('Permitir')).toEqual({ kind: 'allow', sessionId: 'api' });
    expect(hear('nega o pedido da loja api')).toEqual({ kind: 'deny', sessionId: 'api' });
    // A text that only starts like one goes to the agent, and answers nothing.
    expect(hear('negar o acesso do usuário sem login')).toEqual({
      kind: 'send',
      sessionId: 'loja',
      text: 'negar o acesso do usuário sem login',
    });
    // Two ask: one must be named.
    const both = targets.sessions.map((s) => ({ ...s, asking: s.id !== 'loja' }));
    expect(hear('permitir', { sessions: both })).toMatchObject({ kind: 'send' });
    expect(hear('permitir relatório', { sessions: both })).toEqual({
      kind: 'allow',
      sessionId: 'rel',
    });
  });

  it('starts a session in a known folder', () => {
    expect(hear('Nova sessão em agent controller: arrume o menu')).toEqual({
      kind: 'new',
      folder: 'C:\\w\\agent-controller',
      text: 'arrume o menu',
    });
    expect(hear('nova sessão na loja')).toEqual({ kind: 'new', folder: '/w/loja', text: '' });
  });

  it('anything else goes to the session in sight; with none, nothing is done', () => {
    expect(hear('abre o arquivo de configuração e explique')).toMatchObject({
      kind: 'send',
      sessionId: 'loja',
    });
    expect(hear('rode os testes', { currentId: null })).toBeNull();
    expect(hear('  ')).toBeNull();
  });
});
