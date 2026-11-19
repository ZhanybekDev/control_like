import { PERMISSIONS_KEY } from '../auth/auth.constants';
import { IS_PUBLIC_KEY } from '../auth/auth.constants';
import { MyVideoReportsController } from './my-video-reports.controller';
import { VideoReportsAdminController } from './video-reports-admin.controller';

const permissionsOf = (handler: unknown): unknown =>
  Reflect.getMetadata(PERMISSIONS_KEY, handler as object);

// Маршрут без @RequirePermission открыт любому авторизованному: видео всех
// сотрудников за забытым декоратором ушло бы каждому.
describe('права на маршрутах видеоотчётов', () => {
  const admin = VideoReportsAdminController.prototype;

  it.each([
    ['list', 'videoReports.view'],
    ['visitMap', 'videoReports.view'],
    ['media', 'videoReports.view'],
    ['setCaseClosed', 'videoReports.manage'],
    ['deleteMedia', 'videoReports.delete'],
  ] as const)('%s закрыт правом %s', (method, permission) => {
    expect(permissionsOf(admin[method])).toEqual([permission]);
  });

  // Свои видео — без прав, как свой КПД: аккаунт берётся из сессии.
  it('свои маршруты прав не требуют, но и не публичны', () => {
    const own = MyVideoReportsController.prototype;
    for (const method of ['startSession', 'submit', 'day', 'media'] as const) {
      expect(permissionsOf(own[method])).toBeUndefined();
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, own[method])).toBeUndefined();
    }
  });
});
