import type { ProfileField } from '@/entities/session'

// Linking Telegram sends the employee out to the bot. On a phone that usually
// means leaving the browser, and iOS routinely discards a backgrounded tab —
// coming back reloads the page and every field the wizard held is gone. Since
// the dialog cannot be closed, that reads as the form eating the answers.
//
// sessionStorage is the right shelf for this: it survives a reload of the same
// tab, which is exactly the case above, and it dies when the tab closes, so a
// shared computer keeps nothing.
//
// The record is tied to the account that wrote it. The wizard is shown to new
// employees, and a shared machine sees several of them: without the owner, one
// person's ПИН — the number that identifies them — would be waiting in the next
// person's form after a logout. `useLogout` already states the rule this
// follows ("protected data never leaks across sessions"); it wipes the query
// cache, which cannot reach sessionStorage, so the check lives here instead of
// depending on any particular way the session ends.
//
// The passwords are deliberately absent. Everything here can be read by anyone
// who opens devtools on that machine before the tab is closed, and a freshly
// chosen password does not belong in that set — the same call already made for
// the passport in the CV draft. Retyping two short fields is the price.
const KEY = 'account-setup-draft'

export type SetupDraftField = 'pin' | Exclude<ProfileField, 'telegramUsername'>

export type SetupDraft = Partial<Record<SetupDraftField, string>>

interface StoredDraft extends SetupDraft {
  userId: number
}

const FIELDS: readonly SetupDraftField[] = [
  'pin',
  'fullName',
  'birthDate',
  'position',
]

// A browser can refuse storage outright (private mode, storage disabled). The
// wizard must still work, so a refusal costs the draft and nothing else.
function read(): StoredDraft | null {
  let raw: string | null
  try {
    raw = sessionStorage.getItem(KEY)
  } catch {
    return null
  }
  if (!raw) return null

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  if (typeof parsed !== 'object' || parsed === null) return null

  const owner = (parsed as Record<string, unknown>).userId
  if (typeof owner !== 'number') return null

  // Only the known fields, only strings — a hand-edited or outdated record must
  // not put anything unexpected into the form state.
  const draft: StoredDraft = { userId: owner }
  for (const field of FIELDS) {
    const value = (parsed as Record<string, unknown>)[field]
    if (typeof value === 'string') draft[field] = value
  }
  return draft
}

/** What `userId` typed earlier in this tab. Another account's record is ignored. */
export function loadSetupDraft(userId: number): SetupDraft {
  const stored = read()
  if (!stored || stored.userId !== userId) return {}
  const draft: SetupDraft = {}
  for (const field of FIELDS) {
    if (stored[field] !== undefined) draft[field] = stored[field]
  }
  return draft
}

export function saveSetupDraft(userId: number, draft: SetupDraft): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ userId, ...draft }))
  } catch {
    // Nothing to do and nothing to tell: the form works, only the draft is lost.
  }
}

export function clearSetupDraft(): void {
  try {
    sessionStorage.removeItem(KEY)
  } catch {
    // Same as above.
  }
}
