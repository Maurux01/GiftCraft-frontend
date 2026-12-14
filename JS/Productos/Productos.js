import { listarProductos } from '../Conexion/productos.js';

// Convierte un HEX a un nombre de color aproximado
function nombreColorHex(hex) {
    const valor = String(hex ?? "").trim();
    if (!valor) return "Color";
    if (!valor.startsWith("#")) return valor; // ya es un nombre
    const limpio = valor.replace("#", "");
    let full = limpio;
    if (limpio.length === 3) full = limpio.split("").map(c => c + c).join("");
    if (full.length !== 6) return valor;
    const r = parseInt(full.slice(0, 2), 16);
    const g = parseInt(full.slice(2, 4), 16);
    const b = parseInt(full.slice(4, 6), 16);
    const paleta = [
        { nombre: "Rojo", hex: "FF0000" }, { nombre: "Verde", hex: "008000" },
        { nombre: "Azul", hex: "0000FF" }, { nombre: "Amarillo", hex: "FFFF00" },
        { nombre: "Naranja", hex: "FFA500" }, { nombre: "Morado", hex: "800080" },
        { nombre: "Rosa", hex: "FFC0CB" }, { nombre: "Negro", hex: "000000" },
        { nombre: "Blanco", hex: "FFFFFF" }, { nombre: "Gris", hex: "808080" },
        { nombre: "Marrón", hex: "8B4513" }, { nombre: "Turquesa", hex: "40E0D0" },
        { nombre: "Celeste", hex: "87CEEB" }, { nombre: "Verde lima", hex: "00FF00" },
        { nombre: "Magenta", hex: "FF00FF" }, { nombre: "Cian", hex: "00FFFF" },
        { nombre: "Dorado", hex: "FFD700" }, { nombre: "Plateado", hex: "C0C0C0" },
        { nombre: "Beige", hex: "F5F5DC" }, { nombre: "Coral", hex: "FF7F50" }
    ];
    let mejor = paleta[0];
    let minDist = Infinity;
    paleta.forEach(c => {
        const cr = parseInt(c.hex.slice(0, 2), 16);
        const cg = parseInt(c.hex.slice(2, 4), 16);
        const cb = parseInt(c.hex.slice(4, 6), 16);
        const dist = (r - cr) ** 2 + (g - cg) ** 2 + (b - cb) ** 2;
        if (dist < minDist) { minDist = dist; mejor = c; }
    });
    return mejor.nombre;
}

// ==========================================================================
// VISTA PREVIA DE COLOR EN TIEMPO REAL
// Recolorea la imagen del producto según el color elegido (estilo configurador
// de motos/carros), sin recargar la página ni depender del backend.
// ==========================================================================

const RECOLOR_MAX_MODAL = 720;
const RECOLOR_MAX_CARD = 520;
const MAX_IMAGENES_CACHE = 24;
const MAX_COLORES_CACHE = 24;

// Caché de imágenes ya cargadas y de resultados ya recoloreados
const cacheImagenesRecolor = new Map(); // src -> Promise<HTMLImageElement>
const cacheRecolor = new Map();         // src -> Map<"#hex|max", dataURL>

/** Normaliza #abc / #aabbcc a #aabbcc. Devuelve "" si no es un HEX válido. */
function normalizarHex(color) {
    const valor = String(color ?? "").trim().toLowerCase();
    if (/^#[0-9a-f]{3}$/.test(valor)) {
        return "#" + valor.slice(1).split("").map((c) => c + c).join("");
    }
    return /^#[0-9a-f]{6}$/.test(valor) ? valor : "";
}


/** Foto real guardada para un color (#rrggbb). Devuelve "" si no existe. */
function imagenExactaPorColor(producto, color) {
    const hex = normalizarHex(color);
    const mapa = producto && producto.imagenesPorColor;

    if (!hex || !mapa || typeof mapa !== "object") return "";

    const imagen = mapa[hex];

    return typeof imagen === "string" ? imagen : "";
}


/** Deja solo fotos por color válidas: { "#rrggbb": "data:image/..." }. */
function normalizarImagenesPorColor(mapa) {
    if (!mapa || typeof mapa !== "object" || Array.isArray(mapa)) return {};
    const resultado = {};
    Object.entries(mapa).forEach(([color, imagen]) => {
        const hex = normalizarHex(color);
        if (hex && typeof imagen === "string" && imagen) resultado[hex] = imagen;
    });
    return resultado;
}

/** Convierte #rrggbb a componentes RGB en el rango 0..1. */
function hexARgb(hex) {
    const limpio = normalizarHex(hex).replace("#", "");
    if (!limpio) return null;
    return {
        r: parseInt(limpio.slice(0, 2), 16) / 255,
        g: parseInt(limpio.slice(2, 4), 16) / 255,
        b: parseInt(limpio.slice(4, 6), 16) / 255
    };
}

/** RGB (0..1) a HSL (h en 0..1). */
function rgbAHsl(r, g, b) {
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    if (max === min) return [0, 0, l];
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h;
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
    return [h, s, l];
}

/** HSL (h, s, l en 0..1) a RGB (0..1). */
function hslARgb(h, s, l) {
    if (s <= 0) return [l, l, l];
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const convertir = (t) => {
        if (t < 0) t += 1;
        if (t > 1) t -= 1;
        if (t < 1 / 6) return p + (q - p) * 6 * t;
        if (t < 1 / 2) return q;
        if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
        return p;
    };
    return [convertir(h + 1 / 3), convertir(h), convertir(h - 1 / 3)];
}

/** Carga (y cachea) una imagen para poder leer sus píxeles. */
function cargarImagenRecolor(src) {
    if (!src) return Promise.reject(new Error("Producto sin imagen"));
    if (cacheImagenesRecolor.has(src)) return cacheImagenesRecolor.get(src);

    const promesa = new Promise((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error("No se pudo cargar la imagen"));
        img.src = src;
    });

    cacheImagenesRecolor.set(src, promesa);
    promesa.catch(() => cacheImagenesRecolor.delete(src));
    if (cacheImagenesRecolor.size > MAX_IMAGENES_CACHE) {
        cacheImagenesRecolor.delete(cacheImagenesRecolor.keys().next().value);
    }
    return promesa;
}

/**
 * Recolorea la imagen del producto manteniendo sombras, brillos y contornos.
 * Devuelve un dataURL listo para usar como src (o "" si no se pudo procesar).
 */
async function recolorearImagen(src, color, tamanoMaximo = RECOLOR_MAX_CARD) {
    const hex = normalizarHex(color);
    if (!src || !hex) return "";

    const clave = `${hex}|${tamanoMaximo}`;
    const cachePorImagen = cacheRecolor.get(src);
    if (cachePorImagen && cachePorImagen.has(clave)) return cachePorImagen.get(clave);

    const img = await cargarImagenRecolor(src);
    const anchoOriginal = img.naturalWidth || img.width;
    const altoOriginal = img.naturalHeight || img.height;
    if (!anchoOriginal || !altoOriginal) return "";

    const escala = Math.min(1, tamanoMaximo / Math.max(anchoOriginal, altoOriginal));
    const ancho = Math.max(1, Math.round(anchoOriginal * escala));
    const alto = Math.max(1, Math.round(altoOriginal * escala));

    const lienzo = document.createElement("canvas");
    lienzo.width = ancho;
    lienzo.height = alto;
    const ctx = lienzo.getContext("2d", { willReadFrequently: true });
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, ancho, alto);

    let datos;
    try {
        datos = ctx.getImageData(0, 0, ancho, alto);
    } catch (error) {
        // Imagen externa sin permisos CORS: no se puede leer los píxeles
        return "";
    }

    const objetivo = hexARgb(hex);
    const [hObjetivo, sObjetivo, lObjetivo] = rgbAHsl(objetivo.r, objetivo.g, objetivo.b);
    const pixeles = datos.data;

    for (let i = 0; i < pixeles.length; i += 4) {
        if (pixeles[i + 3] === 0) continue;

        const r = pixeles[i] / 255;
        const g = pixeles[i + 1] / 255;
        const b = pixeles[i + 2] / 255;
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        const l = (max + min) / 2;

        // Conservar contornos casi negros, brillos y fondos claros neutros
        if (l <= 0.06) continue;
        const d = max - min;
        const s = d === 0 ? 0 : (l > 0.5 ? d / (2 - max - min) : d / (max + min));
        if (l >= 0.9 && s < 0.12) continue;

        const nuevaL = l * 0.65 + lObjetivo * 0.35;
        const atenuacionBrillo = Math.min(1, Math.max(0, (1 - l) / 0.18));
        const nuevaS = sObjetivo * atenuacionBrillo;
        const [nr, ng, nb] = hslARgb(hObjetivo, nuevaS, nuevaL);

        pixeles[i] = Math.round(nr * 255);
        pixeles[i + 1] = Math.round(ng * 255);
        pixeles[i + 2] = Math.round(nb * 255);
    }

    ctx.putImageData(datos, 0, 0);

    let resultado = "";
    try {
        resultado = lienzo.toDataURL("image/png");
    } catch (error) {
        return "";
    }

    if (!cacheRecolor.has(src)) cacheRecolor.set(src, new Map());
    const cache = cacheRecolor.get(src);
    cache.set(clave, resultado);
    if (cache.size > MAX_COLORES_CACHE) {
        cache.delete(cache.keys().next().value);
    }
    if (cacheRecolor.size > MAX_IMAGENES_CACHE) {
        cacheRecolor.delete(cacheRecolor.keys().next().value);
    }
    return resultado;
}

/** Anima suavemente una imagen al cambiar de color. */
function animarCambioColor(elemento) {
    if (!elemento) return;
    elemento.classList.remove("gc-recolor-activo");
    void elemento.offsetWidth; // reinicia la animación
    elemento.classList.add("gc-recolor-activo");
}

// ELEMENTOS DEL MODAL (Variables globales)
const imagen = document.getElementById("imagenVisualizacion");
const nombre = document.getElementById("modalPersonalizarLabel");
const descripcion = document.getElementById("modalDescripcion");
const precio = document.getElementById("modalPrecio");
const colores = document.getElementById("modalColores");
const tamanios = document.getElementById("modalTamanios");
const botonModalAgregar = document.getElementById("btnAgregarDesdeModal");

// Variable global para saber qué producto está cargado actualmente en el modal
let productoActualModal = null;

// Token para descartar recoloreados que terminan tarde (clics rápidos)
let tokenRecolorModal = 0;

/** Aplica el color elegido a la imagen grande del modal en tiempo real. */
async function previsualizarColorModal(color) {
    if (!imagen || !productoActualModal) return;

    const token = ++tokenRecolorModal;

    // Si el producto tiene una foto real para ese color, se usa tal cual
    const srcExacto = imagenExactaPorColor(productoActualModal, color);
    if (srcExacto) {
        imagen.src = srcExacto;
        animarCambioColor(imagen);
        return;
    }

    const srcOriginal = productoActualModal.imagen || "";
    if (!srcOriginal || !normalizarHex(color)) return;

    try {
        const url = await recolorearImagen(srcOriginal, color, RECOLOR_MAX_MODAL);
        if (!url || token !== tokenRecolorModal) return;
        imagen.src = url;
        animarCambioColor(imagen);
    } catch (error) {
        console.warn("No se pudo previsualizar el color del producto:", error);
    }
}

/** Aplica el color elegido a la miniatura de una card en tiempo real. */
async function previsualizarColorTarjeta(botonColor, productos) {
    const columna = botonColor.closest(".producto-slide");
    const imagenTarjeta = columna ? columna.querySelector(".product-card-image") : null;
    const producto = productos.find(
        (p) => String(p.id) === String(botonColor.dataset.productoId)
    );

    if (!imagenTarjeta || !producto) return;

    const token = (Number(imagenTarjeta.dataset.recolorToken) || 0) + 1;
    imagenTarjeta.dataset.recolorToken = String(token);

    columna.querySelectorAll(".gc-card-swatch").forEach((swatch) => {
        const activo = swatch === botonColor;
        swatch.classList.toggle("is-active", activo);
        swatch.setAttribute("aria-pressed", String(activo));
    });

    // Si hay foto real para ese color, se muestra al instante
    const srcExacto = imagenExactaPorColor(producto, botonColor.dataset.color);
    if (srcExacto) {
        imagenTarjeta.src = srcExacto;
        animarCambioColor(imagenTarjeta);
        return;
    }

    try {
        const url = await recolorearImagen(
            producto.imagen || "",
            botonColor.dataset.color,
            RECOLOR_MAX_CARD
        );
        if (!url || Number(imagenTarjeta.dataset.recolorToken) !== token) return;
        imagenTarjeta.src = url;
        animarCambioColor(imagenTarjeta);
    } catch (error) {
        console.warn("No se pudo previsualizar el color en la card:", error);
    }
}

/**
 * Copia liviana del producto para guardar en el carrito: usa la foto exacta del
 * color elegido y no duplica el mapa completo de fotos por color en localStorage.
 */
function productoParaCarrito(producto, color) {
    const { imagenesPorColor, ...resto } = producto;
    return {
        ...resto,
        imagen: imagenExactaPorColor(producto, color) || producto.imagen || ""
    };
}

// Función auxiliar para obtener el carrito de localStorage
function obtenerCarritoLocal() {
    const carritoGuardado = localStorage.getItem("carritoGiftcraft");
    if (carritoGuardado && carritoGuardado !== "undefined") {
        try {
            return JSON.parse(carritoGuardado);
        } catch (error) {
            console.error("Error al leer el carrito de localStorage:", error);
            return [];
        }
    }
    return [];
}


// Caché temporal en memoria. Los productos se obtienen desde la API.
let productosCacheMemoria = [];

async function obtenerProductos() {
    try {
        const respuesta = await listarProductos();

        if (Array.isArray(respuesta)) {
            productosCacheMemoria = respuesta.map(normalizarProductoApi);
            return productosCacheMemoria;
        }

        return [];
    } catch (error) {
        console.error("No se pudieron cargar los productos desde la API:", error);
        return productosCacheMemoria;
    }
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

function normalizarProductoApi(producto) {
    const fotos = extraerImagenesProducto(producto);

    return {
        ...producto,
        id: Number(producto.id),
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

// Cuando el header (y su offcanvas) terminen de cargar, renderizar el carrito
window.addEventListener("headerLoaded", () => {
    if (typeof renderizarOffcanvas === "function") {
        renderizarOffcanvas();
    }
});

document.addEventListener("DOMContentLoaded", async () => {
    const contenedor = document.getElementById("contenedorProductos");
    const filtroContenedor = document.getElementById("filtroProductosContenedor");
    const botonesFiltro = document.querySelectorAll("[data-categoria-filtro]");
    const mensajeFiltroVacio = document.getElementById("mensajeFiltroVacio");

    if (!contenedor) return;

    contenedor.innerHTML = `
        <div class="w-100 d-flex justify-content-center align-items-center">
            <div class="mensaje-sin-productos-contenedor text-center">
                <h4 class="mensaje-sin-productos">Cargando productos...</h4>
            </div>
        </div>`;

    const productos = await obtenerProductos();

    const sesion = typeof obtenerSesionActiva === "function" ? obtenerSesionActiva() : null;
    const esAdmin = sesion && String(sesion.rol).toLowerCase() === "admin";

    botonModalAgregar?.classList.toggle("d-none", Boolean(esAdmin));

    // 1. SI NO HAY PRODUCTOS
    if (productos.length === 0) {
        contenedor.innerHTML = `
        <div class="w-100 d-flex justify-content-center align-items-center">
            <div class="mensaje-sin-productos-contenedor text-center">
                <h4 class="mensaje-sin-productos">
                    No hay productos registrados
                </h4>
            </div>
        </div>`;
        return;
    }

    filtroContenedor?.classList.remove("d-none");

    //GENERAR CARDS DINÁMICAS
    contenedor.innerHTML = "";
    productos.forEach((producto) => {
        const columna = document.createElement("div");
        columna.classList.add("producto-slide", "col");
        columna.dataset.categoria = String(producto.categoria || "").trim().toLocaleLowerCase("es");
        const botonCompra = esAdmin ? "" : `
            <button
                class="btn btn-personalizar"
                type="button"
                data-producto-id="${producto.id}"
                data-bs-toggle="modal"
                data-bs-target="#modalPersonalizarProducto"
            >
                <i class="bi bi-cart"></i>
                Comprar
            </button>`;

        const coloresProducto = Array.isArray(producto.colores) ? producto.colores : [];
        // Si el primer color tiene foto real, la card arranca mostrándola
        const colorInicial = coloresProducto.length ? normalizarHex(coloresProducto[0]) : "";
        const imagenExactaInicial = imagenExactaPorColor(producto, colorInicial);
        const imagenInicial = imagenExactaInicial || producto.imagen || "";

        const coloresTarjeta = (!esAdmin && coloresProducto.length > 0)
            ? `<div class="product-card-swatches" role="group" aria-label="Colores disponibles">
                ${coloresProducto.map((color) => {
                const hex = normalizarHex(color);
                const nombreColor = nombreColorHex(color);
                const estilo = hex ? ` style="background-color:${hex}"` : "";
                const esActivo = Boolean(imagenExactaInicial && hex && hex === colorInicial);
                return `<button
                        type="button"
                        class="gc-card-swatch${hex ? "" : " gc-card-swatch--texto"}${esActivo ? " is-active" : ""}"
                        data-producto-id="${producto.id}"
                        data-color="${color}"
                        title="${nombreColor}"
                        aria-label="Ver en color ${nombreColor}"
                        aria-pressed="${esActivo ? "true" : "false"}"${estilo}
                    >${hex ? "" : nombreColor}</button>`;
            }).join("")}
            </div>`
            : "";

        columna.innerHTML = `
            <div class="card h-100 product-card">
                <div class="product-card-media">
                    <img
                        src="${imagenInicial}"
                        class="card-img-top product-card-image"
                        alt="${producto.nombre}"
                    >
                    ${coloresTarjeta}
                </div>
                <div class="card-body h-100">
                    <div class="card-info h-100 d-flex flex-column">
                        <h5 class="card-title">${producto.nombre}</h5>
                        <p class="card-text">${producto.categoria || ''}</p>
                        <div class="d-flex align-items-center justify-content-between gap-2 mt-auto pt-3">
                            <p class="card-precio mb-0"><span class="precio-moneda">COP</span> $${Number(String(producto.precio ?? "").replace(/\D/g, "")).toLocaleString("es-CO")}</p>
                            ${botonCompra}
                        </div>
                    </div>
                </div>
            </div>
        `;

        contenedor.appendChild(columna);
        // Aplicar el primer color al cargar la tarjeta
        const primerSwatch = columna.querySelector(".gc-card-swatch");

        if (primerSwatch) {
            previsualizarColorTarjeta(primerSwatch, productos);
        }
    });

    botonesFiltro.forEach((boton) => {
        boton.addEventListener("click", () => {
            const categoriaBoton = boton.dataset.categoriaFiltro;
            const categoriaSeleccionada = categoriaBoton === "todos"
                ? "todos"
                : boton.classList.contains("is-selected") ? "todos" : categoriaBoton;
            let productosVisibles = 0;

            botonesFiltro.forEach((opcion) => {
                const seleccionado = opcion.dataset.categoriaFiltro === categoriaSeleccionada;
                opcion.classList.toggle("is-selected", seleccionado);
                opcion.setAttribute("aria-pressed", String(seleccionado));
            });

            contenedor.querySelectorAll(".col").forEach((columna) => {
                const mostrar = categoriaSeleccionada === "todos" ||
                    columna.dataset.categoria === categoriaSeleccionada;
                columna.classList.toggle("d-none", !mostrar);
                if (mostrar) productosVisibles++;
            });

            mensajeFiltroVacio?.classList.toggle("d-none", productosVisibles > 0);
        });
    });

    // ACTIVAR EVENTOS DE LOS BOTONES "AGREGAR AL CARRITO" DE LAS CARDS
    if (!esAdmin) escucharBotonesCarrito(productos);

    // Renderizar offcanvas del carrito con lo guardado en localStorage
    renderizarOffcanvas();

    // MOSTRAR INFORMACIÓN DEL PRODUCTO EN EL MODAL (Delegación de eventos)
    contenedor.addEventListener("click", (e) => {
        if (esAdmin) return;

        // Los puntos de color de la card cambian la miniatura en tiempo real
        const btnColorTarjeta = e.target.closest(".gc-card-swatch");
        if (btnColorTarjeta) {
            previsualizarColorTarjeta(btnColorTarjeta, productos);
            return;
        }

        const btnPersonalizar = e.target.closest("button[data-bs-target='#modalPersonalizarProducto']");

        if (!btnPersonalizar) return;

        const productoId = btnPersonalizar.dataset.productoId;
        const productoSeleccionado = productos.find(
            (p) => String(p.id) === String(productoId)
        );

        if (!productoSeleccionado) return;

        // Guardamos la referencia global del producto seleccionado
        productoActualModal = productoSeleccionado;

        // Cancelar cualquier recoloreado pendiente del producto anterior
        tokenRecolorModal++;
        imagen?.classList.remove("gc-recolor-activo");

        // Llenar datos en el modal
        if (imagen) {
            const colorInicialModal = (productoSeleccionado.colores || [])[0];
            imagen.src = imagenExactaPorColor(productoSeleccionado, colorInicialModal)
                || productoSeleccionado.imagen
                || "";
            imagen.alt = productoSeleccionado.nombre;
            // Aplicar el primer color desde que se abre el modal
            if (colorInicialModal) {
                previsualizarColorModal(colorInicialModal);
            }
        }
        if (nombre) nombre.textContent = productoSeleccionado.nombre;
        if (descripcion) descripcion.textContent = productoSeleccionado.descripcion || "Sin descripción disponible.";
        if (precio) {
            const moneda = document.createElement("span");
            moneda.className = "precio-moneda";
            moneda.textContent = "COP";
            precio.textContent = "";
            precio.appendChild(moneda);
            precio.appendChild(document.createTextNode(
                ` $${Number(String(productoSeleccionado.precio ?? "").replace(/\D/g, "")).toLocaleString("es-CO")}`
            ));
        }



        // GENERAR OPCIONES DE COLOR
        if (colores) {
            colores.replaceChildren();
            const listaColores = productoSeleccionado.colores || [];

            if (listaColores.length > 0) {
                listaColores.forEach((color, index) => {
                    const input = document.createElement("input");
                    input.type = "radio";
                    input.className = "btn-check";
                    input.name = "opcionColor";
                    input.id = `colorProducto${index}`;
                    input.value = color;
                    input.autocomplete = "off";
                    if (index === 0) input.checked = true;

                    const label = document.createElement("label");
                    label.className = "btn btn-outline-secondary gc-color-swatch";
                    label.htmlFor = input.id;
                    label.title = color;
                    label.setAttribute("aria-label", `Color ${nombreColorHex(color)}`);

                    // Si el color es un HEX válido, pintar el botón con ese color
                    const hexMatch = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(color.trim());
                    if (hexMatch) {
                        label.style.backgroundColor = color.trim();
                        // Elegir color de texto legible según luminancia
                        const hex = color.trim().replace("#", "");
                        const full = hex.length === 3 ? hex.split("").map(c => c + c).join("") : hex;
                        const r = parseInt(full.substring(0, 2), 16);
                        const g = parseInt(full.substring(2, 4), 16);
                        const b = parseInt(full.substring(4, 6), 16);
                        const luminancia = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
                        label.style.color = luminancia > 0.5 ? "#1a1a1a" : "#ffffff";
                        label.style.borderColor = "#5a3e2b";
                    }

                    colores.append(input, label);
                });
            } else {
                colores.textContent = "No hay colores especificados.";
            }
        }

        // GENERAR OPCIONES DE TAMAÑO
        if (tamanios) {
            tamanios.replaceChildren();
            const listaTamanios = productoSeleccionado.tamanios || [];

            if (listaTamanios.length > 0) {
                listaTamanios.forEach((tamano, index) => {
                    const input = document.createElement("input");
                    input.type = "radio";
                    input.className = "btn-check";
                    input.name = "opcionTamano";
                    input.id = `tamanoProducto${index}`;
                    input.value = tamano;
                    input.autocomplete = "off";
                    if (index === 0) input.checked = true;

                    const label = document.createElement("label");
                    label.className = "btn btn-tamanio";
                    label.htmlFor = input.id;
                    label.textContent = tamano;

                    tamanios.append(input, label);
                });
            } else {
                tamanios.textContent = "No hay tamaños especificados.";
            }
        }
    });

    // Elegir un color en el modal actualiza la imagen grande al instante
    colores?.addEventListener("change", (e) => {
        const inputColor = e.target.closest("input[name='opcionColor']");
        if (!inputColor || !productoActualModal) return;
        previsualizarColorModal(inputColor.value);
    });

    imagen?.addEventListener("animationend", () => {
        imagen.classList.remove("gc-recolor-activo");
    });

    // 5. ACCIÓN DEL BOTÓN DENTRO DEL MODAL (AGREGAR PRODUCTO PERSONALIZADO)
    if (botonModalAgregar) {
        botonModalAgregar.addEventListener("click", () => {
            if (esAdmin || !productoActualModal) return;

            // Obtener color y tamaño seleccionados en el modal
            const colorChecked = colores ? colores.querySelector("input[name='opcionColor']:checked") : null;
            const tamanoChecked = tamanios ? tamanios.querySelector("input[name='opcionTamano']:checked") : null;

            const normalizar = (v) => String(v ?? "Estándar").trim();
            const colorElegido = normalizar(colorChecked ? colorChecked.value : "Estándar");
            const tamanoElegido = normalizar(tamanoChecked ? tamanoChecked.value : "Estándar");

            let carrito = obtenerCarritoLocal();

            // Buscar si ya existe el producto exactamente con ese mismo color y tamaño
            const indexExistente = carrito.findIndex(p =>
                String(p.id) === String(productoActualModal.id) &&
                normalizar(p.colorElegido) === colorElegido &&
                normalizar(p.tamanoElegido) === tamanoElegido
            );

            if (indexExistente !== -1) {
                carrito[indexExistente].cantidad += 1;
            } else {
                carrito.push({
                    ...productoParaCarrito(productoActualModal, colorElegido),
                    colorElegido: colorElegido,
                    tamanoElegido: tamanoElegido,
                    cantidad: 1
                });
            }

            localStorage.setItem("carritoGiftcraft", JSON.stringify(carrito));

            // Actualizar contador y toggle
            actualizarContadorCarrito();
            renderizarOffcanvas();

            // Notificar a la pasarela
            window.dispatchEvent(new Event("carritoActualizado"));

            // Cerrar el modal de Bootstrap
            const modalEl = document.getElementById("modalPersonalizarProducto");
            if (modalEl) {
                const instancia = bootstrap.Modal.getOrCreateInstance(modalEl);
                instancia.hide();
            }

            // Alerta visual de éxito y, al confirmar/cerrar, abrir el offcanvas del carrito
            if (typeof Swal !== "undefined") {
                Swal.fire({
                    title: "¡Producto agregado!",
                    text: `${productoActualModal.nombre} (${nombreColorHex(colorElegido)}, ${tamanoElegido}) fue añadido a tu carrito.`,
                    icon: "success",
                    timer: 2000,
                    showConfirmButton: false
                }).then(() => {
                    const offcanvasCartEl = document.getElementById("offcanvasCart");
                    if (offcanvasCartEl && typeof bootstrap !== "undefined") {
                        const offcanvas = bootstrap.Offcanvas.getOrCreateInstance(offcanvasCartEl);
                        offcanvas.show();
                    }
                });
            } else {
                const offcanvasCartEl = document.getElementById("offcanvasCart");
                if (offcanvasCartEl && typeof bootstrap !== "undefined") {
                    const offcanvas = bootstrap.Offcanvas.getOrCreateInstance(offcanvasCartEl);
                    offcanvas.show();
                }
            }
        });
    }
});

// Función encargada de vincular el clic a todos los botones de "Agregar al carrito" en la card
function escucharBotonesCarrito(productos) {
    const botonesCarrito = document.querySelectorAll(".btn-carrito");

    botonesCarrito.forEach((boton) => {
        boton.addEventListener("click", (e) => {
            const idSeleccionado = e.currentTarget.dataset.productoId;
            const productoEncontrado = productos.find(
                (p) => String(p.id) === String(idSeleccionado)
            );

            if (productoEncontrado) {
                let carrito = obtenerCarritoLocal();

                // Buscar un producto que se haya agregado directamente sin opciones personalizadas
                const indexExistente = carrito.findIndex(
                    (p) => String(p.id) === String(idSeleccionado) && !p.colorElegido
                );

                if (indexExistente !== -1) {
                    carrito[indexExistente].cantidad += 1;
                } else {
                    carrito.push({
                        ...productoParaCarrito(productoEncontrado, ""),
                        colorElegido: "Estándar",
                        tamanoElegido: "Estándar",
                        cantidad: 1
                    });
                }

                localStorage.setItem("carritoGiftcraft", JSON.stringify(carrito));

                actualizarContadorCarrito();
                renderizarOffcanvas();

                // Notificar a la pasarela
                window.dispatchEvent(new Event("carritoActualizado"));

                console.log("Producto básico agregado al carrito:", productoEncontrado.nombre);
            }
        });
    });
}


