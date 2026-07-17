import type { InstagramCookieField } from '../model/types'

export interface CookieFieldDescriptor {
  name: InstagramCookieField
  required: boolean
}

export const INSTAGRAM_COOKIE_FIELDS: readonly CookieFieldDescriptor[] = [
  { name: 'sessionid', required: true },
  { name: 'csrftoken', required: true },
  { name: 'ds_user_id', required: true },
  { name: 'mid', required: false },
  { name: 'ig_did', required: false },
  { name: 'datr', required: false },
  { name: 'rur', required: false },
  { name: 'dpr', required: false },
]
