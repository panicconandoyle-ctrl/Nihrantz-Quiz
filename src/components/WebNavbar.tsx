import React from 'react';
import {
  Search,
  Zap,
  RefreshCw,
  Settings,
  Sun,
  Moon,
  BookOpen,
  ArrowLeft,
  FolderPlus,
  Github,
  Menu,
  CheckCircle2,
  Lock,
  LogOut,
} from 'lucide-react';
import { GitHubConfig } from '../services/githubService';

interface WebNavbarProps {
  currentPath: string;
  rootPath?: string;
  rootName?: string;
  canGoBack: boolean;
  onGoBack: () => void;
  onNavigatePath: (path: string) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  isDark: boolean;
  onToggleTheme: () => void;
  onOpenFastUpload: () => void;
  onOpenNewFolder: () => void;
  onOpenAdminConfig: () => void;
  onTriggerSync: () => void;
  isSyncing: boolean;
  ghConfig: GitHubConfig;
  contentFilter: 'all' | 'lesson' | 'quiz';
  onContentFilterChange: (filter: 'all' | 'lesson' | 'quiz') => void;
  completedCount: number;
  onToggleMobileSidebar?: () => void;
  isOwner: boolean;
  onOpenOwnerLogin: () => void;
  onLogoutOwner: () => void;
}

export const WebNavbar: React.FC<WebNavbarProps> = ({
  currentPath,
  rootPath = 'quizzes',
  rootName = 'Library',
  canGoBack,
  onGoBack,
  onNavigatePath,
  searchQuery,
  onSearchChange,
  isDark,
  onToggleTheme,
  onOpenFastUpload,
  onOpenNewFolder,
  onOpenAdminConfig,
  onTriggerSync,
  isSyncing,
  ghConfig,
  contentFilter,
  onContentFilterChange,
  completedCount,
  onToggleMobileSidebar,
  isOwner,
  onOpenOwnerLogin,
  onLogoutOwner,
}) => {
  const pathParts = currentPath.split('/').filter(Boolean);

  return (
    <header className="sticky top-0 z-30 border-b border-stone-200 dark:border-stone-800 bg-stone-50/90 dark:bg-stone-950/90 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        {/* Brand */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {onToggleMobileSidebar && (
            <button
              onClick={onToggleMobileSidebar}
              className="md:hidden p-2 rounded-xl border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              title="Toggle Folders"
            >
              <Menu className="w-4 h-4" />
            </button>
          )}
          <button
            onClick={() => onNavigatePath(rootPath)}
            className="flex items-center gap-2.5 text-left group"
          >
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-600 to-teal-700 flex items-center justify-center text-white shadow-sm">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-stone-900 dark:text-stone-100 leading-tight group-hover:text-emerald-700 dark:group-hover:text-emerald-400 transition-colors">
                Nihrantz Quiz
              </h1>
              <p className="text-[11px] text-stone-500 dark:text-stone-400 hidden sm:block">
                Lessons &amp; Interactive Quizzes
              </p>
            </div>
          </button>
        </div>

        {/* Search */}
        <div className="flex-1 max-w-md relative">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search lessons and quizzes..."
            className="w-full pl-10 pr-4 py-2 rounded-full border border-zinc-200 dark:border-zinc-800 bg-zinc-100/80 dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 transition-all"
          />
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2 shrink-0">
          {isOwner && (
            <>
              <button
                onClick={onOpenFastUpload}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold shadow-sm transition-colors"
                title="Upload Lessons & Quiz HTML"
              >
                <Zap className="w-4 h-4" />
                <span className="hidden sm:inline">Upload HTML</span>
              </button>

              <button
                onClick={onOpenNewFolder}
                className="p-2 rounded-xl border border-stone-200 dark:border-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
                title="New Folder"
              >
                <FolderPlus className="w-4 h-4" />
              </button>

              <button
                onClick={onOpenAdminConfig}
                className="p-2 rounded-xl border border-stone-200 dark:border-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
                title="GitHub Settings"
              >
                <Github className="w-4 h-4" />
              </button>
            </>
          )}

          <button
            onClick={onTriggerSync}
            disabled={isSyncing}
            className="p-2 rounded-xl border border-stone-200 dark:border-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors disabled:opacity-50"
            title={`Refresh from GitHub (${ghConfig.owner}/${ghConfig.repo})`}
          >
            <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin text-emerald-600' : ''}`} />
          </button>

          {isOwner ? (
            <button
              onClick={onLogoutOwner}
              className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-100 dark:hover:bg-emerald-900/40 transition-colors"
              title="Sign out of Owner mode"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Owner</span>
            </button>
          ) : (
            <button
              onClick={onOpenOwnerLogin}
              className="p-2 rounded-xl border border-stone-200 dark:border-stone-800 text-stone-500 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
              title="Owner Login"
            >
              <Lock className="w-4 h-4" />
            </button>
          )}

          <button
            onClick={onToggleTheme}
            className="p-2 rounded-xl border border-stone-200 dark:border-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
            title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Breadcrumb + Filter Pills bar */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 border-t border-zinc-100 dark:border-zinc-900 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
        <div className="flex items-center gap-2 overflow-x-auto">
          {canGoBack && (
            <button
              onClick={onGoBack}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 font-medium shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back
            </button>
          )}
          <div className="flex items-center gap-1.5">
            {rootPath === '' && (
              <>
                <button
                  onClick={() => onNavigatePath('')}
                  className={`px-2 py-0.5 rounded-md transition-colors ${
                    pathParts.length === 0
                      ? 'font-semibold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40'
                      : 'hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                  }`}
                >
                  {rootName || 'Library'}
                </button>
                {pathParts.length > 0 && <span className="text-zinc-300 dark:text-zinc-700">/</span>}
              </>
            )}
            {pathParts.map((part, idx) => {
              const fullPath = pathParts.slice(0, idx + 1).join('/');
              const isLast = idx === pathParts.length - 1;
              return (
                <React.Fragment key={fullPath}>
                  {idx > 0 && <span className="text-zinc-300 dark:text-zinc-700">/</span>}
                  <button
                    onClick={() => onNavigatePath(fullPath)}
                    className={`px-2 py-0.5 rounded-md transition-colors ${
                      isLast
                        ? 'font-semibold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40'
                        : 'hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                    }`}
                  >
                    {part}
                  </button>
                </React.Fragment>
              );
            })}
          </div>
        </div>

        {/* Filter Pills & Progress */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex rounded-lg bg-zinc-100 dark:bg-zinc-900 p-0.5 border border-zinc-200 dark:border-zinc-800">
            {(['all', 'lesson', 'quiz'] as const).map((f) => (
              <button
                key={f}
                onClick={() => onContentFilterChange(f)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium capitalize transition-colors ${
                  contentFilter === f
                    ? 'bg-white dark:bg-stone-800 text-emerald-700 dark:text-emerald-400 shadow-xs'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                }`}
              >
                {f === 'all' ? 'All' : f === 'lesson' ? 'Lessons' : 'Quizzes'}
              </button>
            ))}
          </div>
          {completedCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-medium">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {completedCount} studied
            </span>
          )}
        </div>
      </div>
    </header>
  );
};
