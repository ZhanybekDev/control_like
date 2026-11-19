import type { VideoCase } from './entities/video-case.entity';
import type { VideoReport } from './entities/video-report.entity';

/** Видеоотчёт для интерфейса — см. `.claude/plans/video-reports-api-contract.md`. */
export interface VideoReportView {
  id: string;
  workDate: string;
  startedAt: string;
  caseId: number;
  caseNumber: string;
  caseClosedAt: string | null;
  region: string;
  locality: string;
  street: string;
  latitude: number;
  longitude: number;
  accuracyM: number;
  durationMs: number;
  sizeBytes: number;
  mediaDeletedAt: string | null;
}

export interface AdminVideoReportView extends VideoReportView {
  accountId: number;
  fullName: string;
  pssiName: string;
}

export interface OwnVideoDay {
  day: string;
  target: number;
  reports: VideoReportView[];
}

export interface VideoReportPage {
  items: AdminVideoReportView[];
  total: number;
}

/** Карта выездов за день — все выезды дня по времени старта. */
export interface VideoVisitMap {
  day: string;
  items: AdminVideoReportView[];
}

export interface VideoCaseView {
  id: number;
  number: string;
  closedAt: string | null;
  closedBy: string | null;
}

export interface StartedSession {
  token: string;
  startedAt: string;
  expiresInMs: number;
  caseNumber: string;
}

export function videoReportView(
  report: VideoReport,
  videoCase: VideoCase,
): VideoReportView {
  return {
    id: report.id,
    workDate: report.workDate,
    startedAt: report.startedAt.toISOString(),
    caseId: videoCase.id,
    caseNumber: videoCase.number,
    caseClosedAt: videoCase.closedAt?.toISOString() ?? null,
    region: report.region,
    locality: report.locality,
    street: report.street,
    latitude: report.latitude,
    longitude: report.longitude,
    accuracyM: report.accuracyM,
    durationMs: report.durationMs,
    sizeBytes: report.sizeBytes,
    mediaDeletedAt: report.mediaDeletedAt?.toISOString() ?? null,
  };
}

/** Строка выезда с делом и сотрудником (`case` и `account` подгружены). */
export function adminVideoReportView(
  report: VideoReport,
): AdminVideoReportView {
  return {
    ...videoReportView(report, report.case),
    accountId: report.account.id,
    fullName: report.account.fullName ?? report.account.username,
    pssiName: report.account.pssiName,
  };
}

export function videoCaseView(videoCase: VideoCase): VideoCaseView {
  return {
    id: videoCase.id,
    number: videoCase.number,
    closedAt: videoCase.closedAt?.toISOString() ?? null,
    closedBy: videoCase.closedBy,
  };
}
