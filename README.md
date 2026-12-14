# SETS.

Mi app de entrenos: una PWA que se instala en el móvil, con los datos cifrados en Cloudflare y protegidos con un código de acceso.

## Qué hace

- **Entreno de hoy**: tarjeta grande con foto o vídeo del ejercicio; apuntas peso y repeticiones de cada serie (te sugiere lo de la última vez) o lanzas el temporizador si el ejercicio es por tiempo. Al marcar una serie arranca el **descanso** (con aviso sonoro). Desliza para cambiar de ejercicio.
- **Crear entrenos**: aleatorio (rota por músculo para no repetir), desde una rutina guardada o eligiendo a mano. Filtro por material. Inicio rápido de Upper / Lower / Full Body / Abs.
- **Calendario** con coronas los días completados, meta semanal y racha de semanas.
- **Ejercicios y rutinas**: fotos o vídeos, encuadre de la foto, récord, historial y gráfica de peso de cada ejercicio. Rutinas ordenables que se empiezan con un toque.
- **Progreso**: entrenos por semana, qué grupos entrenas, récords y tus ejercicios más repetidos.
- **Recordatorio** opcional para entrenar (hora y días a elegir; no avisa si ese día ya entrenaste).
- Funciona **sin cobertura**: guarda en el móvil y sube los cambios al volver la conexión.
- Borrar un entreno, ejercicio o rutina se puede **deshacer**.

## Cómo funciona

- **GitHub** guarda el código. Cada cambio en `main` se publica solo (flujo *Publicar*).
- **Cloudflare Workers** sirve la app y la API. Los datos se guardan en Workers KV, cifrados con AES-GCM; las fotos y vídeos van aparte, también cifrados. La clave la genera el flujo de configuración y nadie la ve.
- **Código de acceso**: lo eliges tú (secreto `ACCESS_CODE` de GitHub). Tras 5 intentos fallidos se bloquea 15 min, y el bloqueo se duplica cada vez (máx. 24 h). La sesión dura 14 días en cada móvil (para no pedírtelo entre series); puedes cerrarla en *Ajustes*.
- **Copia diaria**: guarda una copia del día anterior durante 30 días. Las fotos borradas se conservan 30 días.

## Puesta en marcha (una sola vez)

1. **Cloudflare**: puedes reutilizar el mismo token y Account ID que en la app de finanzas. Si no los tienes: *My Profile → API Tokens → Create Token →* plantilla **Edit Cloudflare Workers**; el Account ID aparece en *Workers & Pages*.
2. **GitHub → este repositorio → Settings → Secrets and variables → Actions → New repository secret**. Crea tres:
   - `CLOUDFLARE_API_TOKEN`
   - `CLOUDFLARE_ACCOUNT_ID`
   - `ACCESS_CODE`: tu código, solo números (4 a 12 cifras).
3. **GitHub → Actions → Configurar (una vez) → Run workflow.** Tarda 1–2 minutos. La dirección sale en el paso *Publicar la app* (`https://gym.<tu-subdominio>.workers.dev`).
4. Abre la dirección en el móvil, mete tu código y pulsa **Importar de la app anterior** para traer ejercicios, fotos, rutinas y entrenos desde Supabase (allí no se borra nada).
5. iPhone: Safari → Compartir → *Añadir a pantalla de inicio*. Para el recordatorio: ábrela desde el icono → ⚙︎ Ajustes → actívalo → **Activar avisos en este móvil**.

Para cambiar el código: edita el secreto `ACCESS_CODE` y vuelve a ejecutar *Configurar (una vez)*. No borra datos.

## Si algo falla

- *"You need a workers.dev subdomain"*: entra una vez en Cloudflare → *Workers & Pages*, acepta el subdominio y vuelve a ejecutar el flujo.
- *Authentication error*: revisa que el token use la plantilla *Edit Cloudflare Workers* y que el Account ID sea el correcto.

## Desarrollo local

```
npm ci
# crea .dev.vars con ACCESS_CODE, DATA_KEY, SESSION_KEY, VAPID_PUBLIC y VAPID_PRIVATE_JWK de prueba
npx wrangler dev
```
