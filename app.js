/**
 * ============================================================================
 * Simulador Académico de Pago Móvil (PWA Offline-First para iOS Safari y PC)
 * Archivo: app.js
 * Descripción:
 *   - Validación estricta en doble capa (UI en tiempo real + capa lógica).
 *   - Renderizado en HTML5 Canvas a resolución nativa recortando barra de estado.
 *   - Exportación a Blob PNG nítido compatible con "Guardar en Fotos" de iOS.
 *   - Registro de Service Worker con ruta relativa (./sw.js) para Modo Avión.
 * ============================================================================
 */

'use strict';

/* --------------------------------------------------------------------------
 * 1. CONSTANTES DE REGLAS DE NEGOCIO Y SEGURIDAD
 * -------------------------------------------------------------------------- */
const LIMITE_MAXIMO_BS = 3000.00;
const COMISION_INTERBANCARIA_BS = 14.00;
const CUENTA_DEBITADA_ULTIMOS4 = '5607';

/** Catálogo oficial validado de bancos SUDEBAN para verificación en capa lógica */
const BANCOS_SUDEBAN = Object.freeze({
  '0191': 'BNC',
  '0156': '100% Banco',
  '0171': 'Activo',
  '0172': 'Bancamiga',
  '0114': 'BanCaribe',
  '0168': 'BanCrecer',
  '0134': 'Banesco',
  '0177': 'BANFANB',
  '0146': 'BanGente',
  '0174': 'BanPlus',
  '0175': 'BDT',
  '0151': 'BFC',
  '0128': 'Caroní',
  '0157': 'Del Sur',
  '0115': 'Exterior',
  '0601': 'I.M.C.P.',
  '0105': 'Mercantil',
  '0178': 'N58 Banco Digital',
  '0138': 'Plaza',
  '0108': 'Provincial',
  '0169': 'R4',
  '0137': 'Sofitasa',
  '0163': 'Tesoro',
  '0104': 'Venezolano',
  '0102': 'Venezuela'
});

const PREFIJOS_VALIDOS = Object.freeze(['V', 'E', 'J', 'P', 'G']);
const OPERADORAS_VALIDAS = Object.freeze(['0412', '0414', '0424', '0416', '0426']);

/* --------------------------------------------------------------------------
 * 2. CALIBRACIÓN EXACTA DE COORDENADAS SOBRE comprobante-base.jpg
 * --------------------------------------------------------------------------
 * Inspección programática previa sobre comprobante-base.jpg:
 *   - Resolución original (naturalWidth x naturalHeight): 1170 x 2532 px.
 *   - Barra de estado original (hora 4:50, señal, LTE, batería 67): y = 0..109 px.
 *   - Corte superior limpio (cropTopPx): y = 116 px (fondo uniforme #1c1c26,
 *     24 px encima del borde del modal en y = 140 px).
 *   - Área resultante recortada: 1170 x 2416 px.
 *   - Todas las cajas (x, y, w, h) están expresadas en proporciones [0.0 .. 1.0]
 *     relativas al área recortada (1170 x 2416) y respetan todas las líneas
 *     horizontales divisorias, bordes laterales y la barra inferior del BNC.
 *   - Borde izquierdo exacto del ícono de copiar original: x = 398 px (0.340171).
 * -------------------------------------------------------------------------- */
const COORDS = {
  // Dimensiones de referencia usadas durante la calibración
  sourceWidth: 1170,
  sourceHeight: 2532,
  cropTopRatio: 116 / 2532, // 0.045814 -> recorta la barra de estado superior

  // Tipografía original exacta del comprobante base (Montserrat local @ 45px en 1170w)
  fontFamily: '"Montserrat", sans-serif',
  fontSizeRatio: 45 / 1170,   // 0.038462
  lineHeightRatio: 77 / 2416, // 0.031871

  // Ícono de copiar original (x=398..457, y_orig=1869..1937 -> NO BORRAR NI PISAR)
  copyIcon: {
    left: 398 / 1170,          // 0.340171
    top: (1869 - 116) / 2416,  // 0.725579
    w: 60 / 1170,              // 0.051282
    h: 69 / 2416               // 0.028560
  },

  // Zona táctil interactiva en porcentajes sobre la imagen renderizada
  copyHotspot: {
    leftPct: 8.97,
    topPct: 71.77,
    widthPct: 31.62,
    heightPct: 4.35
  },

  // Cajas de limpieza (x, y, w, h en 0.0..1.0) y anclajes tipográficos por campo
  fields: {
    // Sobrescribe los últimos 4 dígitos ("8432" -> "5607") en "Cta. Ahorro Naranja BNC: ***5607"
    cuentaDebitada: {
      x: 754 / 1170,             // 0.644444 (justo después de '***' en x=752)
      y: (562 - 116) / 2416,     // 0.184603
      w: 140 / 1170,             // 0.119658 (cubre '8432' en x=756..861 con margen limpio)
      h: 62 / 2416,              // 0.025662
      bgColor: '#000000',
      textColor: '#d0d0d0',
      fontWeight: '400',
      textX: 756 / 1170,         // 0.646154
      baselineY: (607 - 116) / 2416, // 0.203228
      maxWidth: 135 / 1170       // 0.115385
    },

    // Entre línea divisoria y_orig=751 y etiqueta "Monto:" y_orig=1024
    beneficiario: {
      x: 95 / 1170,             // 0.081197
      y: (770 - 116) / 2416,    // 0.270695
      w: 975 / 1170,            // 0.833333
      h: 220 / 2416,            // 0.091060
      bgColor: '#000000',
      textColor: '#d1d1d6',
      fontWeight: '400',
      textX: 120 / 1170,        // 0.102564
      baselineY: (855 - 116) / 2416, // 0.305877 (línea 1)
      maxWidth: 895 / 1170,     // 0.764957
      maxLines: 2
    },

    // Entre línea divisoria y_orig=1077 y etiqueta "Comisión:" y_orig=1270
    monto: {
      x: 95 / 1170,             // 0.081197
      y: (1100 - 116) / 2416,   // 0.407285
      w: 975 / 1170,            // 0.833333
      h: 130 / 2416,            // 0.053808
      fontSizeRatio: 45 / 1170, // 0.038462
      bgColor: '#000000',
      textColor: '#d1d1d6',
      fontWeight: '400',
      textX: 121 / 1170,        // 0.103419
      baselineY: (1180 - 116) / 2416, // 0.440397
      maxWidth: 895 / 1170      // 0.764957
    },

    // Se completa inmediatamente abajo derivando sus valores de monto y total
    comision: null,

    // Entre línea divisoria y_orig=1572 y etiqueta "Referencia:" y_orig=1765
    total: {
      x: 95 / 1170,             // 0.081197
      y: (1595 - 116) / 2416,   // 0.612169
      w: 975 / 1170,            // 0.833333
      h: 130 / 2416,            // 0.053808
      fontSizeRatio: 45 / 1170, // 0.038462
      bgColor: '#000000',
      textColor: '#ffffff',
      fontWeight: '700',
      textX: 120 / 1170,        // 0.102564
      baselineY: (1676 - 116) / 2416, // 0.645695
      maxWidth: 895 / 1170      // 0.764957
    },

    // Entre línea y_orig=1820 y etiqueta "Código autorizador:" y_orig=2018.
    // Ancho limitado a x_orig=388 (10 px antes del ícono de copiar en x_orig=398).
    referencia: {
      x: 95 / 1170,             // 0.081197
      y: (1845 - 116) / 2416,   // 0.715646
      w: 293 / 1170,            // 0.250427 (termina en x=388 < 398)
      h: 120 / 2416,            // 0.049669
      bgColor: '#000000',
      textColor: '#ffffff',
      fontWeight: '700',
      textX: 119 / 1170,        // 0.101709
      baselineY: (1929 - 116) / 2416, // 0.750414
      maxWidth: 256 / 1170      // 0.218803 (garantiza margen limpio antes de x=398)
    },

    // Entre línea y_orig=2072 y borde superior de la barra BNC y_orig=2189
    codigoAutorizador: {
      x: 95 / 1170,             // 0.081197
      y: (2090 - 116) / 2416,   // 0.817053
      w: 975 / 1170,            // 0.833333
      h: 95 / 2416,             // 0.039321 (termina en y_orig=2185 < 2189)
      bgColor: '#000000',
      textColor: '#d1d1d6',
      fontWeight: '400',
      textX: 119 / 1170,        // 0.101709
      baselineY: (2176 - 116) / 2416, // 0.852649
      maxWidth: 895 / 1170      // 0.764957
    }
  }
};

// Derivar fila de comisión directamente de COORDS.fields.monto y COORDS.fields.total
COORDS.fields.comision = {
  x: COORDS.fields.monto.x,
  y: (COORDS.fields.monto.y + COORDS.fields.total.y) / 2,
  w: COORDS.fields.monto.w,
  h: COORDS.fields.monto.h,
  fontSizeRatio: COORDS.fields.monto.fontSizeRatio,
  bgColor: '#000000',
  textColor: '#e07a6c',
  fontWeight: COORDS.fields.monto.fontWeight,
  textX: COORDS.fields.monto.textX,
  baselineY: (COORDS.fields.monto.baselineY + COORDS.fields.total.baselineY) / 2,
  maxWidth: COORDS.fields.monto.maxWidth
};

Object.freeze(COORDS.fields);
Object.freeze(COORDS);

/* --------------------------------------------------------------------------
 * 3. REFERENCIAS DEL DOM Y ESTADO EN MEMORIA (100% RAM / CERO STORAGE)
 * -------------------------------------------------------------------------- */
const CODIGO_ACCESO_INTERNO = '4946';
const LONGITUD_PIN = 4;

/** Estado de bloqueo exclusivamente en memoria RAM (jamás en storage ni cookies) */
let appDesbloqueada = false;
let pinBuffer = '';
let pinEnPausaError = false;
let timerErrorPin = null;
let timerOcultarBloqueo = null;

/** Bloqueos de concurrencia para evitar envíos dobles o registros duplicados */
let generandoComprobante = false;
let compartiendoImagen = false;
let eventosInicializados = false;
let swListenersRegistrados = false;

const dom = {
  pantallaBloqueo: document.getElementById('pantalla-bloqueo'),
  pinIndicadores: document.getElementById('pin-indicadores'),
  pinPuntos: Array.from(document.querySelectorAll('#pin-indicadores .pin-punto')),
  pinTeclado: document.querySelector('.pin-teclado'),
  btnPinBorrar: document.getElementById('btn-pin-borrar'),
  appContenedor: document.getElementById('app-contenedor'),
  vistaFormulario: document.getElementById('vista-formulario'),
  vistaComprobante: document.getElementById('vista-comprobante'),
  formPago: document.getElementById('form-pago'),
  selectPrefijo: document.getElementById('select-prefijo'),
  inputCedula: document.getElementById('input-cedula'),
  selectOperadora: document.getElementById('select-operadora'),
  inputTelefono: document.getElementById('input-telefono'),
  inputNombre: document.getElementById('nombre'),
  selectBanco: document.getElementById('select-banco'),
  inputMonto: document.getElementById('input-monto'),
  alertaMonto: document.getElementById('alerta-monto'),
  textoComisionResumen: document.getElementById('texto-comision-resumen'),
  textoTotalResumen: document.getElementById('texto-total-resumen'),
  btnPagar: document.getElementById('btn-pagar'),
  btnNuevoPago: document.getElementById('btn-nuevo-pago'),
  btnGuardarImg: document.getElementById('btn-guardar-img'),
  comprobanteImg: document.getElementById('comprobante-img'),
  comprobanteCanvas: document.getElementById('comprobante-canvas'),
  zonaCopiarRef: document.getElementById('zona-copiar-ref'),
  toast: document.getElementById('toast'),
  estadoOffline: document.getElementById('estado-offline'),
  textoOffline: document.getElementById('texto-offline')
};

/** Estado del comprobante activo (para liberar ObjectURL y compartir PNG) */
let estadoComprobante = {
  blob: null,
  objectUrl: null,
  referencia: '',
  toastTimer: null
};

/**
 * Libera de forma segura el ObjectURL y el Blob del comprobante anterior
 * para prevenir fugas de memoria al generar nuevos pagos o volver al formulario.
 *
 * @param {boolean} [limpiarImagenDom=false] - Si es true, limpia también el atributo src del <img>.
 */
function liberarComprobanteActual(limpiarImagenDom = false) {
  if (estadoComprobante.objectUrl) {
    try {
      URL.revokeObjectURL(estadoComprobante.objectUrl);
    } catch (_) {
      // Ignorar si el navegador ya invalidó la URL
    }
    estadoComprobante.objectUrl = null;
  }
  estadoComprobante.blob = null;
  estadoComprobante.referencia = '';

  if (limpiarImagenDom && dom.comprobanteImg) {
    dom.comprobanteImg.removeAttribute('src');
  }
}

/* --------------------------------------------------------------------------
 * 3.1. CONTROL DE PANTALLA DE ACCESO CON CÓDIGO INTERNO (4946)
 * -------------------------------------------------------------------------- */

/**
 * Sincroniza visualmente los 4 indicadores circulares con la longitud recibida.
 *
 * @param {number} [cantidadActivos=pinBuffer.length]
 */
function actualizarIndicadoresPin(cantidadActivos = pinBuffer.length) {
  if (!Array.isArray(dom.pinPuntos) || dom.pinPuntos.length === 0) return;
  for (let i = 0; i < dom.pinPuntos.length; i++) {
    const punto = dom.pinPuntos[i];
    if (punto) {
      punto.classList.toggle('activo', i < cantidadActivos);
    }
  }
}

/**
 * Bloquea inmediatamente la aplicación, limpia cualquier buffer de PIN en RAM
 * y restaura la pantalla negra de acceso (usado al iniciar y al volver de bfcache).
 */
function bloquearApp() {
  appDesbloqueada = false;
  pinBuffer = '';
  pinEnPausaError = false;

  if (timerErrorPin) {
    clearTimeout(timerErrorPin);
    timerErrorPin = null;
  }
  if (timerOcultarBloqueo) {
    clearTimeout(timerOcultarBloqueo);
    timerOcultarBloqueo = null;
  }

  if (document.activeElement && typeof document.activeElement.blur === 'function') {
    document.activeElement.blur();
  }

  if (dom.appContenedor) {
    dom.appContenedor.hidden = true;
    dom.appContenedor.classList.add('oculto');
    dom.appContenedor.setAttribute('aria-hidden', 'true');
  }

  liberarComprobanteActual(true);
  if (dom.vistaComprobante && dom.vistaFormulario) {
    dom.vistaComprobante.classList.add('oculto');
    dom.vistaFormulario.classList.remove('oculto');
  }
  if (dom.toast) {
    dom.toast.classList.remove('visible');
  }

  if (dom.pinIndicadores) {
    dom.pinIndicadores.classList.remove('sacudir');
  }
  actualizarIndicadoresPin(0);

  if (dom.pantallaBloqueo) {
    dom.pantallaBloqueo.hidden = false;
    dom.pantallaBloqueo.classList.remove('oculto', 'desbloqueada');
    dom.pantallaBloqueo.removeAttribute('aria-hidden');
  }
}

/**
 * Limpia el PIN en memoria RAM, revela el contenedor principal y oculta
 * la pantalla de bloqueo con una transición suave sin bloquear la interacción.
 */
function desbloquearApp() {
  pinBuffer = '';
  pinEnPausaError = false;
  appDesbloqueada = true;

  if (timerErrorPin) {
    clearTimeout(timerErrorPin);
    timerErrorPin = null;
  }
  if (timerOcultarBloqueo) {
    clearTimeout(timerOcultarBloqueo);
    timerOcultarBloqueo = null;
  }

  if (document.activeElement && typeof document.activeElement.blur === 'function') {
    document.activeElement.blur();
  }

  if (dom.appContenedor) {
    dom.appContenedor.hidden = false;
    dom.appContenedor.classList.remove('oculto');
    dom.appContenedor.removeAttribute('aria-hidden');
  }

  validarFormularioTiempoReal();

  if (dom.pantallaBloqueo) {
    dom.pantallaBloqueo.classList.add('desbloqueada');
    dom.pantallaBloqueo.setAttribute('aria-hidden', 'true');

    timerOcultarBloqueo = setTimeout(() => {
      timerOcultarBloqueo = null;
      if (appDesbloqueada && dom.pantallaBloqueo) {
        dom.pantallaBloqueo.hidden = true;
        dom.pantallaBloqueo.classList.add('oculto');
      }
      actualizarIndicadoresPin(0);
    }, 210);
  } else {
    actualizarIndicadoresPin(0);
  }
}

/**
 * Registra un dígito en el buffer en memoria y valida automáticamente al 4.º dígito.
 *
 * @param {string} digito - Carácter numérico entre '0' y '9'.
 */
function ingresarDigitoPin(digito) {
  if (appDesbloqueada || pinEnPausaError) return;
  if (!/^[0-9]$/.test(String(digito))) return;
  if (pinBuffer.length >= LONGITUD_PIN) return;

  pinBuffer += String(digito);
  actualizarIndicadoresPin();

  if (pinBuffer.length < LONGITUD_PIN) {
    return;
  }

  if (pinBuffer === CODIGO_ACCESO_INTERNO) {
    desbloquearApp();
    return;
  }

  // PIN incorrecto: sacudida breve + feedback táctil si existe + limpieza tras 250 ms sin pistas
  pinEnPausaError = true;

  if (typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate([35, 30, 35]);
    } catch (_) {
      // Ignorar en plataformas que no soportan vibración web
    }
  }

  if (dom.pinIndicadores) {
    dom.pinIndicadores.classList.remove('sacudir');
    void dom.pinIndicadores.offsetWidth;
    dom.pinIndicadores.classList.add('sacudir');
  }

  if (timerErrorPin) {
    clearTimeout(timerErrorPin);
  }
  timerErrorPin = setTimeout(() => {
    timerErrorPin = null;
    pinBuffer = '';
    pinEnPausaError = false;
    if (dom.pinIndicadores) {
      dom.pinIndicadores.classList.remove('sacudir');
    }
    actualizarIndicadoresPin(0);
  }, 250);
}

/**
 * Elimina el último dígito ingresado en la pantalla de bloqueo.
 */
function borrarDigitoPin() {
  if (appDesbloqueada || pinEnPausaError) return;
  if (pinBuffer.length === 0) return;
  pinBuffer = pinBuffer.slice(0, -1);
  actualizarIndicadoresPin();
}

/** Lista de recursos locales obligatorios para confirmar disponibilidad 100% offline */
const RECURSOS_CRITICOS_OFFLINE = Object.freeze([
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.json',
  './comprobante-base.jpg',
  './fonts/montserrat-latin.woff2',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png'
]);

/** Imagen base precargada localmente para ejecución instantánea sin red */
const imagenPlantilla = new Image();
imagenPlantilla.decoding = 'async';
imagenPlantilla.src = './comprobante-base.jpg';
let promesaImagenPlantilla = null;

/** Estado idempotente de registro y activación de la fuente local Montserrat para Canvas */
let promesaFuenteMontserrat = null;
let fuenteMontserratRegistrada = false;
let fuenteMontserratLista = false;

/**
 * Carga ./fonts/montserrat-latin.woff2 de forma estrictamente idempotente
 * (sin descargar ni registrar FontFace repetidas veces si ya está activa) y
 * garantiza que los pesos 400 y 700 estén listos antes de cualquier fillText.
 *
 * @returns {Promise<void>}
 */
async function cargarFuenteMontserrat() {
  if (fuenteMontserratLista) {
    const sigueDisponible =
      !document.fonts ||
      typeof document.fonts.check !== 'function' ||
      (document.fonts.check('400 32px "Montserrat"') && document.fonts.check('700 32px "Montserrat"'));

    if (sigueDisponible) {
      return;
    }
    fuenteMontserratLista = false;
  }

  if (promesaFuenteMontserrat) {
    return promesaFuenteMontserrat;
  }

  promesaFuenteMontserrat = (async () => {
    let yaCargadaEnDocument = false;
    if (document.fonts && typeof document.fonts.forEach === 'function') {
      document.fonts.forEach((face) => {
        if (
          face &&
          String(face.family || '').replace(/["']/g, '').trim().toLowerCase() === 'montserrat' &&
          face.status === 'loaded'
        ) {
          yaCargadaEnDocument = true;
        }
      });
    }

    if (!fuenteMontserratRegistrada && !yaCargadaEnDocument) {
      try {
        const respuesta = await fetch('./fonts/montserrat-latin.woff2');
        if (!respuesta.ok) {
          throw new Error(`No se pudo cargar ./fonts/montserrat-latin.woff2 (${respuesta.status})`);
        }
        const buffer = await respuesta.arrayBuffer();

        if (typeof FontFace === 'function' && document.fonts && typeof document.fonts.add === 'function') {
          const font = new FontFace('Montserrat', buffer, {
            style: 'normal',
            weight: '100 900',
            display: 'block'
          });
          await font.load();
          document.fonts.add(font);
        }
        fuenteMontserratRegistrada = true;
      } catch (errCarga) {
        if (!document.fonts || typeof document.fonts.load !== 'function') {
          throw errCarga;
        }
      }
    } else {
      fuenteMontserratRegistrada = true;
    }

    if (document.fonts && typeof document.fonts.load === 'function') {
      await Promise.all([
        document.fonts.load('400 45px "Montserrat"'),
        document.fonts.load('700 45px "Montserrat"'),
        document.fonts.ready
      ]);
    }

    fuenteMontserratLista = true;
  })().catch((error) => {
    promesaFuenteMontserrat = null;
    fuenteMontserratLista = false;
    throw error;
  });

  return promesaFuenteMontserrat;
}

/* --------------------------------------------------------------------------
 * 4. FUNCIONES UTILITARIAS DE FORMATO Y PARSEO
 * -------------------------------------------------------------------------- */

/**
 * Devuelve la comisión aplicable según el código del banco seleccionado:
 * si es '0191' (BNC), devuelve 0; para cualquier otro código, devuelve 14.00.
 *
 * @param {string} valorBanco - Código de 4 dígitos (ej. '0191') o valor del select ('0191|BNC').
 * @returns {number} Comisión en Bolívares.
 */
function obtenerComision(valorBanco) {
  const codigo = String(valorBanco || '').split('|')[0].trim();
  return codigo === '0191' ? 0 : COMISION_INTERBANCARIA_BS;
}

/**
 * Formatea un número en formato monetario venezolano (es-VE):
 * punto (.) para miles y coma (,) para 2 decimales fijos.
 * Ejemplos: 240 -> "240,00" | 1000 -> "1.000,00" | 1014 -> "1.014,00"
 *
 * @param {number} valor - Monto numérico en Bolívares.
 * @returns {string} Cadena formateada.
 */
function formatearBs(valor) {
  const numero = Number(valor);
  if (!Number.isFinite(numero)) {
    return '0,00';
  }
  const redondeado = (Math.round((Math.abs(numero) + Number.EPSILON) * 100) / 100).toFixed(2);
  const partes = redondeado.split('.');
  const enterosConMiles = partes[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (numero < 0 ? '-' : '') + enterosConMiles + ',' + partes[1];
}

/**
 * Limpia y normaliza la entrada del campo de monto aceptando coma (,) o punto (.)
 * como separador decimal, manejando espacios, etiquetas de moneda ("Bs."),
 * múltiples puntos/comas, ceros a la izquierda, cadenas vacías y textos pegados.
 *
 * @param {string} textoCrudo - Cadena ingresada o pegada por el usuario.
 * @returns {{ textoLimpio: string, valorNumerico: number }}
 */
function normalizarEntradaMonto(textoCrudo) {
  if (typeof textoCrudo !== 'string') {
    return { textoLimpio: '', valorNumerico: NaN };
  }

  const recorte = textoCrudo.slice(0, 80).trim();
  if (recorte === '') {
    return { textoLimpio: '', valorNumerico: NaN };
  }

  // Permitir iniciar escritura decimal directa con "," o "." en teclado móvil
  if (recorte === ',' || recorte === '.') {
    return { textoLimpio: `0${recorte}`, valorNumerico: 0 };
  }

  // Eliminar prefijos/sufijos monetarios ("Bs.", "Bs.S.", "VES", "VEF") cuyos puntos alteran el parseo
  const sinMoneda = recorte.replace(/b\s*s\.?(?:\s*s\.?)?|v\s*e\s*[sf]\.?/gi, '');

  // Conservar únicamente dígitos, puntos y comas (descarta espacios, \u00A0 y letras)
  let limpio = sinMoneda.replace(/[^0-9.,]/g, '');
  if (limpio === '' || !/\d/.test(limpio)) {
    return { textoLimpio: '', valorNumerico: NaN };
  }

  const tienePunto = limpio.includes('.');
  const tieneComa = limpio.includes(',');

  if (tienePunto && tieneComa) {
    // El último separador actúa como decimal ("3.000,00" o "3,000.00")
    if (limpio.lastIndexOf(',') > limpio.lastIndexOf('.')) {
      limpio = limpio.replace(/\./g, '');
    } else {
      limpio = limpio.replace(/,/g, '');
    }
  } else if (tienePunto && /^\d{1,3}(\.\d{3}){2,}$/.test(limpio)) {
    // Múltiples separadores de miles sin parte decimal (ej. "1.000.000")
    limpio = limpio.replace(/\./g, '');
  } else if (tieneComa && /^\d{1,3}(,\d{3}){2,}$/.test(limpio)) {
    // Múltiples comas de miles sin parte decimal (ej. "1,000,000")
    limpio = limpio.replace(/,/g, '');
  }

  // Localizar el primer separador decimal restante (punto o coma)
  const indiceSep = limpio.search(/[.,]/);
  let separadorVisual = '';
  let parteEntera = limpio;
  let parteDecimal = '';

  if (indiceSep !== -1) {
    separadorVisual = limpio[indiceSep];
    parteEntera = limpio.slice(0, indiceSep).replace(/[.,]/g, '');
    // Limitar decimales a máximo 2 dígitos eliminando separadores adicionales
    parteDecimal = limpio.slice(indiceSep + 1).replace(/[.,]/g, '').slice(0, 2);
  }

  // Acotar longitud entera a 12 dígitos seguros para evitar Infinity o desborde visual
  if (parteEntera.length > 12) {
    parteEntera = parteEntera.slice(0, 12);
  }

  // Evitar múltiples ceros a la izquierda innecesarios (ej. "005" -> "5", permitiendo "0,50")
  if (parteEntera.length > 1) {
    parteEntera = parteEntera.replace(/^0+(?=\d)/, '');
  }
  if (parteEntera === '' && indiceSep !== -1) {
    parteEntera = '0';
  }

  const textoLimpio = indiceSep !== -1
    ? `${parteEntera}${separadorVisual}${parteDecimal}`
    : parteEntera;

  const cadenaEstandar = indiceSep !== -1
    ? `${parteEntera}.${parteDecimal || '0'}`
    : parteEntera;

  const valorNumerico = cadenaEstandar === '' ? NaN : Number(cadenaEstandar);
  return {
    textoLimpio,
    valorNumerico: Number.isFinite(valorNumerico) ? valorNumerico : NaN
  };
}

/**
 * Genera una cadena numérica aleatoria de longitud exacta (primer dígito 1-9).
 * Usa Web Crypto API cuando está disponible.
 *
 * @param {number} digitos - Cantidad exacta de dígitos (ej. 9 o 6).
 * @returns {string}
 */
function generarDigitosAleatorios(digitos) {
  const valores = new Uint32Array(digitos);
  if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
    window.crypto.getRandomValues(valores);
  } else {
    for (let i = 0; i < digitos; i++) {
      valores[i] = Math.floor(Math.random() * 1000000);
    }
  }

  let resultado = String((valores[0] % 9) + 1); // Primer dígito entre 1 y 9
  for (let i = 1; i < digitos; i++) {
    resultado += String(valores[i] % 10);
  }
  return resultado;
}

/* --------------------------------------------------------------------------
 * 5. VALIDACIÓN DE SEGURIDAD EN DOBLE CAPA
 * -------------------------------------------------------------------------- */

/**
 * Evalúa el estado actual del formulario en tiempo real (Capa 1 - UI),
 * actualiza el resumen de comisión/total y gestiona el bloqueo de seguridad.
 *
 * @returns {{ esValido: boolean, datos: object | null }}
 */
function validarFormularioTiempoReal() {
  if (
    !dom.selectPrefijo ||
    !dom.inputCedula ||
    !dom.selectOperadora ||
    !dom.inputTelefono ||
    !dom.selectBanco ||
    !dom.inputMonto
  ) {
    return { esValido: false, datos: null };
  }

  const prefijo = dom.selectPrefijo.value;
  const cedula = dom.inputCedula.value.trim();
  const operadora = dom.selectOperadora.value;
  const telefono = dom.inputTelefono.value.trim();
  const nombre = dom.inputNombre ? dom.inputNombre.value.trim().replace(/\s+/g, ' ').slice(0, 25) : '';
  const valorBanco = dom.selectBanco.value || '';
  const textoMonto = dom.inputMonto.value;

  const [codigoBanco, nombreBanco] = valorBanco.split('|');

  const prefijoValido = PREFIJOS_VALIDOS.includes(prefijo);
  const cedulaValida = /^\d{6,9}$/.test(cedula);
  const operadoraValida = OPERADORAS_VALIDAS.includes(operadora);
  const telefonoValido = /^\d{7}$/.test(telefono);
  const bancoValido = Boolean(codigoBanco && BANCOS_SUDEBAN[codigoBanco] === nombreBanco);

  const { textoLimpio, valorNumerico: monto } = normalizarEntradaMonto(textoMonto);
  const montoEscrito = textoLimpio.length > 0 || textoMonto.trim().length > 0;
  const montoFueraDeRango = montoEscrito && (!Number.isFinite(monto) || monto <= 0 || monto > LIMITE_MAXIMO_BS);
  const montoValido = montoEscrito && Number.isFinite(monto) && monto > 0 && monto <= LIMITE_MAXIMO_BS;

  // Mostrar u ocultar alerta roja de límite de seguridad en tiempo real
  if (montoFueraDeRango) {
    dom.inputMonto.classList.add('input-error');
    if (dom.alertaMonto) dom.alertaMonto.classList.remove('oculto');
  } else {
    dom.inputMonto.classList.remove('input-error');
    if (dom.alertaMonto) dom.alertaMonto.classList.add('oculto');
  }

  // Actualizar resumen en tiempo real: Comisión condicional (0,00 para 0191) | Total: Bs. [monto + comision]
  const comision = obtenerComision(codigoBanco);
  const montoParaResumen = (Number.isFinite(monto) && monto > 0) ? monto : 0;
  if (dom.textoComisionResumen) {
    dom.textoComisionResumen.textContent = `Bs. ${formatearBs(comision)}`;
  }
  if (dom.textoTotalResumen) {
    dom.textoTotalResumen.textContent = `Bs. ${formatearBs(montoParaResumen + comision)}`;
  }

  const formularioValido = prefijoValido && cedulaValida && operadoraValida && telefonoValido && bancoValido && montoValido;
  if (dom.btnPagar) {
    dom.btnPagar.disabled = generandoComprobante || !formularioValido;
  }

  if (!formularioValido) {
    return { esValido: false, datos: null };
  }

  return {
    esValido: true,
    datos: {
      prefijo,
      cedula,
      operadora,
      telefono,
      nombre,
      codigoBanco,
      nombreBanco: BANCOS_SUDEBAN[codigoBanco],
      monto
    }
  };
}

/* --------------------------------------------------------------------------
 * 6. MOTOR DE RENDERIZADO EN HTML5 CANVAS Y AJUSTE MULTILÍNEA (wrapText)
 * -------------------------------------------------------------------------- */

/**
 * Dibuja texto con salto de línea automático por palabras en un máximo de líneas
 * (por defecto 2 líneas para que bancos con nombres largos nunca invadan "Monto:").
 *
 * @param {CanvasRenderingContext2D} ctx - Contexto 2D del canvas.
 * @param {string} texto - Cadena completa a dibujar.
 * @param {number} x - Coordenada X izquierda en píxeles.
 * @param {number} baselineY - Coordenada Y de la primera línea base en píxeles.
 * @param {number} maxWidth - Ancho máximo permitido por línea en píxeles.
 * @param {number} lineHeight - Interlineado vertical en píxeles.
 * @param {number} maxLines - Cantidad máxima de líneas permitidas (2).
 */
function wrapText(ctx, texto, x, baselineY, maxWidth, lineHeight, maxLines = 2) {
  const palabras = String(texto).trim().split(/\s+/);
  const lineas = [];
  let lineaActual = '';

  for (let i = 0; i < palabras.length; i++) {
    const palabra = palabras[i];
    const candidata = lineaActual ? `${lineaActual} ${palabra}` : palabra;

    if (ctx.measureText(candidata).width <= maxWidth || !lineaActual) {
      lineaActual = candidata;
    } else {
      lineas.push(lineaActual);
      lineaActual = palabra;
    }
  }
  if (lineaActual) {
    lineas.push(lineaActual);
  }

  // Si por algún texto extremo superara maxLines, consolidar el resto en la última línea permitida
  if (lineas.length > maxLines) {
    const primeras = lineas.slice(0, maxLines - 1);
    const ultimaConsolidada = lineas.slice(maxLines - 1).join(' ');
    lineas.length = 0;
    lineas.push(...primeras, ultimaConsolidada);
  }

  for (let idx = 0; idx < lineas.length; idx++) {
    const yLinea = Math.round(baselineY + idx * lineHeight);
    // Pasar maxWidth como 4to argumento garantiza que jamás desborde horizontalmente
    ctx.fillText(lineas[idx], x, yLinea, maxWidth);
  }
}

/**
 * Asegura que la imagen base local esté completamente cargada y decodificada en memoria.
 *
 * @returns {Promise<HTMLImageElement>}
 */
function asegurarImagenPlantilla() {
  if (promesaImagenPlantilla) {
    return promesaImagenPlantilla;
  }

  promesaImagenPlantilla = (async () => {
    if (!imagenPlantilla.src) {
      imagenPlantilla.src = './comprobante-base.jpg';
    }

    if (typeof imagenPlantilla.decode === 'function') {
      try {
        await imagenPlantilla.decode();
        if (imagenPlantilla.naturalWidth > 0) {
          return imagenPlantilla;
        }
      } catch (_) {
        // Si decode() rechaza antes de finalizar la carga inicial, continuar con onload
      }
    }

    if (imagenPlantilla.complete && imagenPlantilla.naturalWidth > 0) {
      return imagenPlantilla;
    }

    return new Promise((resolve, reject) => {
      imagenPlantilla.onload = async () => {
        if (typeof imagenPlantilla.decode === 'function') {
          try {
            await imagenPlantilla.decode();
          } catch (_) {
            // La imagen ya está completa con naturalWidth válido
          }
        }
        resolve(imagenPlantilla);
      };
      imagenPlantilla.onerror = () => {
        promesaImagenPlantilla = null;
        reject(new Error('No se pudo cargar ./comprobante-base.jpg'));
      };
    });
  })();

  return promesaImagenPlantilla;
}

/**
 * Convierte una cadena DataURL base64 (image/png) en un objeto Blob binario.
 *
 * @param {string} dataUrl
 * @returns {Blob}
 */
function convertirDataUrlABlob(dataUrl) {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) {
    throw new Error('DataURL inválido al exportar el comprobante.');
  }
  const indiceComa = dataUrl.indexOf(',');
  if (indiceComa === -1) {
    throw new Error('Contenido DataURL incompleto.');
  }
  const cabecera = dataUrl.slice(0, indiceComa);
  const coincidenciaMime = cabecera.match(/data:([^;]+)/);
  const mime = coincidenciaMime ? coincidenciaMime[1] : 'image/png';
  const binario = atob(dataUrl.slice(indiceComa + 1));
  const longitud = binario.length;
  const bytes = new Uint8Array(longitud);
  for (let i = 0; i < longitud; i++) {
    bytes[i] = binario.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

/**
 * Exporta un elemento <canvas> a Blob PNG con protección ante demora o retorno null
 * en Safari iOS (con respaldo automático a canvas.toDataURL -> Blob).
 *
 * @param {HTMLCanvasElement} canvas
 * @returns {Promise<Blob>}
 */
async function exportarCanvasAPngBlob(canvas) {
  if (typeof canvas.toBlob === 'function') {
    const blobNativo = await new Promise((resolve) => {
      let resuelto = false;
      const timerSeguridad = setTimeout(() => {
        if (!resuelto) {
          resuelto = true;
          resolve(null);
        }
      }, 3500);

      try {
        canvas.toBlob((b) => {
          if (!resuelto) {
            resuelto = true;
            clearTimeout(timerSeguridad);
            resolve(b && b.size > 0 ? b : null);
          }
        }, 'image/png');
      } catch (_) {
        if (!resuelto) {
          resuelto = true;
          clearTimeout(timerSeguridad);
          resolve(null);
        }
      }
    });

    if (blobNativo) {
      return blobNativo;
    }
  }

  const dataUrl = canvas.toDataURL('image/png');
  return convertirDataUrlABlob(dataUrl);
}

/**
 * Genera el comprobante de Pago Móvil sobre un <canvas> oculto a resolución nativa
 * y lo exporta inmediatamente a una imagen PNG de máxima calidad.
 *
 * Incluye Capa 2 de seguridad: valida nuevamente reglas de negocio para impedir
 * manipulaciones por consola de desarrollador o alteración del HTML.
 *
 * @param {object} datos - Datos validados de la transacción.
 */
async function generarComprobante(datos) {
  // === CAPA 2 DE SEGURIDAD (Validación lógica estricta anti-manipulación) ===
  if (!appDesbloqueada) {
    console.error('Operación bloqueada: la aplicación requiere desbloqueo previo.');
    return;
  }

  if (!datos || typeof datos !== 'object') {
    console.error('Operación abortada: estructura de datos inválida.');
    return;
  }

  const monto = Number(datos.monto);
  if (!Number.isFinite(monto) || monto <= 0 || monto > LIMITE_MAXIMO_BS) {
    if (dom.inputMonto) dom.inputMonto.classList.add('input-error');
    if (dom.alertaMonto) dom.alertaMonto.classList.remove('oculto');
    if (dom.btnPagar) dom.btnPagar.disabled = true;
    console.error('Operación bloqueada por seguridad: monto fuera del límite permitido (Bs. 3.000,00).');
    return;
  }

  if (
    !PREFIJOS_VALIDOS.includes(datos.prefijo) ||
    !/^\d{6,9}$/.test(String(datos.cedula)) ||
    !OPERADORAS_VALIDAS.includes(datos.operadora) ||
    !/^\d{7}$/.test(String(datos.telefono)) ||
    !datos.codigoBanco ||
    BANCOS_SUDEBAN[datos.codigoBanco] !== datos.nombreBanco
  ) {
    console.error('Operación abortada: formato de destinatario inválido.');
    return;
  }

  if (!dom.comprobanteCanvas || !dom.comprobanteImg || !dom.vistaFormulario || !dom.vistaComprobante) {
    throw new Error('Elementos del DOM requeridos para el comprobante no disponibles.');
  }

  // Cargar plantilla base decodificada y garantizar fuente local Montserrat antes de cualquier fillText
  const [, img] = await Promise.all([
    cargarFuenteMontserrat(),
    asegurarImagenPlantilla()
  ]);
  const srcW = img.naturalWidth;
  const srcH = img.naturalHeight;

  // Recortar exclusivamente la barra de estado superior del teléfono
  const cropTopPx = Math.round(srcH * COORDS.cropTopRatio);
  const outW = srcW;
  const outH = srcH - cropTopPx;

  const canvas = dom.comprobanteCanvas;
  canvas.width = outW;
  canvas.height = outH;

  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    throw new Error('No se pudo inicializar el contexto 2D del Canvas.');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // 1. Dibujar el comprobante original recortado a resolución nativa (1170 x 2416)
  ctx.drawImage(img, 0, cropTopPx, outW, outH, 0, 0, outW, outH);

  // 2. Preparar valores dinámicos de la operación
  const telefonoFormateado = `${datos.operadora}-${datos.telefono}`;
  const cedulaFormateada = `${datos.prefijo}-${datos.cedula}`;
  const nombreCrudo = typeof datos.nombre === 'string'
    ? datos.nombre
    : (dom.inputNombre ? dom.inputNombre.value : '');
  const nombreLimpio = nombreCrudo.trim().replace(/\s+/g, ' ').slice(0, 25);

  const textoBeneficiario = nombreLimpio
    ? `${telefonoFormateado} ${nombreLimpio} ${cedulaFormateada} - ${datos.codigoBanco} - ${datos.nombreBanco}`
    : `${telefonoFormateado} ${cedulaFormateada} - ${datos.codigoBanco} - ${datos.nombreBanco}`;

  const comision = obtenerComision(datos.codigoBanco);
  const total = monto + comision;
  const textoMonto = `Bs. ${formatearBs(monto)}`;
  const textoComision = `Bs. ${formatearBs(comision)}`;
  const textoTotal = `Bs. ${formatearBs(total)}`;
  const referencia = generarDigitosAleatorios(9);
  const codigoAutorizador = generarDigitosAleatorios(6);

  const valoresPorCampo = {
    cuentaDebitada: CUENTA_DEBITADA_ULTIMOS4,
    beneficiario: textoBeneficiario,
    monto: textoMonto,
    comision: textoComision,
    total: textoTotal,
    referencia: referencia,
    codigoAutorizador: codigoAutorizador
  };

  // 3. Cubrir campos originales con el color exacto muestreado (#000000) y escribir nuevos datos
  const defaultFontSizePx = Math.round(outW * COORDS.fontSizeRatio);
  const lineHeightPx = Math.round(outH * COORDS.lineHeightRatio);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  for (const [nombreCampo, cfg] of Object.entries(COORDS.fields)) {
    // Rectángulo de limpieza 100% invisible (respeta líneas horizontales e ícono de copiar)
    const rx = Math.round(cfg.x * outW);
    const ry = Math.round(cfg.y * outH);
    const rw = Math.round(cfg.w * outW);
    const rh = Math.round(cfg.h * outH);

    ctx.fillStyle = cfg.bgColor;
    ctx.fillRect(rx, ry, rw, rh);

    // Configurar estilo tipográfico del campo (siempre "Montserrat" con pesos estándar 400 o 700)
    const fontSizePx = cfg.fontSizeRatio ? Math.round(outW * cfg.fontSizeRatio) : defaultFontSizePx;
    const pesoEstable = cfg.fontWeight === '700' ? '700' : '400';
    ctx.font = `${pesoEstable} ${fontSizePx}px "Montserrat", sans-serif`;
    ctx.fillStyle = cfg.textColor;

    const tx = Math.round(cfg.textX * outW);
    const ty = Math.round(cfg.baselineY * outH);
    const maxW = Math.round(cfg.maxWidth * outW);
    const texto = valoresPorCampo[nombreCampo];

    if (nombreCampo === 'beneficiario') {
      wrapText(ctx, texto, tx, ty, maxW, lineHeightPx, cfg.maxLines || 2);
    } else if (nombreCampo === 'referencia') {
      // Garantizar que los 9 dígitos terminen a la izquierda del ícono de copiar sin deformar glifos
      const limiteAntesDeIcono = Math.round(COORDS.copyIcon.left * outW) - tx - Math.round(outW * 0.015);
      const anchoPermitido = Math.min(maxW, limiteAntesDeIcono);
      const anchoMedido = ctx.measureText(texto).width;
      if (anchoMedido > anchoPermitido && anchoMedido > 0) {
        const tamanoAjustado = Math.floor(fontSizePx * (anchoPermitido / anchoMedido));
        ctx.font = `${pesoEstable} ${tamanoAjustado}px "Montserrat", sans-serif`;
      }
      ctx.fillText(texto, tx, ty);
    } else {
      ctx.fillText(texto, tx, ty);
    }
  }

  // 4. Exportar el canvas oculto a un Blob PNG con respaldo automático toDataURL -> Blob
  const blob = await exportarCanvasAPngBlob(canvas);

  // Liberar URL anterior para evitar fugas de memoria en sesiones largas
  liberarComprobanteActual(false);

  const nuevoObjectUrl = URL.createObjectURL(blob);
  estadoComprobante.blob = blob;
  estadoComprobante.objectUrl = nuevoObjectUrl;
  estadoComprobante.referencia = referencia;

  // Sincronizar zona táctil transparente sobre el número de referencia y el ícono de copiar
  if (dom.zonaCopiarRef) {
    dom.zonaCopiarRef.style.left = `${COORDS.copyHotspot.leftPct}%`;
    dom.zonaCopiarRef.style.top = `${COORDS.copyHotspot.topPct}%`;
    dom.zonaCopiarRef.style.width = `${COORDS.copyHotspot.widthPct}%`;
    dom.zonaCopiarRef.style.height = `${COORDS.copyHotspot.heightPct}%`;
  }

  // Mostrar imagen PNG nítida y cambiar a Pantalla 2
  dom.comprobanteImg.src = nuevoObjectUrl;
  dom.vistaFormulario.classList.add('oculto');
  dom.vistaComprobante.classList.remove('oculto');
  window.scrollTo(0, 0);
}

/* --------------------------------------------------------------------------
 * 7. ACCIONES DEL COMPROBANTE (COPIAR REFERENCIA Y GUARDAR IMAGEN PNG)
 * -------------------------------------------------------------------------- */

/**
 * Muestra una notificación breve (toast) en la parte inferior de la pantalla.
 *
 * @param {string} mensaje - Texto a mostrar.
 */
function mostrarToast(mensaje) {
  if (!dom.toast) return;
  dom.toast.textContent = mensaje;
  dom.toast.classList.add('visible');

  if (estadoComprobante.toastTimer) {
    clearTimeout(estadoComprobante.toastTimer);
  }
  estadoComprobante.toastTimer = setTimeout(() => {
    estadoComprobante.toastTimer = null;
    if (dom.toast) {
      dom.toast.classList.remove('visible');
    }
  }, 2000);
}

/**
 * Copia la referencia actual al portapapeles con soporte moderno y respaldo seguro
 * para contextos restringidos o WebViews de iOS sin lanzar excepciones no capturadas.
 */
async function copiarReferenciaAlPortapapeles() {
  const ref = estadoComprobante.referencia;
  if (!ref) return;

  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(ref);
      mostrarToast('Referencia copiada');
      return;
    }
  } catch (_) {
    // Continuar con respaldo clásico para contextos sin permiso directo de Clipboard API
  }

  if (!document.body) return;

  const areaTemp = document.createElement('textarea');
  areaTemp.value = ref;
  areaTemp.setAttribute('readonly', '');
  areaTemp.setAttribute('aria-hidden', 'true');
  areaTemp.style.position = 'fixed';
  areaTemp.style.top = '0';
  areaTemp.style.left = '0';
  areaTemp.style.width = '1px';
  areaTemp.style.height = '1px';
  areaTemp.style.fontSize = '16px'; // Evita auto-zoom de Safari iOS al enfocar temporalmente
  areaTemp.style.opacity = '0';
  areaTemp.style.pointerEvents = 'none';
  document.body.appendChild(areaTemp);

  let copiadoExitoso = false;
  try {
    areaTemp.focus({ preventScroll: true });
    areaTemp.select();
    areaTemp.setSelectionRange(0, ref.length);
    copiadoExitoso = Boolean(document.execCommand('copy'));
  } catch (_) {
    copiadoExitoso = false;
  } finally {
    if (areaTemp.parentNode) {
      areaTemp.parentNode.removeChild(areaTemp);
    }
  }

  mostrarToast(copiadoExitoso ? 'Referencia copiada' : `Ref: ${ref}`);
}

/**
 * Guarda o comparte el comprobante PNG:
 *   1. En iOS Safari PWA: abre la hoja nativa (Web Share Level 2) para "Guardar imagen" en Fotos.
 *   2. En PC o navegadores sin soporte de archivos en Web Share: descarga directa con <a download>.
 */
async function guardarImagenComprobante() {
  if (compartiendoImagen) return;
  const { blob, objectUrl, referencia } = estadoComprobante;
  if (!blob || !objectUrl) return;

  compartiendoImagen = true;
  const nombreArchivo = `comprobante-pagomovil-${referencia}.png`;
  let compartidoNativamente = false;

  try {
    if (typeof File === 'function' && typeof navigator.canShare === 'function' && typeof navigator.share === 'function') {
      try {
        const archivo = new File([blob], nombreArchivo, { type: 'image/png' });
        if (navigator.canShare({ files: [archivo] })) {
          compartidoNativamente = true;
          await navigator.share({
            files: [archivo]
          });
          return;
        }
      } catch (err) {
        // Si el usuario cierra o cancela el menú nativo de iOS, salir limpiamente sin descargar
        if (err && (err.name === 'AbortError' || err.name === 'InvalidStateError')) {
          return;
        }
        // Si falló por otra razón técnica, caer al respaldo de descarga directa
        compartidoNativamente = false;
      }
    }

    if (!compartidoNativamente && document.body) {
      const enlace = document.createElement('a');
      enlace.href = objectUrl;
      enlace.download = nombreArchivo;
      enlace.rel = 'noopener';
      document.body.appendChild(enlace);
      enlace.click();
      document.body.removeChild(enlace);
    }
  } finally {
    compartiendoImagen = false;
  }
}

/* --------------------------------------------------------------------------
 * 8. MANEJADORES DE EVENTOS Y REGISTRO DE SERVICE WORKER (MODO AVIÓN)
 * -------------------------------------------------------------------------- */

function inicializarEventos() {
  if (eventosInicializados) return;
  eventosInicializados = true;

  // --- Eventos de la pantalla de bloqueo con PIN (4946) ---
  if (dom.pinTeclado) {
    dom.pinTeclado.addEventListener('click', (evento) => {
      if (appDesbloqueada) return;
      const objetivo = evento.target instanceof Element ? evento.target : null;
      if (!objetivo) return;

      const btnDigito = objetivo.closest('[data-pin-digito]');
      if (btnDigito) {
        const digito = btnDigito.getAttribute('data-pin-digito');
        if (digito !== null) {
          ingresarDigitoPin(digito);
        }
        return;
      }

      if (objetivo.closest('#btn-pin-borrar')) {
        borrarDigitoPin();
      }
    });
  }

  // Soporte simultáneo de teclado físico (0-9 y Backspace) para PC mientras está bloqueada
  window.addEventListener('keydown', (evento) => {
    if (appDesbloqueada) return;
    if (evento.ctrlKey || evento.metaKey || evento.altKey) return;

    if (/^[0-9]$/.test(evento.key)) {
      evento.preventDefault();
      ingresarDigitoPin(evento.key);
    } else if (evento.key === 'Backspace' || evento.key === 'Delete') {
      evento.preventDefault();
      borrarDigitoPin();
    }
  });

  // Protección contra bfcache de Safari en iOS: re-bloquea si la página vuelve restaurada
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) bloquearApp();
  });

  // --- Eventos del formulario de Pago Móvil ---

  // Sanitizar Cédula: exclusivamente dígitos (sin puntos ni letras), máx. 9
  if (dom.inputCedula) {
    dom.inputCedula.addEventListener('input', () => {
      const limpio = dom.inputCedula.value.replace(/\D+/g, '').slice(0, 9);
      if (dom.inputCedula.value !== limpio) {
        dom.inputCedula.value = limpio;
      }
      validarFormularioTiempoReal();
    });

    // Evitar recorte prematuro por maxlength="9" al pegar formatos como "V-15.649.924"
    dom.inputCedula.addEventListener('paste', (evento) => {
      if (!evento.clipboardData) return;
      evento.preventDefault();
      const pegado = evento.clipboardData.getData('text') || '';
      const inicio = typeof dom.inputCedula.selectionStart === 'number'
        ? dom.inputCedula.selectionStart
        : dom.inputCedula.value.length;
      const fin = typeof dom.inputCedula.selectionEnd === 'number'
        ? dom.inputCedula.selectionEnd
        : dom.inputCedula.value.length;

      if (inicio === 0 && dom.selectPrefijo) {
        const coincidenciaPrefijo = pegado.match(/^\s*([VEJPG])[\s.-]*/i);
        if (coincidenciaPrefijo) {
          const prefijoDetectado = coincidenciaPrefijo[1].toUpperCase();
          if (PREFIJOS_VALIDOS.includes(prefijoDetectado)) {
            dom.selectPrefijo.value = prefijoDetectado;
          }
        }
      }

      const combinado =
        dom.inputCedula.value.slice(0, inicio) +
        pegado.replace(/\D+/g, '') +
        dom.inputCedula.value.slice(fin);
      dom.inputCedula.value = combinado.replace(/\D+/g, '').slice(0, 9);
      validarFormularioTiempoReal();
    });
  }

  // Sanitizar Teléfono: exclusivamente dígitos, exactamente 7
  if (dom.inputTelefono) {
    dom.inputTelefono.addEventListener('input', () => {
      const limpio = dom.inputTelefono.value.replace(/\D+/g, '').slice(0, 7);
      if (dom.inputTelefono.value !== limpio) {
        dom.inputTelefono.value = limpio;
      }
      validarFormularioTiempoReal();
    });

    // Evitar recorte prematuro por maxlength="7" al pegar "0414-9457409" o "+58 414 9457409"
    dom.inputTelefono.addEventListener('paste', (evento) => {
      if (!evento.clipboardData) return;
      evento.preventDefault();
      const pegado = (evento.clipboardData.getData('text') || '').trim();
      const soloDigitos = pegado.replace(/\D+/g, '');

      // Detectar teléfono venezolano completo con código de país u operadora
      const matchCompleto = soloDigitos.match(/^(?:58)?0?(412|414|424|416|426)(\d{7})$/);
      if (matchCompleto) {
        const op = `0${matchCompleto[1]}`;
        if (dom.selectOperadora && OPERADORAS_VALIDAS.includes(op)) {
          dom.selectOperadora.value = op;
        }
        dom.inputTelefono.value = matchCompleto[2];
        validarFormularioTiempoReal();
        return;
      }

      const inicio = typeof dom.inputTelefono.selectionStart === 'number'
        ? dom.inputTelefono.selectionStart
        : dom.inputTelefono.value.length;
      const fin = typeof dom.inputTelefono.selectionEnd === 'number'
        ? dom.inputTelefono.selectionEnd
        : dom.inputTelefono.value.length;

      const combinado =
        dom.inputTelefono.value.slice(0, inicio) +
        soloDigitos +
        dom.inputTelefono.value.slice(fin);
      dom.inputTelefono.value = combinado.replace(/\D+/g, '').slice(0, 7);
      validarFormularioTiempoReal();
    });
  }

  // Sanitizar y validar Monto en tiempo real (teclado y pegado desde portapapeles)
  if (dom.inputMonto) {
    dom.inputMonto.addEventListener('input', () => {
      const { textoLimpio } = normalizarEntradaMonto(dom.inputMonto.value);
      if (dom.inputMonto.value !== textoLimpio) {
        dom.inputMonto.value = textoLimpio;
      }
      validarFormularioTiempoReal();
    });

    dom.inputMonto.addEventListener('paste', (evento) => {
      if (!evento.clipboardData) return;
      evento.preventDefault();
      const textoPegado = evento.clipboardData.getData('text') || '';
      const inicio = typeof dom.inputMonto.selectionStart === 'number'
        ? dom.inputMonto.selectionStart
        : dom.inputMonto.value.length;
      const fin = typeof dom.inputMonto.selectionEnd === 'number'
        ? dom.inputMonto.selectionEnd
        : dom.inputMonto.value.length;

      const textoSeleccionReemplazada =
        dom.inputMonto.value.slice(0, inicio) +
        textoPegado +
        dom.inputMonto.value.slice(fin);

      const { textoLimpio } = normalizarEntradaMonto(textoSeleccionReemplazada);
      dom.inputMonto.value = textoLimpio;
      validarFormularioTiempoReal();
    });
  }

  // Revalidar ante cambios en nombre opcional y selectores
  if (dom.inputNombre) {
    dom.inputNombre.addEventListener('input', validarFormularioTiempoReal);
  }
  if (dom.selectPrefijo) {
    dom.selectPrefijo.addEventListener('change', validarFormularioTiempoReal);
  }
  if (dom.selectOperadora) {
    dom.selectOperadora.addEventListener('change', validarFormularioTiempoReal);
  }
  if (dom.selectBanco) {
    dom.selectBanco.addEventListener('change', validarFormularioTiempoReal);
  }

  // Envío del formulario -> Generar comprobante PNG (protegido contra envíos dobles)
  if (dom.formPago) {
    dom.formPago.addEventListener('submit', async (evento) => {
      evento.preventDefault();
      if (!appDesbloqueada || generandoComprobante) return;

      const { esValido, datos } = validarFormularioTiempoReal();
      if (!esValido || !datos) return;

      generandoComprobante = true;
      if (dom.btnPagar) {
        dom.btnPagar.disabled = true;
        dom.btnPagar.setAttribute('aria-busy', 'true');
      }

      try {
        await generarComprobante(datos);
      } catch (error) {
        console.error('Error al generar comprobante:', error);
        mostrarToast('Error al generar comprobante');
      } finally {
        generandoComprobante = false;
        if (dom.btnPagar) {
          dom.btnPagar.removeAttribute('aria-busy');
        }
        validarFormularioTiempoReal();
      }
    });
  }

  // Volver al formulario para un nuevo pago liberando inmediatamente el Blob anterior
  if (dom.btnNuevoPago) {
    dom.btnNuevoPago.addEventListener('click', () => {
      liberarComprobanteActual(true);
      if (dom.vistaComprobante) dom.vistaComprobante.classList.add('oculto');
      if (dom.vistaFormulario) dom.vistaFormulario.classList.remove('oculto');
      if (dom.inputMonto) dom.inputMonto.value = '';
      validarFormularioTiempoReal();
      window.scrollTo(0, 0);
    });
  }

  // Guardar / Compartir imagen PNG
  if (dom.btnGuardarImg) {
    dom.btnGuardarImg.addEventListener('click', guardarImagenComprobante);
  }

  // Zona táctil transparente sobre referencia e ícono de copiar
  if (dom.zonaCopiarRef) {
    dom.zonaCopiarRef.addEventListener('click', copiarReferenciaAlPortapapeles);
  }
}

/**
 * Verifica que todos los archivos críticos para operar sin señal estén confirmados en CacheStorage.
 *
 * @returns {Promise<boolean>}
 */
async function confirmarRecursosCriticosEnCache() {
  if (!('caches' in window)) {
    return false;
  }

  try {
    const coincidencias = await Promise.all(
      RECURSOS_CRITICOS_OFFLINE.map((ruta) => caches.match(ruta, { ignoreSearch: true }))
    );
    return coincidencias.every(Boolean);
  } catch (_) {
    return false;
  }
}

/**
 * Actualiza el indicador visual a "Listo sin conexión" únicamente cuando:
 *   1. El Service Worker está activo (activated).
 *   2. Todos los recursos críticos están confirmados en caches.
 *   3. La plantilla base (img.decode()) y la fuente Montserrat están precargadas en memoria.
 *
 * @param {ServiceWorkerRegistration | null} [registro]
 */
async function verificarYMarcarListoSinConexion(registro) {
  if (!('serviceWorker' in navigator)) return;

  try {
    const reg = registro || (await navigator.serviceWorker.getRegistration('./'));
    const workerActivo = reg && reg.active && reg.active.state === 'activated';
    if (!workerActivo && !navigator.serviceWorker.controller) {
      return;
    }

    const [, , recursosEnCache] = await Promise.all([
      asegurarImagenPlantilla(),
      cargarFuenteMontserrat(),
      confirmarRecursosCriticosEnCache()
    ]);

    if (recursosEnCache) {
      if (dom.estadoOffline) dom.estadoOffline.classList.add('listo');
      if (dom.textoOffline) dom.textoOffline.textContent = 'Listo sin conexión';
    }
  } catch (error) {
    console.warn('Verificación de recursos offline pendiente:', error);
  }
}

/**
 * Solicita almacenamiento persistente, precarga silenciosamente en segundo plano
 * comprobante-base.jpg y Montserrat (incluso mientras la pantalla está bloqueada),
 * y registra ./sw.js verificando el caché crítico completo.
 */
async function inicializarModoOfflinePermanente() {
  // 1. Solicitar persistencia del almacenamiento local para evitar purgas de caché en iOS
  if (navigator.storage && typeof navigator.storage.persist === 'function') {
    navigator.storage.persist().catch(() => {});
  }

  // 2. Precargar de inmediato en RAM el bitmap decodificado y el binario WOFF2 de Montserrat
  const promesaPrecargaMemoria = Promise.all([
    asegurarImagenPlantilla(),
    cargarFuenteMontserrat()
  ]).catch((err) => {
    console.warn('Precarga inicial en memoria con advertencia:', err);
  });

  if (!('serviceWorker' in navigator)) {
    await promesaPrecargaMemoria;
    if (dom.textoOffline) dom.textoOffline.textContent = 'Modo local';
    return;
  }

  try {
    let registro = null;
    try {
      registro = await navigator.serviceWorker.register('./sw.js', { scope: './' });
    } catch (errRegistro) {
      // En Modo Avión estricto, recuperar el registro existente ya instalado
      registro = await navigator.serviceWorker.getRegistration('./');
      if (!registro) {
        throw errRegistro;
      }
    }

    const trabajadoresVigilados = new WeakSet();
    const vigilarInstalacion = (worker) => {
      if (!worker || trabajadoresVigilados.has(worker)) return;
      trabajadoresVigilados.add(worker);
      worker.addEventListener('statechange', () => {
        if (worker.state === 'activated') {
          verificarYMarcarListoSinConexion(registro);
        }
      });
    };

    vigilarInstalacion(registro.installing);
    vigilarInstalacion(registro.waiting);

    if (!swListenersRegistrados) {
      swListenersRegistrados = true;
      registro.addEventListener('updatefound', () => {
        vigilarInstalacion(registro.installing);
      });

      navigator.serviceWorker.addEventListener('controllerchange', () => {
        verificarYMarcarListoSinConexion(registro);
      });
    }

    await promesaPrecargaMemoria;
    const registroListo = await navigator.serviceWorker.ready;
    await verificarYMarcarListoSinConexion(registroListo || registro);
  } catch (error) {
    console.warn('No se pudo inicializar el Service Worker:', error);
    if (dom.textoOffline) dom.textoOffline.textContent = 'Sin caché SW';
  }
}

// Inicialización estricta: bloqueo activo desde el arranque + precarga silenciosa en segundo plano
bloquearApp();
inicializarEventos();
validarFormularioTiempoReal();
inicializarModoOfflinePermanente();
