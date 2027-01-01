import { IsObject, IsString, MaxLength } from "class-validator";
export class AnswerDto { @IsString() @MaxLength(40) name!: string; @IsObject() answers!: Record<string, unknown>; }
