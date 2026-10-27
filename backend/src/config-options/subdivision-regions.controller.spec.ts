import { IS_PUBLIC_KEY } from '../auth/auth.constants';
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
    'does not expose %s for the fixed region dictionary',
    (method) => {
      expect(
        Object.getOwnPropertyDescriptor(
          SubdivisionRegionsController.prototype,
          method,
        ),
      ).toBeUndefined();
    },
  );
});
