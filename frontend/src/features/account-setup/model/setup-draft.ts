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
// The passwords are deliberately absent. Everything here can be read by anyone
// who later opens devtools on that machine before the tab is closed, and a
// freshly chosen password does not belong in that set — the same call already
// made for the passport in the CV draft. Retyping two short fields is the price.
const KEY = 'account-setup-draft'

export type SetupDraftField = 'pin' | Exclude<ProfileField, 'telegramUsername'>

export type SetupDraft = Partial<Record<SetupDraftField, string>>

const FIELDS: readonly SetupDraftField[] = [
  'pin',
  'fullName',
  'birthDate',
  'position',
]

// A browser can refuse storage outright (private mode, storage disabled). The
// wizard must still work, so a refusal costs the draft and nothing else.
export function loadSetupDraft(): SetupDraft {
  let raw: string | null
  try {
    raw = sessionStorage.getItem(KEY)
  } catch {
    return {}
  }
  if (!raw) return {}

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return {}
  }
  if (typeof parsed !== 'object' || parsed === null) return {}

  // Only the known fields, only strings — a hand-edited or outdated record must
  // not put anything unexpected into the form state.
  const draft: SetupDraft = {}
  for (const field of FIELDS) {
    const value = (parsed as Record<string, unknown>)[field]
    if (typeof value === 'string') draft[field] = value
  }
  return draft
}

export function saveSetupDraft(draft: SetupDraft): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(draft))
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
