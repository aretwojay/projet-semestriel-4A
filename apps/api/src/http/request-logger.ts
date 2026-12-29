import type { ServerResponse } from "node:http";
import type pino from "pino";
import { pinoHttp } from "pino-http";

const SENSITIVE_FIELDS = [
  "client_secret",
  "app_secret",
  "webhook_secret",
  "password",
  "pan",
  "cardNumber",
  "cvv",
  "cvc",
];

/**
 * Journalise chaque requête sans sa query string (elle peut contenir un secret). Les champs
 * sensibles sont masqués à la racine et jusqu'à deux niveaux de profondeur (`body.card.pan`) :
 * au-delà, ne pas journaliser l'objet.
 */
export function requestLogger(logger: pino.Logger) {
  return pinoHttp({
    logger,
    genReqId: (_req, res: ServerResponse & { locals?: Record<string, unknown> }) =>
      String(res.locals?.["correlationId"]),
    serializers: {
      req: ({ query: _query, params: _params, ...req }: { query?: unknown; params?: unknown; url: string }) => ({
        ...req,
        url: req.url.split("?", 1)[0],
      }),
    },
    redact: [
      "req.headers.authorization",
      "req.headers.cookie",
      'res.headers["set-cookie"]',
      ...SENSITIVE_FIELDS.flatMap((field) => [field, `*.${field}`, `*.*.${field}`]),
    ],
  });
}
