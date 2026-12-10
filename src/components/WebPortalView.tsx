import React from 'react';
import {
  Folder,
  BookOpen,
  HelpCircle,
  Play,
  CheckCircle2,
  ChevronRight,
  Sparkles,
  Upload,
  FileText,
  Pencil,
  FolderInput,
  Trash2,
  Code,
  CheckSquare,
  Square,
} from 'lucide-react';
import { FolderNode, QuizItem, DeleteItemTarget } from '../types';
import { StudyProgressMap } from '../utils/studyProgress';
import { MoveTarget } from './MoveItemModal';
import { RenameTarget } from './RenameItemModal';

interface WebPortalViewProps {
  currentFolder: FolderNode;
  folders: FolderNode[];
  quizzes: QuizItem[];
  contentFilter: 'all' | 'lesson' | 'quiz';
  searchQuery: string;
  studyProgress: StudyProgressMap;
  onOpenFolder: (folder: FolderNode) => void;
  onOpenQuiz: (quiz: QuizItem) => void;
  onOpenFastUpload: () => void;
  isOwner?: boolean;
  onRenameItem?: (target: RenameTarget) => void;
  onMoveItem?: (target: MoveTarget) => void;
  onDeleteQuiz?: (quiz: QuizItem) => void;
  onDeleteFolder?: (folder: FolderNode) => void;
  onEditQuizHtml?: (quiz: QuizItem) => void;
  selectedTargets?: Map<string, DeleteItemTarget>;
  onToggleSelectTarget?: (target: DeleteItemTarget) => void;
  onSelectAllTargets?: (targets: DeleteItemTarget[]) => void;
  onClearSelection?: () => void;
  onRequestDeleteSelected?: () => void;
}

const FOLDER_ACCENTS = [
  'from-emerald-600 to-teal-700',
  'from-amber-500 to-orange-600',
  'from-teal-600 to-cyan-700',
  'from-stone-600 to-stone-800',
  'from-lime-600 to-emerald-700',
  'from-rose-600 to-red-700',
];

function isLessonItem(quiz: QuizItem): boolean {
  const text = `${quiz.category || ''} ${quiz.title || ''} ${quiz.filename || ''}`.toLowerCase();
  return (
    text.includes('lesson') ||
    text.includes('lecture') ||
    text.includes('note') ||
    text.includes('study') ||
    text.includes('summary')
  );
}

function cleanDisplayTitle(quiz: QuizItem): string {
  const raw = quiz.title || quiz.filename || 'Untitled';
  return raw.replace(/\.html?$/i, '').replace(/_/g, ' ').trim();
}

function countItemsRecursive(folder: FolderNode): number {
  let count = (folder.quizzes?.length || 0) + (folder.folders?.length || 0);
  if (folder.folders) {
    for (const sub of folder.folders) {
      count += countItemsRecursive(sub);
    }
  }
  return count;
}

export const WebPortalView: React.FC<WebPortalViewProps> = ({
  currentFolder,
  folders,
  quizzes,
  contentFilter,
  searchQuery,
  studyProgress,
  onOpenFolder,
  onOpenQuiz,
  onOpenFastUpload,
  isOwner = false,
  onRenameItem,
  onMoveItem,
  onDeleteQuiz,
  onDeleteFolder,
  onEditQuizHtml,
  selectedTargets,
  onToggleSelectTarget,
  onSelectAllTargets,
  onClearSelection,
  onRequestDeleteSelected,
}) => {
  const q = searchQuery.trim().toLowerCase();

  const filteredFolders = folders.filter((f) =>
    !q ? true : f.name.toLowerCase().includes(q)
  );

  const filteredQuizzes = quizzes.filter((quiz) => {
    const lesson = isLessonItem(quiz);
    if (contentFilter === 'lesson' && !lesson) return false;
    if (contentFilter === 'quiz' && lesson) return false;
    if (!q) return true;
    return (
      cleanDisplayTitle(quiz).toLowerCase().includes(q) ||
      (quiz.category || '').toLowerCase().includes(q) ||
      (quiz.description || '').toLowerCase().includes(q)
    );
  });

  const displayFolderName = !currentFolder.name
    ? 'Study Library'
    : currentFolder.name.replace(/_/g, ' ');

  const allVisibleTargets: DeleteItemTarget[] = [
    ...filteredFolders.map((folder) => ({
      type: 'folder' as const,
      id: folder.id,
      name: folder.name,
      path: folder.path,
      quizCount: countItemsRecursive(folder),
    })),
    ...filteredQuizzes.map((quiz) => ({
      type: 'quiz' as const,
      id: quiz.id,
      name: quiz.title,
      path: quiz.path,
      sha: quiz.sha,
      category: quiz.category,
    })),
  ];
  const selectedCount = selectedTargets?.size || 0;

  return (
    <main className="flex-1 overflow-y-auto bg-stone-50 dark:bg-stone-950">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        {/* Owner Bulk Control Bar */}
        {isOwner && allVisibleTargets.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 shadow-xs">
            <div className="flex items-center gap-2 text-xs">
              <button
                onClick={() =>
                  selectedCount === allVisibleTargets.length
                    ? onClearSelection?.()
                    : onSelectAllTargets?.(allVisibleTargets)
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 font-medium"
              >
                {selectedCount === allVisibleTargets.length ? (
                  <CheckSquare className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Square className="w-3.5 h-3.5 text-stone-400" />
                )}
                {selectedCount === allVisibleTargets.length ? 'Deselect All' : `Select All (${allVisibleTargets.length})`}
              </button>
              {selectedCount > 0 && (
                <span className="text-stone-500 dark:text-stone-400 font-medium">
                  {selectedCount} selected
                </span>
              )}
            </div>

            {selectedCount > 0 && onRequestDeleteSelected && (
              <button
                onClick={onRequestDeleteSelected}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-xs transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Selected ({selectedCount})
              </button>
            )}
          </div>
        )}
        {/* Hero Banner */}
        <section className="rounded-2xl bg-gradient-to-r from-emerald-800 via-teal-800 to-emerald-900 p-6 sm:p-8 text-white shadow-lg shadow-emerald-900/20 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-400/20 text-amber-200 text-xs font-medium backdrop-blur-xs">
              <Sparkles className="w-3.5 h-3.5" />
              Interactive Learning Hub
            </div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-2xl sm:text-3xl font-bold capitalize tracking-tight">
                {displayFolderName}
              </h2>
              {isOwner && onRenameItem && currentFolder.path !== '' && (
                <button
                  onClick={() => onRenameItem({ type: 'folder', folder: currentFolder })}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-medium backdrop-blur-xs transition-colors"
                  title={`Rename folder "${currentFolder.name}"`}
                >
                  <Pencil className="w-3 h-3" />
                  <span>Rename</span>
                </button>
              )}
            </div>
            <p className="text-sm text-emerald-100">
              {filteredFolders.length > 0 && `${filteredFolders.length} subject${filteredFolders.length > 1 ? 's' : ''}`}
              {filteredFolders.length > 0 && filteredQuizzes.length > 0 && ' · '}
              {filteredQuizzes.length > 0 && `${filteredQuizzes.length} lesson${filteredQuizzes.length > 1 ? 's' : ''} & quiz${filteredQuizzes.length > 1 ? 'zes' : ''}`}
              {filteredFolders.length === 0 && filteredQuizzes.length === 0 && 'No items in this section yet'}
            </p>
          </div>
          {isOwner && (
            <button
              onClick={onOpenFastUpload}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-400 text-stone-950 hover:bg-amber-300 font-semibold text-sm shadow-sm transition-colors shrink-0"
            >
              <Upload className="w-4 h-4" />
              Upload Lesson / Quiz
            </button>
          )}
        </section>

        {/* Subjects / Folders Grid */}
        {filteredFolders.length > 0 && (
          <section className="space-y-4">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Subjects &amp; Modules
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredFolders.map((folder, idx) => {
                const total = countItemsRecursive(folder);
                const accent = FOLDER_ACCENTS[idx % FOLDER_ACCENTS.length];
                const isSelected = !!selectedTargets?.has(folder.path);
                return (
                  <div
                    key={folder.path}
                    onClick={() => onOpenFolder(folder)}
                    className={`group cursor-pointer text-left p-5 rounded-2xl bg-white dark:bg-stone-900 border transition-all flex items-center justify-between gap-3 ${
                      isSelected
                        ? 'border-rose-500 ring-2 ring-rose-500/20'
                        : 'border-stone-200 dark:border-stone-800 hover:border-emerald-500 dark:hover:border-emerald-500 hover:shadow-md'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {isOwner && onToggleSelectTarget && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleSelectTarget({
                              type: 'folder',
                              id: folder.id,
                              name: folder.name,
                              path: folder.path,
                              quizCount: total,
                            });
                          }}
                          className="p-1 text-stone-400 hover:text-emerald-600 shrink-0"
                          title="Select folder"
                        >
                          {isSelected ? (
                            <CheckSquare className="w-4 h-4 text-rose-600" />
                          ) : (
                            <Square className="w-4 h-4" />
                          )}
                        </button>
                      )}
                      <div
                        className={`w-12 h-12 rounded-xl bg-gradient-to-br ${accent} text-white flex items-center justify-center shrink-0 shadow-sm`}
                      >
                        <Folder className="w-6 h-6" />
                      </div>
                      <div className="min-w-0">
                        <h4 className="text-base font-semibold text-stone-900 dark:text-stone-100 truncate capitalize group-hover:text-emerald-700 dark:group-hover:text-emerald-400 transition-colors">
                          {folder.name.replace(/_/g, ' ')}
                        </h4>
                        <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                          {total} {total === 1 ? 'item' : 'items'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                      {isOwner && onRenameItem && (
                        <button
                          onClick={() => onRenameItem({ type: 'folder', folder })}
                          className="p-1.5 rounded-lg text-stone-400 hover:text-emerald-700 hover:bg-stone-100 dark:hover:bg-stone-800"
                          title="Rename folder"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {isOwner && onMoveItem && (
                        <button
                          onClick={() => onMoveItem({ type: 'folder', folder })}
                          className="p-1.5 rounded-lg text-stone-400 hover:text-emerald-700 hover:bg-stone-100 dark:hover:bg-stone-800"
                          title="Move folder"
                        >
                          <FolderInput className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {isOwner && onDeleteFolder && (
                        <button
                          onClick={() => onDeleteFolder(folder)}
                          className="p-1.5 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          title="Delete folder"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <ChevronRight className="w-4 h-4 text-stone-400 ml-0.5" />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Lessons & Quizzes Grid */}
        {filteredQuizzes.length > 0 && (
          <section className="space-y-4">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              {contentFilter === 'lesson'
                ? 'Lessons'
                : contentFilter === 'quiz'
                ? 'Quizzes'
                : 'Lessons & Quizzes'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredQuizzes.map((quiz) => {
                const lesson = isLessonItem(quiz);
                const studied = !!studyProgress[quiz.id]?.completed;
                const title = cleanDisplayTitle(quiz);
                const isSelected = !!selectedTargets?.has(quiz.path);

                return (
                  <div
                    key={quiz.id}
                    onClick={() => onOpenQuiz(quiz)}
                    className={`group cursor-pointer rounded-2xl bg-white dark:bg-stone-900 border transition-all p-5 flex flex-col justify-between gap-4 ${
                      isSelected
                        ? 'border-rose-500 ring-2 ring-rose-500/20'
                        : 'border-stone-200 dark:border-stone-800 hover:border-emerald-500 dark:hover:border-emerald-500 hover:shadow-lg'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {isOwner && onToggleSelectTarget && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleSelectTarget({
                                  type: 'quiz',
                                  id: quiz.id,
                                  name: quiz.title,
                                  path: quiz.path,
                                  sha: quiz.sha,
                                  category: quiz.category,
                                });
                              }}
                              className="p-0.5 text-stone-400 hover:text-emerald-600 shrink-0"
                              title="Select item"
                            >
                              {isSelected ? (
                                <CheckSquare className="w-4 h-4 text-rose-600" />
                              ) : (
                                <Square className="w-4 h-4" />
                              )}
                            </button>
                          )}
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${
                              lesson
                                ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                            }`}
                          >
                            {lesson ? <BookOpen className="w-3.5 h-3.5" /> : <HelpCircle className="w-3.5 h-3.5" />}
                            {lesson ? 'Lesson' : 'Quiz'}
                          </span>
                        </div>

                        {studied && (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 className="w-4 h-4" />
                            Studied
                          </span>
                        )}
                      </div>

                      <h4 className="text-base font-bold text-zinc-900 dark:text-zinc-100 leading-snug line-clamp-2 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                        {title}
                      </h4>

                      {quiz.description && (
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 line-clamp-2">
                          {quiz.description}
                        </p>
                      )}
                    </div>

                    <div className="pt-3 border-t border-stone-100 dark:border-stone-800 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                        {isOwner && onEditQuizHtml && (
                          <button
                            onClick={() => onEditQuizHtml(quiz)}
                            className="p-1.5 rounded-lg text-stone-400 hover:text-emerald-700 hover:bg-stone-100 dark:hover:bg-stone-800"
                            title="Edit HTML"
                          >
                            <Code className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {isOwner && onRenameItem && (
                          <button
                            onClick={() => onRenameItem({ type: 'quiz', quiz })}
                            className="p-1.5 rounded-lg text-stone-400 hover:text-emerald-700 hover:bg-stone-100 dark:hover:bg-stone-800"
                            title="Rename"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {isOwner && onMoveItem && (
                          <button
                            onClick={() => onMoveItem({ type: 'quiz', quiz })}
                            className="p-1.5 rounded-lg text-stone-400 hover:text-emerald-700 hover:bg-stone-100 dark:hover:bg-stone-800"
                            title="Move"
                          >
                            <FolderInput className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {isOwner && onDeleteQuiz && (
                          <button
                            onClick={() => onDeleteQuiz(quiz)}
                            className="p-1.5 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 group-hover:translate-x-0.5 transition-transform">
                        <Play className="w-3.5 h-3.5 fill-current" />
                        {lesson ? 'Open Lesson' : 'Start Quiz'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Empty State */}
        {filteredFolders.length === 0 && filteredQuizzes.length === 0 && (
          <div className="text-center py-16 px-4 rounded-2xl border-2 border-dashed border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50">
            <FileText className="w-10 h-10 mx-auto text-zinc-400 mb-3" />
            <h3 className="text-base font-semibold text-zinc-800 dark:text-zinc-200">
              Nothing here yet
            </h3>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1 mb-5">
              Upload your Lesson or Quiz HTML files to populate this section.
            </p>
            {isOwner && (
              <button
                onClick={onOpenFastUpload}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold transition-colors"
              >
                <Upload className="w-4 h-4" />
                Upload HTML Files
              </button>
            )}
          </div>
        )}
      </div>
    </main>
  );
};
