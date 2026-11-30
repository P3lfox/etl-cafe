// Componentes de gráficos (Recharts). Medidas fijas: líneas de 2px, puntos de >=8px con
// borde del color del fondo, barras de <= 24px con punta redondeada de 4px y base recta,
// grilla fina, un eje y por gráfico, y textos con color de texto (nunca el de la serie).
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import {
  formatearMonto,
  formatearCompacto,
  formatearCantidad,
  formatearPorcentaje,
  formatearPorcentajeConSigno,
  esDesconocido,
} from "../lib/metrics.js";

const AXIS_TICK = { fill: "var(--text-muted)", fontSize: 12 };
const BAR_MAX = 24;
const RADIUS = 4;

/** Trazo de un rectángulo con un solo extremo redondeado ("top", "bottom" o "right"). */
function trazoExtremoRedondeado(rawX, rawY, rawW, rawH, end) {
  const x = rawW < 0 ? rawX + rawW : rawX;
  const y = rawH < 0 ? rawY + rawH : rawY;
  const w = Math.abs(rawW);
  const h = Math.abs(rawH);
  if (!w || !h) return null;
  const r = Math.min(RADIUS, end === "right" ? Math.min(h / 2, w) : Math.min(w / 2, h));
  if (end === "top") {
    return `M${x},${y + h} L${x},${y + r} Q${x},${y} ${x + r},${y} L${x + w - r},${y} Q${x + w},${y} ${x + w},${y + r} L${x + w},${y + h} Z`;
  }
  if (end === "bottom") {
    return `M${x},${y} L${x + w},${y} L${x + w},${y + h - r} Q${x + w},${y + h} ${x + w - r},${y + h} L${x + r},${y + h} Q${x},${y + h} ${x},${y + h - r} Z`;
  }
  return `M${x},${y} L${x + w - r},${y} Q${x + w},${y} ${x + w},${y + r} L${x + w},${y + h - r} Q${x + w},${y + h} ${x + w - r},${y + h} L${x},${y + h} Z`;
}

/** Columna divergente: azul hacia arriba, roja hacia abajo, redondeada lejos del cero. */
function ColumnaCrecimiento({ x, y, width, height, payload }) {
  const negative = payload.growth < 0;
  const d = trazoExtremoRedondeado(x, y, width, height, negative ? "bottom" : "top");
  return d && <path d={d} fill={negative ? "var(--series-negative)" : "var(--series-1)"} />;
}

/** Barra horizontal: azul para categorías reales, gris para "Unknown" (dato faltante). */
function BarraOrdenada({ x, y, width, height, payload }) {
  const d = trazoExtremoRedondeado(x, y, width, height, "right");
  return d && <path d={d} fill={esDesconocido(payload.name) ? "var(--series-missing)" : "var(--series-1)"} />;
}

/** Cuadro de ayuda; `rows(datum)` devuelve pares [etiqueta, valor]. */
function CuadroAyuda({ active, payload, rows }) {
  if (!active || !payload?.length) return null;
  const datum = payload[0].payload;
  return (
    <div className="tooltip">
      <div className="tooltip-title">{datum.label ?? datum.name}</div>
      {rows(datum).map(([label, value]) => (
        <div className="tooltip-row" key={label}>
          <span>{label}</span>
          <strong>{value}</strong>
        </div>
      ))}
    </div>
  );
}

const filasFacturacion = (d) => [
  ["Revenue", formatearMonto(d.revenue)],
  ["Transactions", formatearCantidad(d.transactions)],
  ["Units", formatearCantidad(d.units)],
];

/** Etiqueta con el valor solo en el último punto, nunca en todos. */
function EtiquetaUltimoPunto({ x, y, value, index, count }) {
  if (index !== count - 1) return null;
  return (
    <text className="end-label" x={x} y={y - 12} textAnchor="end" fill="var(--text-secondary)" fontSize={12}>
      {formatearMonto(value)}
    </text>
  );
}

export function GraficoFacturacion({ data }) {
  return (
    <div style={{ height: 280 }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 24, right: 16, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--grid)" />
          <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: "var(--axis)" }} />
          <YAxis tickFormatter={formatearCompacto} tick={AXIS_TICK} tickLine={false} axisLine={false} width={48} />
          <Tooltip
            content={<CuadroAyuda rows={filasFacturacion} />}
            cursor={{ stroke: "var(--axis)", strokeWidth: 1 }}
          />
          <Line
            type="linear"
            dataKey="revenue"
            stroke="var(--series-1)"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
            dot={{ r: 4, fill: "var(--series-1)", stroke: "var(--surface-1)", strokeWidth: 2 }}
            activeDot={{ r: 6, fill: "var(--series-1)", stroke: "var(--surface-1)", strokeWidth: 2 }}
            isAnimationActive={false}
          >
            <LabelList dataKey="revenue" content={<EtiquetaUltimoPunto count={data.length} />} />
          </Line>
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

const filasCrecimiento = (d) => [
  ["Change vs. previous month", formatearPorcentajeConSigno(d.growth)],
  ["Revenue", formatearMonto(d.revenue)],
];

export function GraficoCrecimiento({ data }) {
  return (
    <div style={{ height: 260 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--grid)" />
          <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={false} />
          <YAxis
            tickFormatter={(v) => `${Math.round(v * 100)}%`}
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={false}
            width={48}
          />
          <ReferenceLine y={0} stroke="var(--axis)" />
          <Tooltip content={<CuadroAyuda rows={filasCrecimiento} />} cursor={{ fill: "var(--hover-wash)" }} />
          <Bar dataKey="growth" maxBarSize={BAR_MAX} shape={ColumnaCrecimiento} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

const filasPorcentaje = (d) => [
  ["Revenue", formatearMonto(d.revenue)],
  ["Share", formatearPorcentaje(d.share)],
  ["Transactions", formatearCantidad(d.transactions)],
];

/** Barras horizontales ordenadas, con el porcentaje en la punta de cada una. */
export function GraficoBarrasOrdenadas({ data }) {
  const height = data.length * 36 + 24;
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 56, bottom: 0, left: 0 }}>
          {/* Sin grilla: el eje de valores está oculto y cada barra muestra su porcentaje. */}
          <XAxis type="number" hide />
          <YAxis
            type="category"
            dataKey="name"
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={{ stroke: "var(--axis)" }}
            width={104}
          />
          <Tooltip content={<CuadroAyuda rows={filasPorcentaje} />} cursor={{ fill: "var(--hover-wash)" }} />
          <Bar dataKey="revenue" maxBarSize={BAR_MAX} shape={BarraOrdenada} isAnimationActive={false}>
            <LabelList
              dataKey="share"
              position="right"
              formatter={formatearPorcentaje}
              fill="var(--text-secondary)"
              fontSize={12}
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
