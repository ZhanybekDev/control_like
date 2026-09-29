import {
  useInfiniteQuery,
  useQuery,
  type InfiniteData,
} from '@tanstack/react-query'
import { chatApi } from '../api/chat-api'
import type {
  CabinetRef,
  ChatMe,
  HistoryPage,
  MediaPage,
  MediaSection,
  ReaderView,
  RoomDetail,
  RoomMembers,
  RoomSummary,
  RoomTasksPage,
} from './types'

export const chatKeys = {
  all: ['chat'] as const,
  me: ['chat', 'me'] as const,
  rooms: ['chat', 'rooms'] as const,
  room: (peer: number) => ['chat', 'room', peer] as const,
  history: (peer: number) => ['chat', 'history', peer] as const,
  histories: ['chat', 'history'] as const,
  members: (peer: number) => ['chat', 'members', peer] as const,
  media: (peer: number, section?: MediaSection) =>
    section === undefined
      ? (['chat', 'media', peer] as const)
      : (['chat', 'media', peer, section] as const),
  tasks: (peer: number) => ['chat', 'tasks', peer] as const,
  search: (peer: number, q: string) => ['chat', 'search', peer, q] as const,
  readers: (messageId: number) => ['chat', 'readers', messageId] as const,
  taskCardTargets: (taskId: number) => ['chat', 'task-card-targets', taskId] as const,
}

export type HistoryData = InfiniteData<HistoryPage>

/** Мой кабинет. Без кабинета чата нет — страница объясняет почему. */
export function useChatMe() {
  return useQuery<ChatMe>({
    queryKey: chatKeys.me,
    queryFn: ({ signal }) => chatApi.me(signal),
    staleTime: Infinity,
  })
}

export function useRooms(enabled: boolean) {
  return useQuery<RoomSummary[]>({
    queryKey: chatKeys.rooms,
    queryFn: ({ signal }) => chatApi.rooms(signal),
    enabled,
  })
}

export function useRoom(peer: number) {
  return useQuery<RoomDetail>({
    queryKey: chatKeys.room(peer),
    queryFn: ({ signal }) => chatApi.room(peer, signal),
  })
}

/**
 * История треда страницами назад. Первая страница — самые свежие; новые
 * сообщения дописывает в неё сокет, поэтому запрос сам не устаревает.
 */
export function useHistory(peer: number) {
  return useInfiniteQuery({
    queryKey: chatKeys.history(peer),
    queryFn: ({ pageParam, signal }) =>
      chatApi.history(
        peer,
        pageParam === null ? {} : { beforeSeq: pageParam },
        signal,
      ),
    initialPageParam: null as number | null,
    getNextPageParam: (page) =>
      page.hasMore && page.messages.length > 0 ? page.messages[0].seq : undefined,
    staleTime: Infinity,
  })
}

export function useRoomMembers(peer: number, enabled: boolean) {
  return useQuery<RoomMembers>({
    queryKey: chatKeys.members(peer),
    queryFn: ({ signal }) => chatApi.members(peer, signal),
    enabled,
  })
}

export function useReaders(messageId: number | null) {
  return useQuery<ReaderView[]>({
    queryKey: chatKeys.readers(messageId ?? 0),
    queryFn: ({ signal }) => chatApi.readers(messageId as number, signal),
    enabled: messageId !== null,
  })
}

const MIN_SEARCH_CHARS = 2

export function useSearchMessages(peer: number, q: string) {
  const query = q.trim()
  return useQuery({
    queryKey: chatKeys.search(peer, query),
    queryFn: ({ signal }) => chatApi.search(peer, query, signal),
    enabled: query.length >= MIN_SEARCH_CHARS,
  })
}

export function useRoomMedia(peer: number, section: MediaSection) {
  return useInfiniteQuery({
    queryKey: chatKeys.media(peer, section),
    queryFn: ({ pageParam, signal }): Promise<MediaPage> =>
      chatApi.media(peer, section, pageParam ?? undefined, signal),
    initialPageParam: null as number | null,
    getNextPageParam: (page) =>
      page.hasMore && page.items.length > 0
        ? page.items[page.items.length - 1].seq
        : undefined,
  })
}

/** Вкладка «Задачи»: каждая задача треда один раз, свежие сверху. */
export function useRoomTasks(peer: number, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: chatKeys.tasks(peer),
    queryFn: ({ pageParam, signal }): Promise<RoomTasksPage> =>
      chatApi.tasks(peer, pageParam ?? undefined, signal),
    initialPageParam: null as number | null,
    getNextPageParam: (page) =>
      page.hasMore && page.items.length > 0
        ? page.items[page.items.length - 1].seq
        : undefined,
    enabled,
  })
}

/** Кабинеты, куда можно отправить карточку этой задачи (её стороны, кроме моего). */
export function useTaskCardTargets(taskId: number, enabled: boolean) {
  return useQuery<CabinetRef[]>({
    queryKey: chatKeys.taskCardTargets(taskId),
    queryFn: ({ signal }) => chatApi.taskCardTargets(taskId, signal),
    enabled,
  })
}
