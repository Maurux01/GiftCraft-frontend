import { registrarUsuario } from '../Conexion/usuarios.js';
import { ErrorApi } from '../Conexion/api.js';
import { validarRegistro } from '../Conexion/validaciones.js';

const CAMPOS_ERROR = {
    nombre: 'campoVacio',
    telefono: 'campoNumero',
    correo: 'campoMensaje',
    contrasena: 'campoContraseña'
};

document.addEventListener("DOMContentLoaded", () => {
    // --- ALTERNAR PESTAÑAS (TABS) ---
    const tabs = document.querySelectorAll('.mc-tab');
    const fLogin = document.getElementById('mcFormLogin');
    const fReg = document.getElementById('mcFormRegister');
    const footerLogin = document.getElementById('mcFooterLogin');
    const footerReg = document.getElementById('mcFooterRegister');

    function showTab(name) {
        tabs.forEach(t => t.classList.toggle('active', t.dataset.tab === name));

        if (name === 'login') {
            fLogin.classList.add('active');
            fReg.classList.remove('active');
            if (footerLogin) footerLogin.style.display = 'block';
            if (footerReg) footerReg.style.display = 'none';
        } else {
            fReg.classList.add('active');
            fLogin.classList.remove('active');
            if (footerLogin) footerLogin.style.display = 'none';
            if (footerReg) footerReg.style.display = 'block';
        }
    }

    tabs.forEach(t => {
        t.addEventListener('click', () => showTab(t.dataset.tab));
    });

    const linkToRegister = document.getElementById('mcToRegister');
    const linkToLogin = document.getElementById('mcToLogin');

    if (linkToRegister) {
        linkToRegister.addEventListener('click', (e) => {
            e.preventDefault();
            showTab('register');
        });
    }

    if (linkToLogin) {
        linkToLogin.addEventListener('click', (e) => {
            e.preventDefault();
            showTab('login');
        });
    }

    // --- VISIBILIDAD DE CONTRASEÑAS (ÍCONO DE OJO) ---
    const togglePassword = (inputId, iconId) => {
        const input = document.getElementById(inputId);
        const icon = document.getElementById(iconId);
        if (input && icon) {
            icon.addEventListener('click', () => {
                const type = input.getAttribute('type') === 'password' ? 'text' : 'password';
                input.setAttribute('type', type);
                icon.classList.toggle('bi-eye');
                icon.classList.toggle('bi-eye-slash');
            });
        }
    };

    togglePassword('mc-pass', 'togglePassLogin');
    togglePassword('mc-reg-pass', 'togglePassReg');
    togglePassword('mc-reg-pass-confirm', 'togglePassRegConfirm');

    // --- VALIDACIÓN, REGISTRO EN LA API Y CAPTURA DE DATOS ---
    const formUser = document.getElementById("mcFormRegister");

    if (formUser) {
        formUser.addEventListener("submit", async (evento) => {
            evento.preventDefault();

            limpiarErrores();

            const nombre = document.getElementById("mc-reg-name").value;
            const celular = document.getElementById("mc-reg-phone").value;
            const correo = document.getElementById("mc-reg-email").value;
            const pass = document.getElementById("mc-reg-pass").value;
            const passConfirm = document.getElementById("mc-reg-pass-confirm").value;

            const errores = validarRegistro({ nombre, telefono: celular, correo, contrasena: pass });
            if (!pass || pass !== passConfirm) {
                errores.contrasena = !pass
                    ? "La contraseña es obligatoria"
                    : "¡Las contraseñas no coinciden. Revísalas!";
            }

            const errorContrasenia = esContraseniaDebil(pass);
            if (!errores.contrasena && errorContrasenia) errores.contrasena = errorContrasenia;

            if (Object.keys(errores).length > 0) {
                mostrarErroresDeCampo(errores);
                enfocarPrimerError(errores);
                return;
            }

            const boton = formUser.querySelector('button[type="submit"]');
            const textoOriginal = boton ? boton.textContent : '';
            if (boton) {
                boton.disabled = true;
                boton.textContent = "Creando cuenta...";
            }

            try {
                await registrarUsuario({
                    nombre,
                    telefono: celular,
                    correo,
                    contrasena: pass
                });

                formUser.reset();
                const mensajeExito = document.getElementById("MensajeError");
                mensajeExito.style.color = "#5e8a3a";
                mensajeExito.textContent = "¡Cuenta creada con éxito!";

                const correoIngresado = correo.trim().toLowerCase();
                const inputLogin = document.getElementById("mc-user");
                if (inputLogin) inputLogin.value = correoIngresado;

                const continuarAlLogin = () => {
                    mensajeExito.textContent = "";
                    mensajeExito.style.color = "";
                    showTab('login');
                };

                if (typeof Swal !== "undefined") {
                    Swal.fire({
                        icon: "success",
                        title: "¡Registro completado!",
                        text: "Tu cuenta se creó correctamente. Ya puedes iniciar sesión.",
                        confirmButtonText: "Continuar"
                    }).then(continuarAlLogin);
                } else {
                    window.alert("¡Registro completado! Tu cuenta se creó correctamente.");
                    continuarAlLogin();
                }
            } catch (error) {
                mostrarErrorDeApi(error);
            } finally {
                if (boton) {
                    boton.disabled = false;
                    boton.textContent = textoOriginal;
                }
            }
        });
    }
});

function limpiarErrores() {
    Object.values(CAMPOS_ERROR).forEach(id => {
        const el = document.getElementById(id);
        if (el) el.textContent = "";
    });

    const general = document.getElementById("MensajeError");
    if (general) {
        general.textContent = "";
        general.style.color = "";
    }
}

function mostrarErroresDeCampo(errores) {
    Object.entries(errores).forEach(([campo, mensaje]) => {
        const id = CAMPOS_ERROR[campo];
        const el = id ? document.getElementById(id) : null;
        if (el) el.textContent = mensaje;
    });
}

function enfocarPrimerError(errores) {
    const orden = [
        ['nombre', 'mc-reg-name'],
        ['telefono', 'mc-reg-phone'],
        ['correo', 'mc-reg-email'],
        ['contrasena', 'mc-reg-pass']
    ];

    const encontrado = orden.find(([campo]) => errores[campo]);
    if (encontrado) document.getElementById(encontrado[1])?.focus();
}

function mostrarErrorDeApi(error) {
    if (!(error instanceof ErrorApi)) {
        console.error(error);
        mostrarMensajeGeneral("Ocurrió un error inesperado. Intenta de nuevo.");
        return;
    }

    if (error.campos && Object.keys(error.campos).length > 0) {
        mostrarErroresDeCampo(error.campos);
        enfocarPrimerError(error.campos);
    }

    if (error.status === 409) {
        const campoCorreo = document.getElementById("campoMensaje");
        if (campoCorreo) campoCorreo.textContent = "¡Este correo electrónico ya está registrado. Inicia sesión!";
        document.getElementById("mc-reg-email")?.focus();
        return;
    }

    if (error.status === 0) {
        mostrarMensajeGeneral(error.message);
        return;
    }

    if (error.status === 400 && Object.keys(error.campos || {}).length > 0) {
        mostrarMensajeGeneral("Revisa los datos marcados en rojo.");
        return;
    }

    mostrarMensajeGeneral(error.message || "No se pudo crear la cuenta.");
}

function mostrarMensajeGeneral(mensaje) {
    const general = document.getElementById("MensajeError");
    if (!general) return;
    general.style.color = "#b02a37";
    general.textContent = mensaje;
}

// Función para verificar si la contraseña es débil o común
function esContraseniaDebil(password) {
    const contraseniasProhibidas = [
        "123456", "12345678", "123456789", "12345",
        "abcdef", "qwerty", "password", "contraseña",
        "admin", "111111", "000000"
    ];

    if (contraseniasProhibidas.includes(String(password).toLowerCase())) {
        return "¡Esta contraseña es demasiado común y fácil de adivinar! Elige otra.";
    }

    const caracteresRepetidos = /^(.)\1+$/;
    if (caracteresRepetidos.test(password)) {
        return "La contraseña no puede estar formada por un solo carácter repetido.";
    }

    if (password.length < 8) {
        return "La contraseña debe tener al menos 8 caracteres.";
    }
    return null;
}
