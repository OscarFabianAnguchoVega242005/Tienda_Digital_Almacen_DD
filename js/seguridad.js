// ============================================================
// Utilidades de seguridad para pintar datos en el HTML.
// Todo texto que viene de la base de datos o del carrito
// (localStorage) se escapa antes de entrar en innerHTML.
// ============================================================

/** Escapa texto para usarlo dentro de HTML o de un atributo entre comillas. */
export function esc(valor) {
    return String(valor ?? '').replace(/[&<>"'`]/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;'
    }[c]));
}

/** Devuelve la URL solo si es http(s); si no, cadena vacía (bloquea javascript:, data:). */
export function safeUrl(url) {
    try {
        const u = new URL(String(url), location.href);
        return /^https?:$/.test(u.protocol) ? u.href : '';
    } catch {
        return '';
    }
}

/** Para IDs que van dentro de onclick="fn('...')": solo letras, números, _ y -. */
export function safeId(valor) {
    return String(valor ?? '').replace(/[^A-Za-z0-9_-]/g, '');
}

/** Número finito o 0 (evita que un valor manipulado rompa el HTML). */
export function num(valor) {
    const n = Number(valor);
    return Number.isFinite(n) ? n : 0;
}
