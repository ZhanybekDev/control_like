// Controlled-vocabulary fields backed by editable option lists:
// 'subdivision' → «Подразделение», 'position' → «Должность».
export type ConfigCategory = 'subdivision' | 'position'

export interface SubdivisionRegion {
  id: number
  name: string
  /** Перевод названия; `null` — показывается `name`. */
  labelRu?: string | null
  labelKy?: string | null
}

export interface ConfigOption {
  id: number
  category: ConfigCategory
  value: string
  /** Перевод значения на русский / кыргызский; `null` — показывается `value`. */
  labelRu?: string | null
  labelKy?: string | null
  regionId?: number | null
  region?: SubdivisionRegion | null
  postalIndex?: string | null
  email?: string | null
  address?: string | null
  currentHead?: {
    id: number
    fullName: string | null
    position: string | null
  } | null
}

export interface CreateConfigOptionPayload {
  category: ConfigCategory
  value: string
  labelRu?: string | null
  labelKy?: string | null
  regionId?: number | null
  postalIndex?: string | null
  email?: string | null
  address?: string | null
}

export interface UpdateConfigOptionPayload {
  value: string
  labelRu?: string | null
  labelKy?: string | null
  regionId?: number | null
  postalIndex?: string | null
  email?: string | null
  address?: string | null
}
