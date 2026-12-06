// Año del pie de página desde la tabla `configuracion` (antes era un <script> inline).
// Archivo externo para poder quitar 'unsafe-inline' de script-src en la CSP.
(async () => {
    try {
        const _supabase = window.supabase.createClient(
            'https://cxbxbazwrngarmnxmbdz.supabase.co',
            'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImN4YnhiYXp3cm5nYXJtbnhtYmR6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODEzODcwMjQsImV4cCI6MjA5Njk2MzAyNH0.PobtXU3aSr27EOpTCcjN22Y--DiEIf01E3Y8e7SENTQ'
        );
        const { data } = await _supabase.from('configuracion').select('*').eq('clave', 'footer_year').maybeSingle();
        if (data) document.querySelector('footer p').textContent = `© ${data.valor} Almacen Don Diego - Todos los derechos reservados`;
    } catch (e) {
        console.error('Pie de página:', e);
    }
})();
