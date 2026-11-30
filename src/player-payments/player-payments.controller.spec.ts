import { ForbiddenException } from '@nestjs/common';

import { PlayerPaymentsController } from './player-payments.controller';

describe('PlayerPaymentsController (alcance de datos)', () => {
  let service: any;
  let prisma: any;
  let controller: PlayerPaymentsController;

  const req = (role: string, clubId = 'club-1', uid = 'u1', companyId = 'c1') => ({
    auth: { uid, role, clubId },
    companyId,
  });

  beforeEach(() => {
    service = { list: jest.fn().mockResolvedValue([]), getById: jest.fn() };
    prisma = {
      storeDocument: { findUnique: jest.fn().mockResolvedValue(null) },
      player: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    controller = new PlayerPaymentsController(service, prisma);
  });

  it('director (club_admin) puede pedir por clubId sin más vueltas', async () => {
    await controller.list(req('club_admin'), 'club-1', undefined, undefined, undefined, undefined);
    expect(service.list).toHaveBeenCalledWith(
      'c1',
      expect.objectContaining({ clubId: 'club-1' }),
    );
  });

  it('director no puede pedir el club de otro pasándole otro clubId', async () => {
    await expect(
      controller.list(req('club_admin', 'club-1'), 'club-2', undefined, undefined, undefined, undefined),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('coordinador sin "finanzas" habilitado no puede listar pagos', async () => {
    prisma.storeDocument.findUnique.mockResolvedValue({ data: { modulePermissions: ['deportivo'] } });
    await expect(
      controller.list(req('coordinator'), 'club-1', undefined, undefined, undefined, undefined),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('coordinador con "finanzas" habilitado sí puede', async () => {
    prisma.storeDocument.findUnique.mockResolvedValue({ data: { modulePermissions: ['finanzas'] } });
    await controller.list(req('coordinator'), 'club-1', undefined, undefined, undefined, undefined);
    expect(service.list).toHaveBeenCalled();
  });

  it('coach y coach_lvl2 nunca pueden, aunque pidan por clubId', async () => {
    await expect(
      controller.list(req('coach'), 'club-1', undefined, undefined, undefined, undefined),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      controller.list(req('coach_lvl2'), 'club-1', undefined, undefined, undefined, undefined),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('jugador que pide por su propio playerId lo consigue', async () => {
    prisma.player.findFirst.mockResolvedValue({ id: 'me' });
    await controller.list(req('player'), undefined, 'me', undefined, undefined, undefined);
    expect(service.list).toHaveBeenCalledWith('c1', expect.objectContaining({ playerId: 'me' }));
  });

  it('jugador no puede pedir el playerId de otro socio', async () => {
    prisma.player.findFirst.mockResolvedValue({ id: 'me' });
    await expect(
      controller.list(req('player'), undefined, 'otro', undefined, undefined, undefined),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('director consultando un socio puntual sin pasar clubId: se valida que sea de su club', async () => {
    prisma.player.findFirst.mockResolvedValue({ clubId: 'club-1' });
    await controller.list(req('club_admin', 'club-1'), undefined, 'p-9', undefined, undefined, undefined);
    expect(service.list).toHaveBeenCalledWith('c1', expect.objectContaining({ playerId: 'p-9' }));
  });

  it('director no puede consultar un socio de otro club sin clubId', async () => {
    prisma.player.findFirst.mockResolvedValue({ clubId: 'club-9' });
    await expect(
      controller.list(req('club_admin', 'club-1'), undefined, 'p-9', undefined, undefined, undefined),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('director sin clubId ni playerId no recibe todo el universo de pagos', async () => {
    await expect(
      controller.list(req('club_admin', 'club-1'), undefined, undefined, undefined, undefined, undefined),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rol de alcance empresarial (league_admin) puede listar sin clubId', async () => {
    await controller.list(req('league_admin'), undefined, undefined, undefined, undefined, undefined);
    expect(service.list).toHaveBeenCalled();
  });

  describe('getById', () => {
    it('valida que el pago sea del club activo de quien pide', async () => {
      service.getById.mockResolvedValue({ id: 'f1', clubId: 'club-2', playerId: 'p1' });
      await expect(
        controller.getById(req('club_admin', 'club-1'), 'f1'),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('jugador no puede ver el pago de otro socio aunque sea de su club', async () => {
      prisma.player.findFirst.mockResolvedValue({ id: 'me' });
      service.getById.mockResolvedValue({ id: 'f1', clubId: 'club-1', playerId: 'otro' });
      await expect(
        controller.getById(req('player', 'club-1'), 'f1'),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });
});
