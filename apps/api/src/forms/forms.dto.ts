import { IsIn, IsObject, IsOptional, IsString, MaxLength } from "class-validator";
import { FORM_TEMPLATES } from "../inscriptions/config";

export class DataDto { @IsObject() data!: Record<string, unknown>; }
export class CreateFormDto { @IsString() @MaxLength(100) title!: string; @IsIn([...FORM_TEMPLATES]) template!: string; }
export class ResponseDto {
  @IsOptional() @IsIn(["NEW", "CONFIRMED", "PLACED", "CANCELLED"]) status?: string;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}
