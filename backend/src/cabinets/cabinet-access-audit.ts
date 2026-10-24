import { EntityManager } from 'typeorm';
import { ForbiddenException } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types';
import { Cabinet } from './cabinet.entity';

export type CabinetAuditActor = Pick<AuthenticatedUser, 'id' | 'username'>;
export const LOCK_CABINET_TREE_SQL = 'SELECT pg_advisory_xact_lock(778120002)';
export const LOCK_CABINET_TREE_SHARED_SQL =
  'SELECT pg_advisory_xact_lock_shared(778120002)';

export async function writeCabinetAudit(
  manager: EntityManager,
  actor: CabinetAuditActor | undefined,
  kind: 'parent' | 'membership',
  subject: Record<string, unknown>,
  oldId: number | null,
  newId: number | null,
  operation: 'create' | 'update' | 'delete',
): Promise<void> {
  if (oldId === newId) return;
  if (!actor)
    throw new ForbiddenException(
      'Для изменения доступа требуется автор операции',
    );
  const snapshot = async (id: number | null) =>
    id === null ? null : manager.findOneByOrFail(Cabinet, { id });
  const [oldCabinet, newCabinet] = await Promise.all([
    snapshot(oldId),
    snapshot(newId),
  ]);
  await manager.query(
    `INSERT INTO cabinet_access_audit
      (kind, operation, "actorId", "actorLogin", subject, "oldId", "newId", "oldCabinet", "newCabinet")
     VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8::jsonb,$9::jsonb)`,
    [
      kind,
      operation,
      actor.id,
      actor.username,
      JSON.stringify(subject),
      oldId,
      newId,
      JSON.stringify(oldCabinet),
      JSON.stringify(newCabinet),
    ],
  );
}
