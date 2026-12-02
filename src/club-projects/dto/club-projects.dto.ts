import {
  IsIn,
  IsInt,
  IsDateString,
  IsOptional,
  IsString,
  MaxLength,
  Max,
  Min,
  MinLength,
} from 'class-validator';

import {
  ATTACHMENT_KINDS,
  PROJECT_CATEGORIES,
  PROJECT_PRIORITIES,
  PROJECT_STATUSES,
} from '../club-projects-rules';

const cats = PROJECT_CATEGORIES as unknown as string[];
const prios = PROJECT_PRIORITIES as unknown as string[];

export class CreateClubProjectDto {
  @IsString() clubId!: string;
  @IsString() @MaxLength(160) name!: string;
  @IsOptional() @IsString() @MaxLength(4000) description?: string;
  @IsOptional() @IsIn(cats) category?: string;
  @IsOptional() @IsIn(prios) priority?: string;
  @IsOptional() @IsString() @MaxLength(140) responsible?: string;
  @IsOptional() @IsString() @MaxLength(140) facility?: string;
  @IsOptional() @IsDateString() startDate?: string;
  @IsOptional() @IsDateString() endDate?: string;
}

export class UpdateClubProjectDto {
  @IsOptional() @IsString() @MaxLength(160) name?: string;
  @IsOptional() @IsString() @MaxLength(4000) description?: string;
  @IsOptional() @IsIn(cats) category?: string;
  @IsOptional() @IsIn(prios) priority?: string;
  @IsOptional() @IsString() @MaxLength(140) responsible?: string;
  @IsOptional() @IsString() @MaxLength(140) facility?: string;
  @IsOptional() @IsDateString() startDate?: string;
  @IsOptional() @IsDateString() endDate?: string;
}

export class ChangeClubProjectStatusDto {
  @IsIn(PROJECT_STATUSES as unknown as string[]) status!: string;
  @IsOptional() @IsString() @MaxLength(1000) note?: string;
}

export class ClubProjectNoteDto {
  @IsString() @MinLength(1) @MaxLength(2000) note!: string;
}

export class ClubProjectLineDto {
  @IsString() @MaxLength(160) concept!: string;
  @IsOptional() @IsString() @MaxLength(80) category?: string;
  @IsInt() @Min(0) @Max(2_000_000_000) plannedAmount!: number;
  @IsOptional() @IsInt() @Min(0) @Max(2_000_000_000) spentAmount?: number;
}

export class UpdateClubProjectLineDto {
  @IsOptional() @IsString() @MaxLength(160) concept?: string;
  @IsOptional() @IsString() @MaxLength(80) category?: string;
  @IsOptional() @IsInt() @Min(0) @Max(2_000_000_000) plannedAmount?: number;
  @IsOptional() @IsInt() @Min(0) @Max(2_000_000_000) spentAmount?: number;
}

export class ClubProjectAttachmentDto {
  @IsString() @MinLength(1) @MaxLength(160) name!: string;
  @IsIn(ATTACHMENT_KINDS as unknown as string[]) kind!: string;
  @IsString() @MaxLength(4_400_000) dataUrl!: string;
}
