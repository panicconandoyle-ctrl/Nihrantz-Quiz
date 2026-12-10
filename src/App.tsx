/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { TitleBar } from './components/TitleBar';
import { CommandBar } from './components/CommandBar';
import { Sidebar } from './components/Sidebar';
import { ExplorerContent } from './components/ExplorerContent';
import { QuizPlayerModal } from './components/QuizPlayerModal';
import { DonationModal, DEFAULT_CREATOR_SUPPORT } from './components/DonationModal';
import { SupportCreatorWidget } from './components/SupportCreatorWidget';
import { GitHubSyncModal } from './components/GitHubSyncModal';
import { DeploymentGuideModal } from './components/DeploymentGuideModal';
import { UploadQuizModal } from './components/UploadQuizModal';
import { BatchUploadModal } from './components/BatchUploadModal';
import { WebNavbar } from './components/WebNavbar';
import { WebPortalView } from './components/WebPortalView';
import { EditItemModal } from './components/EditItemModal';
import { getStudyProgress, markItemOpened, getCompletedCount } from './utils/studyProgress';
import { NewFolderModal } from './components/NewFolderModal';
import { OwnerLoginModal } from './components/OwnerLoginModal';
import { AdminConfigModal } from './components/AdminConfigModal';
import { DeleteConfirmModal, DeleteItemTarget } from './components/DeleteConfirmModal';
import { MoveItemModal, MoveTarget } from './components/MoveItemModal';
import { RenameItemModal, RenameTarget } from './components/RenameItemModal';
import { PreviewPane } from './components/PreviewPane';
import { 
  useExplorerKeyboardShortcuts, 
  SelectedExplorerItem 
} from './hooks/useExplorerKeyboardShortcuts';
import { 
  GitHubConfig, 
  getStoredGithubConfig, 
  hasAdminToken, 
  fetchGitHubQuizTree,
  getCachedGitHubTree,
  deleteFileFromGitHub,
  deleteFolderFromGitHub,
  batchDeleteFromGitHub,
  syncLocalQuizToGitHub,
  syncAllLocalQuizzesToGitHub,
  moveQuizOnGitHub,
  moveFolderOnGitHub,
  renameQuizOnGitHub,
  renameFolderOnGitHub,
  fetchSupportConfigFromGitHub
} from './services/githubService';
import { 
  QuizManifest, 
  FolderNode, 
  QuizItem, 
  ViewMode, 
  SortField, 
  SortDirection,
  CreatorSupportConfig,
  QuizScoreRecord
} from './types';
import { 
  defaultManifest, 
  findFolderByPath, 
  getAllQuizzes,
  countFolderQuizzes
} from './data/defaultManifest';
import { 
  isSoundEnabled, 
  setSoundEnabled, 
  playNavSound,
  playOpenSound,
  playSuccessChime,
  playDropSound
} from './utils/audio';

export default function App() {
  // Manifest & Tree Data (hydrate instantly from cached GitHub tree if available)
  const [manifest, setManifest] = useState<QuizManifest>(() => {
    const cachedRoot = getCachedGitHubTree();
    if (cachedRoot) {
      const cfg = getStoredGithubConfig();
      return {
        name: `${cfg.owner}/${cfg.repo} Quizzes`,
        version: 'GitHub Live Synchronized',
        lastUpdated: new Date().toISOString().split('T')[0],
        folders: [cachedRoot],
      };
    }
    return defaultManifest;
  });
  const rootFolder: FolderNode = manifest.folders[0] || defaultManifest.folders[0];

  // Path & History Navigation
  const [currentPath, setCurrentPath] = useState<string>(() => rootFolder.path);
  const [navHistory, setNavHistory] = useState<string[]>(() => [rootFolder.path]);
  const [historyIndex, setHistoryIndex] = useState<number>(0);

  // Search & Filter
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchScope, setSearchScope] = useState<'current' | 'global'>('current');

  // View & Sort Options
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [sortField, setSortField] = useState<SortField>('name');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');

  // Preferences & Persistence
  const [isDark, setIsDark] = useState<boolean>(false);
  const [isSound, setIsSound] = useState<boolean>(true);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [completedQuizzes, setCompletedQuizzes] = useState<Record<string, QuizScoreRecord>>({});

  // Owner Authentication (Role-Based Access)
  const [isOwnerLoggedIn, setIsOwnerLoggedIn] = useState<boolean>(() => {
    try {
      return localStorage.getItem('winquiz_owner_auth') === '1';
    } catch (e) {
      return false;
    }
  });
  const [showOwnerLoginModal, setShowOwnerLoginModal] = useState<boolean>(false);
  const [loginActionReason, setLoginActionReason] = useState<string>('');

  // Modals & Overlays
  const [activeQuiz, setActiveQuiz] = useState<QuizItem | null>(null);
  const [showDonation, setShowDonation] = useState<boolean>(false);
  const [isDonationEditMode, setIsDonationEditMode] = useState<boolean>(false);
  const [showGuide, setShowGuide] = useState<boolean>(false);
  const [showGitHubSync, setShowGitHubSync] = useState<boolean>(false);
  const [showUploadModal, setShowUploadModal] = useState<boolean>(false);
  const [showBatchUploadModal, setShowBatchUploadModal] = useState<boolean>(false);
  const [editingQuizHtml, setEditingQuizHtml] = useState<QuizItem | null>(null);
  const [contentFilter, setContentFilter] = useState<'all' | 'lesson' | 'quiz'>('all');
  const [studyProgress, setStudyProgress] = useState(() => getStudyProgress());
  const [showMobileSidebar, setShowMobileSidebar] = useState<boolean>(false);
  const [showNewFolderModal, setShowNewFolderModal] = useState<boolean>(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState<boolean>(false);

  // Creator Support Configuration (stored locally or updated by Owner)
  const [supportConfig, setSupportConfig] = useState<CreatorSupportConfig>(() => {
    try {
      const saved = localStorage.getItem('nihrantz_creator_support_config');
      if (saved) {
        return { ...DEFAULT_CREATOR_SUPPORT, ...JSON.parse(saved) };
      }
    } catch (e) {
      console.warn('Failed to load saved creator support config:', e);
    }
    return DEFAULT_CREATOR_SUPPORT;
  });

  const handleUpdateSupportConfig = (newConfig: CreatorSupportConfig) => {
    setSupportConfig(newConfig);
    try {
      localStorage.setItem('nihrantz_creator_support_config', JSON.stringify(newConfig));
    } catch (e) {
      console.warn('Failed to persist creator support config:', e);
    }
  };

  // Move Management
  const [moveTarget, setMoveTarget] = useState<MoveTarget | null>(null);
  const [showMoveModal, setShowMoveModal] = useState<boolean>(false);
  const [droppedDesktopFile, setDroppedDesktopFile] = useState<{ name: string; content: string } | null>(null);

  // GitHub Admin Mode & Configuration
  const [isAdminActive, setIsAdminActive] = useState<boolean>(() => hasAdminToken());
  const [showAdminModal, setShowAdminModal] = useState<boolean>(false);
  const [ghConfig, setGhConfig] = useState<GitHubConfig>(() => getStoredGithubConfig());

  // Deletion Management
  const [deleteTarget, setDeleteTarget] = useState<DeleteItemTarget | null>(null);
  const [deleteTargets, setDeleteTargets] = useState<DeleteItemTarget[]>([]);
  const [selectedDeleteTargets, setSelectedDeleteTargets] = useState<Map<string, DeleteItemTarget>>(new Map());
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState<boolean>(false);
  const [selectedItem, setSelectedItem] = useState<SelectedExplorerItem | null>(null);

  // Renaming Management
  const [renameTarget, setRenameTarget] = useState<RenameTarget | null>(null);
  const [showRenameModal, setShowRenameModal] = useState<boolean>(false);

  // Preview Pane Toggle (Windows 11 Explorer Preview Pane)
  const [showPreviewPane, setShowPreviewPane] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem('winquiz_preview_pane');
      return stored !== 'false';
    } catch (e) {
      return true;
    }
  });

  const handleTogglePreviewPane = useCallback(() => {
    setShowPreviewPane(prev => {
      const next = !prev;
      try {
        localStorage.setItem('winquiz_preview_pane', String(next));
      } catch (e) {}
      return next;
    });
  }, []);

  // Dynamic GitHub Sync State
  const [isDynamicMode, setIsDynamicMode] = useState<boolean>(true);
  const [githubRepoInfo, setGithubRepoInfo] = useState<{ owner: string; repo: string }>(() => {
    const cfg = getStoredGithubConfig();
    return { owner: cfg.owner, repo: cfg.repo };
  });

  // Dynamic Repository Fetching: Reads from GitHub REST API
  const [isLoadingRepo, setIsLoadingRepo] = useState<boolean>(true);
  const [lastSyncTime, setLastSyncTime] = useState<string>('');
  const [syncToast, setSyncToast] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  // Identify all quizzes that are pending sync to GitHub
  const allCurrentQuizzes = useMemo(() => {
    return getAllQuizzes(rootFolder);
  }, [rootFolder]);

  const pendingSyncQuizzes = useMemo(() => {
    return allCurrentQuizzes.filter(q => q.syncStatus === 'pending_sync');
  }, [allCurrentQuizzes]);

  // Load Creator Support config asynchronously once on mount (never blocks quiz/folder sync)
  useEffect(() => {
    const loadSupport = async () => {
      const currentCfg = getStoredGithubConfig();
      const [ghSupport, localSupport] = await Promise.all([
        currentCfg.owner && currentCfg.repo
          ? fetchSupportConfigFromGitHub(currentCfg).catch(() => null)
          : Promise.resolve(null),
        fetch('/creator_support.json')
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
      ]);

      const mergedIncoming = ghSupport && (ghSupport.customQrImageUrl || ghSupport.accountNumber)
        ? ghSupport
        : localSupport && (localSupport.customQrImageUrl || localSupport.accountNumber)
        ? localSupport
        : null;

      if (mergedIncoming) {
        setSupportConfig((prev) => {
          const merged = {
            ...prev,
            ...mergedIncoming,
            customQrImageUrl: mergedIncoming.customQrImageUrl || prev.customQrImageUrl,
          };
          try {
            localStorage.setItem('nihrantz_creator_support_config', JSON.stringify(merged));
          } catch (_) {}
          return merged;
        });
      }
    };
    loadSupport();
  }, []);

  const loadRepositoryData = useCallback(
    async (
      isSilent = false,
      options?: { forceTreeSha?: string; forceRefresh?: boolean }
    ): Promise<FolderNode | null> => {
      if (!isSilent) setIsLoadingRepo(true);
      const currentCfg = getStoredGithubConfig();
      setGhConfig(currentCfg);
      setGithubRepoInfo({ owner: currentCfg.owner, repo: currentCfg.repo });
      setIsAdminActive(hasAdminToken());

      // 1. Fast GitHub tree sync (checks head SHA first; skips re-download if unchanged)
      let gitHubRoot: FolderNode | null = null;
      if (currentCfg.owner && currentCfg.repo) {
        try {
          const ghResult = await fetchGitHubQuizTree(currentCfg, options);
          if (ghResult.success && ghResult.rootFolder) {
            gitHubRoot = ghResult.rootFolder;
            if (!ghResult.unchanged) {
              const mergedManifest: QuizManifest = {
                name: `${currentCfg.owner}/${currentCfg.repo} Quizzes`,
                version: 'GitHub Live Synchronized',
                lastUpdated: new Date().toISOString().split('T')[0],
                folders: [gitHubRoot],
              };
              setManifest(mergedManifest);
              setCurrentPath((prev) => {
                if (findFolderByPath(gitHubRoot!, prev)) return prev;
                return gitHubRoot!.path;
              });
            }
            setLastSyncTime(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
            if (!isSilent) setIsLoadingRepo(false);
            return gitHubRoot;
          }
        } catch (e) {
          console.warn('GitHub live fetch error:', e);
        }
      }

      // 2. Offline fallback only when GitHub API is unreachable
      let localManifest = defaultManifest;
      try {
        const res = await fetch('/quizzes.json');
        if (res.ok) {
          const data = await res.json();
          if (data && data.folders) {
            localManifest = data;
          }
        }
      } catch (e) {}

      const fallbackRoot = localManifest.folders[0] || defaultManifest.folders[0];
      setManifest(localManifest);
      setLastSyncTime(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
      if (!isSilent) setIsLoadingRepo(false);
      return fallbackRoot;
    },
    []
  );

  // Periodic Auto-Sync from GitHub (lightweight head-SHA check every 30s)
  useEffect(() => {
    const timer = setInterval(() => {
      loadRepositoryData(true);
    }, 30000);
    return () => clearInterval(timer);
  }, [loadRepositoryData]);

  // Initial load
  useEffect(() => {
    try {
      localStorage.removeItem('winquiz_uploaded_quizzes');
      localStorage.removeItem('winquiz_custom_folders');
      localStorage.removeItem('winquiz_deleted_items');

      const savedTheme = localStorage.getItem('winquiz_theme');
      if (savedTheme === 'dark' || (!savedTheme && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
        setIsDark(true);
        document.documentElement.classList.add('dark');
      } else {
        setIsDark(false);
        document.documentElement.classList.remove('dark');
      }

      setIsSound(isSoundEnabled());

      const savedFavs = localStorage.getItem('winquiz_favorites');
      if (savedFavs) setFavorites(JSON.parse(savedFavs));

      const savedScores = localStorage.getItem('winquiz_scores');
      if (savedScores) setCompletedQuizzes(JSON.parse(savedScores));

      const savedView = localStorage.getItem('winquiz_view_mode') as ViewMode;
      if (savedView) setViewMode(savedView);
    } catch (e) {}

    loadRepositoryData();
  }, [loadRepositoryData]);

  // Push a single local quiz to GitHub
  const handleSyncQuizToGitHub = async (quiz: QuizItem) => {
    if (!isAdminActive) {
      setLoginActionReason('GitHub Personal Access Token (PAT with repo scope) is required to push files to the repository.');
      setShowAdminModal(true);
      return;
    }

    setIsLoadingRepo(true);
    setSyncToast({ type: 'info', text: `Pushing ${quiz.filename} to GitHub repository...` });
    playNavSound();

    const res = await syncLocalQuizToGitHub(quiz, ghConfig);
    setIsLoadingRepo(false);

    if (res.success) {
      playSuccessChime();
      setSyncToast({
        type: 'success',
        text: `Successfully synchronized ${quiz.filename} to ${ghConfig.owner}/${ghConfig.repo}!`,
      });
      await loadRepositoryData(true, { forceRefresh: true });
    } else {
      setSyncToast({
        type: 'error',
        text: `Sync to GitHub failed: ${res.error || 'Unknown error'}`,
      });
    }

    setTimeout(() => setSyncToast(null), 4000);
  };

  // Fast batch push of all pending local quizzes in ONE single atomic commit
  const handleSyncAllToGitHub = async () => {
    if (!isAdminActive) {
      setLoginActionReason('GitHub Personal Access Token is required to push pending items to GitHub.');
      setShowAdminModal(true);
      return;
    }

    if (pendingSyncQuizzes.length === 0) {
      setSyncToast({ type: 'info', text: 'All quizzes are already synchronized with GitHub.' });
      setTimeout(() => setSyncToast(null), 3000);
      return;
    }

    setIsLoadingRepo(true);
    setSyncToast({ type: 'info', text: `Fast-syncing ${pendingSyncQuizzes.length} quiz(zes) in 1 commit...` });
    playNavSound();

    const res = await syncAllLocalQuizzesToGitHub(pendingSyncQuizzes, ghConfig);

    setIsLoadingRepo(false);
    if (res.success) {
      playSuccessChime();
      setSyncToast({
        type: 'success',
        text: `Synced ${res.count} quiz(zes) to GitHub in 1 fast commit!`,
      });
      await loadRepositoryData(true, { forceTreeSha: res.treeSha, forceRefresh: !res.treeSha });
    } else {
      setSyncToast({
        type: 'error',
        text: `Sync failed: ${res.error || 'Unknown error'}`,
      });
    }
    setTimeout(() => setSyncToast(null), 4000);
  };

  // Manual Trigger Sync from GitHub
  const handleTriggerSync = async () => {
    playNavSound();
    setSyncToast({ type: 'info', text: `Synchronizing from GitHub repository ${ghConfig.owner}/${ghConfig.repo}...` });
    const freshRoot = await loadRepositoryData(false, { forceRefresh: true });
    const count = freshRoot ? getAllQuizzes(freshRoot).length : allCurrentQuizzes.length;
    playSuccessChime();
    setSyncToast({
      type: 'success',
      text: `Live sync completed with GitHub: ${count} quizzes loaded!`,
    });
    setTimeout(() => setSyncToast(null), 3000);
  };

  // Execute Move Operation (Files or Folders) in 1 atomic commit
  const handleConfirmMove = async (
    target: MoveTarget,
    destinationFolderPath: string
  ): Promise<{ success: boolean; error?: string }> => {
    setIsLoadingRepo(true);
    const itemName = target.type === 'quiz' ? target.quiz?.title : target.folder?.name;
    setSyncToast({ type: 'info', text: `Moving ${itemName} to ${destinationFolderPath || 'Library'}...` });

    let nextTreeSha: string | undefined;

    if (target.type === 'quiz' && target.quiz) {
      if (isAdminActive) {
        const ghRes = await moveQuizOnGitHub(target.quiz, destinationFolderPath, ghConfig);
        if (!ghRes.success) {
          setIsLoadingRepo(false);
          return { success: false, error: ghRes.error };
        }
        nextTreeSha = ghRes.treeSha;
      }
    } else if (target.type === 'folder' && target.folder) {
      if (isAdminActive) {
        const ghRes = await moveFolderOnGitHub(target.folder.path, destinationFolderPath, ghConfig);
        if (!ghRes.success) {
          setIsLoadingRepo(false);
          return { success: false, error: ghRes.error };
        }
        nextTreeSha = ghRes.treeSha;
      }
    }

    await loadRepositoryData(true, { forceTreeSha: nextTreeSha, forceRefresh: !nextTreeSha });
    setIsLoadingRepo(false);
    playDropSound();
    setSyncToast({
      type: 'success',
      text: `Moved ${itemName} to ${destinationFolderPath || 'Library'}!`,
    });
    setTimeout(() => setSyncToast(null), 3500);

    return { success: true };
  };

  // Handle Drag and Drop of items onto a folder
  const handleDropOnFolder = async (
    source: { type: 'quiz' | 'folder'; quiz?: QuizItem; folder?: FolderNode },
    targetFolderPath: string
  ) => {
    if (source.type === 'quiz' && source.quiz) {
      // Check if dropped onto same parent folder
      const currentParent = source.quiz.path.split('/').slice(0, -1).join('/') || rootFolder.path;
      if (currentParent === targetFolderPath) return;
      await handleConfirmMove({ type: 'quiz', quiz: source.quiz }, targetFolderPath);
    } else if (source.type === 'folder' && source.folder) {
      if (source.folder.path === targetFolderPath || targetFolderPath.startsWith(source.folder.path + '/')) return;
      await handleConfirmMove({ type: 'folder', folder: source.folder }, targetFolderPath);
    }
  };

  // Handle External Desktop File Drag and Drop into viewport
  const handleDropExternalFile = (file: File) => {
    if (!file.name.endsWith('.html')) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      const content = e.target?.result as string;
      if (content) {
        setDroppedDesktopFile({ name: file.name, content });
        setShowUploadModal(true);
      }
    };
    reader.readAsText(file);
  };

  // Sync theme changes with DOM
  const handleToggleTheme = () => {
    const nextDark = !isDark;
    setIsDark(nextDark);
    if (nextDark) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('winquiz_theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('winquiz_theme', 'light');
    }
  };

  const handleToggleSound = () => {
    const nextSound = !isSound;
    setIsSound(nextSound);
    setSoundEnabled(nextSound);
  };

  // URL Query Parameters auto-open
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const quizParam = params.get('quiz');
    const folderParam = params.get('folder');

    if (folderParam) {
      setCurrentPath(folderParam);
    }

    if (quizParam) {
      const all = getAllQuizzes(rootFolder);
      const targetQuiz = all.find(q => q.path.endsWith(quizParam) || quizParam.endsWith(q.filename));
      if (targetQuiz) {
        setActiveQuiz(targetQuiz);
      }
    }
  }, [rootFolder]);

  // Navigate to path
  const handleNavigatePath = useCallback((newPath: string) => {
    let cleanPath = newPath.replace(/^\/+|\/+$/g, '');
    const matched = findFolderByPath(rootFolder, cleanPath);
    if (matched) {
      cleanPath = matched.path;
    }
    if (cleanPath === currentPath) {
      setSearchQuery('');
      setSelectedDeleteTargets(new Map());
      setSelectedItem(null);
      return;
    }

    setCurrentPath(cleanPath);
    const updatedHistory = navHistory.slice(0, historyIndex + 1);
    updatedHistory.push(cleanPath);
    setNavHistory(updatedHistory);
    setHistoryIndex(updatedHistory.length - 1);
    setSearchQuery('');
    setSelectedDeleteTargets(new Map());
    setSelectedItem(null);
  }, [currentPath, navHistory, historyIndex, rootFolder]);

  // History Back
  const handleGoBack = () => {
    if (historyIndex > 0) {
      playNavSound();
      const prevIndex = historyIndex - 1;
      setHistoryIndex(prevIndex);
      setCurrentPath(navHistory[prevIndex]);
    }
  };

  // History Forward
  const handleGoForward = () => {
    if (historyIndex < navHistory.length - 1) {
      playNavSound();
      const nextIndex = historyIndex + 1;
      setHistoryIndex(nextIndex);
      setCurrentPath(navHistory[nextIndex]);
    }
  };

  // Go Up One Level
  const handleGoUp = () => {
    if (currentPath === rootFolder.path || !currentPath.includes('/')) {
      handleNavigatePath(rootFolder.path);
      return;
    }
    const parts = currentPath.split('/');
    parts.pop();
    handleNavigatePath(parts.join('/') || rootFolder.path);
  };

  // Favorites toggle
  const handleToggleFavorite = (quizId: string) => {
    setFavorites(prev => {
      const updated = prev.includes(quizId)
        ? prev.filter(id => id !== quizId)
        : [...prev, quizId];
      try {
        localStorage.setItem('winquiz_favorites', JSON.stringify(updated));
      } catch (e) {}
      return updated;
    });
  };

  // Record quiz completion score
  const handleRecordScore = useCallback((
    quizId: string, 
    score: number, 
    total: number, 
    percentage: number,
    mode?: 'practice' | 'exam',
    timeSpentSeconds?: number
  ) => {
    setCompletedQuizzes(prev => {
      const updated = {
        ...prev,
        [quizId]: { 
          quizId,
          score, 
          total, 
          percentage,
          timestamp: Date.now(),
          mode: mode || prev[quizId]?.mode || 'practice',
          timeSpentSeconds: timeSpentSeconds !== undefined ? timeSpentSeconds : prev[quizId]?.timeSpentSeconds
        }
      };
      try {
        localStorage.setItem('winquiz_scores', JSON.stringify(updated));
      } catch (e) {}
      return updated;
    });
  }, []);

  // Listen for postMessage telemetry from the sandboxed iframe to keep scores, progress, and completion states synchronized in localStorage
  useEffect(() => {
    const handleGlobalTelemetry = (e: MessageEvent) => {
      if (!e.data || typeof e.data !== 'object') return;
      if (e.data.type === 'quiz-completed') {
        const { quizId, quiz: quizPath, score, total, percentage, mode, timeSpentSeconds } = e.data;
        let resolvedId = quizId;
        if (!resolvedId && activeQuiz) {
          resolvedId = activeQuiz.id;
        }
        if (!resolvedId && quizPath) {
          const all = getAllQuizzes(rootFolder);
          const found = all.find(q => q.filename === quizPath || q.path.endsWith(quizPath));
          if (found) resolvedId = found.id;
        }
        if (resolvedId && typeof score === 'number' && typeof total === 'number') {
          const pct = percentage ?? Math.round((score / total) * 100);
          handleRecordScore(resolvedId, score, total, pct, mode, timeSpentSeconds);
        }
      }
    };
    window.addEventListener('message', handleGlobalTelemetry);
    return () => window.removeEventListener('message', handleGlobalTelemetry);
  }, [activeQuiz, rootFolder, handleRecordScore]);

  // Handle Sort Change
  const handleSortChange = (field: SortField) => {
    if (sortField === field) {
      setSortDirection(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  // Handle View Mode Change
  const handleViewModeChange = (mode: ViewMode) => {
    setViewMode(mode);
    try {
      localStorage.setItem('winquiz_view_mode', mode);
    } catch (e) {}
  };

  // Authentication Request Gatekeepers
  const handleRequestUpload = () => {
    if (isOwnerLoggedIn || isAdminActive) {
      setDroppedDesktopFile(null);
      setShowUploadModal(true);
    } else {
      setLoginActionReason('Admin authorization (GitHub token) or Owner login is required to upload new HTML quizzes.');
      setShowOwnerLoginModal(true);
    }
  };

  const handleRequestNewFolder = () => {
    if (isOwnerLoggedIn || isAdminActive) {
      setShowNewFolderModal(true);
    } else {
      setLoginActionReason('Admin authorization (GitHub token) or Owner login is required to create new folders.');
      setShowOwnerLoginModal(true);
    }
  };

  const handleRequestExportManifest = () => {
    if (isOwnerLoggedIn || isAdminActive) {
      handleExportManifest();
    } else {
      setLoginActionReason('Admin authorization or Owner login is required to export or update the manifest.');
      setShowOwnerLoginModal(true);
    }
  };

  const handleLoginSuccess = () => {
    setIsOwnerLoggedIn(true);
    try {
      localStorage.setItem('winquiz_owner_auth', '1');
    } catch (e) {}
  };

  const handleLogoutOwner = () => {
    setIsOwnerLoggedIn(false);
    try {
      localStorage.removeItem('winquiz_owner_auth');
    } catch (e) {}
    setSyncToast({ type: 'info', text: 'Signed out of Owner mode' });
    setTimeout(() => setSyncToast(null), 3000);
  };

  // Handle Export Manifest
  const handleExportManifest = () => {
    playSuccessChime();
    const cleanManifest = JSON.parse(JSON.stringify(manifest), (key, value) => {
      if (key === 'blobUrl') return undefined;
      return value;
    });
    const blob = new Blob([JSON.stringify(cleanManifest, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'quizzes.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  // Handle quiz committed to GitHub (accepts optional treeSha for 1-request instant refresh)
  const handleQuizCommitted = async (treeSha?: string) => {
    await loadRepositoryData(true, { forceTreeSha: treeSha, forceRefresh: !treeSha });
  };

  // Handle folder created on GitHub
  const handleFolderCreated = async (newFolderPath: string) => {
    const freshRoot = await loadRepositoryData(true, { forceRefresh: true });
    if (freshRoot && findFolderByPath(freshRoot, newFolderPath)) {
      setCurrentPath(newFolderPath);
      setNavHistory((prev) => [...prev.slice(0, historyIndex + 1), newFolderPath]);
      setHistoryIndex((prev) => prev + 1);
    } else {
      handleNavigatePath(newFolderPath);
    }
  };

  // Item Deletion Handlers
  const handleRequestDeleteQuiz = (quiz: QuizItem) => {
    if (!isOwnerLoggedIn && !isAdminActive) {
      setLoginActionReason('Owner login or GitHub Admin credentials required to delete quizzes.');
      setShowOwnerLoginModal(true);
      return;
    }
    setDeleteTarget({
      type: 'quiz',
      id: quiz.id,
      name: quiz.title,
      path: quiz.path,
      sha: quiz.sha,
    });
    setDeleteTargets([]);
    setIsDeleteModalOpen(true);
  };

  const handleRequestDeleteFolder = (folder: FolderNode) => {
    if (!isOwnerLoggedIn && !isAdminActive) {
      setLoginActionReason('Owner login or GitHub Admin credentials required to delete folders.');
      setShowOwnerLoginModal(true);
      return;
    }
    setDeleteTarget({
      type: 'folder',
      id: folder.id,
      name: folder.name,
      path: folder.path,
      quizCount: countFolderQuizzes(folder),
    });
    setDeleteTargets([]);
    setIsDeleteModalOpen(true);
  };

  const handleToggleSelectTarget = (target: DeleteItemTarget) => {
    setSelectedDeleteTargets((prev) => {
      const next = new Map(prev);
      if (next.has(target.path)) {
        next.delete(target.path);
      } else {
        next.set(target.path, target);
      }
      return next;
    });
  };

  const handleSelectAllTargets = (targets: DeleteItemTarget[]) => {
    setSelectedDeleteTargets(() => {
      const next = new Map<string, DeleteItemTarget>();
      targets.forEach((t) => next.set(t.path, t));
      return next;
    });
  };

  const handleClearSelection = () => {
    setSelectedDeleteTargets(new Map());
  };

  const handleRequestDeleteSelected = () => {
    if (!isOwnerLoggedIn && !isAdminActive) {
      setLoginActionReason('Owner login or GitHub Admin credentials required to delete items.');
      setShowOwnerLoginModal(true);
      return;
    }
    const targets = Array.from(selectedDeleteTargets.values());
    if (targets.length === 0) return;
    setDeleteTargets(targets);
    setDeleteTarget(null);
    setIsDeleteModalOpen(true);
  };

  const handleOpenMultiDelete = () => {
    if (!isOwnerLoggedIn && !isAdminActive) {
      setLoginActionReason('Owner login or GitHub Admin credentials required to delete items.');
      setShowOwnerLoginModal(true);
      return;
    }
    setDeleteTargets(availableDeleteItemsInCurrentFolder);
    setDeleteTarget(null);
    setIsDeleteModalOpen(true);
  };

  const handleConfirmBatchDelete = async (
    targets: DeleteItemTarget[],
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
  }> => {
    const res = await batchDeleteFromGitHub(targets, ghConfig, onProgress);

    // Instant refresh from GitHub using returned treeSha
    const freshRoot = await loadRepositoryData(true, { forceTreeSha: res.treeSha, forceRefresh: !res.treeSha });
    const activeRootPath = freshRoot ? freshRoot.path : rootFolder.path;

    // Clear selection after deletion
    setSelectedDeleteTargets(new Map());
    setSelectedItem(null);

    // If currentPath is deleted folder or inside it, navigate up
    const deletedFolders = targets.filter(t => t.type === 'folder');
    for (const f of deletedFolders) {
      if (currentPath === f.path || currentPath.startsWith(f.path + '/')) {
        const parts = f.path.split('/');
        parts.pop();
        const parentPath = parts.join('/') || activeRootPath;
        setCurrentPath(parentPath);
        break;
      }
    }

    return res;
  };

  // Renaming Handlers
  const handleRequestRenameItem = (target: RenameTarget) => {
    if (!isOwnerLoggedIn && !isAdminActive) {
      setLoginActionReason('Owner login or GitHub Admin credentials required to rename items.');
      setShowOwnerLoginModal(true);
      return;
    }
    setRenameTarget(target);
    setShowRenameModal(true);
  };

  const handleConfirmRename = async (
    target: RenameTarget,
    newName: string,
    newTitle?: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (target.type === 'quiz' && target.quiz) {
      const res = await renameQuizOnGitHub(target.quiz, newName, newTitle, ghConfig);
      if (res.success) {
        await loadRepositoryData(true, { forceTreeSha: res.treeSha, forceRefresh: !res.treeSha });
        setSyncToast({ type: 'success', text: `Renamed quiz to "${newTitle || newName}"!` });
        setTimeout(() => setSyncToast(null), 3000);
        return { success: true };
      }
      return { success: false, error: res.error };
    } else if (target.type === 'folder' && target.folder) {
      const oldFolderPath = target.folder.path;
      const res = await renameFolderOnGitHub(oldFolderPath, newName, ghConfig);
      if (res.success) {
        const freshRoot = await loadRepositoryData(true, { forceTreeSha: res.treeSha, forceRefresh: !res.treeSha });
        if (res.newFolderPath && (currentPath === oldFolderPath || currentPath.startsWith(oldFolderPath + '/'))) {
          const suffix = currentPath.slice(oldFolderPath.length);
          const nextPath = `${res.newFolderPath}${suffix}`;
          const resolved = freshRoot && findFolderByPath(freshRoot, nextPath) ? nextPath : (freshRoot?.path ?? nextPath);
          setCurrentPath(resolved);
          setNavHistory((prev) => {
            const nextHist = prev.map((p) =>
              p === oldFolderPath || p.startsWith(oldFolderPath + '/')
                ? `${res.newFolderPath}${p.slice(oldFolderPath.length)}`
                : p
            );
            return nextHist.length > 0 ? nextHist : [resolved];
          });
        }
        setSyncToast({ type: 'success', text: `Renamed folder "${target.folder.name}" to "${newName}"!` });
        setTimeout(() => setSyncToast(null), 3500);
        return { success: true };
      }
      return { success: false, error: res.error };
    }
    return { success: false, error: 'Invalid rename target' };
  };

  // Auto-Discovery GitHub API fetch
  const handleApplyDynamicTree = async (owner: string, repo: string): Promise<boolean> => {
    try {
      setGithubRepoInfo({ owner, repo });
      const currentCfg = { ...ghConfig, owner, repo };
      setGhConfig(currentCfg);
      const ghResult = await fetchGitHubQuizTree(currentCfg);
      if (ghResult.success && ghResult.rootFolder) {
        setManifest({
          name: `${owner}/${repo} Quizzes`,
          version: "GitHub Live Synchronized",
          lastUpdated: new Date().toISOString().split('T')[0],
          folders: [ghResult.rootFolder]
        });
        setIsDynamicMode(true);
        return true;
      }
      return false;
    } catch (e) {
      console.warn("GitHub API error, using default manifest:", e);
      return false;
    }
  };

  // Find Current Folder in Manifest
  const currentFolder = useMemo(() => {
    return findFolderByPath(rootFolder, currentPath) || rootFolder;
  }, [rootFolder, currentPath]);

  // Compute all available items in current folder as DeleteItemTarget objects
  const availableDeleteItemsInCurrentFolder = useMemo<DeleteItemTarget[]>(() => {
    const list: DeleteItemTarget[] = [];
    (currentFolder.folders || []).forEach((f) => {
      list.push({
        type: 'folder',
        id: f.id,
        name: f.name,
        path: f.path,
        quizCount: countFolderQuizzes(f),
      });
    });
    (currentFolder.quizzes || []).forEach((q) => {
      list.push({
        type: 'quiz',
        id: q.id,
        name: q.title,
        path: q.path,
        sha: q.sha,
        category: q.category,
      });
    });
    return list;
  }, [currentFolder]);

  // Compute Display Items (Quizzes & Subfolders)
  const { quizzesToDisplay, subfoldersToDisplay } = useMemo(() => {
    let rawQuizzes: QuizItem[] = [];
    let rawFolders: FolderNode[] = [];

    if (searchQuery.trim() !== '') {
      const q = searchQuery.toLowerCase().trim();
      const pool = searchScope === 'global' ? getAllQuizzes(rootFolder) : currentFolder.quizzes || [];
      rawQuizzes = pool.filter(item => 
        item.title.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        (item.topic && item.topic.toLowerCase().includes(q)) ||
        (item.tags && item.tags.some(t => t.toLowerCase().includes(q))) ||
        item.filename.toLowerCase().includes(q)
      );
      rawFolders = searchScope === 'global' ? [] : (currentFolder.folders || []).filter(f => f.name.toLowerCase().includes(q));
    } else {
      rawQuizzes = [...(currentFolder.quizzes || [])];
      rawFolders = [...(currentFolder.folders || [])];
    }

    // Sort Quizzes
    rawQuizzes.sort((a, b) => {
      let comp = 0;
      switch (sortField) {
        case 'name':
          comp = a.title.localeCompare(b.title);
          break;
        case 'category':
          comp = a.category.localeCompare(b.category);
          break;
        case 'questions':
          comp = a.questionCount - b.questionCount;
          break;
        case 'time':
          comp = a.estimatedMinutes - b.estimatedMinutes;
          break;
        case 'difficulty': {
          const rank = { Beginner: 1, Intermediate: 2, Advanced: 3 };
          comp = rank[a.difficulty] - rank[b.difficulty];
          break;
        }
        case 'date':
          comp = a.dateModified.localeCompare(b.dateModified);
          break;
      }
      return sortDirection === 'asc' ? comp : -comp;
    });

    return { quizzesToDisplay: rawQuizzes, subfoldersToDisplay: rawFolders };
  }, [rootFolder, currentFolder, searchQuery, searchScope, sortField, sortDirection]);

  // List of all completed quiz objects for sidebar stats
  const recentCompletedQuizObjects = useMemo(() => {
    const all = getAllQuizzes(rootFolder);
    return all.filter(q => completedQuizzes[q.id]);
  }, [rootFolder, completedQuizzes]);

  // List of all visible items in the current explorer folder/search view
  const allVisibleItems = useMemo<SelectedExplorerItem[]>(() => {
    const list: SelectedExplorerItem[] = [];
    subfoldersToDisplay.forEach((f) => {
      list.push({ type: 'folder', id: f.id, path: f.path, name: f.name, folder: f });
    });
    quizzesToDisplay.forEach((q) => {
      list.push({ type: 'quiz', id: q.id, path: q.path, name: q.title, quiz: q });
    });
    return list;
  }, [subfoldersToDisplay, quizzesToDisplay]);

  // Master switch to prevent explorer shortcuts from firing while dialogs/players are active
  const isAnyModalOpen = Boolean(
    activeQuiz ||
    showDonation ||
    showAdminModal ||
    showUploadModal ||
    showNewFolderModal ||
    showMoveModal ||
    showRenameModal ||
    isDeleteModalOpen ||
    showOwnerLoginModal ||
    showGuide ||
    showGitHubSync
  );

  // Hook to handle Windows Explorer keyboard shortcuts: Delete, Rename (F2), Open (Enter)
  useExplorerKeyboardShortcuts({
    selectedItem,
    selectedTargets: selectedDeleteTargets,
    isEnabled: !isAnyModalOpen,
    onOpenItem: (item) => {
      if (item.type === 'folder') {
        playNavSound();
        handleNavigatePath(item.folder.path);
      } else if (item.type === 'quiz') {
        playOpenSound();
        setActiveQuiz(item.quiz);
      }
    },
    onRenameItem: (item) => {
      if (item.type === 'folder') {
        handleRequestRenameItem({ type: 'folder', folder: item.folder });
      } else if (item.type === 'quiz') {
        handleRequestRenameItem({ type: 'quiz', quiz: item.quiz });
      }
    },
    onDeleteItem: (item) => {
      if (item.type === 'folder') {
        handleRequestDeleteFolder(item.folder);
      } else if (item.type === 'quiz') {
        handleRequestDeleteQuiz(item.quiz);
      }
    },
    onDeleteMultiple: () => {
      handleRequestDeleteSelected();
    },
    onSelectNext: () => {
      if (allVisibleItems.length === 0) return;
      if (!selectedItem) {
        setSelectedItem(allVisibleItems[0]);
        return;
      }
      const idx = allVisibleItems.findIndex(i => i.path === selectedItem.path);
      if (idx >= 0 && idx < allVisibleItems.length - 1) {
        setSelectedItem(allVisibleItems[idx + 1]);
      }
    },
    onSelectPrevious: () => {
      if (allVisibleItems.length === 0) return;
      if (!selectedItem) {
        setSelectedItem(allVisibleItems[0]);
        return;
      }
      const idx = allVisibleItems.findIndex(i => i.path === selectedItem.path);
      if (idx > 0) {
        setSelectedItem(allVisibleItems[idx - 1]);
      }
    },
    onClearSelection: () => {
      setSelectedItem(null);
      setSelectedDeleteTargets(new Map());
    },
    onTogglePreviewPane: handleTogglePreviewPane,
  });

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-[#f3f3f3] dark:bg-[#202020] text-neutral-800 dark:text-neutral-100 font-sans">
      {/* Toast Notification */}
      {syncToast && (
        <div className={`fixed top-12 right-4 z-50 px-4 py-2 rounded-lg shadow-xl text-xs font-medium flex items-center gap-2 border transition-all animate-bounce ${
          syncToast.type === 'success' 
            ? 'bg-emerald-600 text-white border-emerald-500' 
            : syncToast.type === 'error'
            ? 'bg-rose-600 text-white border-rose-500'
            : 'bg-blue-600 text-white border-blue-500'
        }`}>
          <span>{syncToast.text}</span>
        </div>
      )}

      {/* Modern Web Navigation Bar */}
      <WebNavbar
        currentPath={currentPath}
        rootPath={rootFolder.path}
        rootName={rootFolder.name}
        canGoBack={historyIndex > 0}
        onGoBack={handleGoBack}
        onNavigatePath={handleNavigatePath}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        isDark={isDark}
        onToggleTheme={handleToggleTheme}
        onOpenFastUpload={() => setShowBatchUploadModal(true)}
        onOpenNewFolder={handleRequestNewFolder}
        onOpenAdminConfig={() => setShowAdminModal(true)}
        onTriggerSync={handleTriggerSync}
        isSyncing={isLoadingRepo}
        ghConfig={ghConfig}
        contentFilter={contentFilter}
        onContentFilterChange={setContentFilter}
        completedCount={getCompletedCount(studyProgress)}
        onToggleMobileSidebar={() => setIsMobileSidebarOpen((prev) => !prev)}
        isOwner={isOwnerLoggedIn}
        onOpenOwnerLogin={() => {
          setLoginActionReason('');
          setShowOwnerLoginModal(true);
        }}
        onLogoutOwner={handleLogoutOwner}
      />

      {/* Main Web Portal Workspace */}
      <div className="flex-1 flex min-h-0 relative">
        <Sidebar
          rootFolder={rootFolder}
          currentPath={currentPath}
          onNavigatePath={handleNavigatePath}
          favorites={favorites}
          recentQuizzes={recentCompletedQuizObjects}
          isOpen={isMobileSidebarOpen}
          onCloseMobile={() => setIsMobileSidebarOpen(false)}
          onDropOnFolder={handleDropOnFolder}
          isOwner={isOwnerLoggedIn}
          onRenameFolder={(folder) => handleRequestRenameItem({ type: 'folder', folder })}
          onDeleteFolder={handleRequestDeleteFolder}
        />

        <WebPortalView
          currentFolder={currentFolder}
          folders={subfoldersToDisplay}
          quizzes={quizzesToDisplay}
          contentFilter={contentFilter}
          searchQuery={searchQuery}
          studyProgress={studyProgress}
          onOpenFolder={(folder) => handleNavigatePath(folder.path)}
          onOpenQuiz={(quiz) => {
            setStudyProgress(markItemOpened(quiz.id));
            setActiveQuiz(quiz);
          }}
          onOpenFastUpload={() => setShowBatchUploadModal(true)}
          isOwner={isOwnerLoggedIn}
          onRenameItem={handleRequestRenameItem}
          onMoveItem={(target) => {
            setMoveTarget(target);
            setShowMoveModal(true);
          }}
          onDeleteQuiz={handleRequestDeleteQuiz}
          onDeleteFolder={handleRequestDeleteFolder}
          onEditQuizHtml={(quiz) => setEditingQuizHtml(quiz)}
          selectedTargets={selectedDeleteTargets}
          onToggleSelectTarget={handleToggleSelectTarget}
          onSelectAllTargets={handleSelectAllTargets}
          onClearSelection={handleClearSelection}
          onRequestDeleteSelected={handleRequestDeleteSelected}
        />
      </div>

      {/* 4. Interactive HTML Quiz Player Modal with distinct correct/incorrect sound effects */}
      {activeQuiz && (
        <QuizPlayerModal
          quiz={activeQuiz}
          onClose={() => setActiveQuiz(null)}
          onRecordScore={handleRecordScore}
          onSyncQuizToGitHub={handleSyncQuizToGitHub}
        />
      )}

      {/* 5. Creator Bank QR Donation Modal */}
      <DonationModal
        isOpen={showDonation}
        onClose={() => {
          setShowDonation(false);
          setIsDonationEditMode(false);
        }}
        isOwnerLoggedIn={isOwnerLoggedIn}
        isAdminActive={isOwnerLoggedIn && isAdminActive}
        supportConfig={supportConfig}
        onUpdateSupportConfig={handleUpdateSupportConfig}
        initialEditMode={isOwnerLoggedIn && isDonationEditMode}
        onOpenOwnerLogin={() => {
          setLoginActionReason('Owner login required to upload QR and update support details.');
          setShowOwnerLoginModal(true);
        }}
      />

      {/* 6. GitHub Two-Way Sync Modal */}
      <GitHubSyncModal
        isOpen={showGitHubSync}
        onClose={() => setShowGitHubSync(false)}
        onApplyDynamicTree={handleApplyDynamicTree}
        currentOwnerRepo={githubRepoInfo}
        isDynamicMode={isDynamicMode}
        onToggleDynamicMode={(enabled) => {
          setIsDynamicMode(enabled);
          if (!enabled) loadRepositoryData();
        }}
        pendingQuizzes={pendingSyncQuizzes}
        onSyncAllToGitHub={handleSyncAllToGitHub}
        onOpenAdminConfig={() => {
          setShowGitHubSync(false);
          setShowAdminModal(true);
        }}
      />

      {/* 7. GitHub Pages 2-Minute Deployment Guide Modal */}
      <DeploymentGuideModal
        isOpen={showGuide}
        onClose={() => setShowGuide(false)}
      />

      {/* 8. Upload & Add HTML Quiz Modal */}
      <UploadQuizModal
        isOpen={showUploadModal}
        onClose={() => {
          setShowUploadModal(false);
          setDroppedDesktopFile(null);
        }}
        rootFolder={rootFolder}
        currentPath={currentPath}
        onGitHubCommitted={handleQuizCommitted}
        onOpenAdminConfig={() => {
          setShowUploadModal(false);
          setShowAdminModal(true);
        }}
        initialFile={droppedDesktopFile}
      />

      {/* Fast Batch Upload Modal (Lessons & Quizzes) */}
      <BatchUploadModal
        isOpen={showBatchUploadModal}
        onClose={() => setShowBatchUploadModal(false)}
        rootFolder={rootFolder}
        currentPath={currentPath}
        onGitHubCommitted={handleQuizCommitted}
        onOpenAdminConfig={() => {
          setShowBatchUploadModal(false);
          setShowAdminModal(true);
        }}
      />

      {/* Floating Fast Upload Button (Owner Only) */}
      {isOwnerLoggedIn && (
        <button
          onClick={() => setShowBatchUploadModal(true)}
          className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold shadow-lg shadow-emerald-900/30 transition-all"
          title="Fast Upload Lessons & Quizzes to GitHub"
        >
          <span>⚡ Fast Upload</span>
        </button>
      )}

      {/* Edit HTML Modal (Owner Only) */}
      <EditItemModal
        isOpen={!!editingQuizHtml}
        quiz={editingQuizHtml}
        onClose={() => setEditingQuizHtml(null)}
        onSaved={handleQuizCommitted}
      />

      {/* 9. Create New Folder Modal */}
      <NewFolderModal
        isOpen={showNewFolderModal}
        onClose={() => setShowNewFolderModal(false)}
        currentPath={currentPath}
        rootFolder={rootFolder}
        onFolderCreated={handleFolderCreated}
        onOpenAdminConfig={() => {
          setShowNewFolderModal(false);
          setShowAdminModal(true);
        }}
      />

      {/* 10. Owner Login Modal */}
      <OwnerLoginModal
        isOpen={showOwnerLoginModal}
        onClose={() => setShowOwnerLoginModal(false)}
        onLoginSuccess={handleLoginSuccess}
        actionReason={loginActionReason}
      />

      {/* 11. GitHub Admin Settings Modal */}
      <AdminConfigModal
        isOpen={showAdminModal}
        onClose={() => setShowAdminModal(false)}
        onConfigUpdated={(newCfg) => {
          setGhConfig(newCfg);
          setIsAdminActive(hasAdminToken());
          loadRepositoryData();
        }}
      />

      {/* 12. Delete Confirmation Modal (Multi-Select Supported) */}
      <DeleteConfirmModal
        isOpen={isDeleteModalOpen}
        onClose={() => {
          setIsDeleteModalOpen(false);
          setDeleteTarget(null);
          setDeleteTargets([]);
        }}
        target={deleteTarget}
        targets={deleteTargets}
        availableItems={availableDeleteItemsInCurrentFolder}
        isAdminActive={isAdminActive}
        ghOwner={ghConfig.owner}
        ghRepo={ghConfig.repo}
        onConfirmDelete={handleConfirmBatchDelete}
        onOpenAdminConfig={() => {
          setIsDeleteModalOpen(false);
          setShowAdminModal(true);
        }}
      />

      {/* 13. Move File or Folder Modal */}
      <MoveItemModal
        isOpen={showMoveModal}
        onClose={() => {
          setShowMoveModal(false);
          setMoveTarget(null);
        }}
        target={moveTarget}
        rootFolder={rootFolder}
        onConfirmMove={handleConfirmMove}
      />

      {/* 14. Rename File or Folder Modal */}
      <RenameItemModal
        isOpen={showRenameModal}
        onClose={() => {
          setShowRenameModal(false);
          setRenameTarget(null);
        }}
        target={renameTarget}
        isAdminActive={isAdminActive}
        ghOwner={ghConfig.owner}
        ghRepo={ghConfig.repo}
        onConfirmRename={handleConfirmRename}
        onOpenAdminConfig={() => {
          setShowRenameModal(false);
          setShowAdminModal(true);
        }}
      />

      {/* 15. Floating Support Creator Widget (Bottom-Right, shows uploaded QR) */}
      <SupportCreatorWidget
        supportConfig={supportConfig}
        onOpenDonationModal={(editMode) => {
          if (editMode && !isOwnerLoggedIn) {
            setLoginActionReason('Owner login required to upload QR and update support details.');
            setShowOwnerLoginModal(true);
            return;
          }
          setIsDonationEditMode(Boolean(editMode));
          setShowDonation(true);
        }}
        isOwnerLoggedIn={isOwnerLoggedIn}
        isAdminActive={isOwnerLoggedIn && isAdminActive}
        onOpenOwnerLogin={() => {
          setLoginActionReason('Owner login required to upload QR and update support details.');
          setShowOwnerLoginModal(true);
        }}
      />
    </div>
  );
}
