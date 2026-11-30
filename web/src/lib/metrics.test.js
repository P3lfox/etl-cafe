import { describe, expect, test } from "vitest";

import {
  armarConsultaResumen,
  formatearMonto,
  formatearCantidad,
  formatearPorcentaje,
  formatearPorcentajeConSigno,
  etiquetaMes,
  crecimientoMensual,
  ordenarPorFacturacion,
  conPorcentaje,
} from "./metrics.js";

const grupo = (name, revenue) => ({ name, transactions: 1, units: 1, revenue });

describe("crecimientoMensual", () => {
  test("el primer mes no tiene crecimiento; el resto se compara con el anterior", () => {
    const result = crecimientoMensual([grupo("2023-01", 100), grupo("2023-02", 110), grupo("2023-03", 99)]);
    expect(result.map((m) => m.growth)).toEqual([null, 0.1, -0.1]);
  });

  test("el crecimiento es null si el mes anterior no facturó", () => {
    expect(crecimientoMensual([grupo("2023-01", 0), grupo("2023-02", 50)])[1].growth).toBeNull();
  });
});

describe("conPorcentaje", () => {
  test("agrega el porcentaje de cada grupo sobre el total", () => {
    const result = conPorcentaje([grupo("A", 30), grupo("B", 10)]);
    expect(result.map((g) => g.share)).toEqual([0.75, 0.25]);
  });

  test("un total vacío da porcentaje cero en lugar de NaN", () => {
    expect(conPorcentaje([grupo("A", 0)])[0].share).toBe(0);
  });
});

describe("ordenarPorFacturacion", () => {
  test("ordena de mayor a menor y deja Unknown al final", () => {
    const ranked = ordenarPorFacturacion([grupo("Cash", 10), grupo("Unknown", 99), grupo("Card", 20)]);
    expect(ranked.map((g) => g.name)).toEqual(["Card", "Cash", "Unknown"]);
  });

  test("no modifica los datos recibidos", () => {
    const input = [grupo("A", 1), grupo("B", 2)];
    ordenarPorFacturacion(input);
    expect(input.map((g) => g.name)).toEqual(["A", "B"]);
  });
});

describe("armarConsultaResumen", () => {
  test("incluye solo las fechas definidas", () => {
    expect(armarConsultaResumen({ from: "2023-01-01", to: null })).toBe("date_from=2023-01-01");
    expect(armarConsultaResumen({ from: "2023-01-01", to: "2023-03-31" })).toBe(
      "date_from=2023-01-01&date_to=2023-03-31",
    );
    expect(armarConsultaResumen({ from: null, to: null })).toBe("");
  });
});

describe("formatos", () => {
  test("da formato a montos, cantidades y porcentajes", () => {
    expect(formatearMonto(80041.5)).toBe("80,041.50");
    expect(formatearCantidad(9064)).toBe("9,064");
    expect(formatearPorcentaje(0.0532)).toBe("5.3%");
    expect(formatearPorcentajeConSigno(0.0532)).toBe("+5.3%");
    expect(formatearPorcentajeConSigno(-0.1)).toBe("−10.0%");
    expect(formatearPorcentajeConSigno(null)).toBe("—");
  });

  test("las etiquetas son nombres cortos de meses", () => {
    expect(etiquetaMes("2023-01")).toBe("Jan");
    expect(etiquetaMes("2023-12")).toBe("Dec");
  });
});
