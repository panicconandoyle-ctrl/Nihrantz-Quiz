const PROGRESS_KEY = 'nihrantz_study_progress_v1';

export interface StudyProgressMap {
  [quizId: string]: {
    completed: boolean;
    lastOpened: string;
    score?: number;
  };
}

export function getStudyProgress(): StudyProgressMap {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function markItemOpened(quizId: string, completed = true): StudyProgressMap {
  const map = getStudyProgress();
  map[quizId] = {
    completed: completed || map[quizId]?.completed || false,
    lastOpened: new Date().toISOString(),
    score: map[quizId]?.score,
  };
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(map));
  } catch {}
  return map;
}

export function getCompletedCount(map: StudyProgressMap): number {
  return Object.values(map).filter((v) => v.completed).length;
}
