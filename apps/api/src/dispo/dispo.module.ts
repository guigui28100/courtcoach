import { Module } from "@nestjs/common";
import { DispoController } from "./dispo.controller";
import { DispoService } from "./dispo.service";

@Module({ controllers: [DispoController], providers: [DispoService] })
export class DispoModule {}
