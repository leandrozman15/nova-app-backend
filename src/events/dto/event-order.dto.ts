import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class EventOrderItemDto {
  @IsString()
  ticketTypeId!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  quantity!: number;
}

export class CreateEventOrderDto {
  @IsString()
  eventId!: string;

  @ValidateNested({ each: true })
  @Type(() => EventOrderItemDto)
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  items!: EventOrderItemDto[];
}

export class SyncEventOrderDto {
  @IsString()
  paymentId!: string;
}

export class ScanTicketDto {
  @IsString()
  qrToken!: string;
}

/** Reporte de ingresos de Fluxion por venta de entradas, para el panel de superadmin. */
export class EventsCommissionReportDto {
  @IsOptional()
  @IsString()
  @MaxLength(40)
  clubId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  eventId?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}$/)
  period?: string;
}
