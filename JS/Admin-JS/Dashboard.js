import {
    listarProductos,
    crearProducto as crearProductoApi,
    actualizarProducto as actualizarProductoApi,
    eliminarProducto as eliminarProductoApi
} from '../Conexion/productos.js';
import { listarPedidos } from '../Conexion/pedidos.js';
import { ErrorApi } from '../Conexion/api.js';
import { leerToken } from '../Conexion/sesion.js';
import { irAErrorHttp } from '../Conexion/errorHttp.js';

const CLAVE_PEDIDOS_ELIMINADOS = "pedidosEliminadosGiftcraft";
const CLAVE_PEDIDOS_OCULTOS = "pedidosOcultosGiftcraft";
const CLAVE_PEDIDOS_FECHAS = "pedidosFechasGiftcraft";
const COLORES_POR_DEFECTO = ["#ff0000", "#00ff00", "#0000ff"];
const MAX_COLORES = 5;
const REGEX_HEX = /^#[0-9a-f]{6}$/i;
const MODO_PRUEBA = false;

// Imágenes exactas por color que se están editando en el formulario
let imagenesPorColorForm = {};
let contadorInputsImagenColor = 0;

// Estado de la lista de pedidos (se llena desde GET /api/pedidos)
let pedidosCache = [];
let mostrandoPapelera = false;

let productosCacheMemoria = [];

// localStorage para gestionar pedidos solo en el navegador (no toca backend/BD)
function leerListaLocal(clave) {
    try {
        const valor = JSON.parse(localStorage.getItem(clave));
        return Array.isArray(valor) ? valor.map(String) : [];
    } catch {
        return [];
    }
}

function guardarListaLocal(clave, ids) {
    localStorage.setItem(clave, JSON.stringify(Array.from(new Set(ids.map(String)))));
}

function leerIdsEliminados() {
    return leerListaLocal(CLAVE_PEDIDOS_ELIMINADOS);
}

function leerIdsOcultos() {
    return leerListaLocal(CLAVE_PEDIDOS_OCULTOS);
}

function leerFechasPedidos() {
    try {
        const valor = JSON.parse(localStorage.getItem(CLAVE_PEDIDOS_FECHAS));
        return valor && typeof valor === "object" ? valor : {};
    } catch {
        return {};
    }
}

function guardarFechasPedidos(fechas) {
    localStorage.setItem(CLAVE_PEDIDOS_FECHAS, JSON.stringify(fechas));
}

// Guarda la fecha la primera vez que el dashboard ve un pedido
function obtenerFechaPedido(pedido) {
    const fechas = leerFechasPedidos();
    const clave = String(pedido.id);
    if (!fechas[clave]) {
        fechas[clave] = new Date().toISOString();
        guardarFechasPedidos(fechas);
    }
    return fechas[clave];
}

function formatearFecha(iso) {
    const fecha = new Date(iso);
    if (Number.isNaN(fecha.getTime())) return "";
    return fecha.toLocaleString("es-CO", {
        day: "2-digit", month: "short", year: "numeric",
        hour: "2-digit", minute: "2-digit"
    });
}

document.addEventListener("DOMContentLoaded", () => {

    const sesion = obtenerSesionActiva();
    const token = leerToken();

    if (!MODO_PRUEBA && (!sesion || !token)) {
        // Sin sesión no se entra al panel: se muestra el error 401 de HTTPS-craft.
        irAErrorHttp(401);
        return;
    }

    if (!MODO_PRUEBA && sesion && String(sesion.rol).toLowerCase() !== "admin") {
        // Hay sesión, pero no es administrador.
        irAErrorHttp(403);
        return;
    }

    const formProducto = document.getElementById("formProducto");
    const modalElement = document.getElementById("modalAgregarProducto");

    const btnVerProductos = document.getElementById("btnVerProductos");
    if (btnVerProductos) btnVerProductos.addEventListener("click", alternarProductos);

    const btnVerPedidos = document.getElementById("btnVerPedidos");
    if (btnVerPedidos) btnVerPedidos.addEventListener("click", alternarPedidos);

    const btnPapelera = document.getElementById("btnPapelera");
    if (btnPapelera) btnPapelera.addEventListener("click", alternarPapelera);

    const btnVaciarPapelera = document.getElementById("btnVaciarPapelera");
    if (btnVaciarPapelera) btnVaciarPapelera.addEventListener("click", vaciarPapelera);

    const btnCerrarPapelera = document.getElementById("btnCerrarPapelera");
    if (btnCerrarPapelera) btnCerrarPapelera.addEventListener("click", salirPapelera);

    const listaPedidos = document.getElementById("listaPedidosContainer");
    if (listaPedidos) listaPedidos.addEventListener("click", manejarAccionPedido);

    // Selector de color: abre directamente en formato HEX
    if (window.Coloris) {
        Coloris({
            el: ".input-color",
            format: "hex",
            formatToggle: false,
            alpha: false,
            wrap: false,
            themeMode: "light"
        });
    }

    // Botón + para agregar un color
    document.getElementById("btnAgregarColor").addEventListener("click", () => {
        const cantidadColores = document.querySelectorAll(
            "#contenedorColores .color-item"
        ).length;

        if (cantidadColores >= MAX_COLORES) {
            Swal.fire({
                icon: "info",
                title: "Límite de colores alcanzado",
                text: `Solo puedes agregar un máximo de ${MAX_COLORES} colores por producto.`,
                confirmButtonText: "Entendido"
            });
            return;
        }
        agregarInputColor("#000000");
    });

    // Al cerrar el modal se deja el formulario limpio (evita datos viejos de una edición)
    modalElement.addEventListener("hidden.bs.modal", reiniciarFormulario);

    // Limpia el error de un campo cuando el usuario lo corrige
    formProducto.addEventListener("input", (e) => {
        if (e.target.classList.contains("is-invalid")) e.target.classList.remove("is-invalid");
    });
    ["sizeS", "sizeM", "sizeL"].forEach(id => {
        document.getElementById(id).addEventListener("change", () => {
            document.getElementById("errorTamanios").classList.add("d-none");
        });
    });

    reiniciarFormulario();
    cargarProductos();

    formProducto.addEventListener("submit", async (e) => {
        e.preventDefault();

        const idEditando = document.getElementById("productoId").value;
        const inputNombre = document.getElementById("nombreProducto");
        const inputDescripcion = document.getElementById("descripcionProducto");
        const inputPrecio = document.getElementById("precioProducto");

        const nombre = inputNombre.value.trim();
        const categoria = document.getElementById("categoriaProducto").value;
        const descripcion = inputDescripcion.value.trim();
        const precioTexto = inputPrecio.value.trim();

        const colores = Array.from(document.querySelectorAll("#contenedorColores .input-color"))
            .map(input => input.value.trim().toLowerCase());

        const tamanios = [];
        if (document.getElementById("sizeS").checked) tamanios.push("S");
        if (document.getElementById("sizeM").checked) tamanios.push("M");
        if (document.getElementById("sizeL").checked) tamanios.push("L");

        const productos = leerProductosCache();
        const productoExistente = idEditando
            ? productos.find(p => String(p.id) === String(idEditando))
            : null;

        // ---------- Validaciones ----------
        let valido = true;

        if (!nombre || nombre.length > 50) {
            inputNombre.classList.add("is-invalid");
            valido = false;
        }
        if (!descripcion || descripcion.length > 100) {
            inputDescripcion.classList.add("is-invalid");
            valido = false;
        }

        // Precio: solo enteros (sin puntos ni letras) mayores a 0
        const precio = Number(precioTexto);
        if (!/^\d+$/.test(precioTexto) || !Number.isSafeInteger(precio) || precio <= 0 || precio > 99999999) {
            inputPrecio.classList.add("is-invalid");
            valido = false;
        }

        if (tamanios.length === 0) {
            document.getElementById("errorTamanios").classList.remove("d-none");
            valido = false;
        }

        const coloresValidos = colores.length > 0 && colores.every(c => REGEX_HEX.test(c));
        document.getElementById("errorColores").classList.toggle("d-none", coloresValidos);
        if (!coloresValidos) valido = false;

        // La imagen del primer color es obligatoria
        const primerColor = colores[0];
        const imagenPrimerColor = imagenesPorColorForm[primerColor];

        const imagenValida = Boolean(
            primerColor &&
            typeof imagenPrimerColor === "string" &&
            imagenPrimerColor.startsWith("data:image/")
        );

        document.getElementById("errorImagenColor")
            ?.classList.toggle("d-none", imagenValida);

        if (!imagenValida) {
            valido = false;

            Swal.fire({
                icon: "warning",
                title: "Falta la imagen principal",
                text: "Debes subir una imagen para el primer color del producto.",
                confirmButtonText: "Entendido"
            });
        }

        if (!valido) return;

        // Todas las imágenes se guardan asociadas a su color.
        const imagenesPorColor = {};

        colores.forEach(color => {
            const fotoColor = imagenesPorColorForm[color];

            if (
                REGEX_HEX.test(color) &&
                typeof fotoColor === "string" &&
                fotoColor.startsWith("data:image/")
            ) {
                imagenesPorColor[color] = fotoColor;
            }
        });

        // Se conserva la imagen del primer color como imagen principal.
        // Todas las imágenes viajan dentro del campo "imagen".
        const imagenBase64 = imagenesPorColor[primerColor];

        const imagenEmpaquetada = JSON.stringify({
            formato: "giftcraft-imagenes-v1",
            imagenPrincipal: imagenBase64,
            imagenesPorColor
        });

        // ---------- Guardar en la API ----------
        const botonGuardar = document.querySelector('button[form="formProducto"]');
        const textoOriginal = botonGuardar ? botonGuardar.textContent : "";

        if (botonGuardar) {
            botonGuardar.disabled = true;
            botonGuardar.textContent = idEditando ? "Actualizando..." : "Guardando...";
        }

        try {
            const datos = {
                nombre,
                categoria,
                descripcion,
                precio,
                colores,
                tamanios,
                imagen: imagenEmpaquetada
            };

            let guardado;

            if (MODO_PRUEBA) {
                // Simula la respuesta del backend
                guardado = {
                    ...datos,
                    id: idEditando ? Number(idEditando) : Date.now()
                };
            } else {
                guardado = idEditando
                    ? await actualizarProductoApi(idEditando, datos)
                    : await crearProductoApi(datos);
            }

            actualizarCacheConProducto(guardado, idEditando);

            const modal = bootstrap.Modal.getInstance(modalElement);
            if (modal) modal.hide();
            reiniciarFormulario();
            await cargarProductos();

            Swal.fire({
                icon: "success",
                title: idEditando ? "¡Producto actualizado con éxito!" : "¡Producto guardado con éxito!",
                confirmButtonText: "Aceptar"
            });
        } catch (error) {
            mostrarErrorProducto(error);
        } finally {
            if (botonGuardar) {
                botonGuardar.disabled = false;
                botonGuardar.textContent = textoOriginal;
            }
        }
    });
});

// ---------- Colores ----------
function agregarInputColor(valor) {
    const contenedor = document.getElementById("contenedorColores");
    const btnAgregar = document.getElementById("btnAgregarColor");

    const item = document.createElement("div");
    item.className = "color-item";

    // Selector de color
    const input = document.createElement("input");
    input.type = "text";
    input.className = "input-color";
    input.value = valor;
    input.maxLength = 7;
    input.setAttribute("aria-label", "Seleccionar color en formato HEX");

    pintarMuestra(input);

    // Imagen asociada al color
    const idImagen = `imagenColor${++contadorInputsImagenColor}`;

    const inputImagen = document.createElement("input");
    inputImagen.type = "file";
    inputImagen.id = idImagen;
    inputImagen.accept = "image/png, image/jpeg";
    inputImagen.className = "d-none";

    const preview = document.createElement("img");
    preview.className = "imagen-color-preview";
    preview.alt = `Imagen para el color ${valor}`;

    const etiquetaImagen = document.createElement("label");
    etiquetaImagen.htmlFor = idImagen;
    etiquetaImagen.className = "btn-subir-imagen-color";
    etiquetaImagen.textContent = "Subir foto";

    const colorInicial = valor.trim().toLowerCase();

    if (imagenesPorColorForm[colorInicial]) {
        preview.src = imagenesPorColorForm[colorInicial];
        preview.classList.remove("d-none");
        etiquetaImagen.textContent = "Cambiar foto";
    } else {
        preview.classList.add("d-none");
    }

    // Cambiar la imagen del color
    inputImagen.addEventListener("change", async () => {
        const archivo = inputImagen.files?.[0];
        if (!archivo) return;

        const error = document.getElementById("errorImagenColor");

        if (!validarImagenColor(archivo)) {
            inputImagen.value = "";
            error?.classList.remove("d-none");

            Swal.fire({
                icon: "error",
                title: "Imagen no válida",
                text: "Selecciona una imagen en formato JPG o PNG."
            });
            return;
        }

        try {
            const dataUrl = await leerArchivoComoDataUrl(archivo);
            const colorActual = input.value.trim().toLowerCase();

            imagenesPorColorForm[colorActual] = dataUrl;

            preview.src = dataUrl;
            preview.classList.remove("d-none");
            etiquetaImagen.textContent = "Cambiar foto";

            error?.classList.add("d-none");
        } catch (errorLectura) {
            console.error("Error al leer la imagen:", errorLectura);
        }
    });

    // Si cambia el color, conserva la imagen asociada y actualiza su clave
    let colorAnterior = colorInicial;

    const actualizarColor = () => {
        pintarMuestra(input);

        const nuevoColor = input.value.trim().toLowerCase();

        if (colorAnterior !== nuevoColor) {
            if (imagenesPorColorForm[colorAnterior]) {
                if (!imagenesPorColorForm[nuevoColor]) {
                    imagenesPorColorForm[nuevoColor] =
                        imagenesPorColorForm[colorAnterior];
                }

                delete imagenesPorColorForm[colorAnterior];
            }

            colorAnterior = nuevoColor;
        }

        document.getElementById("errorColores").classList.add("d-none");
    };

    input.addEventListener("input", actualizarColor);
    input.addEventListener("change", actualizarColor);

    // Evita editar manualmente el código HEX
    input.addEventListener("keydown", (e) => {
        if (e.key !== "Tab") e.preventDefault();
    });

    // Eliminar color
    const btnQuitar = document.createElement("button");
    btnQuitar.type = "button";
    btnQuitar.className = "btn-quitar-color";
    btnQuitar.title = "Eliminar color";
    btnQuitar.setAttribute("aria-label", "Eliminar color");
    btnQuitar.textContent = "−";

    btnQuitar.addEventListener("click", () => {
        delete imagenesPorColorForm[input.value.trim().toLowerCase()];
        item.remove();
    });

    item.append(
        input,
        inputImagen,
        preview,
        etiquetaImagen,
        btnQuitar
    );

    contenedor.insertBefore(item, btnAgregar);
}

// Aplica el color elegido al círculo
function pintarMuestra(input) {
    const valor = input.value.trim();
    if (REGEX_HEX.test(valor)) {
        input.style.backgroundColor = valor;
        input.title = valor;
    }
}

function establecerColores(lista) {
    document.querySelectorAll("#contenedorColores .color-item").forEach(el => el.remove());
    lista.forEach(color => agregarInputColor(color));
}

// Códigos HEX válidos y únicos que hay ahora mismo en el formulario
function coloresActualesForm() {
    const vistos = new Set();
    return Array.from(document.querySelectorAll("#contenedorColores .input-color"))
        .map(input => input.value.trim().toLowerCase())
        .filter(color => {
            if (!REGEX_HEX.test(color) || vistos.has(color)) return false;
            vistos.add(color);
            return true;
        });
}

// ---------- Utilidades ----------
// Imágenes por color: JPG/PNG sin límite de tamaño
function validarImagenColor(archivo) {
    return ["image/jpeg", "image/png"].includes(archivo.type);
}

function reiniciarFormulario() {
    const form = document.getElementById("formProducto");
    form.reset();
    imagenesPorColorForm = {};
    document.getElementById("productoId").value = "";
    form.querySelectorAll(".is-invalid").forEach(el => el.classList.remove("is-invalid"));
    ["errorTamanios", "errorColores", "errorImagenColor"].forEach(id =>
        document.getElementById(id)?.classList.add("d-none"));
    establecerColores(COLORES_POR_DEFECTO);
}

// Convierte precios antiguos como "25.000" al número 25000
function convertirPrecio(valor) {
    if (typeof valor === "number") return valor;
    const soloDigitos = String(valor || "").replace(/\D/g, "");
    return soloDigitos ? Number(soloDigitos) : 0;
}


function extraerImagenesProducto(producto) {
    const imagenOriginal = producto?.imagen || "";

    try {
        const contenido = JSON.parse(imagenOriginal);

        if (contenido?.formato === "giftcraft-imagenes-v1") {
            return {
                imagenPrincipal: contenido.imagenPrincipal || "",
                imagenesPorColor: contenido.imagenesPorColor || {}
            };
        }
    } catch {
        // Los productos antiguos tienen una imagen normal, no un JSON.
    }

    return {
        imagenPrincipal: imagenOriginal,
        imagenesPorColor: producto?.imagenesPorColor || {}
    };
}

function capitalizar(texto) {
    const t = String(texto || "").trim().toLowerCase();
    return t.charAt(0).toUpperCase() + t.slice(1);
}

function escaparHTML(texto) {
    const div = document.createElement("div");
    div.textContent = texto ?? "";
    return div.innerHTML;
}

// ---------- Caché local (se sincroniza con la API) ----------
function leerProductosCache() {
    return productosCacheMemoria;
}

function guardarProductosCache(productos) {
    productosCacheMemoria = Array.isArray(productos)
        ? productos
        : [];
}

function normalizarProductoApi(producto) {
    const fotos = extraerImagenesProducto(producto);

    return {
        ...producto,
        id: Number(producto.id),
        precio: convertirPrecio(producto.precio),
        colores: Array.isArray(producto.colores)
            ? producto.colores.filter(Boolean)
            : [],
        tamanios: Array.isArray(producto.tamanios)
            ? producto.tamanios.filter(Boolean)
            : [],
        imagen: fotos.imagenPrincipal,
        imagenesPorColor: normalizarImagenesPorColor(fotos.imagenesPorColor)
    };
}

// Deja solo entradas válidas { "#rrggbb": "data:image/..." }
function normalizarImagenesPorColor(mapa) {
    if (!mapa || typeof mapa !== "object" || Array.isArray(mapa)) return {};
    const resultado = {};
    Object.entries(mapa).forEach(([color, imagen]) => {
        const hex = String(color || "").trim().toLowerCase();
        if (REGEX_HEX.test(hex) && typeof imagen === "string" && imagen) {
            resultado[hex] = imagen;
        }
    });
    return resultado;
}

function actualizarCacheConProducto(producto, idEditando) {
    const productos = leerProductosCache();
    const sinElAnterior = idEditando
        ? productos.filter(p => String(p.id) !== String(idEditando))
        : productos;
    sinElAnterior.push(normalizarProductoApi(producto));
    guardarProductosCache(sinElAnterior);
}

function leerArchivoComoDataUrl(archivo) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (event) => resolve(event.target.result);
        reader.onerror = () => reject(new Error("No se pudo leer la imagen seleccionada."));
        reader.readAsDataURL(archivo);
    });
}

function mostrarErrorProducto(error) {
    if (!(error instanceof ErrorApi)) {
        console.error(error);
        Swal.fire({
            icon: "error",
            title: "Error",
            text: "Ocurrió un error inesperado al guardar el producto.",
            confirmButtonText: "Aceptar"
        });
        return;
    }

    const campos = error.campos || {};
    const mapaInputs = {
        nombre: "nombreProducto",
        descripcion: "descripcionProducto",
        precio: "precioProducto"
    };

    Object.entries(campos).forEach(([campo, mensaje]) => {
        const id = mapaInputs[campo];
        if (id) document.getElementById(id)?.classList.add("is-invalid");
        if (campo === "colores") document.getElementById("errorColores")?.classList.remove("d-none");
        if (campo === "tamanios") document.getElementById("errorTamanios")?.classList.remove("d-none");
        if (campo === "imagen") document.getElementById("errorImagen")?.classList.remove("d-none");
        if (mensaje && campo === "categoria") console.warn("Categoría:", mensaje);
    });

    if (error.status === 401) {
        irAErrorHttp(401);
        return;
    }

    if (error.status === 403) {
        irAErrorHttp(403);
        return;
    }

    Swal.fire({
        icon: "error",
        title: "Error",
        text: error.message || "No se pudo guardar el producto.",
        confirmButtonText: "Aceptar"
    });
}

// ---------- Tabla ----------
async function cargarProductos() {
    const contenedor = document.getElementById("listaProductosContainer");
    if (!contenedor) return;

    contenedor.innerHTML = `<p class="text-center text-muted py-3 m-0">Cargando productos...</p>`;

    let productos = [];

    if (MODO_PRUEBA) {
        productos = leerProductosCache().map(normalizarProductoApi);
    } else {
        try {
            const respuesta = await listarProductos();

            productos = Array.isArray(respuesta)
                ? respuesta.map(normalizarProductoApi)
                : [];

            guardarProductosCache(productos);
        } catch (error) {
            console.error("No se pudieron cargar los productos desde la API:", error);

            contenedor.innerHTML = `
                <p class="text-center text-danger py-3 m-0">
                    No se pudieron cargar los productos. Verifica la conexión e inténtalo nuevamente.
                </p>
            `;

            return;
        }
    }

    contenedor.innerHTML = "";

    if (productos.length === 0) {
        contenedor.innerHTML = `<p class="text-center text-muted py-3 m-0">No hay productos registrados todavía.</p>`;
        return;
    }

    productos.forEach(producto => {
        const circulosColores = (producto.colores || []).map(color =>
            `<span class="rounded-circle shadow-sm" style="width: 16px; height: 16px; background-color: ${escaparHTML(color)}; display: inline-block;" title="${escaparHTML(color)}"></span>`
        ).join("");

        const badgesTamanios = (producto.tamanios || []).map(t =>
            `<span class="badge bg-light text-dark border rounded-circle d-flex align-items-center justify-content-center" style="width: 24px; height: 24px; font-size: 0.7rem;">${escaparHTML(t)}</span>`
        ).join("");

        const categoria = capitalizar(producto.categoria);
        const claseCategoria = categoria === "Plantas"
            ? "bg-success-subtle text-success border-success-subtle"
            : "bg-danger-subtle text-danger border-danger-subtle";

        const precio = convertirPrecio(producto.precio).toLocaleString("es-CO");

        const fila = document.createElement("div");
        fila.className = "row gx-3 align-items-center fila-producto";
        fila.innerHTML = `
            <div class="col-3 col-sm-2 col-lg-1">
                <img src="${escaparHTML(producto.imagen)}" alt="${escaparHTML(producto.nombre)}" class="rounded-3 shadow-sm img-producto">
            </div>
            <div class="col-9 col-sm-10 col-lg-2 fw-bold text-dark text-break">
                ${escaparHTML(producto.nombre)}
            </div>
            <div class="col-6 col-lg-1 dato-producto">
                <span class="etiqueta-movil d-lg-none">Categoría</span>
                <span class="badge ${claseCategoria} border rounded-pill px-2 py-1">${escaparHTML(categoria)}</span>
            </div>
            <div class="col-12 col-lg-3 text-muted small dato-producto descripcion-producto">
                <span class="etiqueta-movil d-lg-none">Descripción</span>
                <span class="text-truncate-lg">${escaparHTML(producto.descripcion)}</span>
            </div>
            <div class="col-6 col-lg-1 text-success fw-semibold text-nowrap dato-producto">
                <span class="etiqueta-movil d-lg-none">Precio</span>
                $ ${precio}
            </div>
            <div class="col-6 col-lg-2 dato-producto">
                <span class="etiqueta-movil d-lg-none">Colores</span>
                <div class="d-flex gap-1 align-items-center flex-wrap">${circulosColores}</div>
            </div>
            <div class="col-6 col-lg-1 dato-producto">
                <span class="etiqueta-movil d-lg-none">Tamaño</span>
                <div class="d-flex gap-1">${badgesTamanios}</div>
            </div>
            <div class="col-12 col-lg-1 text-end dato-producto">
                <div class="d-inline-flex gap-2">
                    <button type="button" class="btn btn-light btn-sm text-primary border shadow-sm rounded-3 btn-accion" title="Editar" onclick="prepararEdicion(${producto.id})">
                        <i class="bi bi-pencil"></i>
                    </button>
                    <button type="button" class="btn btn-light btn-sm text-danger border shadow-sm rounded-3 btn-accion" title="Eliminar" onclick="eliminarProducto(${producto.id})">
                        <i class="bi bi-trash"></i>
                    </button>
                </div>
            </div>
        `;
        contenedor.appendChild(fila);
    });
}

// Carga los datos del producto al formulario y abre el modal para editar
function prepararEdicion(id) {
    const productos = leerProductosCache();
    const producto = productos.find(prod => String(prod.id) === String(id));
    if (!producto) return;

    reiniciarFormulario();

    document.getElementById("productoId").value = producto.id;
    document.getElementById("nombreProducto").value = producto.nombre || "";
    document.getElementById("categoriaProducto").value = capitalizar(producto.categoria) || "Plantas";
    document.getElementById("descripcionProducto").value = producto.descripcion || "";
    document.getElementById("precioProducto").value = convertirPrecio(producto.precio) || "";

    const tamanios = producto.tamanios || [];
    document.getElementById("sizeS").checked = tamanios.includes("S");
    document.getElementById("sizeM").checked = tamanios.includes("M");
    document.getElementById("sizeL").checked = tamanios.includes("L");

    // Recupera las fotos exactas por color que ya tenía el producto
    // Recupera las imágenes que ya tenía el producto
    // Recupera las imágenes adicionales por color
    imagenesPorColorForm = { ...(producto.imagenesPorColor || {}) };

    const coloresProducto = producto.colores && producto.colores.length
        ? producto.colores
        : COLORES_POR_DEFECTO;

    const primerColor = coloresProducto[0].trim().toLowerCase();

    // La imagen principal corresponde al primer color.
    // Se carga en el formulario, pero no se duplica en imagenesPorColor.
    if (producto.imagen) {
        imagenesPorColorForm[primerColor] = producto.imagen;
    }

    establecerColores(coloresProducto);

    bootstrap.Modal.getOrCreateInstance(document.getElementById("modalAgregarProducto")).show();
}

// Elimina un producto en la API
async function eliminarProducto(id) {
    const resultado = await Swal.fire({
        icon: "warning",
        title: "Confirmar eliminación",
        text: "¿Estás seguro de que deseas eliminar este producto?",
        showCancelButton: true,
        confirmButtonText: "Sí, eliminar",
        cancelButtonText: "Cancelar",
        reverseButtons: true
    });
    if (!resultado.isConfirmed) return;

    try {
        if (MODO_PRUEBA) {
            const productos = leerProductosCache()
                .filter(prod => String(prod.id) !== String(id));

            guardarProductosCache(productos);
        } else {
            await eliminarProductoApi(id);

            const productos = leerProductosCache()
                .filter(prod => String(prod.id) !== String(id));

            guardarProductosCache(productos);
        }

        await cargarProductos();
    } catch (error) {
        mostrarErrorProducto(error);
    }
}

// ---------- Productos (toggle de la lista) ----------
// Muestra u oculta la tabla de productos y la refresca al abrirla
async function alternarProductos() {
    const seccion = document.getElementById("seccionProductos");
    const boton = document.getElementById("btnVerProductos");
    if (!seccion) return;

    const seMostrara = seccion.classList.contains("d-none");
    seccion.classList.toggle("d-none", !seMostrara);
    if (boton) boton.setAttribute("aria-expanded", String(seMostrara));

    if (seMostrara) {
        await cargarProductos();
        seccion.scrollIntoView({ behavior: "smooth", block: "start" });
    }
}

// ---------- Pedidos ----------
function formatearMoneda(valor) {
    return Number(valor || 0).toLocaleString("es-CO");
}

// Muestra u oculta la lista de pedidos y la carga desde la API al abrirla
async function alternarPedidos() {
    const seccion = document.getElementById("seccionPedidos");
    const boton = document.getElementById("btnVerPedidos");
    if (!seccion) return;

    const seMostrara = seccion.classList.contains("d-none");
    seccion.classList.toggle("d-none", !seMostrara);
    if (boton) boton.setAttribute("aria-expanded", String(seMostrara));

    if (seMostrara) {
        mostrandoPapelera = false;
        await cargarPedidos();
        seccion.scrollIntoView({ behavior: "smooth", block: "start" });
    }
}

// GET /api/pedidos
async function cargarPedidos() {
    const contenedor = document.getElementById("listaPedidosContainer");
    const contador = document.getElementById("contadorPedidos");
    if (!contenedor) return;

    contenedor.innerHTML = `<p class="text-center text-muted py-3 m-0">Cargando pedidos...</p>`;
    if (contador) contador.textContent = "Cargando...";

    try {
        const respuesta = await listarPedidos();
        pedidosCache = Array.isArray(respuesta) ? respuesta : [];
    } catch (error) {
        console.error("No se pudieron cargar los pedidos desde la API:", error);
        if (contador) contador.textContent = "Error";

        if (error instanceof ErrorApi && error.status === 401) {
            irAErrorHttp(401);
            return;
        }

        if (error instanceof ErrorApi && error.status === 403) {
            irAErrorHttp(403);
            return;
        }

        contenedor.innerHTML = `<p class="text-center text-danger py-3 m-0">No se pudieron cargar los pedidos. Revisa la conexión con la API e inténtalo de nuevo.</p>`;
        return;
    }

    renderizarPedidos();
}

// Pinta la lista según el modo activo (pedidos o papelera local)
function renderizarPedidos() {
    const contenedor = document.getElementById("listaPedidosContainer");
    const contador = document.getElementById("contadorPedidos");
    const btnPapelera = document.getElementById("btnPapelera");
    const contadorPapelera = document.getElementById("contadorPapelera");
    const btnVaciar = document.getElementById("btnVaciarPapelera");
    const btnCerrar = document.getElementById("btnCerrarPapelera");
    if (!contenedor) return;

    const eliminados = leerIdsEliminados();
    const ocultos = leerIdsOcultos();
    const enPapelera = pedidosCache.filter(p => eliminados.includes(String(p.id)));
    const activos = pedidosCache.filter(p => {
        const id = String(p.id);
        return !eliminados.includes(id) && !ocultos.includes(id);
    });

    // Cada pedido recibe una fecha local la primera vez que se ve
    pedidosCache.forEach(obtenerFechaPedido);

    if (contador) {
        contador.textContent = mostrandoPapelera
            ? `${enPapelera.length} en papelera`
            : `${activos.length} ${activos.length === 1 ? "pedido" : "pedidos"}`;
    }
    if (contadorPapelera) contadorPapelera.textContent = `(${enPapelera.length})`;
    if (btnPapelera) {
        btnPapelera.classList.toggle("active", mostrandoPapelera);
        btnPapelera.setAttribute("aria-pressed", String(mostrandoPapelera));
    }
    if (btnVaciar) {
        btnVaciar.classList.toggle("d-none", !mostrandoPapelera || enPapelera.length === 0);
    }
    if (btnCerrar) {
        btnCerrar.classList.toggle("d-none", !mostrandoPapelera);
    }

    const lista = mostrandoPapelera ? enPapelera : activos;
    if (lista.length === 0) {
        const mensajeVacio = mostrandoPapelera
            ? "La papelera está vacía."
            : (enPapelera.length > 0
                ? "No hay pedidos activos. Revisa la papelera local."
                : "No hay pedidos registrados todavía.");
        contenedor.innerHTML = `<p class="text-center text-muted py-3 m-0">${mensajeVacio}</p>`;
        return;
    }

    const productos = leerProductosCache();
    contenedor.innerHTML = "";
    lista.forEach(pedido => {
        contenedor.appendChild(crearFilaPedido(pedido, productos, mostrandoPapelera));
    });
}

// Muestra u oculta la papelera local (no borra nada del backend)
function alternarPapelera() {
    mostrandoPapelera = !mostrandoPapelera;
    renderizarPedidos();
}

// Vuelve de la papelera a la lista de pedidos activos
function salirPapelera() {
    mostrandoPapelera = false;
    renderizarPedidos();
}

function manejarAccionPedido(evento) {
    const boton = evento.target.closest("[data-accion-pedido]");
    if (!boton) return;
    const id = boton.dataset.pedidoId;
    if (!id) return;

    if (boton.dataset.accionPedido === "eliminar") {
        moverPedidoAPapelera(id);
    } else if (boton.dataset.accionPedido === "restaurar") {
        restaurarPedido(id);
    }
}

function moverPedidoAPapelera(id) {
    const eliminados = leerIdsEliminados();
    if (!eliminados.includes(String(id))) {
        eliminados.push(String(id));
        guardarListaLocal(CLAVE_PEDIDOS_ELIMINADOS, eliminados);
    }
    renderizarPedidos();
}

function restaurarPedido(id) {
    const restantes = leerIdsEliminados().filter(valor => valor !== String(id));
    guardarListaLocal(CLAVE_PEDIDOS_ELIMINADOS, restantes);
    renderizarPedidos();
}

async function vaciarPapelera() {
    const eliminados = leerIdsEliminados();
    if (eliminados.length === 0) return;

    const resultado = await Swal.fire({
        icon: "warning",
        title: "Vaciar papelera",
        text: "¿Vaciar la papelera local? Los pedidos se ocultarán de este navegador para siempre. No se borran del servidor.",
        showCancelButton: true,
        confirmButtonText: "Sí, vaciar",
        cancelButtonText: "Cancelar",
        reverseButtons: true
    });
    if (!resultado.isConfirmed) return;

    guardarListaLocal(CLAVE_PEDIDOS_OCULTOS, leerIdsOcultos().concat(eliminados));
    guardarListaLocal(CLAVE_PEDIDOS_ELIMINADOS, []);
    renderizarPedidos();
}

function crearFilaPedido(pedido, productos, enPapelera = false) {
    const detalles = Array.isArray(pedido.detalles) ? pedido.detalles : [];
    const fecha = formatearFecha(obtenerFechaPedido(pedido));

    const botonAccion = enPapelera
        ? `<button type="button" class="btn btn-sm btn-outline-success rounded-pill"
                data-accion-pedido="restaurar" data-pedido-id="${escaparHTML(pedido.id)}">
                <i class="bi bi-arrow-counterclockwise me-1"></i>Restaurar
           </button>`
        : `<button type="button" class="btn btn-sm btn-outline-danger rounded-pill"
                data-accion-pedido="eliminar" data-pedido-id="${escaparHTML(pedido.id)}"
                title="Mover a la papelera local"
                aria-label="Mover el pedido #${escaparHTML(pedido.id)} a la papelera local">
                <i class="bi bi-trash3"></i>
           </button>`;

    const filasDetalle = detalles.map(detalle => {
        const producto = productos.find(p => String(p.id) === String(detalle.productoId));
        const nombre = producto ? producto.nombre : `Producto #${detalle.productoId}`;
        const cantidad = Number(detalle.cantidad) || 0;

        const color = detalle.color
            ? `<span class="d-inline-flex align-items-center gap-1">
                    <span class="rounded-circle border shadow-sm" style="width: 12px; height: 12px; background-color: ${escaparHTML(detalle.color)}; display: inline-block;"></span>
                    ${escaparHTML(detalle.color)}
               </span>`
            : "";

        const tamanio = detalle.tamanio
            ? `<span class="badge badge-tamanio-pedido text-dark border rounded-circle d-inline-flex align-items-center justify-content-center" style="width: 22px; height: 22px; font-size: 0.7rem;">${escaparHTML(detalle.tamanio)}</span>`
            : "";

        return `
            <li class="detalle-pedido d-flex flex-wrap align-items-center justify-content-between gap-2 border rounded-3 px-2 py-1">
                <span class="fw-semibold text-dark text-break">
                    ${escaparHTML(nombre)} <span class="text-muted fw-normal">x${cantidad}</span>
                </span>
                <span class="d-flex flex-wrap align-items-center gap-2 small text-muted">
                    ${color}
                    ${tamanio}
                    <span>$ ${formatearMoneda(detalle.precioUnitario)} c/u</span>
                    <span class="fw-semibold text-success">$ ${formatearMoneda(detalle.subtotal)}</span>
                </span>
            </li>
        `;
    }).join("");

    const item = document.createElement("div");
    item.className = "fila-pedido";
    item.innerHTML = `
        <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 border-bottom pb-2 mb-2">
            <div class="d-flex flex-wrap align-items-center gap-2">
                <span class="badge bg-success-subtle text-success border border-success-subtle rounded-pill px-2 py-1">
                    Pedido #${escaparHTML(pedido.id)}
                </span>
                <span class="text-muted small"><i class="bi bi-person me-1"></i>Usuario #${escaparHTML(pedido.usuarioId)}</span>
                <span class="text-muted small"><i class="bi bi-calendar-event me-1"></i>${escaparHTML(fecha)}</span>
            </div>
            <div class="d-flex align-items-center gap-2">
                <div class="fw-bold text-success text-nowrap">Total: $ ${formatearMoneda(pedido.totalPedido)}</div>
                ${botonAccion}
            </div>
        </div>

        <div class="row g-2 small">
            <div class="col-12 col-md-6">
                <span class="etiqueta-movil">Envío</span>
                <div class="text-dark text-break">
                    <i class="bi bi-geo-alt me-1"></i>${escaparHTML(pedido.ciudadEnvio || "Sin ciudad")} — ${escaparHTML(pedido.direccionEnvio || "Sin dirección")}
                </div>
            </div>
            <div class="col-4 col-md-2">
                <span class="etiqueta-movil">Subtotal</span>
                <div>$ ${formatearMoneda(pedido.subtotal)}</div>
            </div>
            <div class="col-4 col-md-2">
                <span class="etiqueta-movil">Costo envío</span>
                <div>$ ${formatearMoneda(pedido.costoEnvio)}</div>
            </div>
            <div class="col-4 col-md-2">
                <span class="etiqueta-movil">Total</span>
                <div class="fw-bold text-success">$ ${formatearMoneda(pedido.totalPedido)}</div>
            </div>
        </div>

        <div class="mt-2">
            <span class="etiqueta-movil">Productos</span>
            ${filasDetalle
            ? `<ul class="list-unstyled mb-0 d-flex flex-column gap-1">${filasDetalle}</ul>`
            : `<p class="text-muted small mb-0">Este pedido no tiene productos registrados.</p>`}
        </div>
    `;
    return item;
}

// Los botones de la tabla usan onclick, por eso se exponen en window.
window.prepararEdicion = prepararEdicion;
window.eliminarProducto = eliminarProducto;