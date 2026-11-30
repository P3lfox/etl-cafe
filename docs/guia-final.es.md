# Guía para explicar el proyecto en el final

Tomamos **10.000 ventas con errores**, las limpiamos con pandas, las cargamos en una base
MariaDB normalizada y las exponemos con una API REST que alimenta los tableros.
**La idea central: reconstruimos solo lo que se puede deducir, nunca inventamos datos.**

**Cómo usar esta guía:** para exponer, leer las secciones 1 a 8 en orden. Los bloques
citados (`>`) están pensados para decirse en voz alta. Antes de entrar, repasar la 9, la 10 y la 12.

| Sección | Tema |
|---|---|
| [1](#1-el-recorrido-completo) | El recorrido completo |
| [2](#2-qué-son-error-unknown-y-los-vacíos) | Qué son `ERROR`, `UNKNOWN` y los vacíos (comparado con JavaScript) |
| [3](#3-limpieza-pythonlimpiezapy) | Limpieza |
| [4](#4-base-de-datos-sqlschemasql) | Base de datos |
| [5](#5-carga-pythoncargapy) | Carga |
| [6](#6-api-en-python-pythonapipy) | API en Python |
| [7](#7-la-misma-api-en-node-y-go) | Node y Go |
| [8](#8-tableros-y-pruebas) | Tableros y pruebas |
| [9](#9-preguntas-posibles) | Preguntas posibles |
| [10](#10-frases-que-conviene-evitar) | Frases que conviene evitar |
| [11](#11-glosario) | Glosario |
| [12](#12-repaso-de-un-minuto) | Repaso de un minuto |

---

## 1. El recorrido completo

```
CSV sucio ──► limpieza.py ──► CSV limpio ──► carga.py ──► MariaDB ──► API ──► Tableros
 10.000         pandas          9.064        carga       4 tablas    JSON    Power BI / React
```

> "Es un proceso **ETL**: **E**xtraer, **T**ransformar y **C**argar (la L es de la palabra inglesa para cargar). Extraemos un
> CSV, lo transformamos limpiándolo y lo cargamos en una base de datos. Después agregamos
> una API para que los tableros consulten los datos sin conectarse a la base."

| Números para recordar | |
|---|---|
| Filas de entrada | **10.000** |
| Descartadas por fecha inválida | **460** |
| Descartadas por irrecuperables | **476** |
| Filas finales | **9.064** (se descartó el 9,36%) |
| Facturación | **80.041,50** |
| Unidades | **27.358** |
| Gasto promedio por venta | **8,83** (80.041,50 ÷ 9.064) |

---

## 2. Qué son `ERROR`, `UNKNOWN` y los vacíos

**En el CSV son simplemente texto.** Un CSV no tiene tipos: no existe `null`, ni
`undefined`, ni números. Todo es texto separado por comas.

Ejemplos reales de `data/raw/dirty_cafe_sales.csv`:

| Línea | Contenido | Problema |
|---|---|---|
| [4](../data/raw/dirty_cafe_sales.csv#L4) | `TXN_4271903,Cookie,4,1.0,ERROR,Credit Card,...` | El total es la palabra `ERROR` |
| [5](../data/raw/dirty_cafe_sales.csv#L5) | `TXN_7034554,Salad,2,5.0,10.0,UNKNOWN,UNKNOWN,...` | Pago y ubicación son la palabra `UNKNOWN` |
| [7](../data/raw/dirty_cafe_sales.csv#L7) | `TXN_2602893,Smoothie,5,4.0,20.0,Credit Card,,...` | La ubicación está vacía (dos comas seguidas) |

Estos textos se llaman **valores centinela**: ocupan el lugar de un dato ausente. El
conjunto de datos no explica la diferencia entre ellos, así que los tres se tratan igual: **dato faltante**.

### Comparación con JavaScript

| En este proyecto | Equivalente en JavaScript | Diferencia |
|---|---|---|
| `"ERROR"` o `"UNKNOWN"` en el CSV | El texto `"ERROR"` | No es una excepción ni `undefined`: es **texto** |
| Celda vacía en el CSV | El texto vacío `""` | Con `keep_default_na=False`, pandas la lee como `""` |
| `None` de Python | `null` | Ausencia explícita de valor |
| `NaN` de pandas | `NaN` | En pandas también representa un **dato faltante** |
| `pd.NA` | Similar a `null` | Faltante en las columnas de texto de pandas |
| `NaT` | Similar a `Invalid Date` | Faltante en las columnas de fecha |
| `pd.to_numeric("ERROR", errors="coerce")` | `Number("ERROR")` | Ambos dan `NaN` |
| *(no existe en Python)* | `undefined` | Leer una variable inexistente lanza `NameError` |
| `valor.fillna(otro)` | `valor ?? otro` | Completa **solo si falta** |
| `"Unknown"` en el CSV limpio | El texto `"Unknown"` | Es una **categoría nuestra**, no un error |

> **Distinción clave:** `UNKNOWN` en mayúsculas es un error que **entra** en el CSV crudo.
> `Unknown` es la etiqueta que **ponemos nosotros** en pago y ubicación.

### El viaje de un `ERROR`

| Paso | Valor del total | Dónde |
|---|---|---|
| 1. Se lee como texto | `"ERROR"` | [limpieza.py:127](../python/limpieza.py#L127) |
| 2. Se reconoce como centinela y pasa a faltante | `pd.NA` | [limpieza.py:46](../python/limpieza.py#L46) |
| 3. Se unifica como `None` | `None` | [limpieza.py:84](../python/limpieza.py#L84) |
| 4. Se convierte a número | `NaN` | [limpieza.py:86](../python/limpieza.py#L86) |
| 5. Se reconstruye: 4 × 1,0 | **`4.0`** | [limpieza.py:71](../python/limpieza.py#L71) |

> "En el CSV, ERROR y UNKNOWN son texto. Primero los convertimos en faltantes de verdad y
> recién entonces intentamos reconstruirlos."

**Cuántos hay por columna:**

| Columna | `ERROR` | `UNKNOWN` | Vacío |
|---|---:|---:|---:|
| ID de venta (`Transaction ID`) | 0 | 0 | 0 |
| Producto (`Item`) | 292 | 344 | 333 |
| Cantidad (`Quantity`) | 170 | 171 | 138 |
| Precio unitario (`Price Per Unit`) | 190 | 164 | 179 |
| Total (`Total Spent`) | 164 | 165 | 173 |
| Medio de pago (`Payment Method`) | 306 | 293 | 2.579 |
| Ubicación (`Location`) | 358 | 338 | 3.265 |
| Fecha (`Transaction Date`) | 142 | 159 | 159 |

---

## 3. Limpieza (`python/limpieza.py`)

> "Esta es la parte más importante. El orden es: normalizar, eliminar duplicados, convertir
> tipos, validar fechas, reconstruir, descartar lo irrecuperable y guardar."

| Línea | Qué hace | Por qué |
|---|---|---|
| [127](../python/limpieza.py#L127) | Lee el CSV con `dtype=str` y `keep_default_na=False` | Evita conversiones automáticas |
| [35](../python/limpieza.py#L35) | Define los centinelas: `""`, `ERROR`, `UNKNOWN` | Una sola lista para todo el archivo |
| [45](../python/limpieza.py#L45) | Quita espacios de los extremos (`strip`) | `" ERROR "` también se reconoce |
| [46](../python/limpieza.py#L46) | Convierte los centinelas en faltantes | `upper()` evita depender de las mayúsculas |
| [81](../python/limpieza.py#L81) | Elimina IDs repetidos y deja el primero | En este conjunto de datos hubo 0 |
| [86](../python/limpieza.py#L86) | Convierte a número | Lo inválido pasa a faltante (`coerce`) |
| [87](../python/limpieza.py#L87) | Trata valores ≤ 0 como faltantes | Una venta no puede tener cantidad negativa |
| [88](../python/limpieza.py#L88) | Convierte las fechas `AAAA-MM-DD` | Lo inválido pasa a `NaT` |
| [91](../python/limpieza.py#L91) | Descarta filas sin fecha (**460**) | Una fecha no se puede deducir |
| [95](../python/limpieza.py#L95) | Reconstruye valores | Ver más abajo |
| [98–100](../python/limpieza.py#L98) | Descarta las irrecuperables (**476**) | Todavía les falta un dato obligatorio |
| [102–104](../python/limpieza.py#L102) | Descarta si cantidad × precio ≠ total | Control de coherencia; hubo 0 |
| [110](../python/limpieza.py#L110) | Pone `Unknown` en pago y ubicación | Conserva la venta sin inventar |
| [112](../python/limpieza.py#L112) | Fija los tipos finales | Cantidad entera, montos decimales |
| [131–132](../python/limpieza.py#L131) | Guarda el CSV limpio y el reporte | El proceso queda auditable |

### La reconstrucción, paso a paso

**Regla:** `total = cantidad × precio`. Con dos de los tres valores se obtiene el tercero.

| Línea | Deduce | A partir de | Ejemplo real |
|---|---|---|---|
| [63](../python/limpieza.py#L63) | Precio | Producto (menú) | `TXN_3578141`: torta (`Cake`) → **3,0** |
| [64](../python/limpieza.py#L64) | Producto | Precio, si es único | `TXN_8915701`: 1,5 → **té (`Tea`)** |
| [65](../python/limpieza.py#L65) | Precio | Total ÷ cantidad | Total 3 ÷ cantidad 2 = **1,5** (ilustrativo) |
| [67–69](../python/limpieza.py#L67) | Cantidad | Total ÷ precio, si da entero | `TXN_3522028`: 20 ÷ 4 = **5** |
| [71](../python/limpieza.py#L71) | Total | Cantidad × precio | `TXN_4271903`: 4 × 1 = **4** |

### El menú y los precios ambiguos

El menú no está escrito a mano: se calcula como el precio más frecuente (moda) de cada
producto en [52](../python/limpieza.py#L52). La línea [54](../python/limpieza.py#L54)
detecta los precios que pertenecen a **un solo** producto.

| Precio | Producto | ¿Se puede deducir el producto? |
|---:|---|---|
| 1,0 | Galletita (`Cookie`) | Sí |
| 1,5 | Té (`Tea`) | Sí |
| 2,0 | Café (`Coffee`) | Sí |
| 3,0 | Torta (`Cake`) **o** jugo (`Juice`) | **No** |
| 4,0 | Sándwich (`Sandwich`) **o** licuado (`Smoothie`) | **No** |
| 5,0 | Ensalada (`Salad`) | Sí |

Ejemplo real: la [línea 8](../data/raw/dirty_cafe_sales.csv#L8) del CSV (`TXN_4433211`) tiene
producto `UNKNOWN` y precio 3,0. Puede ser torta o jugo, entonces **se descarta**.

### Por qué hay dos pasadas

El `for` de la línea [62](../python/limpieza.py#L62) repite el proceso porque un valor
recién reconstruido puede servir para deducir otro. Ejemplo ilustrativo, con cantidad 2 y
total 3, sin producto ni precio:

1. **Primera pasada:** no se puede deducir el producto; después, la línea 65 calcula precio = 3 ÷ 2 = 1,5.
2. **Segunda pasada:** la línea 64 ya tiene el precio 1,5 y deduce **té (`Tea`)**.

> "Comprobamos el efecto: con una sola pasada quedan 9.044 filas; con dos, 9.064. La segunda
> recupera **20 ventas**."

---

## 4. Base de datos (`sql/schema.sql`)

> "Normalizamos: los productos, pagos y ubicaciones se guardan una sola vez, y las ventas
> los referencian con claves foráneas."

```
items ───────────┐
payment_methods ─┼──< sales      (uno a muchos: un producto aparece en muchas ventas)
locations ───────┘
```

| Línea | Qué hace | Por qué |
|---|---|---|
| [4](../sql/schema.sql#L4), [10](../sql/schema.sql#L10), [15](../sql/schema.sql#L15) | Crea las tablas de referencia | Evita repetir texto en cada venta |
| [6](../sql/schema.sql#L6) | Nombre `NOT NULL UNIQUE` | No hay dos productos con el mismo nombre |
| [20](../sql/schema.sql#L20) | Crea `sales` | Es la tabla principal |
| [21](../sql/schema.sql#L21) | Clave primaria: `transaction_id` | Identifica cada venta y permite insertar o actualizar |
| [24–26](../sql/schema.sql#L24) | `CHECK (> 0)` | La base rechaza valores imposibles |
| [25–26](../sql/schema.sql#L25) | `DECIMAL` para montos | Almacenamiento decimal exacto; `FLOAT` es aproximado |
| [29](../sql/schema.sql#L29) | Índice por fecha | Ayuda a filtrar por rangos de fecha |
| [30–32](../sql/schema.sql#L30) | Claves foráneas | Cada venta apunta a un producto, pago y ubicación existentes |

---

## 5. Carga (`python/carga.py`)

> "La carga es idempotente: ejecutarla varias veces con el mismo archivo da el mismo
> resultado y no duplica ventas."

| Línea | Qué hace | Por qué |
|---|---|---|
| [111](../python/carga.py#L111) | Lee el CSV limpio | Es la salida del paso anterior |
| [112](../python/carga.py#L112) | Conecta con `autocommit=False` | Permite confirmar todos los datos juntos |
| [79](../python/carga.py#L79) | Ejecuta el esquema | Crea las tablas si no existen |
| [60](../python/carga.py#L60) | `INSERT IGNORE` en pagos y ubicaciones | No repite los existentes |
| [67–68](../python/carga.py#L67) | Inserta o actualiza productos | Si el producto ya existe, actualiza su precio |
| [27–46](../python/carga.py#L27) | Cambia nombres por IDs | `Coffee` pasa a ser su `item_id` |
| [84](../python/carga.py#L84) | `executemany` | Carga muchas filas con una sola llamada |
| [90](../python/carga.py#L90) | `ON DUPLICATE KEY UPDATE` | Si la venta existe, la actualiza |
| [103](../python/carga.py#L103) | `commit` | Confirma los cambios |
| [106–107](../python/carga.py#L106) | `rollback` y relanza el error | Deshace los datos y no oculta la falla |

La conexión está en [db.py:17](../python/db.py#L17). Las credenciales se leen de `.env`
([db.py:18](../python/db.py#L18)), que no se sube a git.

---

## 6. API en Python (`python/api.py`)

> "La API es de solo lectura y separa responsabilidades: las rutas atienden HTTP y el
> repositorio contiene las consultas SQL."

| Línea | Qué hace |
|---|---|
| [23](../python/api.py#L23) | Límite máximo de 10.000 filas |
| [25–32](../python/api.py#L25) | Consulta base: une las cuatro tablas con `JOIN` |
| [35–40](../python/api.py#L35) | Agrupaciones de `/summary` |
| [45–72](../python/api.py#L45) | Modelos Pydantic: forma de las respuestas |
| [82–94](../python/api.py#L82) | Arma el `WHERE` con parámetros `%s` |
| [98](../python/api.py#L98) | Repositorio: ejecuta todo el SQL |
| [118–138](../python/api.py#L118) | Calcula los indicadores clave y los grupos |
| [129–130](../python/api.py#L129) | Gasto promedio por venta, evitando dividir por cero |
| [141–146](../python/api.py#L141) | Abre una conexión por pedido y siempre la cierra |
| [149](../python/api.py#L149) | Inyección de dependencias (`Depends`) |
| [152–154](../python/api.py#L152) | Rechaza un rango de fechas invertido |

| Ruta | Línea | Devuelve |
|---|---|---|
| `GET /sales` | [187](../python/api.py#L187) | Ventas, con filtros y paginación |
| `GET /sales/{id}` | [197](../python/api.py#L197) | Una venta |
| `GET /summary` | [205](../python/api.py#L205) | indicadores clave y totales agrupados |

| Código | Significado | Dónde |
|---|---|---|
| `200` | Correcto | Respuesta por defecto de las rutas |
| `404` | La venta no existe | [201](../python/api.py#L201) |
| `422` | Parámetro inválido | FastAPI, por ejemplo con los límites de [191](../python/api.py#L191), y [154](../python/api.py#L154) |
| `503` | Falla de la base | [179](../python/api.py#L179) |

**Inyección SQL:** si alguien envía `item=Tea' OR '1'='1`, el conector lo trata como un
**valor**, no como código SQL. La consulta usa `i.name = %s` ([87](../python/api.py#L87)).

---

## 7. La misma API en Node y Go

> "La API es un contrato. Al cliente no le importa el lenguaje, sino recibir el mismo JSON."

| Responsabilidad | Python | Node | Go |
|---|---|---|---|
| Servidor | Uvicorn | [server.js:8](../node/src/server.js#L8) | [main.go:87](../go/main.go#L87) |
| `GET /sales` | [api.py:187](../python/api.py#L187) | [app.js:59](../node/src/app.js#L59) | [handlers.go:106](../go/handlers.go#L106) |
| `GET /sales/{id}` | [api.py:197](../python/api.py#L197) | [app.js:71](../node/src/app.js#L71) | [handlers.go:138](../go/handlers.go#L138) |
| `GET /summary` | [api.py:205](../python/api.py#L205) | [app.js:81](../node/src/app.js#L81) | [handlers.go:152](../go/handlers.go#L152) |
| Valida fechas | FastAPI (tipo `date`) | [app.js:27](../node/src/app.js#L27) | [handlers.go:70](../go/handlers.go#L70) |
| Arma el `WHERE` | [api.py:82](../python/api.py#L82) | [repository.js:35](../node/src/repository.js#L35) | [repository.go:74](../go/repository.go#L74) |
| Repositorio | [api.py:98](../python/api.py#L98) | [repository.js:51](../node/src/repository.js#L51) | [repository.go:99](../go/repository.go#L99) |
| Responde 503 | [api.py:179](../python/api.py#L179) | [app.js:91](../node/src/app.js#L91) | [handlers.go:39](../go/handlers.go#L39) |

**Dónde sí aparecen `undefined` y `null`:** en la API de Node.

- [app.js:20](../node/src/app.js#L20): si la URL no trae `limit`, el valor es **`undefined`** y se usa 100.
- [app.js:48](../node/src/app.js#L48): `?? null` convierte un filtro ausente en **`null`**.
- [repository.js:42](../node/src/repository.js#L42): se ignoran los filtros que son `null`.
- [repository.js:73](../node/src/repository.js#L73): si no hay filas, `rows[0]` es `undefined` y se devuelve `null`.

Esto **no tiene relación** con los `ERROR` del CSV, que ya se resolvieron en la limpieza.

---

## 8. Tableros y pruebas

### Tablero web (React)

| Archivo | Qué hace |
|---|---|
| [App.jsx:40](../web/src/App.jsx#L40) | `useEffect` pide los datos al cambiar el rango de fechas |
| [api.js:15](../web/src/api.js#L15) | Hace `fetch` a `/api/summary` |
| [vite.config.js:9](../web/vite.config.js#L9) | El intermediario reenvía `/api` a la API elegida (evita problemas de permisos entre orígenes) |
| [metrics.js:13](../web/src/lib/metrics.js#L13) | Crecimiento mensual |
| [metrics.js:28](../web/src/lib/metrics.js#L28) | Ordena por facturación, con `Unknown` al final |

### Power BI

Las instrucciones y las medidas están en [powerbi/README.es.md](../powerbi/README.es.md#L180).

| Medida DAX | Qué calcula |
|---|---|
| `Total Revenue = SUM(sales[total_spent])` | Facturación |
| `Average Ticket = DIVIDE([Total Revenue], [Transactions])` | Gasto promedio por venta; `DIVIDE` maneja la división por cero |
| `Revenue Previous Month` | Usa `DATEADD` para retroceder un mes; necesita la tabla `Calendar` |

Funciona en **modo importación**: los datos quedan guardados en el `.pbix`.

### Pruebas

| Prueba | Qué demuestra |
|---|---|
| [test_limpieza.py:45](../python/tests/test_limpieza.py#L45) | Un precio ambiguo no inventa un producto |
| [test_limpieza.py:51](../python/tests/test_limpieza.py#L51) | La cantidad se reconstruye |
| [test_api.py:86](../python/tests/test_api.py#L86) | Una venta inexistente da 404 |
| [test_api.py:99](../python/tests/test_api.py#L99) | Una falla de la base da 503 |
| [test_contract.py:81](../python/tests/test_contract.py#L81) | Node y Go responden igual que Python |

Las pruebas de contrato necesitan las tres APIs levantadas; si no, se omiten.

---

## 9. Preguntas posibles

### Sobre los datos

**¿Qué diferencia hay entre `ERROR`, `UNKNOWN` y un vacío?**
Para nuestro proceso, ninguna: los tres son datos faltantes. El conjunto de datos no documenta una
diferencia. → [limpieza.py:35](../python/limpieza.py#L35)

**¿`ERROR` es como `undefined` o `null`?**
No. En el CSV es un texto. Se convierte en faltante en [limpieza.py:46](../python/limpieza.py#L46).

**¿Por qué no completaron con la media o la mediana?**
Porque inventaríamos datos. Un precio inventado cambia la facturación, justo lo que medimos.

**¿Y usar la moda para el menú no es inventar?**
Es el supuesto más fuerte: asumimos que cada producto tiene precio fijo. En los datos
finales cada producto tiene un único precio, lo que es coherente con el supuesto.
→ [limpieza.py:52](../python/limpieza.py#L52)

**¿Por qué no completaron las fechas con la mediana?**
Porque acumularía ventas falsas en un solo día y alteraría los gráficos mensuales.
→ [limpieza.py:91](../python/limpieza.py#L91)

**¿Por qué conservaron filas con `Unknown`?**
Porque la venta, la fecha y el monto son válidos. Descartarlas perdería facturación real.
→ [limpieza.py:110](../python/limpieza.py#L110)

**¿Descartar el 9,36% no sesga los resultados?**
Puede hacerlo. Las irrecuperables por precio ambiguo afectan a torta, jugo, sándwich y
licuado, así que esos productos pueden quedar subrepresentados. Los totales corresponden
a ventas **válidas**, no a todas las originales.

**¿Para qué sirve `coerce`?**
Para que un valor inválido pase a faltante en lugar de detener el programa.
→ [limpieza.py:86](../python/limpieza.py#L86)

**¿Por qué usan una tolerancia de 0,01?**
Porque los decimales `float` son aproximados: `0.1 + 0.2` no da exactamente `0.3`, igual
que en JavaScript. → [limpieza.py:40](../python/limpieza.py#L40)

### Sobre la base de datos

**¿Por qué normalizaron?**
Para no repetir nombres y mantener la integridad con claves foráneas.

**¿Por qué `price_per_unit` está en `sales` si ya existe `menu_price`?**
El primero es el precio al momento de la venta; el segundo, el del menú. Así un cambio
futuro no altera el histórico. → [schema.sql:25](../sql/schema.sql#L25)

**¿`total_spent` no es redundante?**
Sí, se podría calcular. Se conserva porque es un dato original y simplifica las sumas. El
esquema no obliga a que coincida con cantidad × precio: eso lo controla la limpieza.

**¿Qué significa idempotente?**
Que repetir la operación con el mismo archivo deja el mismo resultado.
→ [carga.py:90](../python/carga.py#L90)

**¿Qué pasa si una venta desaparece del CSV?**
Queda en la base. La carga inserta y actualiza, pero no borra.

**¿Por qué MariaDB y no MongoDB?**
Los datos son tabulares, con estructura fija y relaciones claras: el modelo relacional encaja.

### Sobre la API

**¿Por qué una API y no conectar Power BI a la base?**
Desacopla los tableros de la base, centraliza las consultas y evita exponer credenciales.

**¿Por qué solo `GET`?**
Los datos entran únicamente por el proceso. No hay rutas para modificarlos.

**¿Cómo evitan la inyección SQL?**
Con consultas parametrizadas. → [api.py:87](../python/api.py#L87)

**¿Insertar texto dentro del SQL no es peligroso?**
Solo insertan fragmentos fijos de nuestro código. Los valores del usuario van siempre como
parámetros. → [api.py:111](../python/api.py#L111)

**¿Para qué separar rutas y repositorio?**
Para separar HTTP de SQL y poder probar con un repositorio falso, sin base.

**¿Tres lenguajes es escalado horizontal?**
No, es una arquitectura políglota. Escalar horizontalmente es ejecutar varias copias de un
servicio detrás de un balanceador.

**¿Tiene autenticación?**
No. Es una limitación conocida, aceptable aquí porque los datos son de práctica y la API es de lectura.

### Sobre limitaciones y mejoras

**¿Qué mejorarían?**
Autenticación, integración continua, cargas incrementales, una URL fija y pruebas
automáticas contra una base real.

**¿Qué pasa con un millón de filas?**
Habría que cargar por lotes, paginar en Power BI y reemplazar la recarga completa por una
incremental.

**¿Qué conclusión no se puede sacar con estos datos?**
Cómo o dónde compran los clientes con certeza: falta el pago en el 31,7% de las ventas y la
ubicación en el 39,6%.

---

## 10. Frases que conviene evitar

| Evitar | Decir en su lugar | Por qué |
|---|---|---|
| "Reconstruimos 1.855 valores" | "Reconstruimos 1.855; **1.788** quedan en las filas finales" | Los demás están en filas que igual se descartaron |
| "Un error de tipeo no puede crear un producto" | "Las FK garantizan **integridad referencial**" | `carga.py` inserta los nombres que vengan en el CSV |
| "Si falla, se deshace todo" | "Se deshacen **los datos**" | Los `CREATE TABLE` se confirman solos |
| "Las tres APIs son idénticas" | "Responden igual en los **casos probados**" | El cuerpo de los 422 puede diferir |
| "Hay tres lenguajes para escalar" | "Es **políglota**" | Escalar es replicar un servicio |
| "Los datos están completos" | "No hay celdas vacías, pero sí `Unknown`" | `Unknown` sigue siendo un dato que no se conoce |

---

## 11. Glosario

| Término | En una frase |
|---|---|
| **ETL** | Extraer, transformar y cargar datos |
| **Tabla de pandas** (`DataFrame`) | Tabla en memoria con filas y columnas |
| **Centinela** | Valor especial que representa un dato ausente |
| **Imputar** | Completar un faltante con una estimación, como la media |
| **Normalizar** | Organizar las tablas para reducir la repetición |
| **Clave primaria / foránea** | Identifica una fila / apunta a una fila de otra tabla |
| **Insertar o actualizar** (`ON DUPLICATE KEY UPDATE`) | Insertar o, si ya existe, actualizar |
| **Transacción** | Grupo de cambios que se confirma o se deshace junto |
| **Idempotente** | Repetirlo no cambia el resultado |
| **API REST** | Interfaz HTTP para acceder a recursos |
| **Indicador clave** | Número que resume el negocio, como la facturación |
| **Intermediario** (`proxy`) | Programa que reenvía pedidos a otro |

### Palabras en inglés que aparecen en el código

No se tradujeron porque son nombres reales: así figuran en los archivos.

| En el código | Cómo decirlo | En el código | Cómo decirlo |
|---|---|---|---|
| `item` | producto | `sales` | ventas |
| `quantity` | cantidad | `price_per_unit` | precio unitario |
| `total_spent` | total gastado | `transaction_date` | fecha de la venta |
| `payment_method` | medio de pago | `location` | ubicación |
| `summary` | resumen | `limit` | límite de filas |
| `clean` | limpiar | `rebuild_values` | reconstruir valores |
| `fillna` | completar faltantes | `coerce` | convertir lo inválido en faltante |
| `strip` | quitar espacios de los extremos | `upper` | pasar a mayúsculas |
| `commit` | confirmar cambios | `rollback` | deshacer cambios |
| `JOIN` | unir tablas | `CHECK` | restricción de valores |
| `ERROR` | error | `UNKNOWN` / `Unknown` | desconocido |
| `Cake` | torta | `Coffee` | café |
| `Cookie` | galletita | `Juice` | jugo |
| `Salad` | ensalada | `Sandwich` | sándwich |
| `Smoothie` | licuado | `Tea` | té |
| `Takeaway` | para llevar | `In-store` | en el local |
| `Cash` | efectivo | `Credit Card` | tarjeta de crédito |
| `Digital Wallet` | billetera digital | `404` / `422` / `503` | no existe / inválido / no disponible |

---

## 12. Repaso de un minuto

- [ ] `ERROR` y `UNKNOWN` son **texto** en el CSV; se convierten en faltantes.
- [ ] `UNKNOWN` entra como error; `Unknown` es nuestra etiqueta.
- [ ] 10.000 − 460 − 476 = **9.064**.
- [ ] `total = cantidad × precio`: con dos se deduce el tercero.
- [ ] Los precios 3 y 4 son ambiguos; no se adivina el producto.
- [ ] La segunda pasada recupera **20** ventas.
- [ ] Insertar o actualizar: se puede repetir la carga sin duplicar.
- [ ] SQL parametrizado: evita la inyección.
- [ ] Políglota **no** es escalado horizontal.

**Cierre sugerido:**

> "El valor del proyecto no es solo mostrar gráficos, sino poder explicar de dónde sale cada
> número, qué se reconstruyó, qué se descartó y por qué."
