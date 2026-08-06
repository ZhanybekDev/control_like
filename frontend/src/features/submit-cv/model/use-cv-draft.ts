import { useEffect, useRef, useState } from 'react'
import type { UseFormReturn } from 'react-hook-form'
import {
  clearCvDraft,
  loadCvDraft,
  saveCvDraft,
  type LoadedDraft,
} from './draft-storage'
import { forDraft, type CvFormValues } from './schema'

// How long typing pauses before the draft is written. Long enough that a burst
// of keystrokes is one write, short enough that a reload right after typing
// still finds the text.
const AUTOSAVE_DELAY_MS = 800

export type DraftStatus = 'loading' | 'ready' | 'unavailable'

export interface DraftLoadState {
  status: DraftStatus
  draft: LoadedDraft | null
}

// Reads the draft before the form exists. Restoring through a loader rather
// than a `reset` inside an effect is deliberate: `useForm` reads its default
// values once, so resetting afterwards renders every field empty for a tick
// first — a visible flash across a form this long.
export function useLoadCvDraft(): DraftLoadState {
  const [state, setState] = useState<DraftLoadState>({
    status: 'loading',
    draft: null,
  })

  useEffect(() => {
    let active = true
    void loadCvDraft()
      .then((draft) => {
        if (active) setState({ status: 'ready', draft })
      })
      .catch(() => {
        // Storage refused. The form stays usable; the UI says drafts are off.
        if (active) setState({ status: 'unavailable', draft: null })
      })
    return () => {
      active = false
    }
  }, [])

  return state
}

export interface DraftAutosave {
  // When the draft was last written, so the form can show it.
  savedAt: number | null
  // True once the browser has refused a write — the UI stops promising a draft.
  unavailable: boolean
  clear: () => void
}

// Writes the form to the draft store as it is filled in, and hands back the
// controls the form needs to talk about it.
export function useCvDraftAutosave(
  form: UseFormReturn<CvFormValues>,
  { enabled, restoredAt }: { enabled: boolean; restoredAt: number | null },
): DraftAutosave {
  const [savedAt, setSavedAt] = useState<number | null>(restoredAt)
  const [unavailable, setUnavailable] = useState(!enabled)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const { watch, getValues } = form

  useEffect(() => {
    if (unavailable) return
    const subscription = watch(() => {
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => {
        void saveCvDraft(forDraft(getValues()))
          .then(setSavedAt)
          .catch(() => setUnavailable(true))
      }, AUTOSAVE_DELAY_MS)
    })
    return () => {
      subscription.unsubscribe()
      if (timer.current) clearTimeout(timer.current)
    }
  }, [watch, getValues, unavailable])

  const clear = (): void => {
    if (timer.current) clearTimeout(timer.current)
    setSavedAt(null)
    void clearCvDraft().catch(() => setUnavailable(true))
  }

  return { savedAt, unavailable, clear }
}
