// Serialize region deletion and PSSI assignment to keep their checks consistent.
export const LOCK_SUBDIVISION_WRITES_SQL =
  'SELECT pg_advisory_xact_lock(179271)';
