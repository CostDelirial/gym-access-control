import pino from "pino"
import { env } from "../../config/env";


export const logger = pino({
  // En pruebas no se imprime nada para no ensuciar la salida
  level: env?.NODE_ENV === "test" ? "silent" : env?.NODE_ENV === "development" ? "debug" : "info",

  redact: {
    paths: [
      "req.headers.authorization",
      "password",
      "*.password",
      "token",
      "*.token",
      "accessToken",
      "*.accessToken",
    ],
    censor: "[REDACTED]",
  },

  ...(env?.NODE_ENV === "development"
    ? {
        transport: {
          target: "pino-pretty",
          options: {
            colorize: true,
            translateTime: "SYS:standard",
            ignore: "pid,hostname",
          },
        },
      }
    : {}),
});