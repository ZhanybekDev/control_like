import { IS_PUBLIC_KEY, PERMISSIONS_KEY } from '../auth/auth.constants';
import { SubdivisionRegionsController } from './subdivision-regions.controller';

describe('Region route permissions', () => {
  it('allows public region names for registration grouping', () => {
    expect(
      Reflect.getMetadata(
        IS_PUBLIC_KEY,
        Object.getOwnPropertyDescriptor(
          SubdivisionRegionsController.prototype,
          'findAll',
        )?.value as object,
      ),
    ).toBe(true);
  });
  it.each(['create', 'update', 'remove'] as const)(
    'requires configuration.manage for %s and does not mark writes public',
    (method) => {
      const route = Object.getOwnPropertyDescriptor(
        SubdivisionRegionsController.prototype,
        method,
      )?.value as object;
      expect(Reflect.getMetadata(PERMISSIONS_KEY, route)).toEqual([
        'configuration.manage',
      ]);
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, route)).toBeUndefined();
    },
  );
});
