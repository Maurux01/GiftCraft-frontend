// Configuración central de la API de GiftCraft.
// Por defecto siempre se apunta al backend desplegado en Render, porque es el
// que usa el sitio publicado. Para probar contra un backend local se puede
// abrir la página con ?api=http://localhost:8080 o definir
// window.GIFTCRAFT_API_URL antes de cargar los scripts.
const API_PRODUCCION = 'https://giftcraft-backend.onrender.com';

function urlConfigurada() {
    const desdeQuery = new URLSearchParams(location.search).get('api');
    if (desdeQuery) return desdeQuery;

    if (typeof window !== 'undefined' && window.GIFTCRAFT_API_URL) {
        return String(window.GIFTCRAFT_API_URL);
    }

    return API_PRODUCCION;
}

export const API_URL = urlConfigurada().replace(/\/+$/, '');
