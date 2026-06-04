import { useState, type FormEvent } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Loader2, Search, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button, Input } from '@/shared/ui'
import { likesApi, type LikeCheckResult } from '@/entities/like-check'

export function CheckLikesForm({
  onResult,
}: {
  onResult: (result: LikeCheckResult | null) => void
}) {
  const { t } = useTranslation()
  const [postUrl, setPostUrl] = useState('')
  const check = useMutation<LikeCheckResult, Error, string>({
    mutationFn: (url) => likesApi.check(url),
    onSuccess: (result) => onResult(result),
    onError: () => onResult(null),
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const url = postUrl.trim()
    if (!url) return
    check.mutate(url)
  }

  return (
    <>
      <form className="flex flex-col gap-3 sm:flex-row" onSubmit={onSubmit}>
        <Input
          value={postUrl}
          onChange={(e) => setPostUrl(e.target.value)}
          className="flex-1"
          placeholder={t('check.post_placeholder')}
        />
        <Button type="submit" disabled={check.isPending || !postUrl.trim()}>
          {check.isPending ? <Loader2 className="animate-spin" /> : <Search />}
          {check.isPending ? t('check.submitting') : t('check.submit')}
        </Button>
      </form>

      {check.isError ? (
        <div className="mt-4 flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <TriangleAlert className="size-4" />
          {check.error.message}
        </div>
      ) : null}
    </>
  )
}
