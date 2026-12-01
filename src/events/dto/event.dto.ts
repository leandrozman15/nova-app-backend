import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

export const CLUB_EVENT_STATUSES = [
  'DRAFT',
  'PUBLISHED',
  'CLOSED',
  'CANCELLED',
] as const;

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** Campos editables de un evento, salvo `name`/`startsAt` (requeridos solo al crear). */
class EventFieldsDto {
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Transform(trim)
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Transform(trim)
  @IsString()
  @MaxLength(160)
  venueName?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  venueAddress?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsDateString()
  endsAt?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  imageUrl?: string | null;

  /** Tope de entradas por comprador para todo el evento (sumando todos sus pedidos). */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  maxPerBuyer?: number | null;
}

export class CreateEventDto extends EventFieldsDto {
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsDateString()
  startsAt!: string;
}

export class UpdateEventDto extends EventFieldsDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsDateString()
  startsAt?: string;
}

export class EventStatusDto {
  @IsIn(CLUB_EVENT_STATUSES)
  status!: (typeof CLUB_EVENT_STATUSES)[number];
}

/** Campos editables de un tipo de entrada, salvo `name`/`price` (requeridos solo al crear). */
class TicketTypeFieldsDto {
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  capacity?: number | null;

  /** Tope de este tipo de entrada en un mismo pedido (además del tope global de 20). */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  maxPerOrder?: number | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsDateString()
  salesStart?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsDateString()
  salesEnd?: string | null;

  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  position?: number;
}

export class CreateTicketTypeDto extends TicketTypeFieldsDto {
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  price!: number;
}

export class UpdateTicketTypeDto extends TicketTypeFieldsDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  price?: number;
}

export class ListPublicEventsDto {
  @IsOptional()
  @IsString()
  clubId?: string;
}
