import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
} from 'class-validator';

export class CreateSupplierDto {
  @IsString()
  @IsNotEmpty()
  clubId!: string;

  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsOptional()
  @IsString()
  taxId?: string;

  @IsOptional()
  @IsString()
  email?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @IsString()
  contactName?: string;
}

export class UpdateSupplierDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @IsOptional()
  @IsString()
  taxId?: string;

  @IsOptional()
  @IsString()
  email?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @IsString()
  contactName?: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class CreatePayableDto {
  @IsString()
  @IsNotEmpty()
  clubId!: string;

  @IsString()
  @IsNotEmpty()
  supplierId!: string;

  @IsOptional()
  @IsString()
  invoiceNumber?: string;

  @IsNumber()
  @IsPositive()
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
  @IsPositive()
  amount!: number;
}

export class ListPayablesQueryDto {
  @IsString()
  @IsNotEmpty()
  clubId!: string;

  @IsOptional()
  @IsIn(['pending', 'partially_paid', 'paid', 'overdue'])
  status?: string;
}
