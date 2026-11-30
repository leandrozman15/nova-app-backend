import { ForbiddenException } from '@nestjs/common';

import { resolvePaymentsScope } from './payments-access';

describe('resolvePaymentsScope', () => {
  const mkPrisma = (storeRow: { data: unknown } | null, player: { id: string } | null) =>
    ({
      storeDocument: { findUnique: jest.fn(async () => storeRow) },
      player: { findFirst: jest.fn(async () => player) },
    }) as any;

  const req = (role: string, uid = 'u1', companyId = 'c1') =>
    ({ auth: { uid, role }, companyId }) as any;

  it('dirección (club_admin/manager/admin) ve todo sin consultar nada más', async () => {
    const prisma = mkPrisma(null, null);
    for (const role of ['admin', 'club_admin', 'manager', 'fed_admin']) {
      await expect(resolvePaymentsScope(prisma, req(role))).resolves.toEqual({ kind: 'full' });
    }
    expect(prisma.storeDocument.findUnique).not.toHaveBeenCalled();
  });

  it('coordinador sin modulePermissions configurado conserva acceso completo', async () => {
    const prisma = mkPrisma({ data: { role: 'coordinator' } }, null);
    await expect(resolvePaymentsScope(prisma, req('coordinator'))).resolves.toEqual({ kind: 'full' });
  });

  it('coordinador con "finanzas" habilitado ve todo', async () => {
    const prisma = mkPrisma({ data: { modulePermissions: ['deportivo', 'finanzas'] } }, null);
    await expect(resolvePaymentsScope(prisma, req('coordinator'))).resolves.toEqual({ kind: 'full' });
  });

  it('coordinador sin "finanzas" en su lista de módulos queda afuera', async () => {
    const prisma = mkPrisma({ data: { modulePermissions: ['deportivo', 'socios'] } }, null);
    await expect(resolvePaymentsScope(prisma, req('coordinator'))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('coach, coach_lvl1 y coach_lvl2 nunca ven pagos de los socios', async () => {
    const prisma = mkPrisma(null, null);
    for (const role of ['coach', 'coach_lvl1', 'coach_lvl2']) {
      await expect(resolvePaymentsScope(prisma, req(role))).rejects.toBeInstanceOf(ForbiddenException);
    }
  });

  it('jugador/socio solo ve lo propio, resuelto por su authUid', async () => {
    const prisma = mkPrisma(null, { id: 'player-7' });
    await expect(resolvePaymentsScope(prisma, req('player'))).resolves.toEqual({ kind: 'self', playerId: 'player-7' });
    await expect(resolvePaymentsScope(prisma, req('member'))).resolves.toEqual({ kind: 'self', playerId: 'player-7' });
  });

  it('jugador sin ficha vinculada no ve nada', async () => {
    const prisma = mkPrisma(null, null);
    await expect(resolvePaymentsScope(prisma, req('player'))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rol desconocido no ve nada', async () => {
    const prisma = mkPrisma(null, null);
    await expect(resolvePaymentsScope(prisma, req('buffet'))).rejects.toBeInstanceOf(ForbiddenException);
  });
});
