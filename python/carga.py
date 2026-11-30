"""Paso 2 del proceso: cargar el CSV limpio en MariaDB / MySQL.

Lee data/clean/cafe_sales_clean.csv, crea el esquema (sql/schema.sql) si hace
falta, llena las tablas de referencia e inserta o actualiza cada venta. Se puede
repetir sin riesgo: las filas existentes se actualizan en lugar de duplicarse.

Configuración de la conexión: ver db.py.
"""

from pathlib import Path

import pandas as pd

from db import conectar

ROOT = Path(__file__).resolve().parent.parent  # raíz del repositorio: data/ y sql/ son compartidos
CLEAN_FILE = ROOT / "data/clean/cafe_sales_clean.csv"
SCHEMA_FILE = ROOT / "sql/schema.sql"


def armar_menu(df: pd.DataFrame) -> dict[str, float]:
    """Precio de menú de cada producto = su precio unitario más frecuente."""
    menu = df.groupby("item")["price_per_unit"].agg(lambda s: s.mode().iloc[0])
    return {str(item): float(price) for item, price in menu.items()}


def armar_filas_ventas(
    df: pd.DataFrame,
    item_ids: dict[str, int],
    payment_ids: dict[str, int],
    location_ids: dict[str, int],
) -> list[tuple]:
    """Convierte las filas limpias en tuplas de `sales`, con claves foráneas en lugar de nombres."""
    return [
        (
            str(r.transaction_id),
            str(r.transaction_date),
            item_ids[r.item],
            int(r.quantity),
            float(r.price_per_unit),
            float(r.total_spent),
            payment_ids[r.payment_method],
            location_ids[r.location],
        )
        for r in df.itertuples(index=False)
    ]


def aplicar_esquema(cursor) -> None:
    # Primero se quitan los comentarios: un ';' dentro de uno no debe cortar una sentencia.
    lines = SCHEMA_FILE.read_text(encoding="utf-8").splitlines()
    script = "\n".join(ln for ln in lines if not ln.strip().startswith("--"))
    for statement in script.split(";"):
        sql = statement.strip()
        if sql:
            cursor.execute(sql)


def guardar_referencia(cursor, table: str, id_column: str, names) -> dict[str, int]:
    cursor.executemany(f"INSERT IGNORE INTO {table} (name) VALUES (%s)", [(n,) for n in sorted(names)])
    cursor.execute(f"SELECT name, {id_column} FROM {table}")
    return dict(cursor.fetchall())


def guardar_productos(cursor, menu: dict[str, float]) -> dict[str, int]:
    cursor.executemany(
        "INSERT INTO items (name, menu_price) VALUES (%s, %s) "
        "ON DUPLICATE KEY UPDATE menu_price = VALUES(menu_price)",
        sorted(menu.items()),
    )
    cursor.execute("SELECT name, item_id FROM items")
    return dict(cursor.fetchall())


def cargar(df: pd.DataFrame, conn) -> int:
    """Carga todo en una transacción y devuelve la cantidad de filas de `sales`."""
    try:
        with conn.cursor() as cursor:
            aplicar_esquema(cursor)
            item_ids = guardar_productos(cursor, armar_menu(df))
            payment_ids = guardar_referencia(cursor, "payment_methods", "payment_method_id", df["payment_method"].unique())
            location_ids = guardar_referencia(cursor, "locations", "location_id", df["location"].unique())

            cursor.executemany(
                """
                INSERT INTO sales (
                    transaction_id, transaction_date, item_id, quantity,
                    price_per_unit, total_spent, payment_method_id, location_id
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                ON DUPLICATE KEY UPDATE
                    transaction_date = VALUES(transaction_date),
                    item_id = VALUES(item_id),
                    quantity = VALUES(quantity),
                    price_per_unit = VALUES(price_per_unit),
                    total_spent = VALUES(total_spent),
                    payment_method_id = VALUES(payment_method_id),
                    location_id = VALUES(location_id)
                """,
                armar_filas_ventas(df, item_ids, payment_ids, location_ids),
            )
            cursor.execute("SELECT COUNT(*) FROM sales")
            total = cursor.fetchone()[0]
        conn.commit()
        return total
    except Exception:
        conn.rollback()
        raise


def main() -> None:
    df = pd.read_csv(CLEAN_FILE, dtype={"transaction_id": str, "transaction_date": str})
    conn = conectar(autocommit=False)
    try:
        total = cargar(df, conn)
    finally:
        conn.close()
    print(f"Rows in clean file: {len(df)}")
    print(f"Rows in sales table: {total}")


if __name__ == "__main__":
    main()
