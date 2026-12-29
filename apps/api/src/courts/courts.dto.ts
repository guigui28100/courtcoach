import { Transform } from "class-transformer";
import { ArrayMaxSize, IsArray, IsBoolean, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from "class-validator";

const trim = ({ value }: { value: unknown }) => (typeof value === "string" ? value.trim().replace(/\s+/g, " ") : value);
export class BookDto {
  @IsInt() @Min(1) @Max(4) court!: number;
  @Matches(/^\d{4}-\d\d-\d\d$/) date!: string;
  @IsInt() @Min(0) @Max(24 * 60) start!: number; // minutes depuis minuit
  @IsOptional() @IsString() @MaxLength(40) partnerId?: string; // un autre adhérent…
  @IsOptional() @Transform(trim) @IsString() @MinLength(2) @MaxLength(40) guestName?: string; // …ou un joueur extérieur (prénom)
}
export class AccessDto { @IsBoolean() access!: boolean }
export class PaidDto { @IsBoolean() paid!: boolean }
export class CourtSettingsDto {
  @IsArray() @ArrayMaxSize(4) @IsInt({ each: true }) @Min(1, { each: true }) @Max(4, { each: true }) lessonCourts!: number[];
  @IsBoolean() coursesInHolidays!: boolean;
}
