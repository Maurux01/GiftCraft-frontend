const CLAVE_TOKEN = 'giftcraft.token';
const CLAVE_SESION = 'sesionActivaGiftcraft';

export function guardarToken(token) {
    localStorage.setItem(CLAVE_TOKEN, token);
}

export function leerToken() {
    const token = localStorage.getItem(CLAVE_TOKEN);
    if (!token) return null;

    const datos = leerDatos(token);
    if (!datos || !datos.exp || datos.exp * 1000 <= Date.now()) {
        cerrarSesion();
        return null;
    }
    return token;
}

/**
 * Datos básicos que viajan dentro del JWT del backend:
 * sub = id del usuario, rol = CLIENTE | ADMIN, exp = expiración.
 */
export function usuarioActual() {
    const token = leerToken();
    if (!token) return null;

    const datos = leerDatos(token);
    return {
        id: Number(datos.sub),
        rol: String(datos.rol || '').toLowerCase(),
        exp: datos.exp
    };
}

export function guardarSesion(usuario) {
    localStorage.setItem(CLAVE_SESION, JSON.stringify(usuario));
}

export function leerSesion() {
    const raw = localStorage.getItem(CLAVE_SESION);
    if (!raw || raw === 'undefined') return null;

    try {
        return JSON.parse(raw);
    } catch {
        localStorage.removeItem(CLAVE_SESION);
        return null;
    }
}

export function cerrarSesion() {
    localStorage.removeItem(CLAVE_TOKEN);
    localStorage.removeItem(CLAVE_SESION);
}

function leerDatos(token) {
    try {
        const base64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
        const bytes = Uint8Array.from(atob(base64), letra => letra.charCodeAt(0));
        return JSON.parse(new TextDecoder().decode(bytes));
    } catch {
        return null;
    }
}
