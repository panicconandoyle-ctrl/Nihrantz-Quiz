import React, { useState, useRef, useEffect } from 'react';
import { X, Upload, FileCode, Check, AlertCircle, Zap, FolderPlus, BookOpen, HelpCircle, Trash2 } from 'lucide-react';
import { FolderNode, QuizItem } from '../types';
import { batchCommitFilesToGitHub, getStoredGithubConfig, hasAdminToken } from '../services/githubService';
import { playNavSound, playSuccessChime } from '../utils/audio';

interface StagedHtmlFile {
  id: string;
  name: string;
  title: string;
  kind: 'lesson' | 'quiz';
  content: string;
  size: number;
}

interface BatchUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  rootFolder: FolderNode;
  currentPath: string;
  onFilesUploaded?: (targetFolderPath: string, items: QuizItem[]) => void;
  onGitHubCommitted?: (treeSha?: string) => void;
  onOpenAdminConfig?: () => void;
}

export const BatchUploadModal: React.FC<BatchUploadModalProps> = ({
  isOpen,
  onClose,
  rootFolder,
  currentPath,
  onFilesUploaded,
  onGitHubCommitted,
  onOpenAdminConfig,
}) => {
  const [stagedFiles, setStagedFiles] = useState<StagedHtmlFile[]>([]);
  const [targetFolder, setTargetFolder] = useState<string>(currentPath || rootFolder.path || 'quizzes');
  const [customFolder, setCustomFolder] = useState<string>('');
  const [useCustomFolder, setUseCustomFolder] = useState<boolean>(false);
  const [commitMessage, setCommitMessage] = useState<string>('Add lessons & quizzes via Fast Batch Sync');
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setTargetFolder(currentPath || rootFolder.path || 'quizzes');
    }
  }, [isOpen, currentPath, rootFolder.path]);

  if (!isOpen) return null;

  const getAllFolderPaths = (node: FolderNode): string[] => {
    let paths = [node.path];
    if (node.folders) {
      for (const f of node.folders) {
        paths = paths.concat(getAllFolderPaths(f));
      }
    }
    return paths;
  };
  const folderPaths = getAllFolderPaths(rootFolder);

  const parseTitleAndKind = (name: string, content: string): { title: string; kind: 'lesson' | 'quiz' } => {
    const doc = new DOMParser().parseFromString(content, 'text/html');
    const rawTitle =
      doc.querySelector('title')?.innerText?.trim() ||
      doc.querySelector('h1')?.innerText?.trim() ||
      name.replace(/\.html?$/i, '');
    const lower = (name + ' ' + rawTitle).toLowerCase();
    const kind: 'lesson' | 'quiz' =
      lower.includes('lesson') || lower.includes('lecture') || lower.includes('note') || lower.includes('study')
        ? 'lesson'
        : 'quiz';
    return { title: rawTitle, kind };
  };

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setError(null);
    const next: StagedHtmlFile[] = [];
    for (let i = 0; i < fileList.length; i++) {
      const file = fileList[i];
      if (!file.name.toLowerCase().endsWith('.html') && !file.name.toLowerCase().endsWith('.htm')) {
        continue;
      }
      const content = await file.text();
      const { title, kind } = parseTitleAndKind(file.name, content);
      next.push({
        id: `${file.name}-${Date.now()}-${i}`,
        name: file.name.endsWith('.html') ? file.name : `${file.name.replace(/\.htm$/i, '')}.html`,
        title,
        kind,
        content,
        size: file.size,
      });
    }
    if (next.length === 0) {
      setError('Please select one or more .html files.');
      return;
    }
    playNavSound();
    setStagedFiles((prev) => [...prev, ...next]);
  };

  const handleSync = async () => {
    if (stagedFiles.length === 0) {
      setError('Add at least one HTML file first.');
      return;
    }
    const resolvedFolder = (useCustomFolder ? customFolder : targetFolder).replace(/^\/+|\/+$/g, '') || rootFolder.path || 'quizzes';

    setIsSyncing(true);
    setError(null);
    setSuccessMsg(null);

    const cfg = getStoredGithubConfig();
    let committedTreeSha: string | undefined;
    if (hasAdminToken()) {
      const filesToCommit = stagedFiles.map((f) => ({
        path: resolvedFolder ? `${resolvedFolder}/${f.name}` : f.name,
        content: f.content,
      }));
      const res = await batchCommitFilesToGitHub(
        filesToCommit,
        commitMessage.trim() || `Batch upload ${stagedFiles.length} HTML file(s)`,
        cfg
      );
      if (!res.success) {
        setIsSyncing(false);
        setError(res.error || 'Batch sync to GitHub failed.');
        return;
      }
      committedTreeSha = res.treeSha;
    }

    const newItems: QuizItem[] = stagedFiles.map((f) => ({
      id: `${resolvedFolder}/${f.name}`,
      title: f.title,
      filename: f.name,
      path: resolvedFolder ? `${resolvedFolder}/${f.name}` : f.name,
      category: f.kind === 'lesson' ? 'Lesson' : 'Quiz',
      questionCount: 0,
      estimatedMinutes: 5,
      difficulty: 'Intermediate',
      tags: ['uploaded', f.kind],
      dateModified: new Date().toISOString().split('T')[0],
      description: f.kind === 'lesson' ? 'Uploaded HTML Lesson' : 'Uploaded HTML Quiz',
      htmlContent: f.content,
    }));

    onFilesUploaded?.(resolvedFolder, newItems);
    if (hasAdminToken()) {
      onGitHubCommitted?.(committedTreeSha);
    }

    playSuccessChime();
    setIsSyncing(false);
    setSuccessMsg(
      hasAdminToken()
        ? `Synced ${stagedFiles.length} file(s) to GitHub in 1 fast commit!`
        : `Added ${stagedFiles.length} file(s) locally (add a GitHub token in Settings to push to GitHub).`
    );
    setStagedFiles([]);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 bg-gradient-to-r from-indigo-500/10 via-purple-500/10 to-transparent">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-indigo-600 text-white">
              <Zap className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                Fast Upload: Lessons &amp; Quizzes
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Drop multiple HTML files and sync them to GitHub in one single commit
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 overflow-y-auto flex-1">
          {!hasAdminToken() && (
            <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-xs">
              <span>No GitHub token configured. Files will only be added locally until you add a token.</span>
              {onOpenAdminConfig && (
                <button
                  onClick={onOpenAdminConfig}
                  className="px-2.5 py-1 rounded-lg bg-amber-600 text-white font-medium hover:bg-amber-700 shrink-0"
                >
                  Configure Token
                </button>
              )}
            </div>
          )}

          {/* Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              handleFiles(e.dataTransfer.files);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-all ${
              isDragging
                ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30'
                : 'border-zinc-300 dark:border-zinc-700 hover:border-indigo-400 hover:bg-zinc-50 dark:hover:bg-zinc-800/50'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".html,.htm"
              multiple
              className="hidden"
              onChange={(e) => handleFiles(e.target.files)}
            />
            <Upload className="w-10 h-10 mx-auto mb-3 text-indigo-500" />
            <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
              Drag &amp; drop your Lesson or Quiz HTML files here
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
              or click to browse multiple .html files at once
            </p>
          </div>

          {/* Target Folder */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">Destination Folder</label>
              <button
                type="button"
                onClick={() => setUseCustomFolder(!useCustomFolder)}
                className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                {useCustomFolder ? 'Choose existing folder' : 'New folder path'}
              </button>
            </div>
            {useCustomFolder ? (
              <input
                type="text"
                value={customFolder}
                onChange={(e) => setCustomFolder(e.target.value)}
                placeholder="e.g. quizzes/pharmacy/year_1"
                className="w-full px-3 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-sm text-zinc-900 dark:text-zinc-100"
              />
            ) : (
              <select
                value={targetFolder}
                onChange={(e) => setTargetFolder(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-sm text-zinc-900 dark:text-zinc-100"
              >
                {folderPaths.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Staged Files List */}
          {stagedFiles.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Ready to upload ({stagedFiles.length} file{stagedFiles.length > 1 ? 's' : ''})
                </span>
                <button
                  onClick={() => setStagedFiles([])}
                  className="text-xs text-red-500 hover:underline"
                >
                  Clear all
                </button>
              </div>
              <div className="divide-y divide-zinc-200 dark:divide-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden max-h-48 overflow-y-auto">
                {stagedFiles.map((f) => (
                  <div key={f.id} className="flex items-center justify-between px-3 py-2 bg-zinc-50/50 dark:bg-zinc-800/30">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <FileCode className="w-4 h-4 text-indigo-500 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200 truncate">{f.name}</p>
                        <p className="text-xs text-zinc-500 truncate">{f.title}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setStagedFiles((prev) =>
                            prev.map((item) =>
                              item.id === f.id ? { ...item, kind: item.kind === 'lesson' ? 'quiz' : 'lesson' } : item
                            )
                          )
                        }
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${
                          f.kind === 'lesson'
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                            : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
                        }`}
                      >
                        {f.kind === 'lesson' ? <BookOpen className="w-3 h-3" /> : <HelpCircle className="w-3 h-3" />}
                        {f.kind === 'lesson' ? 'Lesson' : 'Quiz'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setStagedFiles((prev) => prev.filter((item) => item.id !== f.id))}
                        className="p-1 text-zinc-400 hover:text-red-500"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Commit message */}
          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">Commit Message</label>
            <input
              type="text"
              value={commitMessage}
              onChange={(e) => setCommitMessage(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-sm text-zinc-900 dark:text-zinc-100"
            />
          </div>

          {error && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs">
              <Check className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-zinc-800"
          >
            Close
          </button>
          <button
            onClick={handleSync}
            disabled={isSyncing || stagedFiles.length === 0}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-xl text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            <Zap className="w-4 h-4" />
            {isSyncing ? 'Syncing...' : `Upload & Sync (${stagedFiles.length})`}
          </button>
        </div>
      </div>
    </div>
  );
};
