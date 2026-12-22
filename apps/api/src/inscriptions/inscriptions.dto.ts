import { IsIn, IsObject, IsOptional, IsString, MaxLength } from "class-validator";

export class DataDto { @IsObject() data!: Record<string, unknown>; }
export class StatusDto {
  @IsOptional() @IsIn(["NEW", "CONFIRMED", "PLACED", "CANCELLED"]) status?: string;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}
