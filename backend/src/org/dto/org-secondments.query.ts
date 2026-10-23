import { IsOptional, Matches } from 'class-validator';
import { MONTH_PATTERN } from './org-metrics.query';

export class OrgSecondmentsQuery {
  @IsOptional()
  @Matches(MONTH_PATTERN)
  month?: string;
}
