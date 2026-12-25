'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useJournal } from '@/features/journal';
import { createLetter, deleteLetter, dismissLetterCard, listLetters, openLetter, updateLetter, type CreateLetter, type UpdateLetter } from '../api/letters';

/** Envelopes and the actions on them. Opened text is returned to the caller and never put in the query cache. */
export function useLetters() {
  const { userId } = useJournal();
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: ['letters', userId] });
  const letters = useQuery({ queryKey: ['letters', userId], queryFn: listLetters });
  // gcTime 0: a finished mutation would otherwise keep the letter's text in memory.
  const create = useMutation({ mutationFn: (input: CreateLetter) => createLetter(input), onSuccess: refresh, gcTime: 0 });
  const open = useMutation({ mutationFn: ({ id, early }: { id: string; early: boolean }) => openLetter(id, early), onSuccess: refresh, gcTime: 0 });
  const update = useMutation({
    mutationFn: ({ id, version, input }: { id: string; version: number; input: UpdateLetter }) => updateLetter(id, version, input),
    onSettled: refresh, gcTime: 0,
  });
  const remove = useMutation({ mutationFn: (id: string) => deleteLetter(id), onSettled: refresh });
  const dismissCard = useMutation({ mutationFn: (id: string) => dismissLetterCard(id), onSettled: refresh });
  return { letters, create, open, update, remove, dismissCard };
}
