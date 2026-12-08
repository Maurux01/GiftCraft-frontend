import { iniciarSesion, consultarUsuario } from '../Conexion/usuarios.js';
import { ErrorApi } from '../Conexion/api.js';
import { validarIngreso } from '../Conexion/validaciones.js';
import { guardarToken, usuarioActual, guardarSesion } from '../Conexion/sesion.js';

document.addEventListener("DOMContentLoaded", () => {
    const formLogin = document.getElementById("mcFormLogin");
    const inputCorreo = document.getElementById("mc-user");
    const inputPass = document.getElementById("mc-pass");
    const errorLogin = document.getElementById("errorLogin");

    if (!formLogin) return;

    formLogin.addEventListener("submit", async (evento) => {
        evento.preventDefault();

        if (errorLogin) {
            errorLogin.textContent = "";
            errorLogin.style.color = "";
        }

        const correo = inputCorreo.value.trim().toLowerCase();
        const password = inputPass.value;
        const errores = validarIngreso({ correo, contrasena: password });

        if (Object.keys(errores).length > 0) {
            mostrarError(errores.correo || errores.contrasena);
            return;
        }

        const boton = formLogin.querySelector('button[type="submit"]');
        const textoOriginal = boton ? boton.textContent : '';
        if (boton) {
            boton.disabled = true;
            boton.textContent = "Ingresando...";
        }

        try {
            const respuesta = await iniciarSesion({ correo, contrasena: password });
            const token = respuesta?.token;
            if (!token) throw new ErrorApi(500, "La API no devolvió un token de sesión.");

            guardarToken(token);

            const datosToken = usuarioActual();
            if (!datosToken) {
                throw new ErrorApi(401, "El token recibido no es válido. Intenta iniciar sesión de nuevo.");
            }

            // El login solo devuelve el token; consultamos el perfil para mostrar
            // el nombre real y conocer el rol definitivo que asignó el backend.
            let perfil = null;
            try {
                perfil = await consultarUsuario(datosToken.id, token);
            } catch (errorPerfil) {
                if (errorPerfil instanceof ErrorApi && errorPerfil.status === 401) throw errorPerfil;
                console.warn("No se pudo consultar el perfil del usuario:", errorPerfil);
            }

            const rol = String(perfil?.rol || datosToken.rol || 'CLIENTE').toLowerCase();
            const nombre = perfil?.nombre || correo.split('@')[0];

            const sesionActiva = {
                id: perfil?.id ?? datosToken.id,
                name: nombre,
                nombre,
                email: perfil?.correo || correo,
                correo: perfil?.correo || correo,
                phone: perfil?.telefono || "",
                telefono: perfil?.telefono || "",
                rol,
                rolApi: String(perfil?.rol || datosToken.rol || 'CLIENTE').toUpperCase(),
                loginAt: new Date().toISOString()
            };

            guardarSesion(sesionActiva);
            formLogin.reset();

            if (errorLogin) {
                errorLogin.style.color = "#5e8a3a";
                errorLogin.textContent = `¡Hola, ${sesionActiva.name}! Redirigiendo...`;
            }

            const destino = rol === 'admin'
                ? "../Admin/Dashboard.html"
                : "../productos.html";

            const redirigir = () => {
                window.location.href = destino;
            };

            if (typeof Swal !== "undefined") {
                Swal.fire({
                    icon: "success",
                    title: "¡Inicio de sesión exitoso!",
                    text: `Bienvenido, ${sesionActiva.name}.`,
                    confirmButtonText: "Continuar"
                }).then(redirigir);
            } else {
                window.alert(`¡Inicio de sesión exitoso! Bienvenido, ${sesionActiva.name}.`);
                redirigir();
            }
        } catch (error) {
            if (error instanceof ErrorApi) {
                if (error.status === 401) mostrarError("¡Correo o contraseña incorrectos!");
                else if (error.status === 0) mostrarError(error.message);
                else mostrarError(error.message || "No se pudo iniciar sesión.");
            } else {
                console.error(error);
                mostrarError("Ocurrió un error inesperado. Intenta de nuevo.");
            }

            inputPass.value = "";
            inputPass.focus();
        } finally {
            if (boton) {
                boton.disabled = false;
                boton.textContent = textoOriginal;
            }
        }
    });
});

function mostrarError(mensaje) {
    const errorLogin = document.getElementById("errorLogin");
    if (!errorLogin) return;
    errorLogin.style.color = "";
    errorLogin.textContent = mensaje;
}
