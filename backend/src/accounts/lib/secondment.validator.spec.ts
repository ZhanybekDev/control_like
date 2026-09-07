import {
  SECONDMENT_ENDS_BEFORE_START,
  SECONDMENT_NEEDS_PLACE,
  SECONDMENT_NEEDS_START,
  SECONDMENT_SAME_PLACE,
  secondmentProblem,
  type SecondmentShape,
} from './secondment.validator';

const HOME = 'Центральный аппарат';
const HOST = 'ПССИ Нарын';

function state(over: Partial<SecondmentShape> = {}): SecondmentShape {
  return {
    pssiName: HOME,
    secondedTo: null,
    secondedFrom: null,
    secondedUntil: null,
    ...over,
  };
}

describe('secondmentProblem', () => {
  it('пропускает карточку без командировки', () => {
    expect(secondmentProblem(state())).toBeNull();
  });

  it('пропускает командировку со сроком и без него', () => {
    expect(
      secondmentProblem(
        state({ secondedTo: HOST, secondedFrom: '2026-09-10' }),
      ),
    ).toBeNull();
    expect(
      secondmentProblem(
        state({
          secondedTo: HOST,
          secondedFrom: '2026-09-10',
          secondedUntil: '2026-09-20',
        }),
      ),
    ).toBeNull();
  });

  it('требует дату отъезда вместе с местом', () => {
    expect(secondmentProblem(state({ secondedTo: HOST }))).toBe(
      SECONDMENT_NEEDS_START,
    );
  });

  it('требует место вместе с датами', () => {
    expect(secondmentProblem(state({ secondedFrom: '2026-09-10' }))).toBe(
      SECONDMENT_NEEDS_PLACE,
    );
  });

  it('не пускает возвращение раньше отъезда', () => {
    expect(
      secondmentProblem(
        state({
          secondedTo: HOST,
          secondedFrom: '2026-09-20',
          secondedUntil: '2026-09-10',
        }),
      ),
    ).toBe(SECONDMENT_ENDS_BEFORE_START);
  });

  it('день в день считает допустимым сроком', () => {
    expect(
      secondmentProblem(
        state({
          secondedTo: HOST,
          secondedFrom: '2026-09-10',
          secondedUntil: '2026-09-10',
        }),
      ),
    ).toBeNull();
  });

  it('не пускает командировку в собственное подразделение', () => {
    expect(
      secondmentProblem(
        state({ secondedTo: HOME, secondedFrom: '2026-09-10' }),
      ),
    ).toBe(SECONDMENT_SAME_PLACE);
  });

  it('сравнивает с подразделением из того же состояния, а не с прежним', () => {
    // Один запрос вправе перевести человека в другой район и тут же отправить
    // его в командировку в бывший родной: это законно, и отвергать нельзя.
    expect(
      secondmentProblem(
        state({ pssiName: HOST, secondedTo: HOME, secondedFrom: '2026-09-10' }),
      ),
    ).toBeNull();
  });
});
