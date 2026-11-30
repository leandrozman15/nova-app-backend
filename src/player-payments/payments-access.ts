import { ForbiddenException } from '@nestjs/common';

import type { RequestWithAuth } from '../common/interfaces/request-with-auth.interface';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Quién puede ver pagos/deudas de socios y con qué alcance.
 *
 * Antes, el endpoint solo chequeaba el rol a nivel grupo (admin/manager/coach/
 * player/member) y como "coach" incluye por alias a coordinador y a los profes,
 * cualquiera de ellos podía traer los pagos de todo el club por API aunque la
 * pantalla de Economía y caja estuviera oculta para su usuario. Acá se repite,
 * del lado del servidor, la misma regla que ya aplica la consola en
 * `useClubPermissions` (lib/club-modules.ts): el módulo "finanzas" es cosa de
 * dirección, nunca de un entrenador, y de un coordinador solo si el director se
 * lo habilitó explícitamente en su ficha de usuario.
 */

const COACH_FAMILY = new Set(['coach', 'coach_lvl1', 'coach_lvl2']);

/** Roles de dirección (del club o de la institución): ven los pagos sin restricción adicional. */
const FULL_ACCESS_ROLES = new Set([
  'admin',
  'fed_admin',
  'league_admin',
  'municipal_admin',
  'municipal_secretary',
  'municipal_inspector',
  'manager',
  'club_admin',
]);

export type PaymentsScope =
  | { kind: 'full' }
  | { kind: 'self'; playerId: string };

function modulePermissionsOf(row: { data: unknown } | null): string[] | null | undefined {
  if (!row || typeof row.data !== 'object' || row.data === null) return undefined;
  const value = (row.data as Record<string, unknown>).modulePermissions;
  if (value === null) return null;
  return Array.isArray(value) ? (value as string[]) : undefined;
}

/**
 * Resuelve qué puede ver quien pide. Tira ForbiddenException si no tiene ningún acceso.
 * Debe llamarse después de RolesGuard, que deja el rol efectivo en `req.auth.role`.
 */
export async function resolvePaymentsScope(
  prisma: PrismaService,
  req: RequestWithAuth,
): Promise<PaymentsScope> {
  const role = (req.auth?.role ?? '').trim().toLowerCase();

  if (FULL_ACCESS_ROLES.has(role)) return { kind: 'full' };

  if (role === 'coordinator') {
    const uid = req.auth?.uid;
    const row = uid
      ? await prisma.storeDocument.findUnique({ where: { path: `users/${uid}` } })
      : null;
    const modules = modulePermissionsOf(row);
    // Sin el campo configurado: el coordinador conserva el acceso completo que tenía
    // hasta ahora (misma regla que la consola). Con el campo, solo si incluye "finanzas".
    if (modules === undefined || modules === null) return { kind: 'full' };
    if (modules.includes('finanzas')) return { kind: 'full' };
    throw new ForbiddenException(
      'Tu usuario no tiene habilitado el módulo de Economía y caja',
    );
  }

  if (COACH_FAMILY.has(role)) {
    throw new ForbiddenException(
      'Los entrenadores no tienen acceso a los pagos de los socios',
    );
  }

  if (role === 'player' || role === 'member') {
    const uid = req.auth?.uid;
    const companyId = req.companyId;
    const player =
      uid && companyId
        ? await prisma.player.findFirst({
            where: { companyId, authUid: uid },
            select: { id: true },
          })
        : null;
    if (!player)
      throw new ForbiddenException('No hay ficha vinculada a tu cuenta');
    return { kind: 'self', playerId: player.id };
  }

  throw new ForbiddenException('Sin acceso a los pagos');
}
