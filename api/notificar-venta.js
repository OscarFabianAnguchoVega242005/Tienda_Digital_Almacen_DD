// Función de Vercel: reutiliza la misma lógica que la Pages Function de Cloudflare
// (functions/api/notificar-venta.js). Las variables se leen de process.env
// (Vercel → Settings → Environment Variables).
import { onRequestPost } from '../functions/api/notificar-venta.js';

export async function POST(request) {
    return onRequestPost({ request, env: process.env });
}

function metodoNoPermitido() {
    return new Response(JSON.stringify({ ok: false }), {
        status: 405,
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', allow: 'POST' }
    });
}
export const GET = metodoNoPermitido;
export const PUT = metodoNoPermitido;
export const DELETE = metodoNoPermitido;
export const PATCH = metodoNoPermitido;
