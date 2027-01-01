import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { AuthModule } from "./auth/auth.module";
import { CommonModule } from "./common/common.module";
import { JwtAuthGuard, OriginGuard, RolesGuard } from "./common/guards";
import { LessonsModule } from "./lessons/lessons.module";
import { PlayersModule } from "./players/players.module";
import { VideosModule } from "./videos/videos.module";
import { TournamentsModule } from "./tournaments/tournaments.module";
import { ProfsModule } from "./profs/profs.module";
import { DashboardModule } from "./dashboard/dashboard.module";
import { ClubModule } from "./club/club.module";
import { CourtsModule } from "./courts/courts.module";
import { SponsorsModule } from "./sponsors/sponsors.module";
import { FormsModule } from "./forms/forms.module";
import { DispoModule } from "./dispo/dispo.module";
import { InscriptionsModule } from "./inscriptions/inscriptions.module";
import { PosterDraftsModule } from "./poster-drafts/poster-drafts.module";
import { ProgressionsModule } from "./progressions/progressions.module";
import { PrismaModule } from "./prisma/prisma.module";
import { HealthController } from "./health.controller";
import { SetupController } from "./setup/setup.controller";

@Module({
  imports: [
    ThrottlerModule.forRoot({ throttlers: [{ ttl: 60_000, limit: 120 }], skipIf: () => process.env.NODE_ENV === "test" && !process.env.TEST_THROTTLE }), // 120 requêtes par minute et par adresse
    PrismaModule, CommonModule, AuthModule, PlayersModule, LessonsModule, VideosModule, TournamentsModule, ProfsModule, DashboardModule, ClubModule, CourtsModule, SponsorsModule, InscriptionsModule, FormsModule, DispoModule, PosterDraftsModule, ProgressionsModule,
  ],
  controllers: [SetupController, HealthController],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: OriginGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
