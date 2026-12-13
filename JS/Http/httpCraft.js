// Conexión con el servicio HTTPS-craft (https://github.com/Maurux01/HTTPS-craft).
// El catálogo se pide a /codes.json y las imágenes se consumen directamente
// del servicio. Si el navegador no puede leer el JSON (el servicio desplegado
// no envía CORS) se usa el catálogo local de respaldo.
import { CATALOGO_HTTP } from './catalogo.js';

const URL_PRODUCCION = 'https://https-craft.onrender.com';
const URL_RESPALDO = 'https://raw.githubusercontent.com/Maurux01/HTTPS-craft/main/public';

function urlConfigurada() {
  const desdeQuery = new URLSearchParams(window.location.search).get('httpcraft');
  if (desdeQuery) return desdeQuery;

  if (typeof window !== 'undefined' && window.HTTPCRAFT_API_URL) {
    return String(window.HTTPCRAFT_API_URL);
  }

  return URL_PRODUCCION;
}

export const HTTP_CRAFT_URL = urlConfigurada().replace(/\/+$/, '');

/** URL de la imagen dentro del servicio (PNG o SVG). */
export function urlImagenHttp(codigo, formato = 'png') {
  return `${HTTP_CRAFT_URL}/img/${Number(codigo)}.${formato}`;
}

/** URL de respaldo en GitHub por si el servicio está despertando. */
export function urlImagenRespaldo(codigo, formato = 'png') {
  return `${URL_RESPALDO}/img/${Number(codigo)}.${formato}`;
}

/** Familia a la que pertenece un código: 1xx, 2xx, 3xx, 4xx o 5xx. */
export function familiaDeCodigo(codigo) {
  return `${Math.floor(Number(codigo) / 100)}xx`;
}

// Completa un código del catálogo con las URLs de imagen del servicio.
function normalizarCodigo(item) {
  const codigo = Number(item.code);

  return {
    code: codigo,
    name: String(item.name || 'Sin nombre'),
    description: String(item.description || 'Sin descripción.'),
    icon: String(item.icon || ''),
    familia: familiaDeCodigo(codigo),
    png: urlImagenHttp(codigo, 'png'),
    svg: urlImagenHttp(codigo, 'svg')
  };
}

/** Catálogo local listo para pintar mientras se consulta el servicio. */
export function obtenerCatalogoLocal() {
  return CATALOGO_HTTP
    .map(normalizarCodigo)
    .sort((a, b) => a.code - b.code);
}

async function descargarCatalogo(url, tiempoMaximo) {
  const controlador = new AbortController();
  const temporizador = setTimeout(() => controlador.abort(), tiempoMaximo);

  try {
    const respuesta = await fetch(url, {
      signal: controlador.signal,
      cache: 'no-store',
      headers: { Accept: 'application/json' }
    });

    if (!respuesta.ok) {
      throw new Error(`El servicio respondió ${respuesta.status}.`);
    }

    const datos = await respuesta.json();
    if (!Array.isArray(datos) || datos.length === 0) {
      throw new Error('El catálogo llegó vacío.');
    }

    return datos
      .map(normalizarCodigo)
      .sort((a, b) => a.code - b.code);
  } finally {
    clearTimeout(temporizador);
  }
}

/**
 * Consulta el catálogo real del servicio.
 *
 * Estrategia:
 * 1. GET /codes.json al servicio en Render (fuente principal).
 * 2. Si el navegador lo bloquea por CORS, se lee el mismo codes.json desde el
 *    repositorio de GitHub de HTTPS-craft (que sí permite CORS).
 * 3. Si nada responde, se usa el catálogo local para no dejar la página vacía.
 *
 * @param {{ tiempoMaximo?: number }} [opciones]
 * @returns {Promise<{ codigos: Array, origen: 'remoto'|'local', fuente: 'api'|'github'|'local', error: Error|null }>}
 */
export async function listarCodigosHttp({ tiempoMaximo = 6000 } = {}) {
  let errorApi = null;

  try {
    const codigos = await descargarCatalogo(`${HTTP_CRAFT_URL}/codes.json`, tiempoMaximo);
    return { codigos, origen: 'remoto', fuente: 'api', error: null };
  } catch (error) {
    errorApi = error instanceof Error ? error : new Error('No se pudo leer el catálogo de la API.');
  }

  try {
    const codigos = await descargarCatalogo(`${URL_RESPALDO}/codes.json`, tiempoMaximo);
    return { codigos, origen: 'remoto', fuente: 'github', error: errorApi };
  } catch (error) {
    return {
      codigos: obtenerCatalogoLocal(),
      origen: 'local',
      fuente: 'local',
      error: error instanceof Error ? error : errorApi
    };
  }
}
