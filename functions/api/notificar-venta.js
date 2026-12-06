// ============================================================
// Cloudflare Pages Function: POST /api/notificar-venta
//
// Reenvía al bot de Telegram el aviso de una venta hecha en la tienda.
// El token del bot NO está en el código ni en el navegador: se configura en
// Cloudflare → Pages → (proyecto) → Settings → Variables and Secrets:
//   TELEGRAM_BOT_TOKEN  (tipo Secret)
//   TELEGRAM_CHAT_ID
//
// Defensas:
//   - Solo acepta peticiones desde el propio sitio (cabecera Origin).
//   - Solo JSON y como máximo 8 KB.
//   - Valida y recorta cada campo; nunca reenvía el cuerpo tal cual.
//   - Texto plano (sin parse_mode): nadie puede inyectar formato o enlaces.
// ============================================================

const MAX_BYTES = 8 * 1024;
const MAX_PRODUCTOS = 50;

const texto = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
const entero = (v, min, max) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) && n >= min && n <= max ? n : null;
};
const pesos = n => '$' + n.toLocaleString('es-CO');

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

export async function onRequestPost({ request, env }) {
    if (!mismoOrigen(request)) return respuesta(403, { ok: false });
    if (!(request.headers.get('content-type') || '').includes('application/json')) {
        return respuesta(415, { ok: false });
    }
    if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) {
        console.error('[notificar-venta] Faltan TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID');
        return respuesta(503, { ok: false });
    }

    const crudo = await request.text();
    if (crudo.length > MAX_BYTES) return respuesta(413, { ok: false });

    let venta;
    try {
        venta = JSON.parse(crudo);
    } catch {
        return respuesta(400, { ok: false });
    }

    const productos = Array.isArray(venta?.productos) ? venta.productos.slice(0, MAX_PRODUCTOS) : [];
    const lineas = [];
    for (const p of productos) {
        const nombre = texto(p?.nombre, 120);
        const cantidad = entero(p?.cantidad, 1, 999);
        const subtotal = entero(p?.subtotal, 0, 1e9);
        if (!nombre || cantidad === null || subtotal === null) return respuesta(400, { ok: false });
        lineas.push(`• ${nombre} × ${cantidad} → ${pesos(subtotal)}`);
    }
    const subtotal = entero(venta?.subtotal, 0, 1e9);
    const envio = entero(venta?.envio, 0, 1e7);
    const total = entero(venta?.total, 0, 1e9);
    const tipo = venta?.tipoEntrega === 'envio' ? 'envio' : 'recoger';
    if (lineas.length === 0 || subtotal === null || envio === null || total === null) {
        return respuesta(400, { ok: false });
    }

    let mensaje = '🔔 Nueva venta registrada (web)\n\n' + lineas.join('\n');
    mensaje += `\n\n💰 Subtotal: ${pesos(subtotal)}`;
    mensaje += `\n📦 Envío: ${envio === 0 ? 'Gratis' : pesos(envio)}`;
    mensaje += `\n✅ Total: ${pesos(total)}`;
    mensaje += `\n\n🚚 Tipo: ${tipo === 'recoger' ? 'Retiro en almacén' : 'Envío a domicilio'}`;
    if (tipo === 'envio') {
        const direccion = texto(venta?.direccion, 200);
        if (direccion) mensaje += `\n📍 Dirección: ${direccion}`;
    }
    mensaje += `\n\n🕒 Fecha: ${new Date().toLocaleString('es-CO', { timeZone: 'America/Bogota' })}`;
    mensaje += '\n(Datos enviados por el navegador del cliente: confirmar el pedido por WhatsApp)';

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
