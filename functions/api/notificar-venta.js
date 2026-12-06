// ============================================================
// Cloudflare Pages Function: POST /api/notificar-venta
//
// Reenvía al bot de Telegram el aviso de una venta hecha en la tienda.
// Variables en Cloudflare → Pages → (proyecto) → Settings → Variables and Secrets:
//   TELEGRAM_BOT_TOKEN   (Secret)  token del bot
//   TELEGRAM_CHAT_ID               chat al que se avisa
//   SUPABASE_URL                   https://<proyecto>.supabase.co
//   SUPABASE_ANON_KEY              anon key o sb_publishable_... (pública; la misma del HTML)
//   COSTO_ENVIO                    costo del envío a domicilio (pesos)
//   ENVIO_GRATIS_MINIMO            subtotal desde el que el envío es gratis
//   TURNSTILE_SECRET   (opcional)  si existe, se exige un token de Turnstile válido
// Binding KV opcional:
//   RATE_KV                        si existe, límite best-effort de avisos por IP
//
// Defensas:
//   - Solo acepta peticiones desde el propio sitio (cabecera Origin).
//   - Solo JSON y como máximo 8 KB.
//   - El cliente solo manda IDs de producto, cantidades, variante, tipo de
//     entrega y dirección. Precios, subtotal, envío y total se RECALCULAN aquí
//     desde Supabase (tablas `productos` y `descuentos`); nunca se usan los
//     valores que envíe el navegador.
//   - Turnstile opcional y límite por IP opcional (ver README).
//   - Texto plano (sin parse_mode): nadie puede inyectar formato o enlaces.
// ============================================================

const MAX_BYTES = 8 * 1024;
const MAX_PRODUCTOS = 50;
const MAX_CANTIDAD = 99;

// Límite por IP (solo si existe el binding RATE_KV)
const RATE_VENTANA_SEG = 600; // 10 minutos
const RATE_MAX = 5;           // avisos por IP y ventana

const ID_VALIDO = /^[A-Za-z0-9_-]{1,64}$/;

const texto = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
const entero = (v, min, max) => {
    const n = Number(v);
    return Number.isInteger(n) && n >= min && n <= max ? n : null;
};
const numero = v => {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
};
const pesos = n => '$' + Math.round(n).toLocaleString('es-CO');

function respuesta(status, cuerpo) {
    return new Response(JSON.stringify(cuerpo), {
        status,
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
    });
}

function mismoOrigen(request) {
    const origen = request.headers.get('origin');
    if (!origen) return false;
    try {
        return new URL(origen).host === new URL(request.url).host;
    } catch {
        return false;
    }
}

// ---------- Límite por IP (best-effort: KV es eventualmente consistente) ----------
async function excedeLimite(env, ip) {
    if (!env.RATE_KV || !ip) return false;
    try {
        const ventana = Math.floor(Date.now() / 1000 / RATE_VENTANA_SEG);
        const clave = `rl:notificar-venta:${ip}:${ventana}`;
        const actual = parseInt(await env.RATE_KV.get(clave), 10) || 0;
        if (actual >= RATE_MAX) return true;
        await env.RATE_KV.put(clave, String(actual + 1), { expirationTtl: RATE_VENTANA_SEG + 60 });
        return false;
    } catch (e) {
        console.error('[notificar-venta] RATE_KV falló, se omite el límite', e);
        return false;
    }
}

// ---------- Turnstile (solo si existe TURNSTILE_SECRET) ----------
async function turnstileValido(env, token, ip) {
    if (!env.TURNSTILE_SECRET) return true;
    if (typeof token !== 'string' || !token || token.length > 2048) return false;
    try {
        const form = new FormData();
        form.append('secret', env.TURNSTILE_SECRET);
        form.append('response', token);
        if (ip) form.append('remoteip', ip);
        const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
        const j = await r.json();
        return j?.success === true;
    } catch (e) {
        console.error('[notificar-venta] Error verificando Turnstile', e);
        return false;
    }
}

// ---------- Supabase REST (anon key, la misma pública del sitio) ----------
async function supabaseGet(env, ruta) {
    const base = String(env.SUPABASE_URL).replace(/\/+$/, '');
    const key = String(env.SUPABASE_ANON_KEY);
    const headers = { apikey: key, accept: 'application/json' };
    // La anon key antigua es un JWT y puede ir también como Bearer; la nueva
    // sb_publishable_... no es un JWT y solo debe ir en la cabecera apikey.
    if (key.startsWith('eyJ')) headers.authorization = `Bearer ${key}`;
    const r = await fetch(`${base}/rest/v1/${ruta}`, { headers });
    if (!r.ok) throw new Error(`Supabase ${r.status} en ${ruta.split('?')[0]}`);
    return r.json();
}

// Mismo criterio que js/tienda.js: el mayor entre el descuento propio del
// producto y una promoción activa (por producto o por categoría).
function descuentoEfectivo(prod, descuentos) {
    const promo = descuentos.find(d => {
        if (d.tipo === 'producto') return String(d.referencia_id) === String(prod.id);
        if (d.tipo === 'categoria') return String(d.referencia_id) === String(prod.categoria_id);
        return false;
    });
    const d = Math.max(numero(prod.descuento), promo ? numero(promo.descuento) : 0);
    return Math.min(Math.max(d, 0), 100);
}

function precioConDescuento(prod, descuentos) {
    const precio = numero(prod.precio);
    const d = descuentoEfectivo(prod, descuentos);
    return d > 0 ? Math.round(precio * (1 - d / 100)) : precio;
}

export async function onRequestPost({ request, env }) {
    if (!mismoOrigen(request)) return respuesta(403, { ok: false });
    if (!(request.headers.get('content-type') || '').includes('application/json')) {
        return respuesta(415, { ok: false });
    }
    if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID || !env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
        console.error('[notificar-venta] Faltan TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID / SUPABASE_URL / SUPABASE_ANON_KEY');
        return respuesta(503, { ok: false });
    }

    const ip = request.headers.get('cf-connecting-ip') || '';
    if (await excedeLimite(env, ip)) return respuesta(429, { ok: false });

    const crudo = await request.text();
    if (crudo.length > MAX_BYTES) return respuesta(413, { ok: false });

    let venta;
    try {
        venta = JSON.parse(crudo);
    } catch {
        return respuesta(400, { ok: false });
    }

    if (!(await turnstileValido(env, venta?.turnstileToken, ip))) return respuesta(403, { ok: false });

    // ---- Validación de lo que manda el cliente (solo IDs y cantidades) ----
    if (!Array.isArray(venta?.productos) || venta.productos.length < 1 || venta.productos.length > MAX_PRODUCTOS) {
        return respuesta(400, { ok: false });
    }
    const pedidos = [];
    for (const p of venta.productos) {
        const id = String(p?.id ?? '');
        const cantidad = entero(p?.cantidad, 1, MAX_CANTIDAD);
        if (!ID_VALIDO.test(id) || cantidad === null) return respuesta(400, { ok: false });
        pedidos.push({ id, cantidad, variante: texto(p?.variante, 60) });
    }
    const tipo = venta?.tipoEntrega === 'envio' ? 'envio' : 'recoger';

    // ---- Precios reales desde Supabase ----
    const ids = [...new Set(pedidos.map(p => p.id))];
    let productos, descuentos;
    try {
        const lista = ids.map(id => `"${id}"`).join(',');
        [productos, descuentos] = await Promise.all([
            supabaseGet(env, `productos?select=id,nombre,precio,descuento,disponible,stock,categoria_id,variantes&id=in.(${encodeURIComponent(lista)})`),
            supabaseGet(env, 'descuentos?select=tipo,referencia_id,descuento,activa,fecha_fin&activa=eq.true')
        ]);
    } catch (e) {
        console.error('[notificar-venta] No se pudieron leer los precios:', e.message);
        return respuesta(502, { ok: false });
    }
    const ahora = new Date();
    descuentos = (Array.isArray(descuentos) ? descuentos : []).filter(d =>
        d.activa && !(d.fecha_fin && new Date(d.fecha_fin) < ahora)
    );
    const porId = new Map((Array.isArray(productos) ? productos : []).map(p => [String(p.id), p]));

    const lineas = [];
    let subtotal = 0;
    for (const p of pedidos) {
        const prod = porId.get(p.id);
        if (!prod || !prod.disponible) return respuesta(409, { ok: false, error: 'producto_no_disponible' });
        const unitario = precioConDescuento(prod, descuentos);
        const sub = unitario * p.cantidad;
        subtotal += sub;
        let linea = `• ${texto(prod.nombre, 120)}`;
        // La variante solo se muestra si es una de las del producto
        const variantes = Array.isArray(prod.variantes) ? prod.variantes.map(String) : [];
        if (p.variante && variantes.includes(p.variante)) linea += ` (${p.variante})`;
        linea += ` × ${p.cantidad} → ${pesos(sub)}`;
        if (Number.isFinite(Number(prod.stock)) && p.cantidad > Number(prod.stock)) {
            linea += ` ⚠️ stock: ${Number(prod.stock)}`;
        }
        lineas.push(linea);
    }

    // ---- Envío (misma regla que el carrito: solo para entrega a domicilio) ----
    const costoEnvio = Number(env.COSTO_ENVIO);
    const gratisDesde = Number(env.ENVIO_GRATIS_MINIMO);
    const envioConfigurado = Number.isFinite(costoEnvio) && Number.isFinite(gratisDesde) &&
        env.COSTO_ENVIO !== undefined && env.ENVIO_GRATIS_MINIMO !== undefined;
    let envio = 0;
    if (tipo === 'envio') {
        if (envioConfigurado) envio = subtotal >= gratisDesde ? 0 : costoEnvio;
        else console.error('[notificar-venta] Faltan COSTO_ENVIO / ENVIO_GRATIS_MINIMO');
    }
    const total = subtotal + envio;

    let mensaje = '🔔 Nueva venta registrada (web)\n\n' + lineas.join('\n');
    mensaje += `\n\n💰 Subtotal: ${pesos(subtotal)}`;
    if (tipo === 'envio' && !envioConfigurado) {
        mensaje += '\n📦 Envío: por confirmar (falta configurar COSTO_ENVIO)';
    } else {
        mensaje += `\n📦 Envío: ${envio === 0 ? (tipo === 'envio' ? 'Gratis' : '$0 (recoge)') : pesos(envio)}`;
    }
    mensaje += `\n✅ Total: ${pesos(total)}`;
    mensaje += `\n\n🚚 Tipo: ${tipo === 'recoger' ? 'Retiro en almacén' : 'Envío a domicilio'}`;
    if (tipo === 'envio') {
        const direccion = texto(venta?.direccion, 200);
        if (direccion) mensaje += `\n📍 Dirección: ${direccion}`;
    }
    mensaje += `\n\n🕒 Fecha: ${ahora.toLocaleString('es-CO', { timeZone: 'America/Bogota' })}`;
    mensaje += '\n(Precios recalculados en el servidor con los de la base de datos; confirmar el pedido por WhatsApp)';

    const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text: mensaje, disable_web_page_preview: true })
    });
    if (!r.ok) {
        console.error('[notificar-venta] Telegram respondió', r.status);
        return respuesta(502, { ok: false });
    }
    return respuesta(200, { ok: true });
}

// Cualquier otro método: 405
export async function onRequest() {
    return respuesta(405, { ok: false });
}
