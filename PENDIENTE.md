# Pendiente de tu aprobación

Lo que necesita tu visto bueno se apunta aquí; el resto sigue avanzando.

- [ ] **Fusionar `v10-rust-wasm` en `main`.** Cambiaría también tu web actual en Vercel, que se despliega desde `main` y dejaría de usar las cuentas de Supabase.
- [ ] **Borrar del disco `skills/`, `upload/` y `db/`.** En esta rama ya no se publican, pero no he borrado tus archivos.
- [ ] **Limpiar el historial público de git.** El `.env` (con un `NEXTAUTH_SECRET`) y `custom.db` siguen en commits antiguos. Quitarlos exige reescribir el historial con un push forzado.
- [ ] **Cambiar `NEXTAUTH_SECRET` en Vercel** si allí usas el mismo valor que en el `.env` publicado. Solo puedes hacerlo tú.
- [ ] **Terminar el alta en Google Search Console.** El archivo de verificación ya está publicado; falta lo que solo puede hacer tu cuenta:
  1. En https://search.google.com/search-console, pulsa **Verificar**.
  2. En **Sitemaps**, envía `sitemap.xml`. En **Inspección de URLs**, pega la dirección y pulsa **Solicitar indexación**.
- [ ] **Elegir nombre nuevo.** Propuestas sin otra web igual en las búsquedas hechas (falta mirar marcas y dominios): **Cuanto3D**, Tarifa3D, LayerQuote. Se cambiaría el nombre visible, los títulos y los datos para Google; la dirección seguiría igual para no repetir el alta.
