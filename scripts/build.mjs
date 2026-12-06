// Build para Vercel: copia el sitio estático a public/ y genera public/js/config.js
// desde variables de entorno. Así js/config.js no tiene que estar en GitHub.
// Solo van datos PÚBLICOS: este archivo lo descarga cualquier visitante.
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';

const OUT = 'public';
const ARCHIVOS = ['index.html', 'carrito.html', 'ubicacion.html', 'admin.html', 'css', 'imagenes', 'js'];

const req = name => {
    const v = (process.env[name] || '').trim();
    if (!v) {
        console.error(`Falta la variable de entorno ${name} (Vercel → Settings → Environment Variables).`);
        process.exit(1);
    }
    return v;
};
const numero = (name, def) => {
    const v = (process.env[name] || '').trim();
    if (v === '') return def;
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0) {
        console.error(`${name} debe ser un número >= 0`);
        process.exit(1);
    }
    return n;
};

const SUPABASE_URL = req('SUPABASE_URL');
const SUPABASE_ANON_KEY = req('SUPABASE_ANON_KEY');
if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(SUPABASE_URL)) {
    console.error('SUPABASE_URL no parece una URL de Supabase (https://xxxx.supabase.co).');
    process.exit(1);
}
if (/^sb_secret_/.test(SUPABASE_ANON_KEY) || /service_role/.test(Buffer.from(SUPABASE_ANON_KEY.split('.')[1] || '', 'base64').toString())) {
    console.error('SUPABASE_ANON_KEY es una clave SECRETA. Usa la anon / sb_publishable_.');
    process.exit(1);
}

const config = {
    WHATSAPP_NUMBER: (process.env.WHATSAPP_NUMBER || '').replace(/\D/g, ''),
    COSTO_ENVIO: numero('COSTO_ENVIO', 0),
    ENVIO_GRATIS_MINIMO: numero('ENVIO_GRATIS_MINIMO', 0),
    DESCUENTO_GLOBAL: numero('DESCUENTO_GLOBAL', 0),
    TURNSTILE_SITE_KEY: (process.env.TURNSTILE_SITE_KEY || '').trim()
};

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT);
for (const a of ARCHIVOS) if (existsSync(a)) cpSync(a, `${OUT}/${a}`, { recursive: true });
rmSync(`${OUT}/js/config.example.js`, { force: true });

writeFileSync(`${OUT}/js/config.js`,
`// Generado en el build de Vercel (scripts/build.mjs). Solo datos públicos.
const SUPABASE_URL = ${JSON.stringify(SUPABASE_URL.replace(/\/+$/, ''))};
const SUPABASE_ANON_KEY = ${JSON.stringify(SUPABASE_ANON_KEY)};
const CONFIG = ${JSON.stringify(config, null, 4)};
export { SUPABASE_URL, SUPABASE_ANON_KEY, CONFIG };
`);
console.log('Build listo en public/');
