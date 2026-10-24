import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { apiGet, ApiError } from '@/shared/api'
import { observedAccessState, clearObservedAccess, denyObservedRoom } from '@/shared/config'
import type {
  CabinetRef,
  ChatMessage,
  HistoryPage,
  MediaPage,
  MediaSection,
  ReaderView,
  RoomMembers,
  RoomTasksPage,
} from './types'

export interface ObservedRoom {
  roomId: number
  first: CabinetRef
  second: CabinetRef
  canWrite: true
}
interface ObservedRoomsPage {
  rooms: ObservedRoom[]
  nextCursor: string | null
}
export const observedKeys = {
  all: ['chat-observed'] as const,
  user: (userId: number) => ['chat-observed', userId] as const,
  rooms: (userId: number) =>
    ['chat-observed', userId, observedAccessState().revision, 'rooms'] as const,
  room: (userId: number, roomId: number) =>
    ['chat-observed', userId, observedAccessState().revision, 'room', roomId] as const,
}
const path = (id: number) => `/chat/observed-rooms/${id}`

async function observedGet<T>(url: string, options: { signal?: AbortSignal }): Promise<T> {
  try {
    return await apiGet<T>(url, options)
  } catch (error) {
    if (error instanceof ApiError && [401, 403, 404].includes(error.status)) {
      const room = /^\/chat\/observed-rooms\/(\d+)(?:\/|$)/.exec(url)
      if (error.status !== 401 && room) denyObservedRoom(Number(room[1]))
      else clearObservedAccess()
    }
    throw error
  }
}

export function useObservedRooms(userId: number, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: observedKeys.rooms(userId),
    enabled,
    queryFn: ({ pageParam, signal }) =>
      observedGet<ObservedRoomsPage>(
        `/chat/observed-rooms${pageParam ? `?cursor=${pageParam}` : ''}`,
        { signal },
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    staleTime: 0,
  })
}
export function useObservedRoom(userId: number, roomId: number, enabled: boolean) {
  return useQuery({
    queryKey: observedKeys.room(userId, roomId),
    enabled,
    queryFn: ({ signal }) => observedGet<ObservedRoom>(path(roomId), { signal }),
    staleTime: 0,
  })
}
export function useObservedHistory(userId: number, roomId: number, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: [...observedKeys.room(userId, roomId), 'history'],
    enabled,
    queryFn: ({ pageParam, signal }) =>
      observedGet<HistoryPage>(
        `${path(roomId)}/messages${pageParam ? `?beforeSeq=${pageParam}` : ''}`,
        { signal },
      ),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (page) => (page.hasMore ? page.messages[0]?.seq : undefined),
    staleTime: 0,
  })
}
export function useObservedSearch(userId: number, roomId: number, q: string, enabled: boolean) {
  return useQuery({
    queryKey: [...observedKeys.room(userId, roomId), 'search', q],
    enabled: enabled && q.trim().length >= 2,
    queryFn: ({ signal }) =>
      observedGet<ChatMessage[]>(`${path(roomId)}/search?q=${encodeURIComponent(q)}`, { signal }),
    staleTime: 0,
  })
}
export function useObservedMembers(userId: number, roomId: number, enabled: boolean) {
  return useQuery({
    queryKey: [...observedKeys.room(userId, roomId), 'members'],
    enabled,
    queryFn: ({ signal }) =>
      observedGet<{ first: RoomMembers['me']; second: RoomMembers['peer'] }>(
        `${path(roomId)}/members`,
        { signal },
      ),
  })
}
export function useObservedMedia(
  userId: number,
  roomId: number,
  section: MediaSection,
  enabled: boolean,
) {
  return useInfiniteQuery({
    queryKey: [...observedKeys.room(userId, roomId), 'media', section],
    enabled,
    queryFn: ({ pageParam, signal }) =>
      observedGet<MediaPage>(
        `${path(roomId)}/media?section=${section}${pageParam ? `&beforeSeq=${pageParam}` : ''}`,
        { signal },
      ),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (page) => (page.hasMore ? page.items.at(-1)?.seq : undefined),
  })
}
export function useObservedTasks(userId: number, roomId: number, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: [...observedKeys.room(userId, roomId), 'tasks'],
    enabled,
    queryFn: ({ pageParam, signal }) =>
      observedGet<RoomTasksPage>(
        `${path(roomId)}/tasks${pageParam ? `?beforeSeq=${pageParam}` : ''}`,
        { signal },
      ),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (page) => (page.hasMore ? page.items.at(-1)?.seq : undefined),
  })
}
export function useObservedReaders(
  userId: number,
  roomId: number,
  messageId: number | null,
  enabled: boolean,
) {
  return useQuery({
    queryKey: [...observedKeys.room(userId, roomId), 'readers', messageId],
    enabled: enabled && messageId !== null,
    queryFn: ({ signal }) =>
      observedGet<ReaderView[]>(`${path(roomId)}/messages/${messageId}/readers`, { signal }),
  })
}
