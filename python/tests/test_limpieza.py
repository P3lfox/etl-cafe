import pandas as pd

from limpieza import limpiar

COLUMNS = [
    "Transaction ID", "Item", "Quantity", "Price Per Unit",
    "Total Spent", "Payment Method", "Location", "Transaction Date",
]

# Filas de referencia: definen el menú (Coffee=2.0, Tea=1.5, Juice=3.0, Cake=3.0).
BASE = [
    ["TXN_1", "Coffee", "2", "2.0", "4.0", "Cash", "In-store", "2023-01-01"],
    ["TXN_2", "Tea", "1", "1.5", "1.5", "Cash", "In-store", "2023-01-01"],
    ["TXN_3", "Juice", "1", "3.0", "3.0", "Cash", "In-store", "2023-01-01"],
    ["TXN_4", "Cake", "1", "3.0", "3.0", "Cash", "In-store", "2023-01-01"],
]


def ejecutar(*rows):
    raw = pd.DataFrame(BASE + [list(r) for r in rows], columns=COLUMNS, dtype=str)
    return limpiar(raw)


def fila(df, txn):
    return df.set_index("transaction_id").loc[txn]


def test_centinelas_en_categorias_pasan_a_unknown():
    df, _ = ejecutar(["TXN_9", "Coffee", "1", "2.0", "2.0", "ERROR", "", "2023-02-01"])
    assert fila(df, "TXN_9")["payment_method"] == "Unknown"
    assert fila(df, "TXN_9")["location"] == "Unknown"


def test_el_precio_se_reconstruye_con_el_menu():
    df, _ = ejecutar(["TXN_9", "Tea", "2", "UNKNOWN", "ERROR", "Cash", "Takeaway", "2023-02-01"])
    assert fila(df, "TXN_9")["price_per_unit"] == 1.5
    assert fila(df, "TXN_9")["total_spent"] == 3.0


def test_el_producto_se_reconstruye_con_un_precio_unico():
    df, _ = ejecutar(["TXN_9", "ERROR", "3", "2.0", "6.0", "Cash", "Takeaway", "2023-02-01"])
    assert fila(df, "TXN_9")["item"] == "Coffee"


def test_un_precio_ambiguo_no_reconstruye_el_producto_y_descarta_la_fila():
    df, report = ejecutar(["TXN_9", "", "1", "3.0", "3.0", "Cash", "Takeaway", "2023-02-01"])
    assert "TXN_9" not in df["transaction_id"].values
    assert report["dropped_unrecoverable"] == 1


def test_la_cantidad_se_reconstruye_con_total_y_precio():
    df, _ = ejecutar(["TXN_9", "Coffee", "", "2.0", "10.0", "Cash", "Takeaway", "2023-02-01"])
    assert fila(df, "TXN_9")["quantity"] == 5


def test_una_fecha_invalida_descarta_la_fila():
    df, report = ejecutar(["TXN_9", "Coffee", "1", "2.0", "2.0", "Cash", "Takeaway", "ERROR"])
    assert "TXN_9" not in df["transaction_id"].values
    assert report["dropped_invalid_date"] == 1


def test_se_eliminan_los_ids_duplicados():
    df, report = ejecutar(BASE[0])
    assert (df["transaction_id"] == "TXN_1").sum() == 1
    assert report["dropped_duplicates"] == 1


def test_tipos_de_salida():
    df, _ = ejecutar()
    assert str(df["quantity"].dtype) == "int64"
    assert str(df["price_per_unit"].dtype) == "float64"
    assert str(df["transaction_date"].dtype).startswith("datetime64")
