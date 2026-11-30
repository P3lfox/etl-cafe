import { armarConsultaResumen } from "./lib/metrics.js";

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

/** GET /summary para un rango de fechas ({ from, to } como AAAA-MM-DD o null). */
export async function pedirResumen(range, signal) {
  const query = armarConsultaResumen(range);
  let response;
  try {
    response = await fetch(`/api/summary${query ? `?${query}` : ""}`, { signal });
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new ApiError("Could not reach the API. Is it running?", 0);
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const detail = typeof body.detail === "string" ? body.detail : `HTTP ${response.status}`;
    throw new ApiError(detail, response.status);
  }
  return response.json();
}
