import { ArrayUnique, IsArray, IsString } from 'class-validator';

// Полный набор прав роли, а не дельта: «добавить право» и «снять право» двумя
// разными запросами дают гонку, когда два администратора правят одну роль.
export class SetRolePermissionsDto {
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  permissions: string[];
}
