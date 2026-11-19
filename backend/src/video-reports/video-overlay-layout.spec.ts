import {
  LANDSCAPE_OVERLAY_LINES,
  layoutOverlayText,
  overlayLayout,
  PORTRAIT_OVERLAY_LINES,
} from './video-transcode';

/**
 * Раскладка надписи — чистые расчёты, без ffmpeg (сам ffmpeg проверяет
 * `video-transcode.spec.ts` в контейнере).
 */
describe('overlayLayout', () => {
  // Шрифт от длинной стороны: альбомный и портретный ролик читаются одинаково,
  // а строка в альбоме вдвое длиннее, а не узким столбиком.
  it('альбомный 1280×720', () => {
    expect(overlayLayout(1280, 720)).toEqual({
      width: 720,
      height: 404,
      fontSize: 23,
      maxChars: 47,
      maxLines: 4,
      lineSpacing: 6,
      boxBorder: 8,
      inset: 22,
    });
  });

  it('портретный 720×1280', () => {
    expect(overlayLayout(720, 1280)).toEqual({
      width: 404,
      height: 720,
      fontSize: 23,
      maxChars: 25,
      maxLines: 6,
      lineSpacing: 6,
      boxBorder: 8,
      inset: 22,
    });
  });

  it('меньше 720 не растягивает', () => {
    const layout = overlayLayout(640, 480);

    expect([layout.width, layout.height]).toEqual([640, 480]);
    expect(layout.fontSize).toBe(20);
  });

  it('нечётные стороны делает чётными', () => {
    const layout = overlayLayout(641, 481);

    expect([layout.width, layout.height]).toEqual([640, 480]);
  });
});

describe('layoutOverlayText', () => {
  it('переносит по словам под ширину строки', () => {
    expect(
      layoutOverlayText(['Чуйская область, Аламедин, ул. Ленина 5'], 25, 6),
    ).toEqual(['Чуйская область,', 'Аламедин, ул. Ленина 5']);
  });

  it('режет слово длиннее строки и не оставляет пустых строк', () => {
    expect(layoutOverlayText(['1234567890', '  ', 'дело'], 4, 6)).toEqual([
      '1234',
      '5678',
      '90',
      'дело',
    ]);
  });

  // Длинный адрес не закрывает кадр: обрезается он, дело и время — целиком.
  it.each([
    ['портрет', 25, PORTRAIT_OVERLAY_LINES],
    ['альбом', 47, LANDSCAPE_OVERLAY_LINES],
  ])(
    '%s: длинный адрес обрезает многоточием, дело и время сохраняет',
    (_orientation, maxChars, maxLines) => {
      const address = Array.from({ length: 40 }, (_, i) => `слово${i}`).join(
        ' ',
      );

      const lines = layoutOverlayText(
        [address, 'Дело №12-345/2026 А', '18.11.2026 09:05:00'],
        maxChars,
        maxLines,
      );

      expect(lines).toHaveLength(maxLines);
      expect(lines.slice(-2)).toEqual([
        'Дело №12-345/2026 А',
        '18.11.2026 09:05:00',
      ]);
      expect(lines[maxLines - 3].endsWith('…')).toBe(true);
      expect(lines.every((line) => [...line].length <= maxChars)).toBe(true);
    },
  );

  it('кадр, где и по строке на блок не помещается, режет хвост', () => {
    const lines = layoutOverlayText(['а', 'б', 'в', 'г'], 10, 3);

    expect(lines).toEqual(['а', 'б', 'в…']);
  });
});
