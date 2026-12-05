import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  MaxLength,
  ValidateNested,
} from 'class-validator';

const CHART_ACCOUNT_TYPES = ['asset', 'liability', 'equity', 'income', 'expense'] as const;

export class CreateChartAccountDto {
  @IsString()
  clubId!: string;

  @IsString()
  @MaxLength(20)
  code!: string;

  @IsString()
  @MaxLength(120)
  name!: string;

  @IsIn(CHART_ACCOUNT_TYPES)
  type!: (typeof CHART_ACCOUNT_TYPES)[number];

  @IsOptional()
  @IsString()
  parentId?: string;
}

export class UpdateChartAccountDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  parentId?: string;

  @IsOptional()
  active?: boolean;
}

export class SeedChartOfAccountsDto {
  @IsString()
  clubId!: string;
}

export class JournalEntryLineDto {
  @IsString()
  accountId!: string;

  @IsOptional()
  @IsString()
  costCenterId?: string;

  @IsNumber()
  @Min(0)
  debit!: number;

  @IsNumber()
  @Min(0)
  credit!: number;
}

export class CreateJournalEntryDto {
  @IsString()
  clubId!: string;

  @IsDateString()
  date!: string;

  @IsString()
  @MaxLength(200)
  description!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  reference?: string;

  @IsArray()
  @ArrayMinSize(2)
  @ValidateNested({ each: true })
  @Type(() => JournalEntryLineDto)
  lines!: JournalEntryLineDto[];
}
