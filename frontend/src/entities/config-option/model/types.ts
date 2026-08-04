// Controlled-vocabulary fields backed by editable option lists.
// Employees: 'subdivision' → «Подразделение», 'position' → «Должность».
// Candidate questionnaire: 'city' → «Город / регион», 'vacancy' →
// «Вакантная должность», 'shift' → «Желаемая смена». The last three ship empty
// and are filled from the «Анкеты» page before the public link is shared.
export type ConfigCategory =
  | 'subdivision'
  | 'position'
  | 'city'
  | 'vacancy'
  | 'shift'

export interface ConfigOption {
  id: number
  category: ConfigCategory
  value: string
}

export interface CreateConfigOptionPayload {
  category: ConfigCategory
  value: string
}
