import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useCommunityUnread } from './useCommunityUnread'

function answer(...counts: number[]) {
  const fetchMock = vi.fn(async () => {
    const topics = counts.length > 1 ? counts.shift()! : counts[0]
    return { ok: true, status: 200, statusText: 'OK', json: async () => ({ topics, notifications: topics * 10 }) } as Response
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('useCommunityUnread', () => {
  it('asks on sign-in and again when refreshed', async () => {
    const fetchMock = answer(3, 1)
    const { result } = renderHook(() => useCommunityUnread(7))
    await waitFor(() => expect(result.current.topics).toBe(3))
    expect(result.current.notifications).toBe(30) // the mock answers notifications = topics x 10
    expect(fetchMock).toHaveBeenCalledWith('/api/community/unread', expect.anything())

    act(() => result.current.refresh())
    await waitFor(() => expect(result.current.topics).toBe(1))
  })

  it('asks again every minute and when the tab comes back into view', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const fetchMock = answer(0)
    renderHook(() => useCommunityUnread(7))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000)
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)

    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('asks nothing signed out, and drops the count when the account changes', async () => {
    const fetchMock = answer(4)
    const { result, rerender } = renderHook(({ userId }) => useCommunityUnread(userId), {
      initialProps: { userId: null as number | null },
    })
    expect(result.current.topics).toBe(0)
    expect(fetchMock).not.toHaveBeenCalled()

    rerender({ userId: 7 })
    await waitFor(() => expect(result.current.topics).toBe(4))
    rerender({ userId: null })
    expect(result.current.topics).toBe(0)
  })

  it('keeps the last count when the server cannot be reached', async () => {
    const fetchMock = answer(2)
    const { result } = renderHook(() => useCommunityUnread(7))
    await waitFor(() => expect(result.current.topics).toBe(2))
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    act(() => result.current.refresh())
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(result.current.topics).toBe(2)
  })
})
