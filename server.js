"use strict";

require("dotenv").config();
const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const session = require("express-session");
const pgSession = require("connect-pg-simple")(session);
const rateLimit = require("express-rate-limit");
const { Pool } = require("pg");

for (const key of ["DATABASE_URL", "SESSION_SECRET"]) {
  if (!process.env[key]) {
    console.error(`Missing required environment variable: ${key}`);
    process.exit(1);
  }
}

const app = express();
const isProduction = process.env.NODE_ENV === "production";
const port = Number(process.env.PORT || 3000);
const allowedOrigins = (process.env.APP_ORIGINS || "")
  .split(",").map(value => value.trim()).filter(Boolean);

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === "disable" ? false : { rejectUnauthorized: true },
  max: Number(process.env.DB_POOL_MAX || 5),
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000
});
pool.on("error", error => console.error("Unexpected PostgreSQL pool error:", error.message));

app.disable("x-powered-by");
if (isProduction) app.set("trust proxy", 1);
app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new Error("Origin is not allowed by CareDesk API"));
  },
  credentials: true
}));
app.use(express.json({ limit: "100kb" }));
app.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: "draft-7", legacyHeaders: false }));

app.use(session({
  store: new pgSession({ pool, tableName: "user_sessions", createTableIfMissing: true }),
  name: "caredesk.sid",
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, secure: isProduction, sameSite: "lax", maxAge: 8 * 60 * 60 * 1000 }
}));

app.get("/api/health", async (_req, res) => {
  try {
    const result = await pool.query("SELECT current_database() AS database");
    res.json({ status: "ok", service: "caredesk-api", database: "connected", databaseName: result.rows[0].database });
  } catch (error) {
    console.error("Database health check failed:", error.message);
    res.status(503).json({ status: "error", service: "caredesk-api", database: "unavailable" });
  }
});
app.get("/", (_req, res) => res.json({ service: "CareDesk EMR API", status: "running" }));
app.use((error, _req, res, _next) => {
  console.error("Request error:", error.message);
  res.status(500).json({ error: "An unexpected server error occurred." });
});
app.listen(port, () => console.log(`CareDesk API listening on port ${port}`));
process.on("SIGTERM", async () => { await pool.end(); process.exit(0); });
