import { IsArray, IsBoolean, IsEnum, IsNotEmpty, IsNumber, IsOptional, IsString, MaxLength } from 'class-validator';
import { ItemType, Tags } from '@shared-interfaces/items';
import { EFlags } from '@shared-interfaces/flags';

export class RecettesCreateDto {
  @IsOptional()
  @IsNumber()
  id: number;

  @IsNotEmpty()
  @IsString()
  @MaxLength(40)
  label: string;

  @IsOptional()
  @IsString()
  @MaxLength(2048)
  description: string;

  @IsOptional()
  @IsString()
  @MaxLength(1024)
  link: string;

  @IsOptional()
  @IsString()
  @MaxLength(1024)
  complements: string;

  @IsNotEmpty()
  @IsEnum(ItemType)
  itemType: ItemType;

  @IsNotEmpty()
  @IsEnum(EFlags)
  flag: EFlags;

  @IsOptional()
  @IsString()
  @MaxLength(512)
  url: string;

  @IsNotEmpty()
  @IsArray()
  tags: string[] | Tags[];

  @IsNotEmpty()
  @IsArray()
  articlesList: ArticlesListDto[];

  @IsOptional()
  @IsBoolean()
  approved?: boolean | null;
}

export class RecettesUpdateDto extends RecettesCreateDto {}

export class ArticlesListDto {
  @IsNotEmpty()
  @IsNumber()
  id: number;

  @IsNotEmpty()
  @IsNumber()
  quantity: number;
}
