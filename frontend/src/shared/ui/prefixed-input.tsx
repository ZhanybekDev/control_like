import * as React from 'react'

import { cn } from '@/shared/lib/utils'
import { Input } from './input'

// Input with a fixed visual prefix (e.g. "@") shown inside the field. The prefix
// is decoration only — it is never part of the input's value, so callers keep
// storing the bare username.
function PrefixedInput({
  prefix,
  className,
  ...props
}: { prefix: string } & React.ComponentProps<'input'>) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 select-none text-base text-muted-foreground md:text-sm">
        {prefix}
      </span>
      <Input className={cn('pl-6', className)} {...props} />
    </div>
  )
}

export { PrefixedInput }
