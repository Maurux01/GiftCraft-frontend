import { pedir } from './api.js';

/** POST /registro -> crea el usuario en el backend. */
export function registrarUsuario({ nombre, telefono, correo, contrasena }) {
    return pedir('/registro', {
        metodo: 'POST',
        token: null,
        cuerpo: {
            nombre: nombre.trim(),
            telefono: telefono.trim(),
            correo: correo.trim().toLowerCase(),
            contrasena
        }
    });
}

/** POST /login -> devuelve { token }. */
export function iniciarSesion({ correo, contrasena }) {
    return pedir('/login', {
        metodo: 'POST',
        token: null,
        cuerpo: {
            correo: correo.trim().toLowerCase(),
            contrasena
        }
    });
}

/** GET /api/usuarios/{id} -> perfil del usuario autenticado. */
export function consultarUsuario(id, token) {
    return pedir(`/api/usuarios/${id}`, { token });
}
