/* global __API_TARGET__ */
import { useEffect, useMemo, useState } from "react";

import { pedirResumen } from "./api.js";
import { GraficoCrecimiento, GraficoBarrasOrdenadas, GraficoFacturacion } from "./components/charts.jsx";
import { TarjetaGrafico, TablaDatos, FiltroFechas, TarjetasIndicadores } from "./components/ui.jsx";
import {
  formatearMonto,
  formatearCantidad,
  formatearPorcentaje,
  formatearPorcentajeConSigno,
  etiquetaMes,
  crecimientoMensual,
  ordenarPorFacturacion,
  conPorcentaje,
} from "./lib/metrics.js";

const GROUP_COLUMNS = [
  { key: "name", label: "Name" },
  { key: "transactions", label: "Transactions", format: formatearCantidad, numeric: true },
  { key: "units", label: "Units", format: formatearCantidad, numeric: true },
  { key: "revenue", label: "Revenue", format: formatearMonto, numeric: true },
  { key: "share", label: "Share", format: formatearPorcentaje, numeric: true },
];

const MONTH_COLUMNS = [
  { key: "label", label: "Month" },
  { key: "transactions", label: "Transactions", format: formatearCantidad, numeric: true },
  { key: "revenue", label: "Revenue", format: formatearMonto, numeric: true },
  { key: "growth", label: "Change vs. previous", format: formatearPorcentajeConSigno, numeric: true },
];

const UNKNOWN_NOTE = "Gray = Unknown: the value was missing in the raw data (kept so revenue is not lost).";

export default function App() {
  const [range, setRange] = useState({ from: null, to: null });
  const [presetId, setPresetId] = useState("year");
  const [state, setState] = useState({ summary: null, error: null, loading: true });

  useEffect(() => {
    const controller = new AbortController();
    pedirResumen(range, controller.signal)
      .then((summary) => setState({ summary, error: null, loading: false }))
      .catch((error) => {
        if (error.name !== "AbortError") setState((s) => ({ ...s, error, loading: false }));
      });
    return () => controller.abort();
  }, [range]);

  const view = useMemo(() => {
    const { summary } = state;
    if (!summary) return null;
    const months = crecimientoMensual(summary.by_month).map((m) => ({ ...m, label: etiquetaMes(m.name) }));
    return {
      months,
      items: ordenarPorFacturacion(conPorcentaje(summary.by_item)),
      payments: ordenarPorFacturacion(conPorcentaje(summary.by_payment_method)),
      locations: ordenarPorFacturacion(conPorcentaje(summary.by_location)),
    };
  }, [state]);

  const alCambiarRango = (nextRange, nextPreset) => {
    setState((s) => ({ ...s, loading: true })); // mientras carga, se mantiene atenuado lo anterior
    setRange(nextRange);
    setPresetId(nextPreset);
  };

  return (
    <main className="app">
      <header className="app-header">
        <h1>Cafe Sales Dashboard</h1>
        <p>Cleaned cafe transactions for 2023, served by the read-only sales API.</p>
      </header>

      <FiltroFechas range={range} presetId={presetId} onChange={alCambiarRango} />

      {state.error && (
        <div className="error" role="alert">
          <strong>Could not load the data</strong>
          {state.error.message}
        </div>
      )}

      {state.summary && view && (
        <div className={`content${state.loading ? " is-loading" : ""}`} aria-busy={state.loading}>
          <TarjetasIndicadores summary={state.summary} />
          <div className="grid">
            <TarjetaGrafico
              wide
              title="Revenue by month"
              subtitle="Total revenue per month"
              chart={<GraficoFacturacion data={view.months} />}
              table={<TablaDatos columns={MONTH_COLUMNS} rows={view.months} />}
            />
            <TarjetaGrafico
              title="Month-over-month growth"
              subtitle="Revenue change vs. the previous month"
              note="The first month has no previous month to compare with."
              chart={<GraficoCrecimiento data={view.months} />}
              table={<TablaDatos columns={MONTH_COLUMNS} rows={view.months} />}
            />
            <TarjetaGrafico
              title="Revenue by product"
              subtitle="Ranked, with each product's share of revenue"
              chart={<GraficoBarrasOrdenadas data={view.items} />}
              table={<TablaDatos columns={GROUP_COLUMNS} rows={view.items} />}
            />
            <TarjetaGrafico
              title="Revenue by payment method"
              subtitle="Ranked, with each method's share of revenue"
              note={UNKNOWN_NOTE}
              chart={<GraficoBarrasOrdenadas data={view.payments} />}
              table={<TablaDatos columns={GROUP_COLUMNS} rows={view.payments} />}
            />
            <TarjetaGrafico
              title="Revenue by location"
              subtitle="Ranked, with each location's share of revenue"
              note={UNKNOWN_NOTE}
              chart={<GraficoBarrasOrdenadas data={view.locations} />}
              table={<TablaDatos columns={GROUP_COLUMNS} rows={view.locations} />}
            />
          </div>
        </div>
      )}

      <footer className="app-footer">
        Data source: <code>{__API_TARGET__}</code> (through the <code>/api</code> proxy)
      </footer>
    </main>
  );
}
