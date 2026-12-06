// Copia este archivo como js/config.js (está en .gitignore) y completa los valores.
// Aquí SOLO van datos públicos: este archivo lo descarga cualquier visitante.
// El token del bot de Telegram NO va aquí: configúralo en Cloudflare Pages →
// Settings → Variables and Secrets como TELEGRAM_BOT_TOKEN y TELEGRAM_CHAT_ID.

const SUPABASE_URL = 'https://TU_PROYECTO.supabase.co';
const SUPABASE_ANON_KEY = 'TU_ANON_O_PUBLISHABLE_KEY'; // nunca la service_role

const CONFIG = {
    WHATSAPP_NUMBER: '57XXXXXXXXXX',
    COSTO_ENVIO: 0,
    ENVIO_GRATIS_MINIMO: 0,
    DESCUENTO_GLOBAL: 0,
    // Opcional: site key PÚBLICA de Cloudflare Turnstile. Si la defines, define
    // también TURNSTILE_SECRET en Cloudflare Pages (ver README). Vacío = sin Turnstile.
    TURNSTILE_SITE_KEY: ''
};
// COSTO_ENVIO y ENVIO_GRATIS_MINIMO deben coincidir con las variables del mismo
// nombre en Cloudflare Pages: el servidor recalcula el envío con esas.

export { SUPABASE_URL, SUPABASE_ANON_KEY, CONFIG };
