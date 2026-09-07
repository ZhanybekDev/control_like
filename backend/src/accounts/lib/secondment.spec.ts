import {
  effectiveSubdivision,
  isSeconded,
  relatedSubdivisions,
  sharesSubdivision,
  type SecondmentFields,
} from './secondment';

const HOME = 'Центральный аппарат';
const HOST = 'ПССИ Нарын';

function account(over: Partial<SecondmentFields> = {}): SecondmentFields {
  return {
    pssiName: HOME,
    secondedTo: null,
    secondedFrom: null,
    secondedUntil: null,
    ...over,
  };
}

describe('isSeconded', () => {
  const seconded = account({
    secondedTo: HOST,
    secondedFrom: '2026-09-10',
    secondedUntil: '2026-09-20',
  });

  it('день отъезда уже считается командировкой', () => {
    expect(isSeconded(seconded, '2026-09-10')).toBe(true);
  });

  it('день возвращения ещё считается командировкой', () => {
    // Иначе в последний день человек живёт по графику района, из которого он
    // физически уедет только вечером.
    expect(isSeconded(seconded, '2026-09-20')).toBe(true);
  });

  it('накануне и назавтра — уже нет', () => {
    expect(isSeconded(seconded, '2026-09-09')).toBe(false);
    expect(isSeconded(seconded, '2026-09-21')).toBe(false);
  });

  it('без даты возвращения командировка бессрочная', () => {
    const open = account({ secondedTo: HOST, secondedFrom: '2026-09-10' });
    expect(isSeconded(open, '2027-05-01')).toBe(true);
  });

  it('незаданные поля читаются как пустые, а не как командировка', () => {
    // Карточка приезжает и из базы, где колонки строго `null`, и из кода, где
    // поля может не быть вовсе; различать их значило бы пускать полкарточек
    // мимо проверки.
    const partial = { pssiName: HOME } as SecondmentFields;
    expect(isSeconded(partial, '2026-09-15')).toBe(false);
    expect(effectiveSubdivision(partial, '2026-09-15')).toBe(HOME);
  });

  it('место без даты начала не считается командировкой', () => {
    // Такое состояние отвергает валидация, но функция обязана быть честной и на
    // старых строках: «откомандирован неизвестно с когда» — это не командировка.
    expect(isSeconded(account({ secondedTo: HOST }), '2026-09-15')).toBe(false);
  });
});

describe('effectiveSubdivision', () => {
  it('в командировке — принимающее подразделение', () => {
    const seconded = account({
      secondedTo: HOST,
      secondedFrom: '2026-09-10',
      secondedUntil: '2026-09-20',
    });
    expect(effectiveSubdivision(seconded, '2026-09-15')).toBe(HOST);
  });

  it('вне срока — родное, без всякого ночного сценария', () => {
    const seconded = account({
      secondedTo: HOST,
      secondedFrom: '2026-09-10',
      secondedUntil: '2026-09-20',
    });
    expect(effectiveSubdivision(seconded, '2026-09-21')).toBe(HOME);
  });

  it('у обычного сотрудника — его собственное', () => {
    expect(effectiveSubdivision(account(), '2026-09-15')).toBe(HOME);
  });
});

describe('relatedSubdivisions', () => {
  it('у откомандированного их два', () => {
    const seconded = account({
      secondedTo: HOST,
      secondedFrom: '2026-09-10',
      secondedUntil: null,
    });
    expect(relatedSubdivisions(seconded, '2026-09-15')).toEqual([HOME, HOST]);
  });

  it('у остальных одно, без дубля', () => {
    expect(relatedSubdivisions(account(), '2026-09-15')).toEqual([HOME]);
  });
});

describe('sharesSubdivision', () => {
  const onDate = '2026-09-15';
  const seconded = account({
    secondedTo: HOST,
    secondedFrom: '2026-09-10',
    secondedUntil: null,
  });

  it('откомандированный остаётся коллегой родного района', () => {
    expect(sharesSubdivision(seconded, account(), onDate)).toBe(true);
  });

  it('и становится коллегой принимающего', () => {
    const local = account({ pssiName: HOST });
    expect(sharesSubdivision(seconded, local, onDate)).toBe(true);
  });

  it('третий район ему не коллеги', () => {
    const stranger = account({ pssiName: 'ПССИ Ош' });
    expect(sharesSubdivision(seconded, stranger, onDate)).toBe(false);
  });

  it('после возвращения — только родной', () => {
    const returned = account({
      secondedTo: HOST,
      secondedFrom: '2026-09-01',
      secondedUntil: '2026-09-10',
    });
    expect(
      sharesSubdivision(returned, account({ pssiName: HOST }), onDate),
    ).toBe(false);
  });
});
