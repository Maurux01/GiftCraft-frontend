import { API_URL } from './config.js';
import { leerToken, cerrarSesion } from './sesion.js';

const TIEMPO_MAXIMO_MS = 60000;

export class ErrorApi extends Error {
    constructor(status, mensaje, campos = {}) {
        super(mensaje);
        this.name = 'ErrorApi';
        this.status = status;
        this.campos = campos || {};
    }
}

/**
 * Llama a la API de GiftCraft.
 *
 * @param {string} ruta Ruta relativa al API, por ejemplo '/registro'.
 * @param {object} [opciones]
 * @param {string} [opciones.metodo='GET'] Método HTTP.
 * @param {object} [opciones.cuerpo] Objeto que se enviará como JSON.
 * @param {string|null} [opciones.token] Token explícito. Si se omite se lee el guardado;
 *        si se pasa null no se envía Authorization (útil en login y registro).
 * @returns {Promise<any>}
 */
export async function pedir(ruta, { metodo = 'GET', cuerpo, token } = {}) {
    const encabezados = { Accept: 'application/json' };
    if (cuerpo !== undefined) encabezados['Content-Type'] = 'application/json';

    const tokenUsado = token === undefined ? leerToken() : token;
    if (tokenUsado) encabezados.Authorization = `Bearer ${tokenUsado}`;

    const controlador = new AbortController();
    const temporizador = setTimeout(() => controlador.abort(), TIEMPO_MAXIMO_MS);

    let respuesta;
    try {
        respuesta = await fetch(API_URL + ruta, {
            method: metodo,
            headers: encabezados,
            body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
            signal: controlador.signal
        });
    } catch (error) {
        const seAgotoElTiempo = error && error.name === 'AbortError';
        const detalle = seAgotoElTiempo
            ? 'La API tardó demasiado en responder.'
            : 'No se pudo hablar con la API. Puede estar apagada o despertando en Render (tarda hasta un minuto).';
        throw new ErrorApi(
            0,
            `${detalle} Si el problema continúa, revisa la consola (F12): puede ser un bloqueo por CORS del backend.`
        );
    } finally {
        clearTimeout(temporizador);
    }

    if (respuesta.status === 204 || respuesta.status === 205) return null;

    const datos = await respuesta.json().catch(() => null);
    if (respuesta.ok) return datos;

    if (respuesta.status === 401 && tokenUsado) {
        cerrarSesion();
        throw new ErrorApi(401, 'Tu sesión venció. Vuelve a ingresar.');
    }

    if (respuesta.status === 403) {
        throw new ErrorApi(403, 'Tu cuenta no tiene permiso para hacer esta acción.');
    }

    const mensaje = datos?.mensaje
        ?? (respuesta.status === 401
            ? 'Correo o contraseña incorrectos.'
            : `El servidor respondió ${respuesta.status}.`);

    throw new ErrorApi(respuesta.status, mensaje, datos?.campos ?? {});
}
