import { useCallback, useEffect, useState } from 'react';
import {
  deleteStudyLesson,
  listSavedStudyLessons,
  type SavedStudyLessonEntry,
} from '../services/storage';

export function useSavedStudyLessons(refreshKey: number) {
  const [savedLessons, setSavedLessons] = useState<SavedStudyLessonEntry[]>([]);

  useEffect(() => {
    let active = true;
    void listSavedStudyLessons()
      .then((list) => {
        if (active) setSavedLessons(list);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [refreshKey]);

  const removeLesson = useCallback(async (id: string) => {
    await deleteStudyLesson(id).catch(() => undefined);
    setSavedLessons((prev) => prev.filter((item) => item.id !== id));
  }, []);

  return { savedLessons, removeLesson };
}
