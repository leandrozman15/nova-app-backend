import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';

import { Roles } from '../common/decorators/roles.decorator';
import { parseBooleanFlag, parsePagination } from '../common/http/pagination';
import {
  COMPANY_WIDE_ROLES,
  requireClubScope,
  requireCompanyId,
} from '../common/http/request-context';
import type { RequestWithAuth } from '../common/interfaces/request-with-auth.interface';
import { PrismaService } from '../prisma/prisma.service';
import { CreatePlayerPaymentDto } from './dto/create-player-payment.dto';
import { UpdatePlayerPaymentDto } from './dto/update-player-payment.dto';
import { PlayerPaymentsService } from './player-payments.service';
import { resolvePaymentsScope } from './payments-access';

@Controller('player-payments')
export class PlayerPaymentsController {
  constructor(
    private readonly playerPaymentsService: PlayerPaymentsService,
    private readonly prisma: PrismaService,
  ) {}

  /** Antigüedad de saldos de cuotas de socios: cuánto se debe y hace cuánto venció. */
  @Roles('admin', 'club_admin', 'manager', 'coordinator')
  @Get('aging')
  aging(@Req() req: unknown, @Query('clubId') clubId: string) {
    requireClubScope(req, clubId);
    return this.playerPaymentsService.receivablesAging(
      requireCompanyId(req),
      clubId,
    );
  }

  @Roles('admin', 'manager', 'coach', 'player', 'member')
  @Get()
  async list(
    @Req() req: unknown,
    @Query('clubId') clubId?: string,
    @Query('playerId') playerId?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
    @Query('withMeta') withMeta?: string,
  ) {
    const companyId = requireCompanyId(req);
    const typedReq = req as RequestWithAuth;
    // Si viene clubId, tiene que ser el club activo de quien pide (los roles de
    // alcance empresarial pasan igual, como siempre).
    if (clubId) requireClubScope(req, clubId);
    const scope = await resolvePaymentsScope(this.prisma, typedReq);

    let effectivePlayerId = playerId;
    if (scope.kind === 'self') {
      if (playerId && playerId !== scope.playerId) {
        throw new ForbiddenException('No podés ver los pagos de otro socio');
      }
      effectivePlayerId = scope.playerId;
    } else if (!clubId) {
      // Sin clubId: dirección consultando la ficha de un socio puntual (pantalla
      // del padrón). Sin club ni socio, no hay nada que acote la consulta a su club.
      const role = typedReq.auth?.role?.trim().toLowerCase() ?? '';
      if (!COMPANY_WIDE_ROLES.has(role)) {
        if (!playerId) {
          throw new ForbiddenException('Falta indicar el club o el socio');
        }
        const target = await this.prisma.player.findFirst({
          where: { companyId, id: playerId },
          select: { clubId: true },
        });
        if (!target || target.clubId !== typedReq.auth?.clubId) {
          throw new ForbiddenException('Ese socio no pertenece a tu club');
        }
      }
    }

    return this.playerPaymentsService.list(companyId, {
      clubId,
      playerId: effectivePlayerId,
      ...parsePagination(limit, offset),
      withMeta: parseBooleanFlag(withMeta),
    });
  }

  @Roles('admin', 'manager', 'coach', 'player', 'member')
  @Get(':id')
  async getById(@Req() req: unknown, @Param('id') id: string) {
    const companyId = requireCompanyId(req);
    const typedReq = req as RequestWithAuth;
    const payment = await this.playerPaymentsService.getById(companyId, id);
    requireClubScope(req, payment.clubId);
    const scope = await resolvePaymentsScope(this.prisma, typedReq);
    if (scope.kind === 'self' && payment.playerId !== scope.playerId) {
      throw new ForbiddenException('No podés ver el pago de otro socio');
    }
    return payment;
  }

  @Roles('admin', 'manager')
  @Post()
  create(@Req() req: unknown, @Body() dto: CreatePlayerPaymentDto) {
    return this.playerPaymentsService.create(requireCompanyId(req), dto);
  }

  @Roles('admin', 'manager')
  @Patch(':id')
  update(
    @Req() req: unknown,
    @Param('id') id: string,
    @Body() dto: UpdatePlayerPaymentDto,
  ) {
    return this.playerPaymentsService.update(requireCompanyId(req), id, dto);
  }
}
