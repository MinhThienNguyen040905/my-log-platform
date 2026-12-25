'use client';

import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useJournal } from '@/features/journal';
import { createWin, deleteWin, listWins, updateWin, type Win, type WinInput } from '../api/wins';

const PAGE = 20;

export function useWins() {
  const { userId } = useJournal();
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: ['wins', userId] });
  const wins = useInfiniteQuery({
    queryKey: ['wins', userId, 'pages'],
    queryFn: ({ pageParam }) => listWins(pageParam, PAGE),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  });
  const create = useMutation({ mutationFn: (input: WinInput) => createWin(input), onSuccess: refresh });
  const update = useMutation({ mutationFn: ({ win, input }: { win: Win; input: WinInput }) => updateWin(win, input), onSettled: refresh });
  const remove = useMutation({ mutationFn: (id: string) => deleteWin(id), onSettled: refresh });
  return { wins, create, update, remove };
}
