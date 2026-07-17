// Single source of truth for the Instagram session values that are editable at
// runtime. Consumed by InstagramService (reading/writing) and the update DTO.
// The `name` doubles as the Instagram cookie name and the suffix of the settings
// key (`instagram.<name>`).

export interface InstagramCookieField {
  readonly name: string;
  readonly settingKey: string;
  readonly envVar: string;
}

function field(name: string, envVar: string): InstagramCookieField {
  return { name, settingKey: `instagram.${name}`, envVar };
}

export const INSTAGRAM_COOKIE_FIELDS: readonly InstagramCookieField[] = [
  field('sessionid', 'INSTAGRAM_SESSIONID'),
  field('csrftoken', 'INSTAGRAM_CSRFTOKEN'),
  field('ds_user_id', 'INSTAGRAM_DS_USER_ID'),
  field('mid', 'INSTAGRAM_MID'),
  field('ig_did', 'INSTAGRAM_IG_DID'),
  field('datr', 'INSTAGRAM_DATR'),
  field('rur', 'INSTAGRAM_RUR'),
  field('dpr', 'INSTAGRAM_DPR'),
];

export type InstagramCookieValues = Record<string, string>;
