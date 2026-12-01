'use client';

import { useEffect, useState } from 'react';
import type { Project } from '@/lib/types';
import { readProjectCover } from './project-file-repository';

export function useProjectCover(project: Pick<Project, 'id' | 'updatedAt'>) {
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    setCoverUrl(null);
    void readProjectCover(project.id).then((url) => {
      if (active) setCoverUrl(url);
    });
    return () => {
      active = false;
    };
  }, [project.id, project.updatedAt]);
  return {
    coverUrl,
    clearCover: () => setCoverUrl(null),
  };
}
