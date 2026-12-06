import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

const AGENT_STATUS = ['ACTIVE', 'INACTIVE'] as const;
const COMMISSION_STATUS = ['PENDING', 'PAID', 'VOID'] as const;

export class CreateSalesAgentDto {
  /** Código de vendedor único (ej. "LEAN-04"). Si no se manda, se genera uno. */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(40)
  @Matches(/^[A-Za-z0-9._-]+$/, {
    message:
      'El código solo puede tener letras, números, puntos, guiones y guiones bajos',
  })
  code?: string;

  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(160)
  email?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(40)
  phone?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  city?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  province?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  clubCommissionPct?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  schoolCommissionPct?: number;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class UpdateSalesAgentDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(160)
  email?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(40)
  phone?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  city?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  province?: string;

  @IsOptional()
  @IsIn(AGENT_STATUS)
  status?: (typeof AGENT_STATUS)[number];

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  clubCommissionPct?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  schoolCommissionPct?: number;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class AssignClubDto {
  @Transform(trim)
  @IsString()
  clubId!: string;

  /** Si este club fue recomendado por otro club de la misma cartera (bono de referido). */
  @IsOptional()
  @Transform(trim)
  @IsString()
  referredByClubId?: string;
}

export class ListCommissionsDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  agentId?: string;

  @IsOptional()
  @Transform(trim)
  @Matches(/^\d{4}-\d{2}$/, { message: 'period debe tener formato AAAA-MM' })
  period?: string;

  @IsOptional()
  @IsIn(COMMISSION_STATUS)
  status?: (typeof COMMISSION_STATUS)[number];
}

export class MarkCommissionsDto {
  @IsString({ each: true })
  ids!: string[];

  @IsIn(['PAID', 'VOID'])
  status!: 'PAID' | 'VOID';

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(160)
  paymentRef?: string;
}
