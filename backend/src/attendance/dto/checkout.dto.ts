import { IsString } from 'class-validator';

export class CheckoutDto {
  // Длина проверяется в сервисе: сообщение должно быть человеческим, а не списком
  // ошибок валидатора, и правило нужно и боту, который принимает догоняющий отчёт.
  @IsString()
  report: string;
}
