// All timestamps are rendered in Bishkek time (Asia/Bishkek, UTC+6) regardless
// of the viewer's browser or the server timezone, so everyone always sees the
// same wall-clock time. Instants are stored in UTC on the backend; only the
// display is pinned to this zone.
export const APP_TIME_ZONE = 'Asia/Bishkek'
