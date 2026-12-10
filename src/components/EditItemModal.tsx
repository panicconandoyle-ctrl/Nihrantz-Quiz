import React, { useState, useEffect } from 'react';
import { X, Save, Code, Eye, AlertCircle, Check, Loader2 } from 'lucide-react';
import { QuizItem } from '../types';
import {
  commitFileToGitHub,
  fetchQuizRawHtml,
  getStoredGithubConfig,
  hasAdminToken,
} from '../services/githubService';
import { playSuccessChime } from '../utils/audio';

interface EditItemModalProps {
  isOpen: boolean;
  quiz: QuizItem | null;
  onClose: () => void;
  onSaved?: () => void;
}

export const EditItemModal: React.FC<EditItemModalProps> = ({
  isOpen,
  quiz,
  onClose,
  onSaved,
}) => {
  const [htmlContent, setHtmlContent] = useState('');
  const [commitMessage, setCommitMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !quiz) return;
    setError(null);
    setSuccess(null);
    setPreviewMode(false);
    setCommitMessage(`Update ${quiz.filename}`);

    if (quiz.htmlContent) {
      setHtmlContent(quiz.htmlContent);
      return;
    }

    setIsLoading(true);
    fetchQuizRawHtml(quiz, getStoredGithubConfig())
      .then((html) => {
        setHtmlContent(html || '');
      })
      .catch((err) => {
        setError(err?.message || 'Failed to load HTML content.');
      })
      .finally(() => setIsLoading(false));
  }, [isOpen, quiz]);

  if (!isOpen || !quiz) return null;

  const handleSave = async () => {
    setError(null);
    setSuccess(null);

    if (!hasAdminToken()) {
      setError('GitHub Personal Access Token is required in GitHub Settings to save changes.');
      return;
    }

    setIsSaving(true);
    const parts = quiz.path.split('/');
    const filename = parts.pop() || quiz.filename;
    const folderPath = parts.join('/');

    const res = await commitFileToGitHub(
      folderPath,
      filename,
      htmlContent,
      commitMessage.trim() || `Update ${filename}`,
      getStoredGithubConfig(),
      quiz.sha
    );

    setIsSaving(false);
    if (!res.success) {
      setError(res.error || 'Failed to save changes to GitHub.');
      return;
    }

    playSuccessChime();
    setSuccess('Saved & pushed to GitHub!');
    onSaved?.();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-4xl h-[85vh] rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-stone-900 dark:text-stone-100 truncate">
              Edit: {quiz.title || quiz.filename}
            </h2>
            <p className="text-xs text-stone-500 truncate">{quiz.path}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setPreviewMode(!previewMode)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800"
            >
              {previewMode ? <Code className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              {previewMode ? 'Edit HTML' : 'Preview'}
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-stone-500 hover:bg-stone-200/60 dark:hover:bg-stone-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 p-4 flex flex-col gap-3">
          {isLoading ? (
            <div className="flex-1 flex items-center justify-center text-sm text-stone-500 gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading HTML content...
            </div>
          ) : previewMode ? (
            <iframe
              title="HTML Preview"
              srcDoc={htmlContent}
              className="flex-1 w-full rounded-xl border border-stone-200 dark:border-stone-800 bg-white"
              sandbox="allow-scripts allow-same-origin"
            />
          ) : (
            <textarea
              value={htmlContent}
              onChange={(e) => setHtmlContent(e.target.value)}
              spellCheck={false}
              className="flex-1 w-full p-3.5 rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950 font-mono text-xs text-stone-900 dark:text-stone-100 resize-none focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
          )}

          {error && (
            <div className="flex items-center gap-2 p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          {success && (
            <div className="flex items-center gap-2 p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs">
              <Check className="w-4 h-4 shrink-0" />
              <span>{success}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950 flex flex-wrap items-center justify-between gap-3">
          <input
            type="text"
            value={commitMessage}
            onChange={(e) => setCommitMessage(e.target.value)}
            placeholder="Commit message..."
            className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs text-stone-900 dark:text-stone-100"
          />
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg text-xs font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-200/60 dark:hover:bg-stone-800"
            >
              Close
            </button>
            <button
              onClick={handleSave}
              disabled={isSaving || isLoading}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {isSaving ? 'Saving...' : 'Save to GitHub'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
