import { useEffect, useMemo, useState } from 'react';
import qrcode from 'qrcode-generator';
import {
  cleanOrigin,
  EMPTY_REMOTE_STATE,
  REMOTE_NETWORKS,
  type PairingCode,
  type RemoteNetwork,
  type RemoteSettings as Settings,
  type RemoteState,
} from '@shared/remote';
import { useT } from '../lib/i18n';
import { useAppState } from '../lib/store';
import { PhoneSettings } from './PhoneSettings';

const set = (remote: Settings) => void window.api.invoke('prefs:set', { remote });

/** "Phone": the sessions on it, the sessions that go on with the window closed, and the notices. */
export function RemoteSettings() {
  const t = useT();
  const remote = useAppState((s) => s.prefs.remote);
  const keepRunning = useAppState((s) => s.prefs.keepRunning);
  const language = useAppState((s) => s.prefs.language);
  const [state, setState] = useState<RemoteState>(EMPTY_REMOTE_STATE);
  const [code, setCode] = useState<PairingCode | null>(null);
  const [tunnel, setTunnel] = useState(remote.publicUrl);

  useEffect(() => {
    void window.api.invoke('remote:get').then(setState);
    return window.api.on('remote:changed', (next) => {
      // One more phone got in: the code was used.
      setState((current) => {
        if (next.devices.length > current.devices.length) setCode(null);
        return next;
      });
    });
  }, []);
  useEffect(() => {
    if (!code) return;
    const timer = setTimeout(() => setCode(null), Math.max(0, code.expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [code]);

  const patch = (change: Partial<Settings>) => {
    setCode(null);
    set({ ...remote, ...change });
  };
  const when = (at: number) =>
    new Intl.DateTimeFormat(language, { dateStyle: 'short', timeStyle: 'short' }).format(at);

  return (
    <div data-testid="remote-settings">
      <fieldset className="field">
        <legend>{t('remote.title')}</legend>
        <label className="check">
          <input
            type="checkbox"
            data-testid="remote-enabled"
            checked={remote.enabled}
            // Without the sessions going on, closing the window would leave the phone with nothing.
            onChange={(e) => {
              patch({ enabled: e.target.checked });
              if (e.target.checked) void window.api.invoke('prefs:set', { keepRunning: true });
            }}
          />
          <span>{t('remote.enable')}</span>
        </label>
        <p className="muted">{t('remote.hint')}</p>
        {remote.enabled && (
          <>
            <label className="field-inline">
              <span>{t('remote.network')}</span>
              <select
                data-testid="remote-network"
                value={remote.network}
                onChange={(e) => patch({ network: e.target.value as RemoteNetwork })}
              >
                {REMOTE_NETWORKS.map((network) => (
                  <option key={network} value={network}>
                    {t(`remote.network.${network}`)}
                    {state.networks.includes(network) ? '' : ` ${t('remote.notHere')}`}
                  </option>
                ))}
              </select>
            </label>
            <p className="muted">{t(`remote.about.${remote.network}`)}</p>
            {remote.network === 'tailscale' && !state.networks.includes('tailscale') && (
              <ol className="remote-steps" data-testid="tailscale-steps">
                <li>
                  {t('remote.tailscale.here')}{' '}
                  <button
                    type="button"
                    onClick={() =>
                      void window.api.invoke('shell:openExternal', 'https://tailscale.com/download')
                    }
                  >
                    {t('remote.tailscale.download')}
                  </button>
                </li>
                <li>{t('remote.tailscale.phone')}</li>
                <li>{t('remote.tailscale.then')}</li>
              </ol>
            )}
            {remote.network === 'local' && (
              <label className="field-inline">
                <span>{t('remote.tunnel')}</span>
                <input
                  value={tunnel}
                  placeholder="https://"
                  spellCheck={false}
                  onChange={(e) => setTunnel(e.target.value)}
                  onBlur={() => {
                    setTunnel(cleanOrigin(tunnel));
                    if (cleanOrigin(tunnel) !== remote.publicUrl) patch({ publicUrl: tunnel });
                  }}
                />
              </label>
            )}
            {state.problem && (
              <p role="alert" className="error-text">
                {t(`remote.problem.${state.problem}`, { port: remote.port })}
              </p>
            )}
            {state.url && !code && (
              <button
                className="primary"
                data-testid="remote-pair"
                onClick={() => void window.api.invoke('remote:pair').then(setCode)}
              >
                {t('remote.pair')}
              </button>
            )}
            {code && <Code code={code} />}
            {state.devices.length > 0 && (
              <ul className="remote-devices" aria-label={t('remote.devices')}>
                {state.devices.map((device) => (
                  <li key={device.id} data-testid="remote-device">
                    <span>
                      <b>{device.name}</b>{' '}
                      <small className="muted">
                        {t('remote.seen', { when: when(device.lastSeenAt) })}
                      </small>
                    </span>
                    <button onClick={() => void window.api.invoke('remote:revoke', device.id)}>
                      {t('remote.revoke')}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </fieldset>
      <fieldset className="field">
        <legend>{t('remote.background')}</legend>
        <label className="check">
          <input
            type="checkbox"
            data-testid="keep-running"
            checked={keepRunning}
            onChange={(e) => void window.api.invoke('prefs:set', { keepRunning: e.target.checked })}
          />
          <span>{t('remote.keepRunning')}</span>
        </label>
        <p className="muted">{t('remote.keepRunningHint')}</p>
        {keepRunning && (
          <button onClick={() => void window.api.invoke('app:quit')}>{t('remote.quit')}</button>
        )}
      </fieldset>
      <PhoneSettings />
    </div>
  );
}

function Code({ code }: { code: PairingCode }) {
  const t = useT();
  const image = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(code.url);
    qr.make();
    return qr.createDataURL(5, 20);
  }, [code.url]);
  return (
    <div className="remote-code">
      <img src={image} alt={t('remote.codeAlt')} />
      <div>
        <p>{t('remote.scan')}</p>
        <input
          readOnly
          data-testid="remote-url"
          aria-label={t('remote.link')}
          value={code.url}
          onFocus={(e) => e.currentTarget.select()}
        />
      </div>
    </div>
  );
}
