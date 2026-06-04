import { useTranslation } from 'react-i18next'
import {
  Badge, Card, CardContent, CardDescription, CardHeader, CardTitle,
  Table, TableBody, TableHead, TableHeader, TableRow,
} from '@/shared/ui'
import { LikeResultRow, type LikeCheckResult } from '@/entities/like-check'

export function LikesResult({ result }: { result: LikeCheckResult }) {
  const { t } = useTranslation()

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          {t('check.result_title')}
          <Badge variant="secondary" className="font-normal">
            {t('check.result_summary', { liked: result.likedCount, checked: result.checked })}
          </Badge>
        </CardTitle>
        <CardDescription>
          {t('check.total_likes', { total: result.totalLikes })}{' '}
          {result.likersFetched < result.totalLikes
            ? t('check.partial', { fetched: result.likersFetched })
            : null}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {result.checked === 0 ? (
          <p className="py-6 text-center text-muted-foreground">{t('check.no_active')}</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('check.col_account')}</TableHead>
                <TableHead className="w-32 text-right">{t('check.col_liked')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.results.map((item) => (
                <LikeResultRow
                  key={item.id}
                  item={item}
                  yesLabel={t('common.yes')}
                  noLabel={t('common.no')}
                />
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  )
}
