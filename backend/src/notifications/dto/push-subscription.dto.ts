import { Type } from 'class-transformer';
import {
  IsNotEmpty,
  IsOptional,
  IsInt,
  Min,
  IsString,
  MaxLength,
  Validate,
  ValidateNested,
  ValidatorConstraint,
  type ValidatorConstraintInterface,
} from 'class-validator';
import { isPushServiceEndpoint } from '../web-push.service';

// Длины — по колонкам push_subscription.
const MAX_ENDPOINT = 1000;
const MAX_P256DH = 200;
const MAX_AUTH = 100;

@ValidatorConstraint({ name: 'pushServiceEndpoint' })
class PushServiceEndpoint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return typeof value === 'string' && isPushServiceEndpoint(value);
  }

  defaultMessage(): string {
    return 'Адрес подписки должен вести на push-сервис браузера';
  }
}

export class PushKeysDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_P256DH)
  p256dh: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_AUTH)
  auth: string;
}

/** То, что отдаёт `PushSubscription.toJSON()` в браузере. */
export class SubscribePushDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  expectedUserId?: number;
  @IsString()
  @MaxLength(MAX_ENDPOINT)
  @Validate(PushServiceEndpoint)
  endpoint: string;

  @ValidateNested()
  @Type(() => PushKeysDto)
  keys: PushKeysDto;
}

export class UnsubscribePushDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  expectedUserId?: number;

  @IsOptional()
  @IsString()
  @MaxLength(MAX_ENDPOINT)
  endpoint?: string;
}
