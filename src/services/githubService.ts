/**
 * GitHub REST API Service
 * Handles direct repository querying, Git Tree recursive auto-discovery,
 * fast single-commit Git Data API operations, and direct file commits using PATs.
 */

import { FolderNode, QuizItem, DeleteItemTarget, CreatorSupportConfig } from '../types';

export interface GitHubConfig {
  owner: string;
  repo: string;
  branch: string;
  token: string;
}

const STORAGE_KEYS = {
  OWNER: 'gh_owner',
  REPO: 'gh_repo',
  BRANCH: 'gh_branch',
  TOKEN: 'gh_token',
};

// Default fallback repository if none is configured
export const DEFAULT_GH_CONFIG: GitHubConfig = {
  owner: 'panicconandoyle-ctrl',
  repo: 'Nihrantz-Quiz',
  branch: 'main',
  token: '',
};

// Reserved application directories that must never be overwritten or treated as quiz folders
export const RESERVED_APP_DIRS = new Set([
  'src',
  'public',
  'dist',
  '.github',
  'node_modules',
  'assets',
]);

const IGNORED_PREFIXES = ['src/', 'public/', 'dist/', '.github/', 'node_modules/', 'assets/'];

interface GitTreeEntry {
  path: string;
  mode: string;
  type: 'tree' | 'blob';
  sha: string;
  size?: number;
  url: string;
}

interface GitTreeChangeEntry {
  path: string;
  mode: '100644' | '100755';
  type: 'blob';
  sha?: string | null;
  content?: string;
}

interface CachedRepoState {
  repoKey: string;
  commitSha: string;
  treeSha: string;
  entries: GitTreeEntry[];
  rootFolder: FolderNode;
  timestamp: number;
}

// In-memory cache to skip redundant tree downloads when head SHA is unchanged
let memoryTreeCache: CachedRepoState | null = null;

function getRepoKey(cfg: GitHubConfig): string {
  return `${cfg.owner}/${cfg.repo}@${cfg.branch || 'main'}`;
}

function getTreeStorageKey(cfg: GitHubConfig): string {
  return `winquiz_tree_cache_v2_${cfg.owner}_${cfg.repo}_${cfg.branch || 'main'}`;
}

/**
 * Encode each segment of a GitHub repo path safely for REST API URLs
 */
function encodeGitHubPath(path: string): string {
  return path
    .replace(/^\/+|\/+$/g, '')
    .split('/')
    .filter(Boolean)
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

/**
 * Retrieve cached GitHub folder tree from localStorage for instant initial paint
 */
export function getCachedGitHubTree(config?: GitHubConfig): FolderNode | null {
  const cfg = config || getStoredGithubConfig();
  if (memoryTreeCache && memoryTreeCache.repoKey === getRepoKey(cfg)) {
    return memoryTreeCache.rootFolder;
  }
  try {
    const raw = localStorage.getItem(getTreeStorageKey(cfg));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.rootFolder) {
      return parsed.rootFolder as FolderNode;
    }
  } catch (e) {}
  return null;
}

/**
 * Clear in-memory and localStorage tree cache (e.g. when switching repos)
 */
export function clearGitHubTreeCache(config?: GitHubConfig): void {
  memoryTreeCache = null;
  if (config) {
    try {
      localStorage.removeItem(getTreeStorageKey(config));
    } catch (e) {}
  }
}

function saveTreeSnapshot(cfg: GitHubConfig, state: CachedRepoState): void {
  memoryTreeCache = state;
  try {
    localStorage.setItem(
      getTreeStorageKey(cfg),
      JSON.stringify({
        commitSha: state.commitSha,
        treeSha: state.treeSha,
        rootFolder: state.rootFolder,
        timestamp: state.timestamp,
      })
    );
  } catch (e) {
    // Ignore storage quota errors
  }
}

export function getStoredGithubConfig(): GitHubConfig {
  try {
    const storedOwner = localStorage.getItem(STORAGE_KEYS.OWNER);
    const storedRepo = localStorage.getItem(STORAGE_KEYS.REPO);

    // If unset or matching legacy dummy values or previous repo, migrate to official new repo
    const owner = (storedOwner && storedOwner !== 'google-ai-studio' && storedOwner !== 'Nihrantz')
      ? storedOwner
      : DEFAULT_GH_CONFIG.owner;

    const repo = (storedRepo && storedRepo !== 'winquiz-portal' && storedRepo !== 'Nihrantz-Quiz-Explorer')
      ? storedRepo
      : DEFAULT_GH_CONFIG.repo;

    // Keep localStorage in sync if previously had old repo or old owner
    if (storedRepo === 'Nihrantz-Quiz-Explorer' || storedRepo === 'winquiz-portal') {
      localStorage.setItem(STORAGE_KEYS.REPO, DEFAULT_GH_CONFIG.repo);
    }
    if (storedOwner === 'google-ai-studio' || storedOwner === 'Nihrantz') {
      localStorage.setItem(STORAGE_KEYS.OWNER, DEFAULT_GH_CONFIG.owner);
    }

    return {
      owner,
      repo,
      branch: localStorage.getItem(STORAGE_KEYS.BRANCH) || DEFAULT_GH_CONFIG.branch,
      token: localStorage.getItem(STORAGE_KEYS.TOKEN) || '',
    };
  } catch (e) {
    return { ...DEFAULT_GH_CONFIG };
  }
}

export function saveGithubConfig(config: GitHubConfig): void {
  try {
    localStorage.setItem(STORAGE_KEYS.OWNER, config.owner.trim());
    localStorage.setItem(STORAGE_KEYS.REPO, config.repo.trim());
    localStorage.setItem(STORAGE_KEYS.BRANCH, config.branch.trim() || 'main');
    if (config.token) {
      localStorage.setItem(STORAGE_KEYS.TOKEN, config.token.trim());
    } else {
      localStorage.removeItem(STORAGE_KEYS.TOKEN);
    }
    memoryTreeCache = null;
  } catch (e) {}
}

export function clearGithubConfig(): void {
  try {
    localStorage.removeItem(STORAGE_KEYS.OWNER);
    localStorage.removeItem(STORAGE_KEYS.REPO);
    localStorage.removeItem(STORAGE_KEYS.BRANCH);
    localStorage.removeItem(STORAGE_KEYS.TOKEN);
    memoryTreeCache = null;
  } catch (e) {}
}

export function hasAdminToken(): boolean {
  try {
    const token = localStorage.getItem(STORAGE_KEYS.TOKEN);
    return !!token && token.trim().length > 0;
  } catch (e) {
    return false;
  }
}

/**
 * UTF-8 safe Base64 encoder for GitHub REST API Content parameter
 */
export function utf8ToBase64(str: string): string {
  return btoa(unescape(encodeURIComponent(str)));
}

/**
 * Base64 to UTF-8 decoder
 */
export function base64ToUtf8(str: string): string {
  return decodeURIComponent(escape(atob(str)));
}

function buildApiHeaders(token?: string, jsonBody = false): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github.v3+json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (jsonBody) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}

/**
 * Fetch both latest commit SHA and base tree SHA in ONE single cache-busted request.
 */
async function getBranchHead(
  cfg: GitHubConfig
): Promise<{ ok: true; commitSha: string; treeSha: string } | { ok: false; error: string }> {
  const branch = encodeURIComponent(cfg.branch || 'main');
  const url = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/commits/${branch}?t=${Date.now()}`;
  const res = await fetch(url, { headers: buildApiHeaders(cfg.token) });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    return { ok: false, error: err.message || `Failed to fetch branch head (${res.status})` };
  }
  const data = await res.json();
  const commitSha = data?.sha;
  const treeSha = data?.commit?.tree?.sha;
  if (!commitSha || !treeSha) {
    return { ok: false, error: 'GitHub branch head response missing commit or tree SHA.' };
  }
  return { ok: true, commitSha, treeSha };
}

/**
 * Fetch the recursive Git tree for a specific immutable treeSha (uses in-memory cache if matching).
 */
async function getRecursiveTreeEntries(
  cfg: GitHubConfig,
  treeSha: string
): Promise<{ ok: true; entries: GitTreeEntry[]; treeSha: string } | { ok: false; error: string }> {
  const repoKey = getRepoKey(cfg);
  if (memoryTreeCache && memoryTreeCache.repoKey === repoKey && memoryTreeCache.treeSha === treeSha) {
    return { ok: true, entries: memoryTreeCache.entries, treeSha };
  }

  const url = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/git/trees/${treeSha}?recursive=1`;
  const res = await fetch(url, { headers: buildApiHeaders(cfg.token) });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    return { ok: false, error: err.message || `Failed to fetch Git tree (${res.status})` };
  }
  const data = await res.json();
  if (!Array.isArray(data.tree)) {
    return { ok: false, error: 'Unexpected Git tree payload from GitHub.' };
  }
  return { ok: true, entries: data.tree as GitTreeEntry[], treeSha: data.sha || treeSha };
}

/**
 * Atomic single-commit helper using GitHub Git Data API.
 * Applies any number of file creates, updates, moves, renames, or deletions in ONE commit (3 write requests).
 */
async function commitGitTreeChanges(
  cfg: GitHubConfig,
  baseCommitSha: string,
  baseTreeSha: string,
  treeEntries: GitTreeChangeEntry[],
  commitMessage: string
): Promise<{ success: boolean; commitSha?: string; treeSha?: string; commitUrl?: string; error?: string }> {
  const branch = cfg.branch || 'main';
  const headers = buildApiHeaders(cfg.token, true);

  // 1. Create new tree
  const newTreeRes = await fetch(`https://api.github.com/repos/${cfg.owner}/${cfg.repo}/git/trees`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      base_tree: baseTreeSha,
      tree: treeEntries,
    }),
  });
  if (!newTreeRes.ok) {
    const err = await newTreeRes.json().catch(() => ({}));
    return { success: false, error: err.message || `Failed to create Git tree (${newTreeRes.status})` };
  }
  const newTreeData = await newTreeRes.json();
  const newTreeSha: string = newTreeData.sha;

  // 2. Create single commit
  const newCommitRes = await fetch(`https://api.github.com/repos/${cfg.owner}/${cfg.repo}/git/commits`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      message: commitMessage,
      tree: newTreeSha,
      parents: [baseCommitSha],
    }),
  });
  if (!newCommitRes.ok) {
    const err = await newCommitRes.json().catch(() => ({}));
    return { success: false, error: err.message || `Failed to create Git commit (${newCommitRes.status})` };
  }
  const newCommitData = await newCommitRes.json();
  const newCommitSha: string = newCommitData.sha;

  // 3. Fast-forward branch ref
  const patchRes = await fetch(
    `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/git/refs/heads/${encodeURIComponent(branch)}`,
    {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ sha: newCommitSha, force: false }),
    }
  );
  if (!patchRes.ok) {
    const err = await patchRes.json().catch(() => ({}));
    return { success: false, error: err.message || `Failed to update branch ref (${patchRes.status})` };
  }

  // Invalidate stale memory cache (the caller will refresh directly with newTreeSha)
  if (memoryTreeCache && memoryTreeCache.repoKey === getRepoKey(cfg)) {
    memoryTreeCache = null;
  }

  return {
    success: true,
    commitSha: newCommitSha,
    treeSha: newTreeSha,
    commitUrl: `https://github.com/${cfg.owner}/${cfg.repo}/commit/${newCommitSha}`,
  };
}

/**
 * Commit a file directly to GitHub repository using REST API PUT.
 * Pass knownSha when updating an existing file to skip the extra GET round-trip.
 */
export async function commitFileToGitHub(
  folderPath: string,
  filename: string,
  content: string,
  commitMessage: string,
  config?: GitHubConfig,
  knownSha?: string
): Promise<{ success: boolean; commitUrl?: string; error?: string; sha?: string }> {
  const cfg = config || getStoredGithubConfig();

  if (!cfg.token) {
    return { success: false, error: 'GitHub Personal Access Token is required to commit files to GitHub.' };
  }

  const cleanFolder = folderPath.replace(/^\/+|\/+$/g, '');
  const cleanFilename = filename.replace(/^\/+|\/+$/g, '');
  const fullPath = cleanFolder ? `${cleanFolder}/${cleanFilename}` : cleanFilename;
  const encodedPath = encodeGitHubPath(fullPath);

  const url = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${encodedPath}`;
  const base64Content = utf8ToBase64(content);

  const fetchExistingSha = async (): Promise<string | undefined> => {
    try {
      const checkRes = await fetch(
        `${url}?ref=${encodeURIComponent(cfg.branch || 'main')}&t=${Date.now()}`,
        { headers: buildApiHeaders(cfg.token) }
      );
      if (checkRes.ok) {
        const existingData = await checkRes.json();
        return existingData.sha;
      }
    } catch (e) {}
    return undefined;
  };

  let existingSha: string | undefined = knownSha;
  if (!existingSha) {
    // Check in-memory tree cache first to avoid an extra HTTP GET round-trip!
    if (memoryTreeCache && memoryTreeCache.repoKey === getRepoKey(cfg)) {
      const cachedBlob = memoryTreeCache.entries.find((e) => e.type === 'blob' && e.path === fullPath);
      if (cachedBlob) {
        existingSha = cachedBlob.sha;
      }
    } else {
      existingSha = await fetchExistingSha();
    }
  }

  const putFile = async (sha?: string) => {
    const payload: Record<string, unknown> = {
      message: commitMessage || `Add ${cleanFilename} quiz via Nihrantz Quiz Explorer`,
      content: base64Content,
      branch: cfg.branch || 'main',
    };
    if (sha) {
      payload.sha = sha;
    }
    return fetch(url, {
      method: 'PUT',
      headers: buildApiHeaders(cfg.token, true),
      body: JSON.stringify(payload),
    });
  };

  try {
    let res = await putFile(existingSha);

    // If SHA was missing or stale (409/422), fetch fresh SHA once and retry
    if (res.status === 409 || res.status === 422) {
      const freshSha = await fetchExistingSha();
      if (freshSha && freshSha !== existingSha) {
        res = await putFile(freshSha);
      }
    }

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      return {
        success: false,
        error: data.message || `GitHub API returned status ${res.status}`,
      };
    }

    memoryTreeCache = null;

    return {
      success: true,
      commitUrl: data.commit?.html_url || data.content?.html_url,
      sha: data.content?.sha,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Network error during GitHub upload';
    return { success: false, error: msg };
  }
}

/**
 * Commit a binary file (such as a QR code image) directly to GitHub repository using REST API PUT.
 */
export async function commitBinaryFileToGitHub(
  folderPath: string,
  filename: string,
  base64Data: string,
  commitMessage: string,
  config?: GitHubConfig
): Promise<{ success: boolean; commitUrl?: string; rawUrl?: string; error?: string; sha?: string }> {
  const cfg = config || getStoredGithubConfig();

  if (!cfg.token) {
    return { success: false, error: 'GitHub Personal Access Token is required to commit files to GitHub.' };
  }

  const pureBase64 = base64Data.replace(/^data:[^;]+;base64,/, '');

  const cleanFolder = folderPath.replace(/^\/+|\/+$/g, '');
  const cleanFilename = filename.replace(/^\/+|\/+$/g, '');
  const fullPath = cleanFolder ? `${cleanFolder}/${cleanFilename}` : cleanFilename;
  const encodedPath = encodeGitHubPath(fullPath);

  const url = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${encodedPath}`;

  let existingSha: string | undefined = undefined;
  try {
    const checkRes = await fetch(
      `${url}?ref=${encodeURIComponent(cfg.branch || 'main')}&t=${Date.now()}`,
      { headers: buildApiHeaders(cfg.token) }
    );
    if (checkRes.ok) {
      const existingData = await checkRes.json();
      existingSha = existingData.sha;
    }
  } catch (e) {}

  const payload: Record<string, unknown> = {
    message: commitMessage || `Update ${cleanFilename} via Nihrantz Quiz Explorer`,
    content: pureBase64,
    branch: cfg.branch || 'main',
  };

  if (existingSha) {
    payload.sha = existingSha;
  }

  try {
    const res = await fetch(url, {
      method: 'PUT',
      headers: buildApiHeaders(cfg.token, true),
      body: JSON.stringify(payload),
    });

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      return {
        success: false,
        error: data.message || `GitHub API returned status ${res.status}`,
      };
    }

    const rawUrl = `https://raw.githubusercontent.com/${cfg.owner}/${cfg.repo}/${cfg.branch || 'main'}/${encodedPath}`;

    return {
      success: true,
      commitUrl: data.commit?.html_url || data.content?.html_url,
      rawUrl,
      sha: data.content?.sha,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Network error during GitHub upload';
    return { success: false, error: msg };
  }
}

/**
 * Commit creator support configuration JSON directly to GitHub repository
 */
export async function commitSupportConfigToGitHub(
  configData: CreatorSupportConfig,
  commitMessage?: string,
  config?: GitHubConfig
): Promise<{ success: boolean; commitUrl?: string; error?: string }> {
  const content = JSON.stringify(configData, null, 2);
  return commitFileToGitHub(
    '',
    'creator_support.json',
    content,
    commitMessage || 'Update creator support config via Nihrantz Quiz Explorer',
    config
  );
}

/**
 * Fetch creator support configuration from GitHub repository if available
 */
export async function fetchSupportConfigFromGitHub(config?: GitHubConfig): Promise<CreatorSupportConfig | null> {
  const cfg = config || getStoredGithubConfig();
  try {
    const res = await fetch(
      `https://raw.githubusercontent.com/${cfg.owner}/${cfg.repo}/${cfg.branch || 'main'}/creator_support.json?t=${Date.now()}`
    );
    if (!res.ok) return null;
    const data = await res.json();
    return data as CreatorSupportConfig;
  } catch (e) {
    return null;
  }
}

/**
 * Create a folder permanently on GitHub by committing a .gitkeep file
 */
export async function createFolderOnGitHub(
  parentPath: string,
  folderName: string,
  config?: GitHubConfig
): Promise<{ success: boolean; error?: string; commitUrl?: string }> {
  const cfg = config || getStoredGithubConfig();
  if (!cfg.token) {
    return { success: false, error: 'GitHub Personal Access Token is required to create permanent folders on GitHub.' };
  }

  const cleanParent = parentPath.replace(/^\/+|\/+$/g, '');
  const cleanName = folderName.replace(/^\/+|\/+$/g, '');
  if (!cleanParent && RESERVED_APP_DIRS.has(cleanName.toLowerCase())) {
    return { success: false, error: `"${cleanName}" is a reserved application directory name.` };
  }
  const folderPath = cleanParent ? `${cleanParent}/${cleanName}` : cleanName;

  const content = `# Directory created by Nihrantz Quiz Explorer\n`;
  return commitFileToGitHub(
    folderPath,
    '.gitkeep',
    content,
    `Create folder ${folderPath} via Nihrantz Quiz Explorer`,
    cfg
  );
}

/**
 * Delete a single file directly from GitHub repository using REST API DELETE
 */
export async function deleteFileFromGitHub(
  filePath: string,
  sha?: string,
  commitMessage?: string,
  config?: GitHubConfig
): Promise<{ success: boolean; error?: string }> {
  const cfg = config || getStoredGithubConfig();

  if (!cfg.token) {
    return { success: false, error: 'GitHub Personal Access Token is required to delete files from GitHub.' };
  }

  const cleanPath = filePath.replace(/^\/+|\/+$/g, '');
  const encodedPath = encodeGitHubPath(cleanPath);
  const url = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${encodedPath}`;

  let targetSha: string | undefined = sha;
  if (!targetSha && memoryTreeCache && memoryTreeCache.repoKey === getRepoKey(cfg)) {
    const cachedBlob = memoryTreeCache.entries.find((e) => e.type === 'blob' && e.path === cleanPath);
    if (cachedBlob) targetSha = cachedBlob.sha;
  }

  if (!targetSha) {
    try {
      const checkRes = await fetch(
        `${url}?ref=${encodeURIComponent(cfg.branch || 'main')}&t=${Date.now()}`,
        { headers: buildApiHeaders(cfg.token) }
      );
      if (checkRes.ok) {
        const existingData = await checkRes.json();
        targetSha = existingData.sha;
      } else {
        const errData = await checkRes.json().catch(() => ({}));
        return { success: false, error: errData.message || `File not found on GitHub (${checkRes.status})` };
      }
    } catch (e) {
      return { success: false, error: 'Could not fetch file details from GitHub.' };
    }
  }

  if (!targetSha) {
    return { success: false, error: 'Unable to retrieve file SHA from GitHub.' };
  }

  try {
    const delRes = await fetch(url, {
      method: 'DELETE',
      headers: buildApiHeaders(cfg.token, true),
      body: JSON.stringify({
        message: commitMessage || `Delete ${cleanPath} via Nihrantz Quiz Explorer`,
        sha: targetSha,
        branch: cfg.branch || 'main',
      }),
    });

    if (!delRes.ok) {
      const delData = await delRes.json().catch(() => ({}));
      return { success: false, error: delData.message || `GitHub returned HTTP ${delRes.status}` };
    }

    memoryTreeCache = null;
    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Network error during GitHub file deletion';
    return { success: false, error: msg };
  }
}

/**
 * Delete an entire folder and all contained files permanently from GitHub in ONE atomic commit.
 */
export async function deleteFolderFromGitHub(
  folderPath: string,
  config?: GitHubConfig
): Promise<{ success: boolean; error?: string; deletedCount?: number; treeSha?: string }> {
  const cfg = config || getStoredGithubConfig();

  if (!cfg.token) {
    return { success: false, error: 'GitHub Personal Access Token is required to delete folders from GitHub.' };
  }

  const cleanPath = folderPath.replace(/^\/+|\/+$/g, '');
  if (!cleanPath) {
    return { success: false, error: 'Cannot delete the repository root.' };
  }

  try {
    const head = await getBranchHead(cfg);
    if (!head.ok) return { success: false, error: head.error };

    const tree = await getRecursiveTreeEntries(cfg, head.treeSha);
    if (!tree.ok) return { success: false, error: tree.error };

    const filesToDelete = tree.entries.filter(
      (entry) => entry.type === 'blob' && (entry.path === cleanPath || entry.path.startsWith(`${cleanPath}/`))
    );

    if (filesToDelete.length === 0) {
      return { success: true, deletedCount: 0, treeSha: head.treeSha };
    }

    const treeChanges: GitTreeChangeEntry[] = filesToDelete.map((file) => ({
      path: file.path,
      mode: file.mode === '100755' ? '100755' : '100644',
      type: 'blob',
      sha: null,
    }));

    const commitRes = await commitGitTreeChanges(
      cfg,
      head.commitSha,
      head.treeSha,
      treeChanges,
      `Delete folder ${cleanPath} (${filesToDelete.length} file${filesToDelete.length === 1 ? '' : 's'}) via Nihrantz Quiz Explorer`
    );

    if (!commitRes.success) {
      return { success: false, error: commitRes.error };
    }

    return { success: true, deletedCount: filesToDelete.length, treeSha: commitRes.treeSha };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Error deleting folder from GitHub';
    return { success: false, error: msg };
  }
}

/**
 * Fast batch delete: deletes all selected files and folders permanently from GitHub in ONE single atomic commit!
 */
export async function batchDeleteFromGitHub(
  items: DeleteItemTarget[],
  config?: GitHubConfig,
  onProgress?: (
    index: number,
    total: number,
    item: DeleteItemTarget,
    status: 'deleting' | 'success' | 'error',
    errorMsg?: string
  ) => void
): Promise<{
  success: boolean;
  deletedCount: number;
  errors: { item: DeleteItemTarget; error: string }[];
  treeSha?: string;
}> {
  const cfg = config || getStoredGithubConfig();
  if (!cfg.token) {
    return {
      success: false,
      deletedCount: 0,
      errors: items.map((item) => ({ item, error: 'GitHub Personal Access Token is required.' })),
    };
  }
  if (items.length === 0) {
    return { success: true, deletedCount: 0, errors: [] };
  }

  // Fast single-file shortcut when deleting just 1 quiz with a known SHA
  if (items.length === 1 && items[0].type === 'quiz') {
    const item = items[0];
    onProgress?.(1, 1, item, 'deleting');
    const res = await deleteFileFromGitHub(item.path, item.sha, undefined, cfg);
    if (res.success) {
      onProgress?.(1, 1, item, 'success');
      return { success: true, deletedCount: 1, errors: [] };
    }
    onProgress?.(1, 1, item, 'error', res.error);
    return { success: false, deletedCount: 0, errors: [{ item, error: res.error || 'Failed to delete file' }] };
  }

  try {
    items.forEach((item, idx) => onProgress?.(idx + 1, items.length, item, 'deleting'));

    const head = await getBranchHead(cfg);
    if (!head.ok) {
      items.forEach((item, idx) => onProgress?.(idx + 1, items.length, item, 'error', head.error));
      return {
        success: false,
        deletedCount: 0,
        errors: items.map((item) => ({ item, error: head.error })),
      };
    }

    const tree = await getRecursiveTreeEntries(cfg, head.treeSha);
    if (!tree.ok) {
      items.forEach((item, idx) => onProgress?.(idx + 1, items.length, item, 'error', tree.error));
      return {
        success: false,
        deletedCount: 0,
        errors: items.map((item) => ({ item, error: tree.error })),
      };
    }

    const pathsToDelete = new Map<string, '100644' | '100755'>();
    for (const item of items) {
      const cleanPath = item.path.replace(/^\/+|\/+$/g, '');
      if (!cleanPath) continue;

      if (item.type === 'quiz') {
        const blob = tree.entries.find((e) => e.type === 'blob' && e.path === cleanPath);
        if (blob) {
          pathsToDelete.set(blob.path, blob.mode === '100755' ? '100755' : '100644');
        }
      } else {
        for (const entry of tree.entries) {
          if (entry.type === 'blob' && (entry.path === cleanPath || entry.path.startsWith(`${cleanPath}/`))) {
            pathsToDelete.set(entry.path, entry.mode === '100755' ? '100755' : '100644');
          }
        }
      }
    }

    if (pathsToDelete.size === 0) {
      items.forEach((item, idx) => onProgress?.(idx + 1, items.length, item, 'success'));
      return { success: true, deletedCount: items.length, errors: [], treeSha: head.treeSha };
    }

    const treeChanges: GitTreeChangeEntry[] = Array.from(pathsToDelete.entries()).map(([path, mode]) => ({
      path,
      mode,
      type: 'blob',
      sha: null,
    }));

    const commitRes = await commitGitTreeChanges(
      cfg,
      head.commitSha,
      head.treeSha,
      treeChanges,
      `Delete ${items.length} item${items.length === 1 ? '' : 's'} (${treeChanges.length} file${treeChanges.length === 1 ? '' : 's'}) via Nihrantz Quiz Explorer`
    );

    if (!commitRes.success) {
      const errMsg = commitRes.error || 'Batch delete commit failed';
      items.forEach((item, idx) => onProgress?.(idx + 1, items.length, item, 'error', errMsg));
      return {
        success: false,
        deletedCount: 0,
        errors: items.map((item) => ({ item, error: errMsg })),
      };
    }

    items.forEach((item, idx) => onProgress?.(idx + 1, items.length, item, 'success'));
    return {
      success: true,
      deletedCount: items.length,
      errors: [],
      treeSha: commitRes.treeSha,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unknown batch deletion error';
    items.forEach((item, idx) => onProgress?.(idx + 1, items.length, item, 'error', msg));
    return {
      success: false,
      deletedCount: 0,
      errors: items.map((item) => ({ item, error: msg })),
    };
  }
}

/**
 * Fetch raw HTML content directly from GitHub or raw URL
 */
export async function fetchQuizRawHtml(quiz: QuizItem, config?: GitHubConfig): Promise<string> {
  const cfg = config || getStoredGithubConfig();

  const candidateUrls: string[] = [];
  if (quiz.rawUrl) {
    candidateUrls.push(quiz.rawUrl);
  }
  const encodedPath = encodeGitHubPath(quiz.path);
  candidateUrls.push(`https://raw.githubusercontent.com/${cfg.owner}/${cfg.repo}/${cfg.branch || 'main'}/${encodedPath}`);
  candidateUrls.push(`/${encodedPath}`);

  for (const url of candidateUrls) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        const text = await res.text();
        if (text && text.trim().length > 0) {
          return text;
        }
      }
    } catch (e) {}
  }

  if (quiz.htmlContent) {
    return quiz.htmlContent;
  }

  throw new Error(`Could not load quiz content from GitHub for ${quiz.path}`);
}

/**
 * Fast atomic move of a quiz file on GitHub in ONE commit (reuses blob SHA — no HTML download needed!)
 */
export async function moveQuizOnGitHub(
  quiz: QuizItem,
  targetFolderPath: string,
  config?: GitHubConfig
): Promise<{ success: boolean; newPath?: string; treeSha?: string; error?: string }> {
  const cfg = config || getStoredGithubConfig();
  if (!cfg.token) {
    return { success: false, error: 'GitHub Personal Access Token is required to move files on GitHub.' };
  }

  const cleanSource = quiz.path.replace(/^\/+|\/+$/g, '');
  const cleanDest = targetFolderPath.replace(/^\/+|\/+$/g, '');
  const newPath = cleanDest ? `${cleanDest}/${quiz.filename}` : quiz.filename;

  if (newPath === cleanSource) {
    return { success: true, newPath };
  }

  try {
    const head = await getBranchHead(cfg);
    if (!head.ok) return { success: false, error: head.error };

    let blobSha = quiz.sha;
    let blobMode: '100644' | '100755' = '100644';

    if (!blobSha) {
      const tree = await getRecursiveTreeEntries(cfg, head.treeSha);
      if (!tree.ok) return { success: false, error: tree.error };
      const match = tree.entries.find((e) => e.type === 'blob' && e.path === cleanSource);
      if (match) {
        blobSha = match.sha;
        blobMode = match.mode === '100755' ? '100755' : '100644';
      }
    }

    let treeChanges: GitTreeChangeEntry[];
    if (blobSha) {
      treeChanges = [
        { path: newPath, mode: blobMode, type: 'blob', sha: blobSha },
        { path: cleanSource, mode: blobMode, type: 'blob', sha: null },
      ];
    } else {
      const content = quiz.htmlContent || (await fetchQuizRawHtml(quiz, cfg));
      treeChanges = [
        { path: newPath, mode: '100644', type: 'blob', content },
        { path: cleanSource, mode: '100644', type: 'blob', sha: null },
      ];
    }

    const commitRes = await commitGitTreeChanges(
      cfg,
      head.commitSha,
      head.treeSha,
      treeChanges,
      `Move ${quiz.filename} to ${cleanDest || 'root'} via Nihrantz Quiz Explorer`
    );

    if (!commitRes.success) {
      return { success: false, error: commitRes.error };
    }

    return { success: true, newPath, treeSha: commitRes.treeSha };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Error moving quiz on GitHub';
    return { success: false, error: msg };
  }
}

/**
 * Fast atomic move of an entire folder and all its contents on GitHub in ONE commit (no blob downloads!)
 */
export async function moveFolderOnGitHub(
  sourceFolderPath: string,
  targetParentPath: string,
  config?: GitHubConfig
): Promise<{ success: boolean; error?: string; movedCount?: number; newFolderPath?: string; treeSha?: string }> {
  const cfg = config || getStoredGithubConfig();
  if (!cfg.token) {
    return { success: false, error: 'GitHub Personal Access Token is required to move folders on GitHub.' };
  }

  const cleanSource = sourceFolderPath.replace(/^\/+|\/+$/g, '');
  const cleanTargetParent = targetParentPath.replace(/^\/+|\/+$/g, '');
  const folderName = cleanSource.split('/').pop() || 'folder';
  const newFolderPath = cleanTargetParent ? `${cleanTargetParent}/${folderName}` : folderName;

  if (!cleanSource || cleanSource === newFolderPath || newFolderPath.startsWith(`${cleanSource}/`)) {
    return { success: true, movedCount: 0, newFolderPath: cleanSource };
  }

  try {
    const head = await getBranchHead(cfg);
    if (!head.ok) return { success: false, error: head.error };

    const tree = await getRecursiveTreeEntries(cfg, head.treeSha);
    if (!tree.ok) return { success: false, error: tree.error };

    const sourceFiles = tree.entries.filter(
      (e) => e.type === 'blob' && (e.path === cleanSource || e.path.startsWith(`${cleanSource}/`))
    );

    if (sourceFiles.length === 0) {
      await commitFileToGitHub(
        newFolderPath,
        '.gitkeep',
        `# Moved directory\n`,
        `Move directory ${cleanSource} to ${newFolderPath}`,
        cfg
      );
      return { success: true, movedCount: 0, newFolderPath };
    }

    const newPathSet = new Set<string>();
    const treeChanges: GitTreeChangeEntry[] = [];

    for (const file of sourceFiles) {
      const relativePart = file.path.slice(cleanSource.length).replace(/^\//, '');
      const targetFilePath = relativePart ? `${newFolderPath}/${relativePart}` : newFolderPath;
      const mode: '100644' | '100755' = file.mode === '100755' ? '100755' : '100644';
      newPathSet.add(targetFilePath);
      treeChanges.push({ path: targetFilePath, mode, type: 'blob', sha: file.sha });
    }

    for (const file of sourceFiles) {
      if (!newPathSet.has(file.path)) {
        const mode: '100644' | '100755' = file.mode === '100755' ? '100755' : '100644';
        treeChanges.push({ path: file.path, mode, type: 'blob', sha: null });
      }
    }

    const commitRes = await commitGitTreeChanges(
      cfg,
      head.commitSha,
      head.treeSha,
      treeChanges,
      `Move folder ${cleanSource} to ${newFolderPath} via Nihrantz Quiz Explorer`
    );

    if (!commitRes.success) {
      return { success: false, error: commitRes.error };
    }

    return {
      success: true,
      movedCount: sourceFiles.length,
      newFolderPath,
      treeSha: commitRes.treeSha,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Error moving folder on GitHub';
    return { success: false, error: msg };
  }
}

/**
 * Fast atomic rename of a quiz file (and optional title update) in ONE commit on GitHub.
 */
export async function renameQuizOnGitHub(
  quiz: QuizItem,
  newFilename: string,
  newTitle?: string,
  config?: GitHubConfig
): Promise<{ success: boolean; error?: string; newPath?: string; treeSha?: string }> {
  const cfg = config || getStoredGithubConfig();
  if (!cfg.token) {
    return { success: false, error: 'GitHub Personal Access Token is required to rename quizzes.' };
  }

  let cleanFilename = newFilename.trim().replace(/[\/\\]/g, '_');
  if (!cleanFilename.toLowerCase().endsWith('.html')) {
    cleanFilename += '.html';
  }

  const cleanSource = quiz.path.replace(/^\/+|\/+$/g, '');
  const pathParts = cleanSource.split('/');
  pathParts.pop();
  const parentFolder = pathParts.join('/');
  const newPath = parentFolder ? `${parentFolder}/${cleanFilename}` : cleanFilename;
  const titleChanged = Boolean(newTitle && newTitle.trim() && newTitle.trim() !== quiz.title);

  if (newPath === cleanSource && !titleChanged) {
    return { success: true, newPath };
  }

  try {
    // Fast path: title unchanged & filename changed -> reuse blob SHA directly without downloading HTML!
    if (!titleChanged && newPath !== cleanSource) {
      const head = await getBranchHead(cfg);
      if (!head.ok) return { success: false, error: head.error };

      let blobSha = quiz.sha;
      if (!blobSha) {
        const tree = await getRecursiveTreeEntries(cfg, head.treeSha);
        if (tree.ok) {
          blobSha = tree.entries.find((e) => e.type === 'blob' && e.path === cleanSource)?.sha;
        }
      }

      if (blobSha) {
        const commitRes = await commitGitTreeChanges(
          cfg,
          head.commitSha,
          head.treeSha,
          [
            { path: newPath, mode: '100644', type: 'blob', sha: blobSha },
            { path: cleanSource, mode: '100644', type: 'blob', sha: null },
          ],
          `Rename ${quiz.filename} to ${cleanFilename} via Nihrantz Quiz Explorer`
        );
        if (!commitRes.success) return { success: false, error: commitRes.error };
        return { success: true, newPath, treeSha: commitRes.treeSha };
      }
    }

    // Content needs <title> update (or blob SHA unavailable) -> fetch HTML + single atomic commit
    let content = await fetchQuizRawHtml(quiz, cfg);
    if (!content) {
      return { success: false, error: 'Failed to read quiz HTML content before renaming.' };
    }

    if (titleChanged && newTitle) {
      const trimmedTitle = newTitle.trim();
      if (content.includes('<title>')) {
        content = content.replace(/<title>[\s\S]*?<\/title>/i, `<title>${trimmedTitle}</title>`);
      } else if (content.includes('<head>')) {
        content = content.replace(/<head>/i, `<head>\n  <title>${trimmedTitle}</title>`);
      }
    }

    if (newPath === cleanSource) {
      const updateRes = await commitFileToGitHub(
        parentFolder,
        cleanFilename,
        content,
        `Update title of ${cleanFilename} to "${newTitle}" via Nihrantz Quiz Explorer`,
        cfg,
        quiz.sha
      );
      return { success: updateRes.success, error: updateRes.error, newPath };
    }

    const head = await getBranchHead(cfg);
    if (!head.ok) return { success: false, error: head.error };

    const commitRes = await commitGitTreeChanges(
      cfg,
      head.commitSha,
      head.treeSha,
      [
        { path: newPath, mode: '100644', type: 'blob', content },
        { path: cleanSource, mode: '100644', type: 'blob', sha: null },
      ],
      `Rename ${quiz.filename} to ${cleanFilename} via Nihrantz Quiz Explorer`
    );

    if (!commitRes.success) return { success: false, error: commitRes.error };
    return { success: true, newPath, treeSha: commitRes.treeSha };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Error renaming quiz on GitHub';
    return { success: false, error: msg };
  }
}

/**
 * Rename a folder (including top-level folders like "quizzes") and all its contents on GitHub in ONE fast atomic commit.
 */
export async function renameFolderOnGitHub(
  folderPath: string,
  newFolderName: string,
  config?: GitHubConfig
): Promise<{ success: boolean; error?: string; newFolderPath?: string; movedCount?: number; treeSha?: string }> {
  const cfg = config || getStoredGithubConfig();
  if (!cfg.token) {
    return { success: false, error: 'GitHub Personal Access Token is required to rename folders.' };
  }

  const cleanSource = folderPath.replace(/^\/+|\/+$/g, '');
  if (!cleanSource) {
    return { success: false, error: 'Cannot rename the virtual repository root directly. Select a folder inside it to rename.' };
  }

  const pathParts = cleanSource.split('/');
  pathParts.pop(); // remove old folder name
  const parentPath = pathParts.join('/');

  const cleanNewName = newFolderName
    .trim()
    .replace(/^\/+|\/+$/g, '')
    .replace(/[\/\\]/g, '_');

  if (!cleanNewName || cleanNewName === '.' || cleanNewName === '..') {
    return { success: false, error: 'Please enter a valid folder name.' };
  }

  // Prevent accidentally renaming a top-level folder into a reserved app directory
  if (!parentPath && (RESERVED_APP_DIRS.has(cleanNewName.toLowerCase()) || cleanNewName.startsWith('.'))) {
    return {
      success: false,
      error: `"${cleanNewName}" is a reserved repository directory. Please choose another folder name.`,
    };
  }

  const newFolderPath = parentPath ? `${parentPath}/${cleanNewName}` : cleanNewName;

  if (cleanSource === newFolderPath) {
    return { success: true, newFolderPath, movedCount: 0 };
  }

  try {
    // 1. Fetch fresh branch head (commitSha + baseTreeSha in 1 single cache-busted request)
    const head = await getBranchHead(cfg);
    if (!head.ok) return { success: false, error: head.error };

    // 2. Get recursive tree (reuses in-memory cache if baseTreeSha matches!)
    const tree = await getRecursiveTreeEntries(cfg, head.treeSha);
    if (!tree.ok) return { success: false, error: tree.error };

    const sourceFiles = tree.entries.filter(
      (e) => e.type === 'blob' && (e.path === cleanSource || e.path.startsWith(`${cleanSource}/`))
    );

    if (sourceFiles.length === 0) {
      // Folder had no committed blobs yet (e.g. only local); create .gitkeep at new folder path
      const createRes = await commitFileToGitHub(
        newFolderPath,
        '.gitkeep',
        `# Renamed directory\n`,
        `Rename directory ${cleanSource} to ${newFolderPath}`,
        cfg
      );
      if (!createRes.success) {
        return { success: false, error: createRes.error };
      }
      return { success: true, newFolderPath, movedCount: 0 };
    }

    // 3. Build deduplicated, collision-safe atomic tree changes
    const newPathSet = new Set<string>();
    const treeChanges: GitTreeChangeEntry[] = [];

    for (const file of sourceFiles) {
      const relativePart = file.path.slice(cleanSource.length).replace(/^\//, '');
      const targetFilePath = relativePart ? `${newFolderPath}/${relativePart}` : newFolderPath;
      const mode: '100644' | '100755' = file.mode === '100755' ? '100755' : '100644';
      newPathSet.add(targetFilePath);
      treeChanges.push({ path: targetFilePath, mode, type: 'blob', sha: file.sha });
    }

    for (const file of sourceFiles) {
      if (!newPathSet.has(file.path)) {
        const mode: '100644' | '100755' = file.mode === '100755' ? '100755' : '100644';
        treeChanges.push({ path: file.path, mode, type: 'blob', sha: null });
      }
    }

    // 4. Commit all renames in ONE single atomic commit
    const commitRes = await commitGitTreeChanges(
      cfg,
      head.commitSha,
      head.treeSha,
      treeChanges,
      `Rename folder ${cleanSource} to ${newFolderPath} via Nihrantz Quiz Explorer`
    );

    if (!commitRes.success) {
      return { success: false, error: commitRes.error };
    }

    return {
      success: true,
      newFolderPath,
      movedCount: sourceFiles.length,
      treeSha: commitRes.treeSha,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Error renaming folder on GitHub';
    return { success: false, error: msg };
  }
}

/**
 * Tests connection to repository using provided credentials
 */
export async function testGitHubConnection(config: GitHubConfig): Promise<{ valid: boolean; message: string; permissions?: string }> {
  try {
    const res = await fetch(`https://api.github.com/repos/${config.owner}/${config.repo}`, {
      headers: buildApiHeaders(config.token),
    });

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      return { valid: false, message: data.message || `Repository check failed: HTTP ${res.status}` };
    }

    const repoData = await res.json();
    const canPush = repoData.permissions?.push || (config.token ? true : false);

    return {
      valid: true,
      message: `Connected to ${repoData.full_name} (${repoData.visibility || 'public'})`,
      permissions: canPush ? 'Read & Write (Commit Authorized)' : 'Read-Only (Public)',
    };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : 'Connection failed';
    return { valid: false, message: msg };
  }
}

/**
 * Fast repository tree sync from GitHub.
 * - If forceTreeSha is provided (right after a local commit), fetches that exact immutable tree in 1 request.
 * - Otherwise checks branch head SHA (tiny ~200B response) and skips re-downloading the tree if unchanged!
 */
export async function fetchGitHubQuizTree(
  config?: GitHubConfig,
  options?: { forceTreeSha?: string; forceRefresh?: boolean }
): Promise<{ success: boolean; rootFolder?: FolderNode; unchanged?: boolean; commitSha?: string; treeSha?: string; error?: string }> {
  const cfg = config || getStoredGithubConfig();
  const repoKey = getRepoKey(cfg);

  try {
    // Fast path 1: caller already knows the exact new treeSha right after a commit!
    if (options?.forceTreeSha) {
      const tree = await getRecursiveTreeEntries(cfg, options.forceTreeSha);
      if (tree.ok) {
        const rootFolder = buildTreeFromGitTreeEntries(tree.entries, cfg);
        saveTreeSnapshot(cfg, {
          repoKey,
          commitSha: '',
          treeSha: tree.treeSha,
          entries: tree.entries,
          rootFolder,
          timestamp: Date.now(),
        });
        return { success: true, rootFolder, treeSha: tree.treeSha };
      }
    }

    // Fast path 2: check fresh branch head SHA (cache-busted 1-request lookup)
    const head = await getBranchHead(cfg);
    if (head.ok) {
      // Skip downloading the entire recursive tree if nothing changed on GitHub!
      if (
        !options?.forceRefresh &&
        memoryTreeCache &&
        memoryTreeCache.repoKey === repoKey &&
        memoryTreeCache.treeSha === head.treeSha
      ) {
        return {
          success: true,
          rootFolder: memoryTreeCache.rootFolder,
          unchanged: true,
          commitSha: head.commitSha,
          treeSha: head.treeSha,
        };
      }

      const tree = await getRecursiveTreeEntries(cfg, head.treeSha);
      if (tree.ok) {
        const rootFolder = buildTreeFromGitTreeEntries(tree.entries, cfg);
        saveTreeSnapshot(cfg, {
          repoKey,
          commitSha: head.commitSha,
          treeSha: tree.treeSha,
          entries: tree.entries,
          rootFolder,
          timestamp: Date.now(),
        });
        return {
          success: true,
          rootFolder,
          commitSha: head.commitSha,
          treeSha: tree.treeSha,
        };
      }
    }

    // Fallback: direct recursive tree fetch by branch name (cache-busted)
    const treeUrl = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/git/trees/${encodeURIComponent(cfg.branch || 'main')}?recursive=1&t=${Date.now()}`;
    const res = await fetch(treeUrl, { headers: buildApiHeaders(cfg.token) });
    if (res.ok) {
      const data = await res.json();
      if (data.tree && Array.isArray(data.tree)) {
        const rootFolder = buildTreeFromGitTreeEntries(data.tree, cfg);
        saveTreeSnapshot(cfg, {
          repoKey,
          commitSha: '',
          treeSha: data.sha || '',
          entries: data.tree,
          rootFolder,
          timestamp: Date.now(),
        });
        return { success: true, rootFolder, treeSha: data.sha };
      }
    }

    const errData = await res.json().catch(() => ({}));
    return { success: false, error: errData.message || `GitHub returned HTTP ${res.status}` };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unknown network failure';
    return { success: false, error: msg };
  }
}

function isIgnoredRepoPath(p: string): boolean {
  if (!p) return true;
  if (p === 'index.html') return true;
  const firstSegment = p.split('/')[0];
  if (firstSegment.startsWith('.')) return true;
  if (RESERVED_APP_DIRS.has(firstSegment.toLowerCase())) return true;
  if (IGNORED_PREFIXES.some((prefix) => p === prefix.slice(0, -1) || p.startsWith(prefix))) {
    return true;
  }
  return false;
}

/**
 * Dynamically build the folder/quiz tree from GitHub Git Tree entries.
 * - Supports ANY top-level folder name (so renaming "quizzes" to any custom name works seamlessly!).
 * - When a single top-level content folder exists, it becomes the root node directly with its real GitHub path.
 * - When multiple top-level content folders exist (e.g. both "All/" and "quizzes/"), exposes a clean
 *   virtual repository root (path: '') containing each top-level folder with its exact real GitHub path.
 */
function buildTreeFromGitTreeEntries(entries: GitTreeEntry[], cfg: GitHubConfig): FolderNode {
  const contentEntries = entries.filter(
    (e) =>
      !isIgnoredRepoPath(e.path) &&
      (e.type === 'tree' || e.path.endsWith('.html') || e.path.endsWith('.gitkeep'))
  );

  // Discover all top-level content directories and any loose root HTML files
  const topLevelDirs = new Set<string>();
  let hasRootHtmlFiles = false;

  for (const entry of contentEntries) {
    const parts = entry.path.split('/');
    if (parts.length > 1) {
      topLevelDirs.add(parts[0]);
    } else if (entry.type === 'tree') {
      topLevelDirs.add(parts[0]);
    } else if (entry.type === 'blob' && entry.path.endsWith('.html')) {
      hasRootHtmlFiles = true;
    }
  }

  let root: FolderNode;
  let stripRootPrefix = false;

  if (topLevelDirs.size === 1 && !hasRootHtmlFiles) {
    // Single top-level content folder (e.g. "quizzes", or whatever the user renamed it to!)
    const singleRootName = Array.from(topLevelDirs)[0];
    root = {
      id: `root-${singleRootName}`,
      name: singleRootName,
      path: singleRootName,
      folders: [],
      quizzes: [],
    };
    stripRootPrefix = true;
  } else if (topLevelDirs.size === 0 && !hasRootHtmlFiles) {
    // Empty repository fallback
    root = {
      id: 'root-quizzes',
      name: 'quizzes',
      path: 'quizzes',
      folders: [],
      quizzes: [],
    };
    stripRootPrefix = true;
  } else {
    // Multiple top-level content folders (e.g. "All/" and "quizzes/") -> virtual repo root with real child paths!
    root = {
      id: 'root-library',
      name: 'Library',
      path: '',
      folders: [],
      quizzes: [],
    };
    stripRootPrefix = false;
  }

  for (const entry of contentEntries) {
    if (stripRootPrefix && entry.path === root.path) continue;
    const rawParts = entry.path.split('/');
    const parts = stripRootPrefix && rawParts[0] === root.path ? rawParts.slice(1) : rawParts;
    if (parts.length === 0) continue;

    if (entry.type === 'tree') {
      ensureFolderExists(root, parts);
    } else if (entry.type === 'blob' && entry.path.endsWith('.gitkeep')) {
      const folderParts = parts.slice(0, -1);
      if (folderParts.length > 0) {
        ensureFolderExists(root, folderParts);
      }
    } else if (entry.type === 'blob' && entry.path.endsWith('.html')) {
      const folderParts = parts.slice(0, -1);
      const filename = parts[parts.length - 1];
      const targetFolder = folderParts.length > 0 ? ensureFolderExists(root, folderParts) : root;

      const categoryName =
        folderParts.length > 0
          ? folderParts[0].charAt(0).toUpperCase() + folderParts[0].slice(1).replace(/_/g, ' ')
          : filename.includes('immunology') || filename.includes('Untitled-1')
          ? 'Immunology'
          : 'General';

      let cleanTitle = filename.replace('.html', '').replace(/_/g, ' ');
      if (filename === 'Untitled-1.html') {
        cleanTitle = 'Clinical Assessment - Immunology Ch. 4';
      } else if (filename === 'immunology_ch5_t_cell_mediated_immunity_quiz.html') {
        cleanTitle = 'Immunology Ch. 5: T-Cell Mediated Immunity';
      } else {
        cleanTitle = cleanTitle.charAt(0).toUpperCase() + cleanTitle.slice(1);
      }

      const encodedEntryPath = encodeGitHubPath(entry.path);

      targetFolder.quizzes = targetFolder.quizzes || [];
      targetFolder.quizzes.push({
        id: entry.sha || entry.path,
        title: cleanTitle,
        filename,
        path: entry.path,
        category: categoryName,
        questionCount: filename.includes('immunology') || filename.includes('Untitled-1') ? 10 : 5,
        estimatedMinutes: filename.includes('immunology') || filename.includes('Untitled-1') ? 8 : 4,
        difficulty: filename.includes('immunology') || filename.includes('Untitled-1') ? 'Advanced' : 'Intermediate',
        tags: ['github', categoryName.toLowerCase(), 'synced'],
        dateModified: new Date().toISOString().split('T')[0],
        size: entry.size ? `${(entry.size / 1024).toFixed(1)} KB` : '4.5 KB',
        author: cfg.owner,
        rawUrl: `https://raw.githubusercontent.com/${cfg.owner}/${cfg.repo}/${cfg.branch || 'main'}/${encodedEntryPath}`,
        gitHubUrl: `https://github.com/${cfg.owner}/${cfg.repo}/blob/${cfg.branch || 'main'}/${encodedEntryPath}`,
        sha: entry.sha,
        syncStatus: 'synced',
      });
    }
  }

  return root;
}

/**
 * Fetch the latest commit on the GitHub repository branch
 */
export async function fetchLatestGitHubCommit(config?: GitHubConfig): Promise<{
  sha: string;
  message: string;
  date: string;
  author: string;
} | null> {
  const cfg = config || getStoredGithubConfig();
  try {
    const res = await fetch(
      `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/commits/${encodeURIComponent(cfg.branch || 'main')}?t=${Date.now()}`,
      { headers: buildApiHeaders(cfg.token) }
    );
    if (!res.ok) return null;
    const data = await res.json();
    return {
      sha: data.sha?.substring(0, 7) || '',
      message: data.commit?.message?.split('\n')[0] || '',
      date: data.commit?.author?.date || new Date().toISOString(),
      author: data.commit?.author?.name || data.author?.login || cfg.owner,
    };
  } catch (e) {
    return null;
  }
}

/**
 * Resolve HTML content of a local quiz for syncing
 */
async function readLocalQuizContent(quiz: QuizItem): Promise<string | null> {
  if (quiz.htmlContent) return quiz.htmlContent;
  const candidatePaths = [`/${quiz.path}`, `/${quiz.filename}`, `/quizzes/${quiz.filename}`];
  for (const p of candidatePaths) {
    try {
      const res = await fetch(p);
      if (res.ok) {
        const text = await res.text();
        if (text && text.trim().length > 0) return text;
      }
    } catch (e) {}
  }
  return null;
}

/**
 * Synchronize a single local quiz file directly to GitHub
 */
export async function syncLocalQuizToGitHub(
  quiz: QuizItem,
  config?: GitHubConfig
): Promise<{ success: boolean; error?: string; commitUrl?: string; sha?: string }> {
  const cfg = config || getStoredGithubConfig();
  if (!cfg.token) {
    return {
      success: false,
      error: 'GitHub Personal Access Token (PAT with repo scope) is required to push changes to GitHub.',
    };
  }

  const content = await readLocalQuizContent(quiz);
  if (!content) {
    return {
      success: false,
      error: `Could not read local content for ${quiz.path} to sync to GitHub.`,
    };
  }

  const folderParts = quiz.path.split('/');
  folderParts.pop();
  const folderPath = folderParts.join('/') || 'quizzes';

  return commitFileToGitHub(
    folderPath,
    quiz.filename,
    content,
    `Sync ${quiz.filename} to GitHub via Nihrantz Quiz Explorer`,
    cfg,
    quiz.sha
  );
}

/**
 * Fast batch sync of multiple pending local quizzes to GitHub in ONE single atomic commit!
 */
export async function syncAllLocalQuizzesToGitHub(
  quizzes: QuizItem[],
  config?: GitHubConfig
): Promise<{ success: boolean; count: number; treeSha?: string; commitUrl?: string; error?: string }> {
  const cfg = config || getStoredGithubConfig();
  if (!cfg.token) {
    return {
      success: false,
      count: 0,
      error: 'GitHub Personal Access Token (PAT with repo scope) is required to push changes to GitHub.',
    };
  }
  if (quizzes.length === 0) {
    return { success: true, count: 0 };
  }

  // Read all local file contents in parallel
  const loaded = await Promise.all(
    quizzes.map(async (q) => ({
      path: q.path.replace(/^\/+|\/+$/g, ''),
      content: await readLocalQuizContent(q),
    }))
  );

  const validFiles = loaded.filter((f): f is { path: string; content: string } => Boolean(f.content));
  if (validFiles.length === 0) {
    return { success: false, count: 0, error: 'Could not read local content for any pending quizzes.' };
  }

  const res = await batchCommitFilesToGitHub(
    validFiles,
    `Sync ${validFiles.length} quiz${validFiles.length === 1 ? '' : 'zes'} to GitHub via Nihrantz Quiz Explorer`,
    cfg
  );

  return {
    success: res.success,
    count: res.success ? validFiles.length : 0,
    treeSha: res.treeSha,
    commitUrl: res.commitUrl,
    error: res.error,
  };
}

/**
 * Fast batch commit using the GitHub Git Data API (1 head fetch + 1 tree + 1 commit + 1 ref update = 4 requests total).
 * Uploads any number of files in a single atomic commit.
 */
export async function batchCommitFilesToGitHub(
  files: Array<{ path: string; content: string }>,
  commitMessage: string,
  config?: GitHubConfig
): Promise<{ success: boolean; commitUrl?: string; treeSha?: string; commitSha?: string; error?: string; count?: number }> {
  const cfg = config || getStoredGithubConfig();
  if (!cfg.token) {
    return { success: false, error: 'GitHub Personal Access Token is required to commit files to GitHub.' };
  }
  if (files.length === 0) {
    return { success: true, count: 0 };
  }

  try {
    // 1. Get latest commit SHA + base tree SHA in 1 single cache-busted request
    const head = await getBranchHead(cfg);
    if (!head.ok) {
      return { success: false, error: head.error };
    }

    // 2. Build tree entries and commit all files in ONE atomic commit
    const treeEntries: GitTreeChangeEntry[] = files.map((f) => ({
      path: f.path.replace(/^\/+|\/+$/g, ''),
      mode: '100644',
      type: 'blob',
      content: f.content,
    }));

    const commitRes = await commitGitTreeChanges(
      cfg,
      head.commitSha,
      head.treeSha,
      treeEntries,
      commitMessage
    );

    if (!commitRes.success) {
      return { success: false, error: commitRes.error };
    }

    return {
      success: true,
      commitUrl: commitRes.commitUrl,
      treeSha: commitRes.treeSha,
      commitSha: commitRes.commitSha,
      count: files.length,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Batch commit failed';
    return { success: false, error: msg };
  }
}

function ensureFolderExists(root: FolderNode, parts: string[]): FolderNode {
  let curr = root;
  let cumulative = root.path.replace(/^\/+|\/+$/g, '');

  for (const part of parts) {
    cumulative = cumulative ? `${cumulative}/${part}` : part;
    curr.folders = curr.folders || [];
    let found = curr.folders.find((f) => f.name === part);
    if (!found) {
      found = {
        id: cumulative,
        name: part,
        path: cumulative,
        folders: [],
        quizzes: [],
      };
      curr.folders.push(found);
    }
    curr = found;
  }

  return curr;
}
