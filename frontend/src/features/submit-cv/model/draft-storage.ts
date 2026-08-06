import { createStore, del, get, set } from 'idb-keyval'
import type { CvFormValues } from './schema'

// The draft lives in IndexedDB rather than localStorage because the form holds
// `File` objects — the required photo and up to three attachments. Web Storage
// keeps only strings, and base64-ing a 10 MB attachment would blow its ~5 MB
// quota. IndexedDB stores values by structured clone, which handles File
// natively, so the whole values object goes in as one record with no
// serialisation and no special case for the files.
const store = createStore('control-like', 'cv-draft')
const DRAFT_KEY = 'apply'

// The questionnaire carries a name, a date of birth, a phone number, a home
// address and the candidate's family, and the page is public — it may well be
// filled in on a shared computer. So a draft is not kept indefinitely: it
// expires, it is cleared on a successful submit, and the form offers a button to
// wipe it now. The passport is excluded from what is written here at all — see
// `NOT_PERSISTED` in schema.ts.
const DRAFT_TTL_MS = 7 * 24 * 60 * 60 * 1000

interface StoredDraft {
  savedAt: number
  values: CvFormValues
}

export interface LoadedDraft {
  savedAt: number
  values: CvFormValues
}

// A browser can refuse storage outright (private mode, storage disabled). That
// is reported rather than swallowed: the form still works, but it says plainly
// that nothing is being saved instead of pretending otherwise.
export class DraftStorageUnavailableError extends Error {
  constructor(cause: unknown) {
    super('Draft storage is unavailable')
    this.name = 'DraftStorageUnavailableError'
    this.cause = cause
  }
}

export async function loadCvDraft(now = Date.now()): Promise<LoadedDraft | null> {
  let stored: StoredDraft | undefined
  try {
    stored = await get<StoredDraft>(DRAFT_KEY, store)
  } catch (error) {
    throw new DraftStorageUnavailableError(error)
  }
  if (!stored) return null
  if (now - stored.savedAt > DRAFT_TTL_MS) {
    await clearCvDraft()
    return null
  }
  return { savedAt: stored.savedAt, values: stored.values }
}

export async function saveCvDraft(
  values: CvFormValues,
  now = Date.now(),
): Promise<number> {
  try {
    await set(DRAFT_KEY, { savedAt: now, values } satisfies StoredDraft, store)
  } catch (error) {
    throw new DraftStorageUnavailableError(error)
  }
  return now
}

export async function clearCvDraft(): Promise<void> {
  try {
    await del(DRAFT_KEY, store)
  } catch (error) {
    throw new DraftStorageUnavailableError(error)
  }
}
