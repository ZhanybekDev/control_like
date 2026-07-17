import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

// Generous bound: Instagram cookies and user-agents are short, this only guards
// against absurd payloads.
const MAX = 4096;

// Fields mirror INSTAGRAM_COOKIE_FIELDS. sessionid and csrftoken are mandatory
// (a session is meaningless without them); the rest are optional.
export class UpdateInstagramCookiesDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX)
  sessionid: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX)
  csrftoken: string;

  // Required: the connection-status probe (web users/{ds_user_id}/info/) needs it.
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX)
  ds_user_id: string;

  @IsOptional()
  @IsString()
  @MaxLength(MAX)
  mid?: string;

  @IsOptional()
  @IsString()
  @MaxLength(MAX)
  ig_did?: string;

  @IsOptional()
  @IsString()
  @MaxLength(MAX)
  datr?: string;

  @IsOptional()
  @IsString()
  @MaxLength(MAX)
  rur?: string;

  @IsOptional()
  @IsString()
  @MaxLength(MAX)
  dpr?: string;
}
