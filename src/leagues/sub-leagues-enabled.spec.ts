import { ForbiddenException } from '@nestjs/common';

import { LeaguesService } from './leagues.service';

describe('LeaguesService.createSubLeague (sub-ligas a pedido)', () => {
  const findFirst = jest.fn();
  const create = jest.fn();
  const service = new LeaguesService({ league: { findFirst, create } } as never);

  beforeEach(() => {
    findFirst.mockReset();
    create.mockReset();
  });

  it('rechaza crear sub-ligas si Fluxion no las habilitó', async () => {
    findFirst.mockResolvedValue({ id: 'L1', parentId: null, subLeaguesEnabled: false, season: '2026', municipalityId: null });
    await expect(service.createSubLeague('c1', 'L1', { name: 'Zona Norte' })).rejects.toBeInstanceOf(ForbiddenException);
    expect(create).not.toHaveBeenCalled();
  });

  it('crea la sub-liga cuando la liga la tiene habilitada', async () => {
    findFirst.mockResolvedValue({ id: 'L1', parentId: null, subLeaguesEnabled: true, season: '2026', municipalityId: null });
    create.mockResolvedValue({ id: 'S1' });
    await expect(service.createSubLeague('c1', 'L1', { name: 'Zona Norte' })).resolves.toEqual({ id: 'S1' });
    expect(create).toHaveBeenCalledWith({ data: expect.objectContaining({ parentId: 'L1', name: 'Zona Norte' }) });
  });
});
