# Agenda Común

Agenda de comunidad para publicar, filtrar y guardar encuentros presenciales, virtuales e híbridos. El calendario usa la hora de Bogotá. Si Supabase no está configurado, la aplicación trabaja con datos de demostración en este navegador.

## Por qué esta base

La versión recomendada es una agenda de comunidad, no tres productos distintos. Una sola comunidad, con quien organiza y quien se inscribe, puede crecer después a varias organizaciones. No hay sincronización con Google Calendar, Zoom ni Outlook: el organizador pega el enlace de la reunión y cada persona puede descargar un archivo ICS.

La interfaz usa fuentes del sistema, sin CDN externo, para que la página no dependa de un tercer servicio de tipografías.

## Arranque

```bash
npm install
npm test
npm run dev
```

`npm test` comprueba fechas de Bogotá, nombres, enlaces, favoritos y las tres opciones de la propuesta.

Abre la dirección que muestra Vite, normalmente `http://localhost:5173`.

## Credenciales

Crea `.env.local` (ya está ignorado por Git) con los dos valores del panel **Connect / API Keys**:

```env
VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

Sirve la clave **publishable** o, en proyectos antiguos, la clave **anon**. No pegues la clave **secret** ni `service_role`: esas claves omiten las políticas de seguridad.

Sin ese archivo, o si todavía dice `tu-proyecto` / `reemplazar`, la app permanece en modo demostración.

En el proyecto de Supabase:

1. Ejecuta `supabase/migrations/20261210120000_agenda_comun.sql` en el SQL Editor.
2. En Authentication, activa el proveedor de correo. El ingreso de la app usa un enlace mágico (`signInWithOtp`).
3. Reinicia `npm run dev`.

## Qué protege la base

- Una persona anónima puede leer eventos publicados y el cupo, no el enlace de reunión.
- `meeting_url` no tiene permiso de lectura. El enlace sale solo por `my_meeting_links`, para quien organiza o para quien está inscrito.
- Publicar exige sesión y `organizer_id = auth.uid()`.
- Cada persona crea y borra solo su inscripción.
- Un cupo lleno rechaza la inscripción siguiente dentro de la misma transacción.
- Fechas, nombres, lugares y enlaces se vuelven a comprobar en un trigger.

Esas reglas están escritas en la migración. No quedaron ejecutadas contra un proyecto real porque en este equipo no hay URL ni clave del panel.

## Validaciones de la interfaz

- Nombre: 3 a 90 caracteres, con letras o números, y no puede ser solo un enlace.
- Quien organiza: 2 a 60 caracteres, con al menos una letra.
- Fechas: día real (rechaza 31 de febrero), inicio futuro, cierre posterior y duración máxima de 7 días.
- Enlace: solo `https`, sin usuario ni contraseña, sin localhost ni IP privada, y con sala o código, no la página de inicio del proveedor.
- Favoritos: como máximo 100, sin duplicados, solo identificadores del registro, guardados en este navegador.
- Cupo lleno: el botón queda inactivo y muestra «Cupo lleno».

## Límites

No incluye videollamadas propias, correo masivo, pagos, varias organizaciones ni sincronización bidireccional de calendarios. El archivo ICS no crea una suscripción que se actualice sola.

## Referencias

- [Supabase Database](https://supabase.com/docs/guides/database/overview)
- [Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [API keys](https://supabase.com/docs/guides/getting-started/api-keys)
- [Cliente JavaScript](https://supabase.com/docs/reference/javascript/introduction)
- [Auth](https://supabase.com/docs/guides/auth)
- [iCalendar RFC 5545](https://www.rfc-editor.org/rfc/rfc5545)
