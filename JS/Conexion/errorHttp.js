// Redirección centralizada a la página de errores HTTP (HTML/render.html).
// Ejemplo: irAErrorHttp(401) -> /HTML/render.html?code=401

const URL_RENDER = new URL('../../HTML/render.html', import.meta.url);

/**
 * Construye la URL de la página de error para un código HTTP.
 * @param {number} codigo
 * @returns {string}
 */
export function urlErrorHttp(codigo) {
    const destino = new URL(URL_RENDER.href);
    destino.searchParams.set('code', String(codigo));
    return destino.href;
}

/**
 * Lleva al usuario a la página de error con el código indicado.
 * @param {number} codigo Código HTTP (401, 403, 404, 500...).
 * @param {{ reemplazar?: boolean }} [opciones]
 */
export function irAErrorHttp(codigo, { reemplazar = true } = {}) {
    const destino = urlErrorHttp(codigo);
    if (reemplazar) {
        window.location.replace(destino);
    } else {
        window.location.href = destino;
    }
}
