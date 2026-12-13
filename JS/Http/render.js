// Página de errores HTTP conectada a HTTPS-craft.
// Uso: HTML/render.html?code=401
// Muestra la imagen, el código, el nombre y el mensaje del error solicitado.
import {
  HTTP_CRAFT_URL,
  listarCodigosHttp,
  obtenerCatalogoLocal,
  urlImagenHttp,
  urlImagenRespaldo
} from './httpCraft.js';

const CODIGO_POR_DEFECTO = 404;

const estado = {
  codigos: [],
  codigo: CODIGO_POR_DEFECTO,
  origen: 'local'
};

const refs = {};

document.addEventListener('DOMContentLoaded', iniciar);

async function iniciar() {
  refs.contenedor = document.getElementById('errorContenedor');
  refs.etiqueta = document.getElementById('errorEtiqueta');
  refs.codigo = document.getElementById('errorCodigo');
  refs.titulo = document.getElementById('errorTitulo');
  refs.mensaje = document.getElementById('errorMensaje');
  refs.imagen = document.getElementById('errorImagen');
  refs.sinImagen = document.getElementById('errorSinImagen');
  refs.estadoCatalogo = document.getElementById('estadoCatalogo');
  refs.btnLogin = document.getElementById('btnIniciarSesion');

  estado.codigo = obtenerCodigoSolicitado();
  estado.codigos = obtenerCatalogoLocal();

  // Pinta al instante con el catálogo local y luego intenta consumir la API.
  pintar();
  mostrarEstado('verificando', null);

  const { codigos, origen, fuente } = await listarCodigosHttp();

  if (origen === 'remoto') {
    estado.codigos = codigos;
    estado.origen = origen;
    pintar();
  }

  mostrarEstado(origen, codigos.length, fuente);
}

// Acepta ?code=401, ?codigo=401, ?status=401, ?error=401 o #401.
function obtenerCodigoSolicitado() {
  const parametros = new URLSearchParams(window.location.search);
  const candidatos = [
    parametros.get('code'),
    parametros.get('codigo'),
    parametros.get('status'),
    parametros.get('error'),
    window.location.hash.replace(/^#\/?/, '')
  ];

  for (const candidato of candidatos) {
    if (candidato === null || candidato === '') continue;
    const numero = Number(candidato);
    if (Number.isInteger(numero) && numero >= 100 && numero <= 599) {
      return numero;
    }
  }

  return CODIGO_POR_DEFECTO;
}

function buscarCodigo(codigo) {
  return estado.codigos.find((item) => item.code === codigo) || null;
}

function pintar() {
  const codigo = estado.codigo;
  const info = buscarCodigo(codigo);
  const familia = `${Math.floor(codigo / 100)}xx`;
  const nombre = info ? info.name : 'Código no registrado';
  const mensaje = info
    ? info.description
    : 'HTTPS-craft no tiene registrado este código. Revisa la dirección o vuelve al inicio.';

  if (refs.contenedor) {
    refs.contenedor.dataset.familia = familia;
  }

  document.title = `${codigo} ${nombre} | GiftCraft`;

  if (refs.etiqueta) {
    refs.etiqueta.textContent = `Error HTTP · ${familia}`;
  }
  if (refs.codigo) {
    refs.codigo.textContent = String(codigo);
  }
  if (refs.titulo) {
    refs.titulo.textContent = nombre;
  }
  if (refs.mensaje) {
    refs.mensaje.textContent = mensaje;
  }

  if (refs.btnLogin) {
    const esErrorDeAcceso = codigo === 401 || codigo === 403;
    refs.btnLogin.classList.toggle('d-none', !esErrorDeAcceso);
  }

  cargarImagen(codigo, nombre);
}

function cargarImagen(codigo, nombre) {
  if (!refs.imagen) return;

  const fuentes = [
    urlImagenHttp(codigo, 'png'),
    urlImagenHttp(codigo, 'svg'),
    urlImagenRespaldo(codigo, 'png'),
    urlImagenRespaldo(codigo, 'svg')
  ];

  let indice = 0;
  let reintentos = 0;
  let esperando = false;

  const mostrarSinImagen = () => {
    refs.imagen.classList.add('d-none');
    refs.imagen.removeAttribute('src');
    refs.sinImagen?.classList.remove('d-none');
  };

  const intentar = () => {
    esperando = false;
    if (indice >= fuentes.length) {
      // Un fallo momentáneo de red (Render despertando) puede tumbar las cuatro
      // fuentes; antes de rendirnos se reintenta una vez.
      if (reintentos < 1) {
        reintentos += 1;
        indice = 0;
        esperando = true;
        setTimeout(iniciarCadena, 1500);
        return;
      }
      mostrarSinImagen();
      return;
    }
    refs.imagen.src = fuentes[indice];
    indice += 1;
  };

  const iniciarCadena = () => {
    refs.imagen.classList.remove('d-none');
    refs.sinImagen?.classList.add('d-none');
    intentar();
  };

  refs.imagen.alt = `Imagen HTTP ${codigo}: ${nombre}`;
  refs.imagen.onerror = intentar;

  // Tocar el aviso de imagen no disponible vuelve a intentar la carga.
  if (refs.sinImagen) {
    refs.sinImagen.onclick = reintentarDesdeAviso;
    refs.sinImagen.onkeydown = (evento) => {
      if (evento.key === 'Enter' || evento.key === ' ') {
        evento.preventDefault();
        reintentarDesdeAviso();
      }
    };
  }

  function reintentarDesdeAviso() {
    if (esperando) return;
    reintentos = 0;
    indice = 0;
    iniciarCadena();
  }

  iniciarCadena();
}

function mostrarEstado(origen, total, fuente) {
  if (!refs.estadoCatalogo) return;

  refs.estadoCatalogo.classList.remove('is-remoto', 'is-local', 'is-verificando');
  refs.estadoCatalogo.classList.add(origen === 'remoto' ? 'is-remoto' : 'is-local');

  if (origen === 'verificando') {
    refs.estadoCatalogo.innerHTML = `
      <span class="spinner-border spinner-border-sm" aria-hidden="true"></span>
      <span>Consultando el catálogo de <strong>HTTPS-craft</strong>…</span>
    `;
    return;
  }

  if (origen === 'remoto') {
    refs.estadoCatalogo.innerHTML = `
      <i class="bi bi-broadcast" aria-hidden="true"></i>
      <span>
        Catálogo de
        <a href="${HTTP_CRAFT_URL}" target="_blank" rel="noopener">HTTPS-craft</a>
        · ${total} códigos disponibles
      </span>
    `;
    return;
  }

  refs.estadoCatalogo.innerHTML = `
    <i class="bi bi-cloud-check" aria-hidden="true"></i>
    <span>
      Imagen servida por
      <a href="${HTTP_CRAFT_URL}" target="_blank" rel="noopener">HTTPS-craft</a>
      · catálogo local de respaldo
    </span>
  `;
}
