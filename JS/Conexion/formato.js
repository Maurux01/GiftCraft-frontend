const pesos = new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0
});

export function formatoPrecio(valor) {
    const numero = Number(valor);
    return Number.isFinite(numero) ? pesos.format(numero) : pesos.format(0);
}

export function escapar(texto) {
    const div = document.createElement('div');
    div.textContent = texto ?? '';
    return div.innerHTML;
}
