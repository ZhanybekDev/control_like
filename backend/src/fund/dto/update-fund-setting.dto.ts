import { IsInt, Min } from 'class-validator';

export class UpdateFundSettingDto {
  // Сумма взноса в сомах. Ноль и отрицательные значения бессмысленны.
  @IsInt()
  @Min(1)
  amount: number;
}
