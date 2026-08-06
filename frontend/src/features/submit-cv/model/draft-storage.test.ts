import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// jsdom ships no IndexedDB, and these tests are about our own rules — the TTL,
// what is stored, and how a refusing browser is reported — not about idb-keyval.
const store = new Map<string, unknown>()
const get = vi.fn(async (key: string) => store.get(key))
const set = vi.fn(async (key: string, value: unknown) => {
  store.set(key, value)
})
const del = vi.fn(async (key: string) => {
  store.delete(key)
})

vi.mock('idb-keyval', () => ({
  createStore: () => ({}),
  get: (key: string) => get(key),
  set: (key: string, value: unknown) => set(key, value),
  del: (key: string) => del(key),
}))

const {
  DraftStorageUnavailableError,
  clearCvDraft,
  loadCvDraft,
  saveCvDraft,
} = await import('./draft-storage')
const { emptyCvForm } = await import('./schema')

const DAY_MS = 24 * 60 * 60 * 1000

beforeEach(() => {
  store.clear()
  get.mockClear()
  set.mockClear()
  del.mockClear()
  get.mockImplementation(async (key: string) => store.get(key))
  set.mockImplementation(async (key: string, value: unknown) => {
    store.set(key, value)
  })
  del.mockImplementation(async (key: string) => {
    store.delete(key)
  })
})

afterEach(() => vi.restoreAllMocks())

describe('cv draft storage', () => {
  it('should_return_nothing_when_no_draft_was_ever_saved', async () => {
    expect(await loadCvDraft()).toBeNull()
  })

  it('should_round_trip_the_answers', async () => {
    const values = { ...emptyCvForm(), lastName: 'Иванова' }
    await saveCvDraft(values, 1_000)

    const loaded = await loadCvDraft(2_000)
    expect(loaded?.values.lastName).toBe('Иванова')
    expect(loaded?.savedAt).toBe(1_000)
  })

  it('should_keep_the_picked_files_as_files', async () => {
    // The whole reason this uses IndexedDB rather than localStorage: a File
    // cannot survive JSON, and the photo is required.
    const photo = new File(['bytes'], 'photo.jpg', { type: 'image/jpeg' })
    const diploma = new File(['pdf'], 'diplom.pdf', { type: 'application/pdf' })
    await saveCvDraft({ ...emptyCvForm(), photo, documents: { diploma } })

    const loaded = await loadCvDraft()
    expect(loaded?.values.photo).toBeInstanceOf(File)
    expect(loaded?.values.photo.name).toBe('photo.jpg')
    expect(loaded?.values.documents.diploma?.name).toBe('diplom.pdf')
  })

  it('should_forget_a_draft_older_than_a_week', async () => {
    await saveCvDraft(emptyCvForm(), 0)

    expect(await loadCvDraft(8 * DAY_MS)).toBeNull()
    // And it is actually removed, not merely hidden from this read.
    expect(del).toHaveBeenCalled()
  })

  it('should_still_return_a_draft_that_is_a_few_days_old', async () => {
    await saveCvDraft({ ...emptyCvForm(), firstName: 'Айгерим' }, 0)
    const loaded = await loadCvDraft(3 * DAY_MS)
    expect(loaded?.values.firstName).toBe('Айгерим')
  })

  it('should_clear_on_demand', async () => {
    await saveCvDraft(emptyCvForm(), 1_000)
    await clearCvDraft()
    expect(await loadCvDraft(1_100)).toBeNull()
  })

  it.each([
    ['load', () => loadCvDraft()],
    ['save', () => saveCvDraft(emptyCvForm())],
    ['clear', () => clearCvDraft()],
  ])(
    'should_report_a_browser_that_refuses_storage_on_%s',
    async (_name, call) => {
      const refuse = async () => {
        throw new Error('storage disabled')
      }
      get.mockImplementation(refuse)
      set.mockImplementation(refuse)
      del.mockImplementation(refuse)

      await expect(call()).rejects.toBeInstanceOf(DraftStorageUnavailableError)
    },
  )
})
