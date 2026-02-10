/**
 * Escapa caracteres HTML para prevenir inyección XSS.
 * Usar siempre al insertar datos de usuario en innerHTML.
 */
export function escapeHtml(str) {
    if (typeof str !== 'string') return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}
