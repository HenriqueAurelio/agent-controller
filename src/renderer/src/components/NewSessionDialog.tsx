import { useEffect, useState, type FormEvent } from 'react';
import type { AccountView } from '@shared/accounts';
import { AGENT_COMMAND_LIMIT, type AgentAvailability } from '@shared/agents';
import type { Translate } from '@shared/i18n';
import type { WorktreeOrigin } from '@shared/ipc';
import type { AgentProfileId, SessionView } from '@shared/session';
import { accountsOf, shortUse } from '../lib/accounts';
import { baseName, errorMessage } from '../lib/format';
import { useT } from '../lib/i18n';
import { store, useAppState } from '../lib/store';
import { useNow } from '../lib/now';
import { AccountRing } from './AccountRing';
import { ProviderIcon } from './ProviderIcon';
import { Dialog } from './Dialog';
import { FolderField } from './FolderField';

/** What a new session was asked for with. */
export interface NewSessionRequest {
  /** A folder dropped on the app. */
  cwd?: string;
  /** The group it was asked for from. */
  groupId?: string;
  /** The account it was asked for from. */
  accountId?: string;
}

/** What the dialog offers to run: an agent, in one of its accounts when it has any. */
interface Option {
  agent: AgentAvailability;
  account: AccountView | null;
}

interface Props {
  request: NewSessionRequest;
  onClose(): void;
  onCreated(session: SessionView): void;
}

/** A branch name out of a session name: `ac/` and the name, in the characters git takes. */
export function branchFor(name: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 50);
  return `ac/${slug || 'sessao'}`;
}

/** What keeps an agent from working as it should. One newer than tested is no such thing. */
function availabilityNote(t: Translate, agent: AgentAvailability): string | null {
  const { displayName: name, version = '' } = agent;
  if (agent.status === 'missing') {
    return t('agent.missing', { name, command: agent.installCommand });
  }
  if (agent.status === 'outdated') {
    return t('agent.outdated', { name, version, min: agent.minVersion });
  }
  return null;
}

export function NewSessionDialog({ request, onClose, onCreated }: Props) {
  const t = useT();
  const agents = useAppState((s) => s.agents);
  const defaultFolder = useAppState((s) => s.prefs.defaultFolder);
  const agentCommands = useAppState((s) => s.prefs.agentCommands);
  const sessions = useAppState((s) => s.sessions);
  const groups = useAppState((s) => s.groups);
  // With no folder asked for and none set as the initial one, the latest one used is offered.
  const [suggested] = useState(
    () => request.cwd || defaultFolder || (store.get().recentFolders[0] ?? ''),
  );
  const [name, setName] = useState(baseName(suggested));
  const [nameEdited, setNameEdited] = useState(false);
  const [cwd, setCwd] = useState(suggested);
  const accounts = useAppState((s) => s.accounts.accounts);
  const language = useAppState((s) => s.prefs.language);
  const [picked, setPicked] = useState<{ profile: AgentProfileId; accountId?: string } | null>(
    () => {
      const account = accounts.find((a) => a.id === request.accountId);
      return account ? { profile: account.profile, accountId: account.id } : null;
    },
  );
  const [command, setCommand] = useState('');
  const [groupId, setGroupId] = useState(request.groupId ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [moreOpen] = useState(Boolean(request.groupId));
  const now = useNow();
  // A copy of the repository (git worktree): only offered when the folder is in one.
  const [origin, setOrigin] = useState<WorktreeOrigin | null>(null);
  const [isolated, setIsolated] = useState(false);
  const [branch, setBranch] = useState('');
  const [branchEdited, setBranchEdited] = useState(false);
  const [baseBranch, setBaseBranch] = useState('');
  const [copies, setCopies] = useState<{ folder: string; setup: string } | null>(null);

  useEffect(() => {
    const folder = cwd.trim();
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (!folder) return setOrigin(null);
      void window.api
        .invoke('worktrees:inspect', folder)
        .then((found) => {
          if (cancelled) return;
          setOrigin(found);
          setBaseBranch((current) =>
            current && found.branches.includes(current) ? current : (found.branches[0] ?? ''),
          );
        })
        .catch(() => !cancelled && setOrigin(null));
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [cwd]);
  useEffect(() => {
    if (!isolated || copies) return;
    void window.api
      .invoke('worktrees:list')
      .then((info) => setCopies({ folder: info.folder, setup: info.setup }))
      .catch(() => {});
  }, [isolated, copies]);
  const canIsolate = origin?.repo === true && origin.branches.length > 0;
  const worktree = isolated && canIsolate;
  const shownBranch = branchEdited ? branch : branchFor(name || baseName(cwd));

  // The agent may have been installed since the app opened.
  useEffect(() => void store.detectAgents(true), []);

  // A command is found by the shell of the user: with one, the agent need not be on the PATH.
  const selectable = (agent: AgentAvailability) =>
    agent.usable || Boolean(command.trim() || agentCommands[agent.profile]);
  // One choice, not two: each account of an agent is an option, when it has more than one.
  const options = agents.flatMap((agent): Option[] => {
    const own = accountsOf(accounts, agent.profile);
    return own.length ? own.map((account) => ({ agent, account })) : [{ agent, account: null }];
  });
  // The account of the latest session, if it has something left, is likely the one wanted.
  const latest = sessions.at(-1)?.accountId;
  const option =
    options.find((o) =>
      picked
        ? o.agent.profile === picked.profile &&
          (o.account?.id ?? picked.accountId) === picked.accountId
        : o.account?.id === latest && o.account !== null && selectable(o.agent),
    ) ??
    options.find((o) => o.agent.profile === picked?.profile) ??
    options.find((o) => selectable(o.agent)) ??
    null;
  const chosen = option?.agent.profile ?? null;
  const account = option?.account ?? null;
  const chosenAgent = option?.agent;
  const canCreate = chosenAgent !== undefined && selectable(chosenAgent);
  // What runs when the field is left empty, and the commands other sessions of the agent use.
  const defaultCommand = chosen
    ? account?.command || agentCommands[chosen] || (chosenAgent?.executable ?? '')
    : '';
  const knownCommands = [
    ...new Set(sessions.filter((s) => s.profile === chosen && s.command).map((s) => s.command!)),
  ];

  const applyFolder = (folder: string) => {
    setCwd(folder);
    if (!nameEdited) setName(baseName(folder));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!chosen || !canCreate || busy) return;
    setBusy(true);
    setError(null);
    try {
      const session = await window.api.invoke('sessions:create', {
        name: name.trim() || baseName(cwd),
        cwd: cwd.trim(),
        profile: chosen,
        accountId: account?.id,
        command: command.trim() || undefined,
        ...(worktree && { worktree: { branch: shownBranch.trim(), base: baseBranch } }),
        // A group closed in the meantime is not one to go into.
        groupId: groups.some((g) => g.id === groupId) ? groupId : undefined,
      });
      onCreated(session);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Dialog title={t('shortcut.newSession')} onClose={onClose}>
      <form onSubmit={submit} className="form">
        <FolderField
          value={cwd}
          placeholder={t('newSession.folderPlaceholder')}
          onChange={applyFolder}
        />

        <label className="field">
          <span>{t('newSession.name')}</span>
          <input
            aria-label={t('newSession.name')}
            value={name}
            placeholder={t('newSession.namePlaceholder')}
            onChange={(e) => {
              setName(e.target.value);
              setNameEdited(true);
            }}
          />
        </label>

        <fieldset className="field">
          <legend>{t('newSession.agent')}</legend>
          <div className="profile-options">
            {options.map((item) => {
              const { agent, account: own } = item;
              const note = availabilityNote(t, agent);
              const use = own && shortUse(t, own, now, language);
              // The name of the agent goes along when the account does not say it.
              const title =
                own && accountsOf(accounts, agent.profile).length > 1
                  ? own.name
                  : agent.displayName;
              return (
                <label
                  key={own?.id ?? agent.profile}
                  className={`profile-option ${item === option ? 'chosen' : ''} ${selectable(agent) ? '' : 'disabled'}`}
                >
                  <input
                    type="radio"
                    name="profile"
                    value={own?.id ?? agent.profile}
                    disabled={!selectable(agent)}
                    checked={item === option}
                    onChange={() => setPicked({ profile: agent.profile, accountId: own?.id })}
                  />
                  {own ? <AccountRing account={own} /> : <ProviderIcon profile={agent.profile} />}
                  <span className="profile-name">
                    {title}
                    {title !== agent.displayName && (
                      <span className="profile-version"> {agent.displayName}</span>
                    )}
                    {agent.version && <span className="profile-version"> {agent.version}</span>}
                  </span>
                  {(own?.login || use) && (
                    <span className="profile-use">
                      {[own?.login, use].filter(Boolean).join(' · ')}
                    </span>
                  )}
                  {note && (
                    <span className={`profile-note ${selectable(agent) ? 'warning' : 'blocking'}`}>
                      {note}
                    </span>
                  )}
                </label>
              );
            })}
            {agents.length === 0 && <span className="muted">{t('newSession.detecting')}</span>}
          </div>
          {agents
            .filter((agent) => agent.status === 'newer-than-tested')
            .map((agent) => (
              <span key={agent.profile} className="muted">
                {t('agent.newer', {
                  name: agent.displayName,
                  version: agent.version ?? '',
                  tested: agent.lastTestedVersion,
                })}
              </span>
            ))}
        </fieldset>

        <details className="more-options" open={moreOpen}>
          <summary>{t('newSession.more')}</summary>
          <label className="field">
            <span>{t('newSession.command')}</span>
            <input
              aria-label={t('newSession.command')}
              className="command"
              value={command}
              placeholder={defaultCommand}
              maxLength={AGENT_COMMAND_LIMIT}
              spellCheck={false}
              list="known-commands"
              onChange={(e) => setCommand(e.target.value)}
            />
            <datalist id="known-commands">
              {knownCommands.map((known) => (
                <option key={known} value={known} />
              ))}
            </datalist>
            <span className="muted">
              {t('newSession.commandHint', { command: defaultCommand })}
            </span>
          </label>

          {canIsolate && (
            <fieldset className="field worktree-option">
              <label className="check">
                <input
                  type="checkbox"
                  checked={isolated}
                  onChange={(e) => setIsolated(e.target.checked)}
                />
                {t('newSession.worktree')}
              </label>
              <span className="muted">{t('newSession.worktreeHint')}</span>
              {isolated && (
                <div className="field-row">
                  <label className="field">
                    <span>{t('newSession.branch')}</span>
                    <input
                      aria-label={t('newSession.branch')}
                      className="command"
                      value={shownBranch}
                      spellCheck={false}
                      onChange={(e) => {
                        setBranch(e.target.value);
                        setBranchEdited(true);
                      }}
                    />
                  </label>
                  <label className="field">
                    <span>{t('newSession.base')}</span>
                    <select
                      aria-label={t('newSession.base')}
                      value={baseBranch}
                      onChange={(e) => setBaseBranch(e.target.value)}
                    >
                      {origin.branches.map((b) => {
                        // A branch of another session's copy: starting from it stacks the work.
                        const owner = sessions.find((s) => s.worktree?.branch === b);
                        return (
                          <option key={b} value={b}>
                            {owner
                              ? t('newSession.baseOfSession', { branch: b, name: owner.name })
                              : b}
                          </option>
                        );
                      })}
                    </select>
                  </label>
                </div>
              )}
              {isolated && copies && (
                <span className="muted">
                  {t('newSession.worktreeWhere', { folder: copies.folder })}
                  {copies.setup && ` ${t('newSession.worktreeSetup', { command: copies.setup })}`}
                </span>
              )}
            </fieldset>
          )}

          {groups.length > 0 && (
            <label className="field">
              <span>{t('newSession.group')}</span>
              <select
                aria-label={t('newSession.group')}
                value={groupId}
                onChange={(e) => setGroupId(e.target.value)}
              >
                <option value="">{t('newSession.noGroup')}</option>
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </details>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <div className="dialog-actions">
          <button type="button" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            className="primary"
            disabled={!canCreate || !cwd.trim() || busy || (worktree && !shownBranch.trim())}
          >
            {busy && worktree ? t('newSession.creatingCopy') : t('newSession.submit')}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
