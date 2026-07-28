// Controlled-vocabulary fields backed by editable option lists:
// 'subdivision' → «Подразделение», 'position' → «Должность».
export type ConfigCategory = 'subdivision' | 'position'

export interface ConfigOption {
  id: number
  category: ConfigCategory
  value: string
}

export interface CreateConfigOptionPayload {
  category: ConfigCategory
  value: string
}
