import { SetMetadata } from '@nestjs/common';
import { PERMISSIONS_KEY } from '../auth.constants';

// Закрывает маршрут правом из каталога (auth/permissions.ts). Перечисленные
// права соединяются по «или»: достаточно любого.
//
// Проверяет PermissionsGuard, зарегистрированный глобально в app.module.ts, —
// поэтому подключать его в контроллере не нужно и забыть подключение нельзя.
export const RequirePermission = (...permissions: string[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);
