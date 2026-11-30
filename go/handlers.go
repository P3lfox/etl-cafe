package main

// Capa HTTP de la API de Go. Mismo contrato que ../python/api.py y ../node:
// GET /sales, GET /sales/{transaction_id}, GET /summary — solo lectura, JSON.

import (
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"strconv"
	"time"
)

const maxLimit = 10_000

type validationError struct{ message string }

func (e *validationError) Error() string { return e.message }

func escribirJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(body); err != nil {
		log.Printf("encode response: %v", err)
	}
}

func escribirError(w http.ResponseWriter, err error) {
	var validation *validationError
	var database *DatabaseError
	switch {
	case errors.As(err, &validation):
		escribirJSON(w, http.StatusUnprocessableEntity, map[string]string{"detail": validation.message})
	case errors.As(err, &database):
		log.Printf("database error: %v", err)
		escribirJSON(w, http.StatusServiceUnavailable, map[string]string{"detail": "Database unavailable"})
	default:
		log.Printf("unexpected error: %v", err)
		escribirJSON(w, http.StatusInternalServerError, map[string]string{"detail": "Internal server error"})
	}
}

// ultimoValor devuelve el último valor de un parámetro repetido (igual que FastAPI).
func ultimoValor(q url.Values, name string) *string {
	values, ok := q[name]
	if !ok || len(values) == 0 {
		return nil
	}
	return &values[len(values)-1]
}

func leerEntero(q url.Values, name string, defaultValue, min, max int) (int, error) {
	raw := ultimoValor(q, name)
	if raw == nil {
		return defaultValue, nil
	}
	value, err := strconv.Atoi(*raw)
	if err != nil {
		return 0, &validationError{name + " must be an integer"}
	}
	if value < min || value > max {
		return 0, &validationError{fmt.Sprintf("%s must be between %d and %d", name, min, max)}
	}
	return value, nil
}

func leerFecha(q url.Values, name string) (*string, error) {
	raw := ultimoValor(q, name)
	if raw == nil {
		return nil, nil
	}
	// time.Parse rechaza fechas imposibles como 2023-02-30.
	if _, err := time.Parse(time.DateOnly, *raw); err != nil {
		return nil, &validationError{name + " must be a valid date (YYYY-MM-DD)"}
	}
	return raw, nil
}

func leerRangoFechas(q url.Values) (dateFrom, dateTo *string, err error) {
	if dateFrom, err = leerFecha(q, "date_from"); err != nil {
		return nil, nil, err
	}
	if dateTo, err = leerFecha(q, "date_to"); err != nil {
		return nil, nil, err
	}
	// Las fechas ISO se comparan correctamente como texto.
	if dateFrom != nil && dateTo != nil && *dateFrom > *dateTo {
		return nil, nil, &validationError{"date_from must be on or before date_to"}
	}
	return dateFrom, dateTo, nil
}

// NuevoServidor conecta las rutas con un repositorio (uno falso en las pruebas).
func NuevoServidor(repo Repository) http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /{$}", func(w http.ResponseWriter, r *http.Request) {
		escribirJSON(w, http.StatusOK, map[string][]string{
			"endpoints": {"/sales", "/sales/{transaction_id}", "/summary"},
		})
	})

	mux.HandleFunc("GET /sales", func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		dateFrom, dateTo, err := leerRangoFechas(q)
		if err != nil {
			escribirError(w, err)
			return
		}
		limit, err := leerEntero(q, "limit", 100, 1, maxLimit)
		if err != nil {
			escribirError(w, err)
			return
		}
		offset, err := leerEntero(q, "offset", 0, 0, int(^uint32(0)>>1))
		if err != nil {
			escribirError(w, err)
			return
		}
		filters := Filters{
			DateFrom:      dateFrom,
			DateTo:        dateTo,
			Item:          ultimoValor(q, "item"),
			PaymentMethod: ultimoValor(q, "payment_method"),
			Location:      ultimoValor(q, "location"),
		}
		sales, err := repo.ListarVentas(r.Context(), filters, limit, offset)
		if err != nil {
			escribirError(w, err)
			return
		}
		escribirJSON(w, http.StatusOK, sales)
	})

	mux.HandleFunc("GET /sales/{transaction_id}", func(w http.ResponseWriter, r *http.Request) {
		id := r.PathValue("transaction_id")
		sale, err := repo.ObtenerVenta(r.Context(), id)
		if err != nil {
			escribirError(w, err)
			return
		}
		if sale == nil {
			escribirJSON(w, http.StatusNotFound, map[string]string{"detail": "Sale " + id + " not found"})
			return
		}
		escribirJSON(w, http.StatusOK, sale)
	})

	mux.HandleFunc("GET /summary", func(w http.ResponseWriter, r *http.Request) {
		dateFrom, dateTo, err := leerRangoFechas(r.URL.Query())
		if err != nil {
			escribirError(w, err)
			return
		}
		summary, err := repo.Resumen(r.Context(), dateFrom, dateTo)
		if err != nil {
			escribirError(w, err)
			return
		}
		escribirJSON(w, http.StatusOK, summary)
	})

	return mux
}
