# Pendiente de tu aprobación

Lo que necesita tu visto bueno se apunta aquí; el resto sigue avanzando.

- [ ] **Fusionar `v10-rust-wasm` en `main`.** Cambiaría también tu web actual en Vercel, que se despliega desde `main` y dejaría de usar las cuentas de Supabase.
- [ ] **Borrar del disco `skills/`, `upload/` y `db/`.** En esta rama ya no se publican, pero no he borrado tus archivos.
- [ ] **Limpiar el historial público de git.** El `.env` (con un `NEXTAUTH_SECRET`) y `custom.db` siguen en commits antiguos. Quitarlos exige reescribir el historial con un push forzado.
- [ ] **Cambiar `NEXTAUTH_SECRET` en Vercel** si allí usas el mismo valor que en el `.env` publicado. Solo puedes hacerlo tú.
