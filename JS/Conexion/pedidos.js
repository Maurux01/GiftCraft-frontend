import { pedir } from './api.js';

/** GET /api/pedidos -> lista de pedidos (requiere token de administrador). */
export function listarPedidos() {
    return pedir('/api/pedidos');
}
