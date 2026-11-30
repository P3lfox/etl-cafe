import { useState } from "react";

import { formatearMonto, formatearCantidad } from "../lib/metrics.js";

const PRESETS = [
  { id: "year", label: "Full year", from: null, to: null },
  { id: "q1", label: "Q1", from: "2023-01-01", to: "2023-03-31" },
  { id: "q2", label: "Q2", from: "2023-04-01", to: "2023-06-30" },
  { id: "q3", label: "Q3", from: "2023-07-01", to: "2023-09-30" },
  { id: "q4", label: "Q4", from: "2023-10-01", to: "2023-12-31" },
];

/** Una fila de filtros sobre los gráficos que afecta: rangos fijos y uno a elección. */
export function FiltroFechas({ range, presetId, onChange }) {
  const cambiarFecha = (key, value) => onChange({ ...range, [key]: value || null }, null);
  return (
    <div className="filters" role="group" aria-label="Date range">
      <div className="segmented">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={presetId === p.id}
            onClick={() => onChange({ from: p.from, to: p.to }, p.id)}
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className="custom-range">
        <label>
          From{" "}
          <input
            type="date"
            min="2023-01-01"
            max="2023-12-31"
            value={range.from ?? ""}
            onChange={(e) => cambiarFecha("from", e.target.value)}
          />
        </label>
        <label>
          To{" "}
          <input
            type="date"
            min="2023-01-01"
            max="2023-12-31"
            value={range.to ?? ""}
            onChange={(e) => cambiarFecha("to", e.target.value)}
          />
        </label>
      </div>
    </div>
  );
}

/** Números principales: si el dato es un solo número, va una tarjeta y no un gráfico. */
export function TarjetasIndicadores({ summary }) {
  const tiles = [
    ["Total revenue", formatearMonto(summary.total_revenue)],
    ["Transactions", formatearCantidad(summary.total_transactions)],
    ["Units sold", formatearCantidad(summary.total_units)],
    ["Average ticket", formatearMonto(summary.average_ticket)],
  ];
  return (
    <section className="kpis" aria-label="Key figures">
      {tiles.map(([label, value]) => (
        <div className="tile" key={label}>
          <div className="tile-label">{label}</div>
          <div className="tile-value">{value}</div>
        </div>
      ))}
    </section>
  );
}

/** Tarjeta que alterna entre gráfico y tabla: cada gráfico tiene su tabla equivalente. */
export function TarjetaGrafico({ title, subtitle, note, chart, table, wide = false }) {
  const [view, setView] = useState("chart");
  return (
    <section className="card" style={wide ? { gridColumn: "1 / -1" } : undefined}>
      <div className="card-header">
        <div>
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <div className="toggle" role="group" aria-label={`${title} view`}>
          {["chart", "table"].map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>
              {v === "chart" ? "Chart" : "Table"}
            </button>
          ))}
        </div>
      </div>
      {view === "chart" ? chart : table}
      {note && <p className="note">{note}</p>}
    </section>
  );
}

/** columns: [{ key, label, format?, numeric? }] */
export function TablaDatos({ columns, rows }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} className={c.numeric ? "num" : undefined} scope="col">
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.name}>
              {columns.map((c) => (
                <td key={c.key} className={c.numeric ? "num" : undefined}>
                  {c.format ? c.format(row[c.key]) : row[c.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
