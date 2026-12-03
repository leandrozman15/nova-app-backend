import { Body, Controller, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';

import { Roles } from '../common/decorators/roles.decorator';
import { parseBooleanFlag } from '../common/http/pagination';
import { requireCompanyId } from '../common/http/request-context';
import { CreatePayableDto, CreateSupplierDto, RegisterPayablePaymentDto, UpdateSupplierDto } from './dto/suppliers.dto';
import { SuppliersService } from './suppliers.service';

const CLUB_STAFF = ['admin', 'club_admin', 'manager', 'coordinator'] as const;

@Controller('suppliers')
@Roles(...CLUB_STAFF)
export class SuppliersController {
  constructor(private readonly suppliersService: SuppliersService) {}

  @Get()
  list(@Req() req: unknown, @Query('clubId') clubId: string, @Query('includeInactive') includeInactive?: string) {
    return this.suppliersService.listSuppliers(requireCompanyId(req), clubId, parseBooleanFlag(includeInactive));
  }

  @Post()
  create(@Req() req: unknown, @Body() dto: CreateSupplierDto) {
    return this.suppliersService.createSupplier(requireCompanyId(req), dto);
  }

  @Patch(':id')
  update(@Req() req: unknown, @Param('id') id: string, @Body() dto: UpdateSupplierDto) {
    return this.suppliersService.updateSupplier(requireCompanyId(req), id, dto);
  }

  @Get('payables')
  listPayables(@Req() req: unknown, @Query('clubId') clubId: string, @Query('status') status?: string) {
    return this.suppliersService.listPayables(requireCompanyId(req), clubId, status);
  }

  @Post('payables')
  createPayable(@Req() req: unknown, @Body() dto: CreatePayableDto) {
    return this.suppliersService.createPayable(requireCompanyId(req), dto);
  }

  @Post('payables/:id/payments')
  registerPayment(@Req() req: unknown, @Param('id') id: string, @Body() dto: RegisterPayablePaymentDto) {
    return this.suppliersService.registerPayment(requireCompanyId(req), id, dto);
  }

  @Get('payables/aging')
  agingReport(@Req() req: unknown, @Query('clubId') clubId: string) {
    return this.suppliersService.agingReport(requireCompanyId(req), clubId);
  }
}
