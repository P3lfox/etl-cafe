// Punto de entrada: npm start (o npm run dev para reiniciar al cambiar archivos).
import { crearApp } from "./app.js";
import { crearConexiones, SalesRepository } from "./repository.js";

const port = Number(process.env.PORT ?? 3000);
const app = crearApp(new SalesRepository(crearConexiones()));

app.listen(port, () => {
  console.log(`Cafe Sales API (Node) listening on http://127.0.0.1:${port}`);
});
