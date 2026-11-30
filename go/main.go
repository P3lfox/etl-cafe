// El comando api-go sirve la API de ventas de solo lectura (mismo contrato que ../python/api.py).
//
//	go run .                 # desde go/, lee ../.env y escucha en :8080
//	go build -o api-go .     # un único ejecutable autónomo
package main

import (
	"bufio"
	"database/sql"
	"log"
	"net"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/go-sql-driver/mysql"
)

// cargarDotEnv lee líneas CLAVE=VALOR del archivo sin pisar las variables
// ya definidas (igual que python-dotenv). Si el archivo no existe, no es un error.
func cargarDotEnv(path string) {
	file, err := os.Open(path)
	if err != nil {
		return
	}
	defer file.Close()

	scanner := bufio.NewScanner(file)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		key, value, found := strings.Cut(line, "=")
		if !found {
			continue
		}
		key = strings.TrimSpace(key)
		value = strings.Trim(strings.TrimSpace(value), `"'`)
		if _, exists := os.LookupEnv(key); !exists {
			os.Setenv(key, value)
		}
	}
}

func leerVariable(key, fallback string) string {
	if value, ok := os.LookupEnv(key); ok {
		return value
	}
	return fallback
}

func abrirBase() (*sql.DB, error) {
	cfg := mysql.NewConfig()
	cfg.User = os.Getenv("DB_USER")
	cfg.Passwd = os.Getenv("DB_PASSWORD")
	cfg.DBName = os.Getenv("DB_NAME")
	cfg.Net = "tcp"
	cfg.Addr = net.JoinHostPort(leerVariable("DB_HOST", "127.0.0.1"), leerVariable("DB_PORT", "3306"))
	cfg.Timeout = 5 * time.Second

	db, err := sql.Open("mysql", cfg.FormatDSN())
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(5)
	return db, nil
}

func main() {
	cargarDotEnv("../.env")

	db, err := abrirBase()
	if err != nil {
		log.Fatalf("database config: %v", err)
	}
	defer db.Close()

	addr := ":" + leerVariable("PORT", "8080")
	server := &http.Server{
		Addr:              addr,
		Handler:           NuevoServidor(NuevoRepositorioSQL(db)),
		ReadHeaderTimeout: 5 * time.Second, // protege de clientes que envían encabezados muy lento (Slowloris)
	}
	log.Printf("Cafe Sales API (Go) listening on http://127.0.0.1%s", addr)
	log.Fatal(server.ListenAndServe())
}
