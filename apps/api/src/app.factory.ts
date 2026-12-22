import { INestApplication, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { NestExpressApplication } from "@nestjs/platform-express";
import { json, raw, urlencoded } from "express";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { AppModule } from "./app.module";
import { resolveDatabaseUrl } from "./database-url";

// Construit l'application (utilisée en local, en test et sur Vercel).
export async function createApp(): Promise<NestExpressApplication> {
  const dbUrl = resolveDatabaseUrl();
  if (!dbUrl) throw new Error("Adresse de la base de données manquante (DATABASE_URL)");
  process.env.DATABASE_URL = dbUrl;
  if (process.env.NODE_ENV === "production" && !process.env.WEB_ORIGIN) throw new Error("WEB_ORIGIN manquant : l'adresse du site est obligatoire en production");
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) throw new Error("JWT_SECRET manquant ou trop court (32 caractères minimum)");
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false, logger: process.env.NODE_ENV === "test" ? false : ["error", "warn", "log"] });
  app.setGlobalPrefix("api");
  app.set("trust proxy", 1); // derrière Vercel : la vraie adresse du visiteur est dans l'en-tête transmis
  app.use(helmet());
  app.use((_req: any, res: any, next: any) => { res.setHeader("Cache-Control", "no-store"); next(); }); // données personnelles : jamais gardées en cache
  app.use(cookieParser());
  app.use("/api/club/stage", json({ limit: "1mb" })); // présences d'un stage (coach)
  app.use("/api/progressions", json({ limit: "1mb" })); // 100 séances au plus : plus gros que les 100 Ko habituels
  app.use("/api/videos", raw({ type: "application/octet-stream", limit: 2 * 1024 * 1024 + 1024 })); // morceaux de vidéo (2 Mo maximum chacun)
  app.use("/api/profs", raw({ type: "application/octet-stream", limit: 3 * 1024 * 1024 + 1024 })); // pièces justificatives des professeurs (3 Mo maximum)
  app.use("/api/tournaments", raw({ type: "application/octet-stream", limit: 3 * 1024 * 1024 + 1024 })); // documents de tournoi (3 Mo maximum)
  app.use("/api/poster-drafts", raw({ type: "application/octet-stream", limit: 1_500_000 + 1024 })); // photos des affiches enregistrées (1,5 Mo au plus chacune)
  app.use(json({ limit: "100kb" })); // tout le reste : 100 Ko (les limites plus larges ci-dessus passent avant)
  app.use(urlencoded({ extended: true, limit: "100kb" }));
  // Fermé par défaut : seul le site officiel (WEB_ORIGIN) peut appeler le serveur depuis un navigateur
  app.enableCors({ origin: process.env.WEB_ORIGIN ? [process.env.WEB_ORIGIN.replace(/\/$/, "")] : false, credentials: true, methods: ["GET", "POST", "PUT", "PATCH", "DELETE"] });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  return app;
}

export type { INestApplication };
