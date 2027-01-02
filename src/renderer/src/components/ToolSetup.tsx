// Installing what the app depends on, without leaving it (ADR 0042).
import { useEffect, useState, type ReactNode } from 'react';
import { SETUP_PAGE, type SetupState, type SetupTool } from '@shared/setup';
import { useT } from '../lib/i18n';

const openPage = (url: string) => void window.api.invoke('shell:openExternal', url);

/** The button that installs, and how it goes. `children` takes its place once it is done. */
export function ToolSetup({ tool, children }: { tool: SetupTool; children?: ReactNode }) {
  const t = useT();
  const [state, setState] = useState<SetupState | null>(null);
  useEffect(() => {
    let heard = false;
    const off = window.api.on('setup:changed', (changed, next) => {
      if (changed !== tool) return;
      heard = true;
      setState(next);
    });
    void window.api.invoke('setup:get').then((states) => !heard && setState(states[tool] ?? null));
    return off;
  }, [tool]);

  const start = () => void window.api.invoke('setup:start', tool);
  const step = state?.step;
  return (
    <div className="tool-setup" data-testid={`setup-${tool}`} data-step={step ?? 'idle'}>
      {(!step || step === 'failed') && (
        <>
          {step === 'failed' ? (
            <div role="alert">
              <p className="error-text">{t(`setup.${tool}.failed`)}</p>
              {state?.detail && <p className="muted">{state.detail}</p>}
            </div>
          ) : (
            <p className="muted">{t(`setup.${tool}.hint`)}</p>
          )}
          <div className="field-row">
            <button type="button" className="primary" onClick={start}>
              {t(step ? 'connect.retry' : `setup.${tool}.start`)}
            </button>
            <button type="button" onClick={() => openPage(SETUP_PAGE[tool])}>
              {t('setup.byHand')}
            </button>
          </div>
        </>
      )}
      <div role="status">
        {step === 'installing' && <p>{t('setup.installing')}</p>}
        {step === 'waiting' && (
          <>
            <p>
              <b>{t('connect.waiting')}</b>
            </p>
            <p className="muted">{t('setup.tailscale.waiting')}</p>
          </>
        )}
        {step === 'done' && (children ?? <p>{t(`setup.${tool}.done`)}</p>)}
      </div>
      {step === 'waiting' && (
        <div className="field-row">
          {state?.url && (
            <button type="button" onClick={() => openPage(state.url!)}>
              {t('connect.openAgain')}
            </button>
          )}
          <button type="button" onClick={() => void window.api.invoke('setup:cancel', tool)}>
            {t('common.cancel')}
          </button>
        </div>
      )}
    </div>
  );
}
