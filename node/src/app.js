// Capa HTTP de la API de Node. Mismo contrato que ../../python/api.py:
// GET /sales, GET /sales/:transactionId, GET /summary — solo lectura, JSON.
import express from "express";

import { DatabaseError } from "./repository.js";

const MAX_LIMIT = 10_000;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const INTEGER = /^[+-]?\d+$/;

class ValidationError extends Error {}

/** Los parámetros repetidos llegan como arreglo; se usa el último (igual que FastAPI). */
function ultimoValor(value) {
  return Array.isArray(value) ? value.at(-1) : value;
}

function leerEntero(query, name, { defaultValue, min, max = Infinity }) {
  const raw = ultimoValor(query[name]);
  if (raw === undefined) return defaultValue;
  if (!INTEGER.test(raw)) throw new ValidationError(`${name} must be an integer`);
  const value = Number(raw);
  if (value < min || value > max) throw new ValidationError(`${name} must be between ${min} and ${max}`);
  return value;
}

function leerFecha(query, name) {
  const raw = ultimoValor(query[name]);
  if (raw === undefined) return null;
  const parsed = new Date(`${raw}T00:00:00Z`);
  // Convertir y volver a texto rechaza fechas imposibles como 2023-02-30.
  if (!ISO_DATE.test(raw) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== raw) {
    throw new ValidationError(`${name} must be a valid date (YYYY-MM-DD)`);
  }
  return raw;
}

function leerRangoFechas(query) {
  const dateFrom = leerFecha(query, "date_from");
  const dateTo = leerFecha(query, "date_to");
  if (dateFrom && dateTo && dateFrom > dateTo) {
    throw new ValidationError("date_from must be on or before date_to");
  }
  return { dateFrom, dateTo };
}

function leerTexto(query, name) {
  return ultimoValor(query[name]) ?? null;
}

export function crearApp(repository) {
  const app = express();
  app.disable("x-powered-by");

  app.get("/", (req, res) => {
    res.json({ endpoints: ["/sales", "/sales/{transaction_id}", "/summary"] });
  });

  app.get("/sales", async (req, res) => {
    const filters = {
      ...leerRangoFechas(req.query),
      item: leerTexto(req.query, "item"),
      paymentMethod: leerTexto(req.query, "payment_method"),
      location: leerTexto(req.query, "location"),
    };
    const limit = leerEntero(req.query, "limit", { defaultValue: 100, min: 1, max: MAX_LIMIT });
    const offset = leerEntero(req.query, "offset", { defaultValue: 0, min: 0 });
    res.json(await repository.listarVentas(filters, limit, offset));
  });

  app.get("/sales/:transactionId", async (req, res) => {
    const { transactionId } = req.params;
    const sale = await repository.obtenerVenta(transactionId);
    if (sale === null) {
      res.status(404).json({ detail: `Sale ${transactionId} not found` });
      return;
    }
    res.json(sale);
  });

  app.get("/summary", async (req, res) => {
    const { dateFrom, dateTo } = leerRangoFechas(req.query);
    res.json(await repository.resumen(dateFrom, dateTo));
  });

  // Express 5 envía acá los errores lanzados en las rutas asíncronas.
  app.use((error, req, res, next) => {
    if (error instanceof ValidationError) {
      res.status(422).json({ detail: error.message });
    } else if (error instanceof DatabaseError) {
      res.status(503).json({ detail: "Database unavailable" });
    } else {
      console.error(error);
      res.status(500).json({ detail: "Internal server error" });
    }
  });

  return app;
}
