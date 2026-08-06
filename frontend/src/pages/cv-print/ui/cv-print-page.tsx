import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Loader2, Printer } from 'lucide-react'
import {
  useCvApplication,
  useCvPhotoDataUrl,
} from '@/entities/cv-application'
import { Button } from '@/shared/ui'
import { CvPrintView } from '@/widgets/cv-review'

// Give the browser a frame to lay the document out before it snapshots it.
const PRINT_DELAY_MS = 300

// A standalone printable CV, outside the app shell. The browser's own print
// engine turns it into the PDF: that keeps Cyrillic and the photo working with
// no extra font to embed and no second copy of the layout in PDF primitives.
export function CvPrintPage() {
  const { id } = useParams<{ id: string }>()
  const applicationId = Number(id)
  const { data, isLoading, isError } = useCvApplication(
    Number.isInteger(applicationId) ? applicationId : null,
  )
  const photo = useCvPhotoDataUrl(applicationId)
  const [printed, setPrinted] = useState(false)

  const ready = Boolean(data) && photo.settled

  // Printing early would snapshot a half-drawn page — an empty photo frame or
  // no content at all. Fires once; reprinting is the button's job.
  useEffect(() => {
    if (!ready || printed) return
    const timer = setTimeout(() => {
      setPrinted(true)
      window.print()
    }, PRINT_DELAY_MS)
    return () => clearTimeout(timer)
  }, [ready, printed])

  if (!Number.isInteger(applicationId)) {
    return <p className="p-8 text-destructive">Некорректный адрес анкеты.</p>
  }

  if (isLoading || !photo.settled) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (isError || !data) {
    return (
      <p className="p-8 text-destructive">Не удалось загрузить анкету.</p>
    )
  }

  return (
    <div className="min-h-screen bg-neutral-200 py-6 print:bg-white print:py-0">
      {/* Screen-only controls: `print:hidden` keeps them out of the PDF. */}
      <div className="mx-auto mb-4 flex max-w-[210mm] items-center justify-between gap-2 px-4 print:hidden">
        <Button variant="outline" size="sm" asChild>
          <Link to="/cv">
            <ArrowLeft />
            К анкетам
          </Link>
        </Button>
        <Button size="sm" onClick={() => window.print()}>
          <Printer />
          Печать / Сохранить PDF
        </Button>
      </div>
      <CvPrintView cv={data} photoDataUrl={photo.dataUrl} />
    </div>
  )
}
