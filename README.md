# Almacén Don Diego — tienda web

Sitio estático en Cloudflare Pages + Supabase. El aviso de ventas a Telegram lo
hace la Pages Function `functions/api/notificar-venta.js`.

## Variables de Cloudflare Pages

Cloudflare → Workers & Pages → (proyecto) → Settings → Variables and Secrets
(Production y Preview):

| Variable | Tipo | Uso |
|---|---|---|
| `TELEGRAM_BOT_TOKEN` | Secret | Token del bot |
| `TELEGRAM_CHAT_ID` | Text | Chat que recibe los avisos |
| `SUPABASE_URL` | Text | `https://<proyecto>.supabase.co` |
| `SUPABASE_ANON_KEY` | Text | La anon key (pública, la misma del HTML). Nunca la service_role |
| `COSTO_ENVIO` | Text | Costo del envío a domicilio (mismo valor que en `js/config.js`) |
| `ENVIO_GRATIS_MINIMO` | Text | Subtotal desde el que el envío es gratis (ídem) |
| `TURNSTILE_SECRET` | Secret, opcional | Activa la verificación de Turnstile |

El navegador solo manda IDs de producto, cantidades, variante, tipo de entrega y
dirección. La función lee `productos` y `descuentos` en Supabase con la anon key
y recalcula precios, subtotal, envío y total; el mensaje de Telegram usa solo
esos valores. Si faltan `COSTO_ENVIO`/`ENVIO_GRATIS_MINIMO`, el aviso sale con
"Envío: por confirmar".

## Protección contra abuso de `/api/notificar-venta`

Las tres capas son independientes; se recomienda al menos la regla del WAF.

### 1. Turnstile (opcional)

1. Cloudflare → Turnstile → Add widget, con el dominio del sitio, modo *Managed*.
2. Copia la **site key** (pública) en `js/config.js` → `CONFIG.TURNSTILE_SITE_KEY`.
3. Copia la **secret key** en la variable `TURNSTILE_SECRET` (tipo Secret).
4. Vuelve a desplegar.

Si `TURNSTILE_SECRET` no existe, la función no exige token. Si existe pero el
sitio no tiene site key, los avisos se rechazan con 403 (el pedido por WhatsApp
sigue funcionando igual). La CSP ya permite `https://challenges.cloudflare.com`.

### 2. Límite por IP con KV (opcional, best-effort)

1. Workers & Pages → KV → Create namespace (p. ej. `tienda-rate`).
2. Proyecto de Pages → Settings → Bindings → Add → KV namespace,
   nombre de variable **`RATE_KV`**, namespace el creado. Para Production y Preview.
3. Vuelve a desplegar.

Límite: 5 avisos por IP cada 10 minutos (`RATE_MAX` / `RATE_VENTANA_SEG` en la
función). KV es eventualmente consistente, así que es aproximado. Sin el
binding, el límite se omite.

### 3. Regla de Rate Limiting del WAF (plan gratuito, recomendada)

Requiere que el sitio use un dominio propio en Cloudflare (no aplica a
`*.pages.dev`). Cloudflare → (dominio) → Security → WAF → Rate limiting rules →
Create rule:

- **If incoming requests match:** `(http.request.uri.path eq "/api/notificar-venta" and http.request.method eq "POST")`
- **With the same characteristics:** IP
- **When rate exceeds:** 5 requests per 10 seconds (el máximo de periodo del plan gratuito)
- **Then take action:** Block, duración 10 seconds

Con dominio propio, conviene también redirigir `*.pages.dev` al dominio para que
la regla no se pueda saltar.

## CSP

`_headers` aplica una CSP sin `'unsafe-inline'` en `script-src` a todo el sitio
(index, carrito, ubicación): no hay `<script>` inline ni atributos `onclick=`;
los eventos se enlazan con `addEventListener` y delegación por `data-action`.
**No añadas manejadores inline en esas páginas**: la CSP los bloquea.

`admin.html` todavía tiene unos 190 manejadores inline y un `<script>` inline,
así que su regla en `_headers` quita la CSP global y pone una con
`'unsafe-inline'`. Queda pendiente migrarlo igual que las demás páginas.

## Despliegue en Vercel

El repo también se despliega en Vercel directamente desde GitHub:

- `api/notificar-venta.js` es la función de Vercel; reutiliza la lógica de `functions/api/notificar-venta.js`.
- `scripts/build.mjs` copia el sitio a `public/` y genera `public/js/config.js` desde variables de entorno (así `js/config.js` no se sube a GitHub).
- `vercel.json` define el build y las cabeceras de seguridad (las mismas que `_headers`).

Variables (Vercel → Settings → Environment Variables, entorno Production):

| Nombre | Tipo | Uso |
|---|---|---|
| `TELEGRAM_BOT_TOKEN` | Sensitive | Token del bot (solo servidor) |
| `TELEGRAM_CHAT_ID` | Plain | Chat que recibe los avisos |
| `SUPABASE_URL` | Plain | `https://<proyecto>.supabase.co` |
| `SUPABASE_ANON_KEY` | Plain | anon key o `sb_publishable_...` (pública). Nunca la secreta |
| `COSTO_ENVIO` / `ENVIO_GRATIS_MINIMO` | Plain | Envío (lo usan el navegador y el servidor) |
| `WHATSAPP_NUMBER` | Plain | Número con indicativo, solo dígitos |
| `DESCUENTO_GLOBAL` | Plain | Opcional |
| `TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET` | Plain / Sensitive | Opcional (Cloudflare Turnstile) |

Tras cambiar una variable hay que volver a desplegar (Deployments → Redeploy).
