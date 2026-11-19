import { IS_PUBLIC_KEY, PERMISSIONS_KEY } from '../auth/auth.constants';
import { OrgController } from './org.controller';

const handler = (name: keyof OrgController): object =>
  Object.getOwnPropertyDescriptor(OrgController.prototype, name)
    ?.value as object;

describe('OrgController route permissions', () => {
  // Карточку человека видит любой авторизованный — как и саму оргструктуру.
  // Но не аноним: без `@Public` сессию по-прежнему требует глобальный guard.
  it('should_open_the_person_card_to_any_signed_in_user_but_not_to_anonymous', () => {
    expect(
      Reflect.getMetadata(PERMISSIONS_KEY, handler('personCard')),
    ).toBeUndefined();
    expect(
      Reflect.getMetadata(IS_PUBLIC_KEY, handler('personCard')),
    ).toBeUndefined();
  });

  it.each(['candidates', 'addMembers', 'removeMember'] as const)(
    'should_keep_%s_behind_accounts_manage',
    (method) => {
      expect(Reflect.getMetadata(PERMISSIONS_KEY, handler(method))).toEqual([
        'accounts.manage',
      ]);
    },
  );
});
