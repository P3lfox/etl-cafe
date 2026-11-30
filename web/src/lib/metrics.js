// Funciones puras: calculan lo que /summary no devuelve directamente y dan formato a los números.
// No usan React ni fetch, así que todo se prueba en metrics.test.js.

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const UNKNOWN = "Unknown";

/** "2023-01" -> "Jan" */
export function etiquetaMes(yearMonth) {
  return MONTHS[Number(yearMonth.slice(5, 7)) - 1];
}

/** Agrega `growth` = (actual - anterior) / anterior; null en el primer mes o si el anterior es cero. */
export function crecimientoMensual(byMonth) {
  return byMonth.map((month, i) => {
    const previous = byMonth[i - 1]?.revenue;
    const growth = previous ? (month.revenue - previous) / previous : null;
    return { ...month, growth };
  });
}

/** Agrega `share` = facturación del grupo / facturación total. */
export function conPorcentaje(groups) {
  const total = groups.reduce((sum, g) => sum + g.revenue, 0);
  return groups.map((g) => ({ ...g, share: total ? g.revenue / total : 0 }));
}

/** Mayor facturación primero; "Unknown" (dato faltante, no una categoría) siempre al final. */
export function ordenarPorFacturacion(groups) {
  return [...groups].sort((a, b) => {
    if (a.name === UNKNOWN) return 1;
    if (b.name === UNKNOWN) return -1;
    return b.revenue - a.revenue;
  });
}

export function esDesconocido(name) {
  return name === UNKNOWN;
}

/** Parámetros para /summary; solo las fechas definidas. */
export function armarConsultaResumen({ from, to }) {
  const params = new URLSearchParams();
  if (from) params.set("date_from", from);
  if (to) params.set("date_to", to);
  return params.toString();
}

const amount = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const count = new Intl.NumberFormat("en-US");
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

export const formatearMonto = (value) => amount.format(value);
export const formatearCantidad = (value) => count.format(value);
export const formatearCompacto = (value) => compact.format(value);
export const formatearPorcentaje = (value) => `${(value * 100).toFixed(1)}%`;

/** "+5.3%" / "−10.0%" (signo menos real) / "—" cuando no hay valor. */
export function formatearPorcentajeConSigno(value) {
  if (value === null || value === undefined) return "—";
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}${Math.abs(value * 100).toFixed(1)}%`;
}
