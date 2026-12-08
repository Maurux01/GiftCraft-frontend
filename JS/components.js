// Renderiza componentes reutilizables (header/footer) en todas las paginas

function getRootPrefix() {
    // Prefijo relativo desde la pagina actual hasta la raiz del proyecto.
    // Se infiere de la ruta del propio script components.js (ej. "../../JS/components.js").
    const script = document.querySelector('script[src*="components.js"]');
    const src = script ? (script.getAttribute('src') || '') : '';
    const match = src.match(/^(\.\.\/)+/);
    return match ? match[0] : '';
}

function getBasePath() {
    return getRootPrefix();
}

function getComponentsBasePath() {
    // Los componentes viven siempre en <raiz>/HTML/Components/.
    return getRootPrefix() + 'HTML/Components/';
}

function moverModalLoginAlBody(contenedor) {
    const modal = contenedor.querySelector('#modalLoginRequerido');
    if (modal && modal.parentElement !== document.body) {
        // #header-placeholder es sticky (z-index 1030): sacar el modal del body
        // evita que el backdrop de Bootstrap quede por encima de él.
        document.body.appendChild(modal);
    }
}

function cargarComponente(id, archivo) {
    const url = getComponentsBasePath() + archivo;

    fetch(url)
        .then(response => {
            if (!response.ok) throw new Error(`No se pudo cargar ${url} (${response.status})`);
            return response.text();
        })
        .then(data => {
            const contenedor = document.getElementById(id);
            if (contenedor) {
                contenedor.innerHTML = data;
                if (id === 'header-placeholder') {
                    ajustarRutasHeader(contenedor);
                    moverModalLoginAlBody(contenedor);
                    marcarActivoHeader(contenedor);
                    // Inicializar offcanvas global del carrito
                    if (typeof renderizarOffcanvas === 'function') {
                        renderizarOffcanvas();
                    }
                    inicializarEventosOffcanvas();
                    actualizarContadorCarrito();
                    window.dispatchEvent(new CustomEvent('headerLoaded'));
                }
                if (id === 'header-placeholder') {
                    ajustarRutasHeader(contenedor);
                    moverModalLoginAlBody(contenedor);
                    marcarActivoHeader(contenedor);
                    renderizarUsuarioHeader(contenedor);
                    // Inicializar offcanvas global del carrito
                    if (typeof renderizarOffcanvas === 'function') {
                        renderizarOffcanvas();
                    }
                    inicializarEventosOffcanvas();
                    actualizarContadorCarrito();
                    window.dispatchEvent(new CustomEvent('headerLoaded'));
                }
                if (id === 'footer-placeholder') {
                    ajustarRutasFooter(contenedor);
                }
            }
        })
        .catch(error => console.error('Error cargando componente:', error));
}

function ajustarRutasHeader(contenedor) {
    const prefix = getRootPrefix();
    contenedor.querySelectorAll('a[href^="/"]').forEach(a => {
        const href = a.getAttribute('href');
        a.setAttribute('href', prefix + href.replace(/^\/+/, ''));
    });
    contenedor.querySelectorAll('img[src^="/"]').forEach(img => {
        const src = img.getAttribute('src');
        img.setAttribute('src', prefix + src.replace(/^\/+/, ''));
    });
}

function obtenerSesionActiva() {
    const raw = localStorage.getItem("sesionActivaGiftcraft");
    if (!raw || raw === "undefined") return null;
    try {
        return JSON.parse(raw);
    } catch (error) {
        console.error("Error al leer sesionActivaGiftcraft:", error);
        localStorage.removeItem("sesionActivaGiftcraft");
        return null;
    }
}

function renderizarUsuarioHeader(contenedor = document) {
    const perfilLink = contenedor.querySelector("#gcPerfilLink") ||
        contenedor.querySelector('a[aria-label="Perfil"]') ||
        contenedor.querySelector('a[href*="Login.html"]');

    if (!perfilLink) return;

    const estaEnLogin = window.location.pathname
        .toLowerCase()
        .endsWith("/login/login.html");
    perfilLink.classList.toggle("active", estaEnLogin);

    let iconoPerfil = perfilLink.querySelector("i");
    let nombreSpan = perfilLink.querySelector("#gcUsuarioNombre");

    if (!nombreSpan) {
        nombreSpan = document.createElement("span");
        nombreSpan.id = "gcUsuarioNombre";
        nombreSpan.className = "gc-user-name";
        perfilLink.appendChild(nombreSpan);
    } else {
        nombreSpan.classList.add("gc-user-name");
    }

    const sesion = obtenerSesionActiva();
    const esAdmin = sesion && String(sesion.rol).toLowerCase() === "admin";
    const enlaceProductos = contenedor.querySelector('a[href*="productos.html"]');
    const enlaceCarrito = contenedor.querySelector(".gc-cart");
    const carritoOffcanvas = contenedor.querySelector("#offcanvasCart");
    enlaceProductos?.classList.toggle("d-none", Boolean(esAdmin));
    enlaceCarrito?.classList.toggle("d-none", Boolean(esAdmin));
    carritoOffcanvas?.classList.toggle("d-none", Boolean(esAdmin));

    let btnLogout = perfilLink.parentElement
        ? perfilLink.parentElement.querySelector("#gcBtnLogout")
        : null;

    if (sesion && sesion.name) {
        const primerNombre = String(sesion.name).trim().split(/\s+/)[0];
        nombreSpan.textContent = primerNombre;
        perfilLink.classList.add("gc-user-chip");
        perfilLink.setAttribute(
            "href",
            String(sesion.rol).toLowerCase() === "admin"
                ? getRootPrefix() + "HTML/Admin/Dashboard.html"
                : "#"
        );
        perfilLink.setAttribute("title", `Sesión iniciada como ${sesion.name}`);

        if (iconoPerfil) {
            iconoPerfil.classList.remove("bi-person");
            iconoPerfil.classList.add("bi-person-check-fill");
        }

        if (!btnLogout && perfilLink.parentElement) {
            btnLogout = document.createElement("button");
            btnLogout.type = "button";
            btnLogout.id = "gcBtnLogout";
            btnLogout.className = "btn btn-sm btn-outline-secondary gc-logout-btn";
            btnLogout.title = "Cerrar sesión";
            btnLogout.setAttribute("aria-label", "Cerrar sesión");
            btnLogout.innerHTML = '<i class="bi bi-box-arrow-right"></i>';

            btnLogout.addEventListener("click", (e) => {
                e.preventDefault();
                e.stopPropagation();
                localStorage.removeItem("sesionActivaGiftcraft");
                localStorage.removeItem("giftcraft.token");
                if (String(sesion.rol).toLowerCase() === "admin") {
                    window.location.href = getRootPrefix() + "HTML/productos.html";
                    return;
                }
                renderizarUsuarioHeader(document);
            });

            perfilLink.parentElement.appendChild(btnLogout);
        }
    } else {
        nombreSpan.textContent = "";
        perfilLink.classList.remove("gc-user-chip");
        perfilLink.setAttribute("href", getRootPrefix() + "HTML/Login/Login.html");
        perfilLink.removeAttribute("title");

        if (iconoPerfil) {
            iconoPerfil.classList.remove("bi-person-check-fill");
            iconoPerfil.classList.add("bi-person");
        }

        if (btnLogout) {
            btnLogout.remove();
        }
    }
}

function ajustarRutasFooter(contenedor) {
    const prefix = getRootPrefix();
    contenedor.querySelectorAll('a[href^="/"]').forEach(a => {
        const href = a.getAttribute('href');
        a.setAttribute('href', prefix + href.replace(/^\/+/, ''));
    });
    contenedor.querySelectorAll('img[src^="/"]').forEach(img => {
        const src = img.getAttribute('src');
        img.setAttribute('src', prefix + src.replace(/^\/+/, ''));
    });
}

function marcarActivoHeader(contenedor) {
    const current = (window.location.pathname.split('/').pop() || 'index.html').toLowerCase();
    contenedor.querySelectorAll('.gc-menu .nav-link').forEach(link => {
        link.classList.remove('active');
        const linkFile = (new URL(link.href, window.location.href).pathname.split('/').pop() || 'index.html').toLowerCase();
        if (linkFile === current || (current === '' && linkFile === 'index.html')) {
            link.classList.add('active');
        }
    });
}

function asegurarPlaceholder(id, posicion) {
    if (document.getElementById(id)) return;
    const div = document.createElement('div');
    div.id = id;
    if (posicion === 'footer') {
        document.body.appendChild(div);
    } else {
        document.body.insertBefore(div, document.body.firstChild);
    }
}

function cargarEstiloHeader() {
    const id = 'header-component-style';
    if (!document.getElementById(id)) {
        const link = document.createElement('link');
        link.id = id;
        link.rel = 'stylesheet';
        link.href = getBasePath() + 'CSS/components/header.css';
        document.head.appendChild(link);
    }

    // Bootstrap Icons (necesario para los iconos del header)
    const iconsId = 'bootstrap-icons-cdn';
    if (!document.getElementById(iconsId) && !document.querySelector('link[href*="bootstrap-icons"]')) {
        const icons = document.createElement('link');
        icons.id = iconsId;
        icons.rel = 'stylesheet';
        icons.href = 'https://cdn.jsdelivr.net/npm/bootstrap-icons@1.13.2/font/bootstrap-icons.min.css';
        document.head.appendChild(icons);
    }
}

function cargarEstiloFooter() {
    const id = 'footer-component-style';
    if (!document.getElementById(id)) {
        const link = document.createElement('link');
        link.id = id;
        link.rel = 'stylesheet';
        link.href = getBasePath() + 'CSS/components/footer.css';
        document.head.appendChild(link);
    }
}

// Ejecutar al cargar la pagina
document.addEventListener('DOMContentLoaded', () => {
    cargarEstiloHeader();
    cargarEstiloFooter();
    asegurarPlaceholder('header-placeholder', 'header');
    asegurarPlaceholder('footer-placeholder', 'footer');

    cargarComponente('header-placeholder', 'header.html');
    cargarComponente('footer-placeholder', 'footer.html');
});

// Función global para actualizar todos los contadores del carrito
function actualizarContadorCarrito() {
    const datos = localStorage.getItem("carritoGiftcraft");
    const carrito = (datos && datos !== "undefined") ? JSON.parse(datos) : [];

    // Sumar la cantidad total de artículos (un item en 0 no cuenta como 1)
    const totalArticulos = carrito.reduce((sum, item) => sum + normalizarCantidadItem(item), 0);

    // Buscar los badges en el HTML
    const elementosContador = document.querySelectorAll(".contador-carrito, #contador-articulos");

    elementosContador.forEach(el => {
        if (el.id === "contador-articulos") {
            el.textContent = `${totalArticulos} ${totalArticulos === 1 ? 'elemento' : 'elementos'}`;
        } else {
            el.textContent = totalArticulos;
        }
    });
}

function notificarCambioCarrito() {
    window.dispatchEvent(new Event("carritoActualizado"));
}

// Ejecutar al cargar la página
document.addEventListener("DOMContentLoaded", () => {
    actualizarContadorCarrito();

    // Si usas renderizado dinámico de componentes (header-placeholder), reintentamos a los 300ms
    setTimeout(actualizarContadorCarrito, 300);
});

// 2. Escuchar cambios desde otras pestañas
window.addEventListener("storage", (e) => {
    if (e.key === "carritoGiftcraft") {
        actualizarContadorCarrito();
        if (typeof renderizarCarrito === "function") {
            renderizarCarrito();
        }
        if (typeof renderizarOffcanvas === "function") {
            renderizarOffcanvas();
        }
    }
});

// Convierte un HEX a un nombre de color aproximado
function nombreColorHex(hex) {
    const valor = String(hex ?? "").trim();
    if (!valor) return "Color";
    if (!valor.startsWith("#")) return valor;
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

// --- Offcanvas global del carrito ---
// Devuelve una cantidad válida (>= 0). Un producto reducido a 0 se conserva,
// pero no debe contarse como 1 en el badge ni en el carrito.
function normalizarCantidadItem(item) {
    const cantidad = Number(item && item.cantidad);
    return Number.isFinite(cantidad) ? Math.max(0, cantidad) : 1;
}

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

function renderizarOffcanvas() {
    const offcanvas = document.getElementById("offcanvasCart");
    if (!offcanvas) return;
    const lista = offcanvas.querySelector("ul.list-group");
    if (!lista) return;
    const totalLi = lista.querySelector("li.fw-bold");
    // Limpiar items existentes (conservar el li de total)
    lista.querySelectorAll("li[data-precio]").forEach((li) => li.remove());

    const carrito = obtenerCarritoLocal();
    carrito.forEach((producto, index) => {
        const precio = Number(producto.precio) || 0;
        const cantidad = normalizarCantidadItem(producto);
        const subtotal = precio * cantidad;
        const imagen = producto.imagen || getRootPrefix() + 'ASSETS/img/header/footer/regalo.png';
        const li = document.createElement("li");
        li.className = "list-group-item d-flex justify-content-between align-items-center gc-cart-item";
        li.setAttribute("data-precio", String(subtotal));
        li.setAttribute("data-nombre", producto.nombre);
        li.setAttribute("data-index", String(index));
        li.innerHTML = `
            <div class="gc-cart-item-left">
                <img src="${imagen}" alt="" class="gc-cart-thumb">
                <div class="gc-cart-item-info">
                    <span class="gc-cart-item-name">${producto.nombre}</span>
                    <small class="gc-cart-item-meta d-block">${nombreColorHex(producto.colorElegido) || 'Estándar'} · ${producto.tamanoElegido || 'Estándar'}</small>
                </div>
            </div>
            <div class="d-flex align-items-center gap-2 flex-wrap justify-content-end">
                <div class="gc-qty-control d-flex align-items-center gap-1">
                    <button type="button" class="btn btn-sm gc-qty-btn gc-qty-dec" data-index="${index}" aria-label="Disminuir cantidad">-</button>
                    <span class="gc-qty-value">${cantidad}</span>
                    <button type="button" class="btn btn-sm gc-qty-btn gc-qty-inc" data-index="${index}" aria-label="Aumentar cantidad">+</button>
                </div>
                <span class="gc-cart-item-price">$${subtotal.toLocaleString("es-CO")}</span>
                <button type="button" class="btn btn-sm btn-outline-danger gc-btn-trash" data-index="${index}" aria-label="Eliminar ${producto.nombre}"><i class="bi bi-trash3"></i></button>
            </div>
        `;
        if (totalLi) {
            lista.insertBefore(li, totalLi);
        } else {
            lista.appendChild(li);
        }
    });

    recalcularTotalOffcanvas();
}

function recalcularTotalOffcanvas() {
    const offcanvas = document.getElementById("offcanvasCart");
    if (!offcanvas) return;
    const lista = offcanvas.querySelector("ul.list-group");
    const totalValor = offcanvas.querySelector("li.fw-bold .gc-cart-total-value");
    if (!lista) return;
    let total = 0;
    lista.querySelectorAll("li[data-precio]").forEach((li) => {
        total += parseInt(li.getAttribute("data-precio"), 10) || 0;
    });
    if (totalValor) {
        totalValor.textContent = "$" + total.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    }
}

let _offcanvasEventosInicializados = false;

function inicializarEventosOffcanvas() {
    if (_offcanvasEventosInicializados) return;
    const offcanvasEl = document.getElementById("offcanvasCart");
    if (!offcanvasEl) return;
    _offcanvasEventosInicializados = true;
    offcanvasEl.addEventListener("click", (e) => {
        const sesion = obtenerSesionActiva();
        if (sesion && String(sesion.rol).toLowerCase() === "admin") {
            e.preventDefault();
            return;
        }

        // Redirección a la pasarela: requiere sesión iniciada
        const btnPasarela = e.target.closest("#btnIrPasarela");
        if (btnPasarela) {
            e.preventDefault();
            if (obtenerSesionActiva()) {
                window.location.href = getRootPrefix() + "HTML/Carrito.html";
            } else if (typeof bootstrap !== "undefined") {
                bootstrap.Offcanvas.getOrCreateInstance(offcanvasEl).hide();
                const modalEl = document.getElementById("modalLoginRequerido");
                if (modalEl) {
                    bootstrap.Modal.getOrCreateInstance(modalEl).show();
                }
            }
            return;
        }

        const btnInc = e.target.closest("button.gc-qty-inc");
        const btnDec = e.target.closest("button.gc-qty-dec");
        const btnEliminar = e.target.closest("button.btn-outline-danger");

        let carrito = obtenerCarritoLocal();
        let changed = false;

        if (btnInc || btnDec) {
            const btn = btnInc || btnDec;
            const idx = parseInt(btn.getAttribute("data-index"), 10);
            if (!isNaN(idx) && carrito[idx]) {
                const delta = btnInc ? 1 : -1;
                // Conservar la fila aunque llegue a 0: solo se quita con el botón de eliminar.
                carrito[idx].cantidad = Math.max(0, normalizarCantidadItem(carrito[idx]) + delta);
                changed = true;
            }
        } else if (btnEliminar) {
            const idx = parseInt(btnEliminar.getAttribute("data-index"), 10);
            if (!isNaN(idx) && carrito[idx]) {
                carrito.splice(idx, 1);
                changed = true;
            } else {
                const li = btnEliminar.closest("li[data-precio]");
                const nombre = li ? li.getAttribute("data-nombre") : null;
                const i = carrito.findIndex((p) => p.nombre === nombre);
                if (i !== -1) {
                    carrito.splice(i, 1);
                    changed = true;
                }
            }
        }

        if (changed) {
            localStorage.setItem("carritoGiftcraft", JSON.stringify(carrito));

            renderizarOffcanvas();
            actualizarContadorCarrito();

            // Avisar a las demás vistas que el carrito cambió
            notificarCambioCarrito();
        }
    });
    window.addEventListener("storage", (e) => {
        if (e.key === "carritoGiftcraft") {
            actualizarContadorCarrito();
            if (typeof renderizarCarrito === "function") {
                renderizarCarrito();
            }
            if (typeof renderizarOffcanvas === "function") {
                renderizarOffcanvas();
            }
        }
        if (e.key === "sesionActivaGiftcraft") {
            renderizarUsuarioHeader(document);
        }
    });
}