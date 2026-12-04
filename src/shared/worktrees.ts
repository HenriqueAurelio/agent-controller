// The copies of repositories the app makes for sessions (ADR 0017), as the interface sees them.

/** What a folder offers to a session in a copy of its repository. */
export interface WorktreeOrigin {
  /** The folder is in a git repository: a copy can be made of it. */
  repo: boolean;
  /** The branch checked out there, which a copy starts from unless told otherwise. */
  current: string | null;
  /** The local branches, the checked-out one first. */
  branches: string[];
}

/** A copy of a repository the app made for a session. */
export interface WorktreeCopy {
  folder: string;
  repoRoot: string;
  branch: string | null;
  /** Bytes in the folder; `sizeComplete` false when it was too big to count all of it. */
  size: number;
  sizeComplete: boolean;
  /** Epoch milliseconds of the last change to the folder itself. */
  modifiedAt: number;
  /** The sessions that work in it. */
  sessions: string[];
}

export interface WorktreesInfo {
  /** Where new copies go: the one of the settings, or the default. */
  folder: string;
  defaultFolder: string;
  /** The setting itself: empty for the default. */
  configuredFolder: string;
  setup: string;
  /** Files of the repository copied into each new copy, one pattern per line. */
  copy: string;
  copies: WorktreeCopy[];
}
