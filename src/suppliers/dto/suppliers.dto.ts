import { IsBoolean, IsDateString, IsNumber, IsOptional, IsString, Min, MaxLength } from 'class-validator';

export class CreateSupplierDto {
  @IsString()
  clubId!: string;

  @IsString()
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  taxId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  contactName?: string;
}

export class UpdateSupplierDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  taxId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  contactName?: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class CreatePayableDto {
  @IsString()
  clubId!: string;

  @IsString()
  supplierId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  invoiceNumber?: string;

  @IsNumber()
  @Min(0.01)
  amount!: number;

  @IsDateString()
  issuedAt!: string;

  @IsDateString()
  dueAt!: string;

  @IsOptional()
  @IsString()
  costCenterId?: string;
}

export class RegisterPayablePaymentDto {
  @IsNumber()
  @Min(0.01)
  amount!: number;
}
