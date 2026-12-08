import { pedir } from './api.js';

/** GET /api/productos -> lista de productos (público). */
export function listarProductos() {
    return pedir('/api/productos', { token: null });
}

/** POST /api/productos -> requiere token de administrador. */
export function crearProducto(datos) {
    return pedir('/api/productos', { metodo: 'POST', cuerpo: datos });
}

/** PUT /api/productos/{id} -> requiere token de administrador. */
export function actualizarProducto(id, datos) {
    return pedir(`/api/productos/${id}`, { metodo: 'PUT', cuerpo: datos });
}

/** DELETE /api/productos/{id} -> requiere token de administrador. */
export function eliminarProducto(id) {
    return pedir(`/api/productos/${id}`, { metodo: 'DELETE' });
}
