# Pendiente de tu aprobación

Lo que necesita tu visto bueno se apunta aquí; el resto sigue avanzando.

- [ ] **Fusionar `v10-rust-wasm` en `main`.** Cambiaría también tu web actual en Vercel, que se despliega desde `main` y dejaría de usar las cuentas de Supabase.
- [ ] **Borrar del disco `skills/`, `upload/` y `db/`.** En esta rama ya no se publican, pero no he borrado tus archivos.
- [ ] **Limpiar el historial público de git.** El `.env` (con un `NEXTAUTH_SECRET`) y `custom.db` siguen en commits antiguos. Quitarlos exige reescribir el historial con un push forzado.
- [ ] **Cambiar `NEXTAUTH_SECRET` en Vercel** si allí usas el mismo valor que en el `.env` publicado. Solo puedes hacerlo tú.
- [ ] **Dar de alta la web en Google Search Console.** Hace falta tu cuenta de Google, así que solo puedes hacerlo tú:
  1. Entra en https://search.google.com/search-console y añade una propiedad de tipo **Prefijo de la URL** con `https://dipa124.github.io/D-Calc/`.
  2. Elige el método **Etiqueta HTML** y pásame el código que te da (no es secreto). Lo publico y pulsas **Verificar**.
  3. En **Sitemaps**, envía `sitemap.xml`. En **Inspección de URLs**, pega la dirección y pulsa **Solicitar indexación**.
