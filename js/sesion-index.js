// Sesión (login con Google, menú de usuario) y pie de página de index.html.
// Antes era un <script> inline con manejadores onclick=; ahora es un archivo
// externo con addEventListener para poder quitar 'unsafe-inline' de la CSP.
(() => {
    const _supabase = window.supabase.createClient(
        'https://cxbxbazwrngarmnxmbdz.supabase.co',
        'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImN4YnhiYXp3cm5nYXJtbnhtYmR6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODEzODcwMjQsImV4cCI6MjA5Njk2MzAyNH0.PobtXU3aSr27EOpTCcjN22Y--DiEIf01E3Y8e7SENTQ'
    );

    let _isAdmin = false;

    async function loginWithGoogle() {
        const btn = document.getElementById('loginBtn');
        btn.disabled = true;
        btn.textContent = '⋯';
        await _supabase.auth.signInWithOAuth({
            provider: 'google',
            options: { redirectTo: 'https://almacen-don-diego.pages.dev/index.html' }
        });
        btn.disabled = false;
    }

    function toggleMenu() {
        const menu = document.getElementById('userMenu');
        const profile = document.getElementById('userProfile');
        if (menu.style.display === 'none') {
            const rect = profile.getBoundingClientRect();
            menu.style.position = 'fixed';
            menu.style.top = (rect.bottom + 8) + 'px';
            menu.style.right = (window.innerWidth - rect.right) + 'px';
            menu.style.left = 'auto';
            menu.style.bottom = 'auto';
            menu.style.zIndex = '9999';
            menu.style.display = 'block';
        } else {
            menu.style.display = 'none';
        }
    }

    function irAlPanel() {
        window.location.href = 'admin.html';
    }

    async function cerrarSesion() {
        await _supabase.auth.signOut();
        window.location.reload();
    }

    // Delegación: los elementos llevan data-action en lugar de onclick=
    const acciones = {
        'login-google': loginWithGoogle,
        'toggle-menu': toggleMenu,
        'ir-panel': irAlPanel,
        'cerrar-sesion': cerrarSesion
    };
    document.addEventListener('click', (e) => {
        const el = e.target.closest('[data-action]');
        const fn = el && acciones[el.dataset.action];
        if (fn) fn();
    });

    document.addEventListener('DOMContentLoaded', async () => {
        const { data: { session } } = await _supabase.auth.getSession();
        if (session) {
            const { data: adminRow } = await _supabase
                .from('admins')
                .select('email')
                .eq('email', session.user.email)
                .maybeSingle();
            _isAdmin = !!adminRow;

            document.getElementById('loginBtn').style.display = 'none';
            const profile = document.getElementById('userProfile');
            profile.style.display = 'block';
            const meta = session.user.user_metadata || {};
            const avatar = meta.avatar_url || meta.picture;
            document.getElementById('userAvatar').src =
                (avatar && /^https:\/\//i.test(avatar)) ? avatar : 'imagenes/icon.jpg';
            document.getElementById('userName').textContent =
                meta.full_name || meta.name || session.user.email;

            if (_isAdmin) {
                document.getElementById('menuAdminPanel').style.display = 'block';
            }
        }

        document.addEventListener('click', (e) => {
            const profile = document.getElementById('userProfile');
            const menu = document.getElementById('userMenu');
            if (profile.style.display === 'block' && !profile.contains(e.target)) {
                menu.style.display = 'none';
            }
        });
        const { data: cfg } = await _supabase.from('configuracion').select('*').eq('clave', 'footer_year').maybeSingle();
        if (cfg) document.querySelector('footer p').textContent = `© ${cfg.valor} Almacen Don Diego - Todos los derechos reservados`;
    });
})();
