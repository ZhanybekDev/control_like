import { BAILIFF_POSITIONS, isBailiff } from './bailiff';

describe('isBailiff', () => {
  it.each(BAILIFF_POSITIONS)('судисполнитель по должности «%s»', (position) => {
    expect(isBailiff({ position })).toBe(true);
  });

  it.each([null, 'Директор', 'сот аткаруучу', 'Сот аткаруучу '])(
    'не судисполнитель: %p',
    (position) => {
      expect(isBailiff({ position })).toBe(false);
    },
  );
});
