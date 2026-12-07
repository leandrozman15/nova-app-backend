import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';

import { Roles } from '../common/decorators/roles.decorator';
import { parseBooleanFlag } from '../common/http/pagination';
import { requireCompanyId } from '../common/http/request-context';
import {
  CreatePayableDto,
  CreateSupplierDto,
  RegisterPayablePaymentDto,
  UpdateSupplierDto,
} from './dto/suppliers.dto';
import { SuppliersService } from './suppliers.service';

const CLUB_STAFF = ['admin', 'club_admin', 'manager', 'coordinator'] as const;

@Controller('suppliers')
@Roles(...CLUB_STAFF)
export class SuppliersController {
  constructor(private readonly service: SuppliersService) {}

  // Rutas literales antes que ':id' para que Nest no las confunda.

  @Get('payables/aging')
  aging(@Req() req: unknown, @Query('clubId') clubId: string) {
    return this.service.aging(requireCompanyId(req), clubId);
  }

  @Get('payables')
  listPayables(
    @Req() req: unknown,
    @Query('clubId') clubId: string,
    @Query('status') status?: string,
  ) {
    return this.service.listPayables(requireCompanyId(req), clubId, status);
  }

  @Post('payables')
  createPayable(@Req() req: unknown, @Body() dto: CreatePayableDto) {
    return this.service.createPayable(requireCompanyId(req), dto);
  }

  @Post('payables/:id/payments')
  registerPayment(
    @Req() req: unknown,
    @Param('id') id: string,
    @Body() dto: RegisterPayablePaymentDto,
  ) {
    return this.service.registerPayment(requireCompanyId(req), id, dto);
  }

  @Get()
  list(
    @Req() req: unknown,
    @Query('clubId') clubId: string,
    @Query('includeInactive') includeInactive?: string,
  ) {
    return this.service.list(
      requireCompanyId(req),
      clubId,
      parseBooleanFlag(includeInactive),
    );
  }

  @Post()
  create(@Req() req: unknown, @Body() dto: CreateSupplierDto) {
    return this.service.create(requireCompanyId(req), dto);
  }

  @Patch(':id')
  update(
    @Req() req: unknown,
    @Param('id') id: string,
    @Body() dto: UpdateSupplierDto,
  ) {
    return this.service.update(requireCompanyId(req), id, dto);
  }
}
