// The programs the app depends on and can install for the user (ADR 0042).
export type SetupTool = 'tailscale' | 'git';
export const SETUP_TOOLS: readonly SetupTool[] = ['tailscale', 'git'];

export type SetupStep = 'installing' | 'waiting' | 'done' | 'failed';

export interface SetupState {
  step: SetupStep;
  /** `waiting`: the page that authorizes this computer, once the program says it. */
  url: string | null;
  /** `failed`: what the program said, when it said something. */
  detail: string;
}

export type SetupStates = Partial<Record<SetupTool, SetupState>>;

/** Where to get each one by hand, when the app cannot install it. */
export const SETUP_PAGE: Record<SetupTool, string> = {
  tailscale: 'https://tailscale.com/download',
  git: 'https://git-scm.com/downloads',
};
