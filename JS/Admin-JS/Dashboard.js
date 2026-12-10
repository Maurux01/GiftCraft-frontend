import {
    listarProductos,
    crearProducto as crearProductoApi,
    actualizarProducto as actualizarProductoApi,
    eliminarProducto as eliminarProductoApi
} from '../Conexion/productos.js';
import { listarPedidos } from '../Conexion/pedidos.js';
import { ErrorApi } from '../Conexion/api.js';
import { leerToken } from '../Conexion/sesion.js';

const CLAVE_PRODUCTOS = "productosGiftcraft";
const CLAVE_PEDIDOS_ELIMINADOS = "pedidosEliminadosGiftcraft";
const CLAVE_PEDIDOS_OCULTOS = "pedidosOcultosGiftcraft";
const CLAVE_PEDIDOS_FECHAS = "pedidosFechasGiftcraft";
const COLORES_POR_DEFECTO = ["#ff0000", "#00ff00", "#0000ff"];
const REGEX_HEX = /^#[0-9a-f]{6}$/i;
const TAMANIO_MAX_IMAGEN = 5 * 1024 * 1024; // 5 MB

// Imágenes exactas por color que se están editando en el formulario
let imagenesPorColorForm = {};
let contadorInputsImagenColor = 0;

// Estado de la lista de pedidos (se llena desde GET /api/pedidos)
let pedidosCache = [];
let mostrandoPapelera = false;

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

    if (!sesion || String(sesion.rol).toLowerCase() !== "admin" || !token) {
        window.location.replace("../Login/Login.html");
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
        agregarInputColor("#000000");
        renderizarImagenesPorColor();
    });

    // Vista previa de la imagen seleccionada
    document.getElementById("imagenesProducto").addEventListener("change", (e) => {
        const archivo = e.target.files[0];
        const preview = document.getElementById("previewImagen");
        if (archivo && validarArchivoImagen(archivo)) {
            preview.src = URL.createObjectURL(archivo);
            preview.classList.remove("d-none");
            document.getElementById("errorImagen").classList.add("d-none");
        }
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

    normalizarPreciosGuardados();
    reiniciarFormulario();
    cargarProductos();

    formProducto.addEventListener("submit", async (e) => {
        e.preventDefault();

        const idEditando = document.getElementById("productoId").value;
        const inputNombre = document.getElementById("nombreProducto");
        const inputDescripcion = document.getElementById("descripcionProducto");
        const inputPrecio = document.getElementById("precioProducto");
        const imagenInput = document.getElementById("imagenesProducto");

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
        const archivo = imagenInput.files && imagenInput.files[0];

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

        // Imagen: obligatoria al crear; al editar se conserva la que ya tenía
        const tieneImagenGuardada = productoExistente && productoExistente.imagen;
        const imagenValida = archivo ? validarArchivoImagen(archivo) : Boolean(tieneImagenGuardada);
        document.getElementById("errorImagen").classList.toggle("d-none", imagenValida);
        if (!imagenValida) valido = false;

        if (!valido) return;

        // Fotos reales por color: solo las que corresponden a colores actuales
        const imagenesPorColor = {};
        colores.forEach(color => {
            const fotoColor = imagenesPorColorForm[color];
            if (REGEX_HEX.test(color) && typeof fotoColor === "string" && fotoColor) {
                imagenesPorColor[color] = fotoColor;
            }
        });

        // ---------- Guardar en la API ----------
        const botonGuardar = document.querySelector('button[form="formProducto"]');
        const textoOriginal = botonGuardar ? botonGuardar.textContent : '';
        if (botonGuardar) {
            botonGuardar.disabled = true;
            botonGuardar.textContent = idEditando ? "Actualizando..." : "Guardando...";
        }

        try {
            const imagenBase64 = archivo
                ? await leerArchivoComoDataUrl(archivo)
                : (productoExistente?.imagen || "");

            const datos = {
                nombre,
                categoria,
                descripcion,
                precio,
                colores,
                tamanios,
                imagen: imagenBase64,
                imagenesPorColor
            };

            const guardado = idEditando
                ? await actualizarProductoApi(idEditando, datos)
                : await crearProductoApi(datos);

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

    const input = document.createElement("input");
    input.type = "text";
    input.className = "input-color";
    input.value = valor;
    input.maxLength = 7;
    input.setAttribute("aria-label", "Seleccionar color en formato HEX");
    pintarMuestra(input);

    const actualizar = () => {
        pintarMuestra(input);
        document.getElementById("errorColores").classList.add("d-none");
    };
    input.addEventListener("input", actualizar);
    input.addEventListener("change", actualizar);
    // Al cambiar el código HEX, actualiza la lista de imágenes por color
    input.addEventListener("change", () => renderizarImagenesPorColor());
    // Evita borrar por accidente el valor oculto; el código HEX se edita en el selector Coloris
    input.addEventListener("keydown", (e) => {
        if (e.key !== "Tab") e.preventDefault();
    });

    const btnQuitar = document.createElement("button");
    btnQuitar.type = "button";
    btnQuitar.className = "btn-quitar-color";
    btnQuitar.title = "Eliminar color";
    btnQuitar.setAttribute("aria-label", "Eliminar color");
    btnQuitar.textContent = "−";
    btnQuitar.addEventListener("click", () => {
        item.remove();
        renderizarImagenesPorColor();
    });

    item.append(input, btnQuitar);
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
    renderizarImagenesPorColor();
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

// Pinta una fila por color para subir (o quitar) su foto real
function renderizarImagenesPorColor() {
    const contenedor = document.getElementById("contenedorImagenesColor");
    if (!contenedor) return;

    const colores = coloresActualesForm();

    // Descarta imágenes de colores que ya no existen en el formulario
    Object.keys(imagenesPorColorForm).forEach(color => {
        if (!colores.includes(color)) delete imagenesPorColorForm[color];
    });

    contenedor.replaceChildren();

    if (colores.length === 0) {
        const aviso = document.createElement("p");
        aviso.className = "text-muted small m-0";
        aviso.textContent = "Agrega colores para asignar imágenes.";
        contenedor.appendChild(aviso);
        return;
    }

    colores.forEach(color => {
        const idInput = `imagenColor${++contadorInputsImagenColor}`;
        const fila = document.createElement("div");
        fila.className = "imagen-color-item";
        fila.dataset.color = color;

        const muestra = document.createElement("span");
        muestra.className = "imagen-color-muestra";
        muestra.style.backgroundColor = color;

        const codigo = document.createElement("span");
        codigo.className = "imagen-color-codigo";
        codigo.textContent = color;

        const input = document.createElement("input");
        input.type = "file";
        input.id = idInput;
        input.className = "d-none";
        input.accept = "image/png, image/jpeg";

        const etiqueta = document.createElement("label");
        etiqueta.htmlFor = idInput;
        etiqueta.className = "btn btn-sm btn-outline-secondary mb-0";
        etiqueta.textContent = imagenesPorColorForm[color] ? "Cambiar foto" : "Subir foto";

        const preview = document.createElement("img");
        preview.className = "imagen-color-preview";
        preview.alt = `Imagen para el color ${color}`;
        if (imagenesPorColorForm[color]) preview.src = imagenesPorColorForm[color];
        else preview.classList.add("d-none");

        const btnQuitar = document.createElement("button");
        btnQuitar.type = "button";
        btnQuitar.className = "btn btn-sm btn-outline-danger mb-0";
        btnQuitar.textContent = "Quitar";
        if (!imagenesPorColorForm[color]) btnQuitar.classList.add("d-none");

        input.addEventListener("change", async () => {
            const archivo = input.files && input.files[0];
            if (!archivo) return;

            const error = document.getElementById("errorImagenColor");
            if (!validarArchivoImagen(archivo)) {
                input.value = "";
                error?.classList.remove("d-none");
                return;
            }
            error?.classList.add("d-none");

            try {
                const dataUrl = await leerArchivoComoDataUrl(archivo);
                imagenesPorColorForm[color] = dataUrl;
                preview.src = dataUrl;
                preview.classList.remove("d-none");
                etiqueta.textContent = "Cambiar foto";
                btnQuitar.classList.remove("d-none");
            } catch (errorLectura) {
                console.error("No se pudo leer la imagen por color:", errorLectura);
                error?.classList.remove("d-none");
            }
        });

        btnQuitar.addEventListener("click", () => {
            delete imagenesPorColorForm[color];
            input.value = "";
            preview.removeAttribute("src");
            preview.classList.add("d-none");
            btnQuitar.classList.add("d-none");
            etiqueta.textContent = "Subir foto";
        });

        fila.append(muestra, codigo, input, preview, etiqueta, btnQuitar);
        contenedor.appendChild(fila);
    });
}

// ---------- Utilidades ----------
function validarArchivoImagen(archivo) {
    const tipoValido = ["image/jpeg", "image/png"].includes(archivo.type);
    return tipoValido && archivo.size <= TAMANIO_MAX_IMAGEN;
}

function reiniciarFormulario() {
    const form = document.getElementById("formProducto");
    form.reset();
    imagenesPorColorForm = {};
    document.getElementById("productoId").value = "";
    form.querySelectorAll(".is-invalid").forEach(el => el.classList.remove("is-invalid"));
    ["errorTamanios", "errorColores", "errorImagen"].forEach(id =>
        document.getElementById(id).classList.add("d-none"));
    const preview = document.getElementById("previewImagen");
    preview.removeAttribute("src");
    preview.classList.add("d-none");
    establecerColores(COLORES_POR_DEFECTO);
}

// Convierte precios antiguos como "25.000" al número 25000
function convertirPrecio(valor) {
    if (typeof valor === "number") return valor;
    const soloDigitos = String(valor || "").replace(/\D/g, "");
    return soloDigitos ? Number(soloDigitos) : 0;
}

function normalizarPreciosGuardados() {
    const productos = JSON.parse(localStorage.getItem(CLAVE_PRODUCTOS)) || [];
    const normalizados = productos.map(p => ({ ...p, precio: convertirPrecio(p.precio) }));
    localStorage.setItem(CLAVE_PRODUCTOS, JSON.stringify(normalizados));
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
    try {
        const productos = JSON.parse(localStorage.getItem(CLAVE_PRODUCTOS));
        return Array.isArray(productos) ? productos : [];
    } catch {
        return [];
    }
}

function guardarProductosCache(productos) {
    localStorage.setItem(CLAVE_PRODUCTOS, JSON.stringify(productos));
}

function normalizarProductoApi(producto) {
    return {
        ...producto,
        id: Number(producto.id),
        precio: convertirPrecio(producto.precio),
        colores: Array.isArray(producto.colores) ? producto.colores.filter(Boolean) : [],
        tamanios: Array.isArray(producto.tamanios) ? producto.tamanios.filter(Boolean) : [],
        imagen: producto.imagen || "",
        imagenesPorColor: normalizarImagenesPorColor(producto.imagenesPorColor)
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
        Swal.fire({
            icon: "warning",
            title: "Sesión vencida",
            text: "Tu sesión venció o no tienes un token válido. Vuelve a iniciar sesión como administrador.",
            confirmButtonText: "Aceptar"
        }).then(() => {
            window.location.replace("../Login/Login.html");
        });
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
    try {
        const respuesta = await listarProductos();
        productos = Array.isArray(respuesta)
            ? respuesta.map(normalizarProductoApi)
            : [];
        guardarProductosCache(productos);
    } catch (error) {
        console.warn("No se pudo cargar la lista desde la API. Se usa la caché local:", error);
        productos = leerProductosCache().map(normalizarProductoApi);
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
    imagenesPorColorForm = { ...(producto.imagenesPorColor || {}) };

    establecerColores(producto.colores && producto.colores.length ? producto.colores : COLORES_POR_DEFECTO);

    // Mostrar la imagen actual (no es necesario volver a subirla)
    if (producto.imagen) {
        const preview = document.getElementById("previewImagen");
        preview.src = producto.imagen;
        preview.classList.remove("d-none");
    }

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
        await eliminarProductoApi(id);
        const productos = leerProductosCache().filter(prod => String(prod.id) !== String(id));
        guardarProductosCache(productos);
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
            Swal.fire({
                icon: "warning",
                title: "Sesión vencida",
                text: "Tu sesión venció o no tienes permisos de administrador. Vuelve a iniciar sesión.",
                confirmButtonText: "Aceptar"
            }).then(() => {
                window.location.replace("../Login/Login.html");
            });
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