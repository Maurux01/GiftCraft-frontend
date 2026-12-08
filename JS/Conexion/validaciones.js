const FORMATO_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FORMATO_TELEFONO = /^[0-9]{10}$/;
const FORMATO_COLOR = /^#[0-9a-f]{6}$/i;

function validarCorreo(correo, errores) {
    if (!correo.trim()) errores.correo = 'El correo es obligatorio';
    else if (!FORMATO_CORREO.test(correo.trim())) errores.correo = 'El correo no tiene un formato válido';
    else if (correo.trim().length > 100) errores.correo = 'El correo no puede pasar de 100 caracteres';
}

export function validarRegistro({ nombre, telefono, correo, contrasena }) {
    const errores = {};

    if (!nombre.trim()) errores.nombre = 'El nombre es obligatorio';
    else if (nombre.trim().length > 50) errores.nombre = 'El nombre no puede pasar de 50 caracteres';

    if (!telefono.trim()) errores.telefono = 'El teléfono es obligatorio';
    else if (!FORMATO_TELEFONO.test(telefono.trim())) errores.telefono = 'El teléfono debe tener exactamente 10 dígitos';

    validarCorreo(correo, errores);

    if (!contrasena) errores.contrasena = 'La contraseña es obligatoria';
    else if (contrasena.length < 8 || contrasena.length > 72) {
        errores.contrasena = 'La contraseña debe tener entre 8 y 72 caracteres';
    }

    return errores;
}

export function validarIngreso({ correo, contrasena }) {
    const errores = {};

    if (!correo.trim()) errores.correo = 'El correo es obligatorio';
    else if (!FORMATO_CORREO.test(correo.trim())) errores.correo = 'El correo no tiene un formato válido';

    if (!contrasena) errores.contrasena = 'La contraseña es obligatoria';
    else if (contrasena.length > 72) errores.contrasena = 'La contraseña no puede pasar de 72 caracteres';

    return errores;
}

export function validarProducto({ nombre, categoria, descripcion, precio, colores, tamanios, imagen }) {
    const errores = {};

    if (!nombre.trim()) errores.nombre = 'El nombre es obligatorio';
    else if (nombre.trim().length > 50) errores.nombre = 'El nombre no puede pasar de 50 caracteres';

    if (!['plantas', 'animales'].includes(String(categoria).trim().toLowerCase())) {
        errores.categoria = 'La categoría debe ser Plantas o Animales';
    }

    if (!descripcion.trim()) errores.descripcion = 'La descripción es obligatoria';
    else if (descripcion.trim().length > 100) errores.descripcion = 'La descripción no puede pasar de 100 caracteres';

    const precioNumero = Number(precio);
    if (String(precio).trim() === '') errores.precio = 'El precio es obligatorio';
    else if (!Number.isInteger(precioNumero) || precioNumero <= 0) {
        errores.precio = 'El precio debe ser un entero mayor que cero';
    } else if (precioNumero > 99999999) {
        errores.precio = 'El precio no puede pasar de 99.999.999';
    }

    const listaColores = Array.isArray(colores) ? colores : [];
    if (listaColores.length === 0) errores.colores = 'Agrega al menos un color';
    else if (!listaColores.every(color => FORMATO_COLOR.test(String(color).trim()))) {
        errores.colores = 'Cada color debe ser HEX de 6 dígitos, por ejemplo #ff0000';
    }

    const listaTamanios = Array.isArray(tamanios) ? tamanios : [];
    if (listaTamanios.length === 0) errores.tamanios = 'Selecciona al menos un tamaño';
    else if (!listaTamanios.every(tamanio => ['S', 'M', 'L'].includes(String(tamanio).trim()))) {
        errores.tamanios = 'Los tamaños válidos son S, M y L';
    }

    if (!String(imagen || '').trim()) errores.imagen = 'La imagen es obligatoria';

    return errores;
}
