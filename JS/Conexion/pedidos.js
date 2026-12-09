import { pedir } from './api.js';

/**
 * GET /api/pedidos -> lista de pedidos del usuario autenticado.
 * Un administrador recibe todos los pedidos; un cliente solo los suyos.
 */
export function listarPedidos() {
    return pedir('/api/pedidos');
}

/**
 * POST /api/pedidos -> registra un pedido para el usuario autenticado.
 * El backend calcula precios, subtotal, envío y total.
 */
export function crearPedido(datos) {
    return pedir('/api/pedidos', { metodo: 'POST', cuerpo: datos });
}
