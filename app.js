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
 * 3. REFERENCIAS DEL DOM Y ESTADO EN MEMORIA
 * -------------------------------------------------------------------------- */
const dom = {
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

/** Estado de registro explícito de la fuente local Montserrat para HTML5 Canvas */
let promesaFuenteMontserrat = null;
let fuenteMontserratRegistrada = false;

/**
 * Carga ./fonts/montserrat-latin.woff2 mediante fetch -> arrayBuffer() directo
 * desde el caché local del Service Worker, la registra explícitamente con FontFace
 * y fuerza la activación de los pesos estándar 400 y 700 antes de usar <canvas>.
 *
 * @returns {Promise<void>}
 */
async function cargarFuenteMontserrat() {
  if (!fuenteMontserratRegistrada) {
    if (!promesaFuenteMontserrat) {
      promesaFuenteMontserrat = (async () => {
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
      })().catch((error) => {
        promesaFuenteMontserrat = null;
        throw error;
      });
    }
    await promesaFuenteMontserrat;
  }

  if (document.fonts && typeof document.fonts.load === 'function') {
    await Promise.all([
      document.fonts.load('400 32px "Montserrat"'),
      document.fonts.load('700 32px "Montserrat"'),
      document.fonts.ready
    ]);
  }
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
 * Limpia y normaliza la entrada del campo de monto aceptando tanto coma (,)
 * como punto (.) como separador decimal (compatible con teclado iOS y PC).
 *
 * @param {string} textoCrudo - Cadena ingresada por el usuario.
 * @returns {{ textoLimpio: string, valorNumerico: number }}
 */
function normalizarEntradaMonto(textoCrudo) {
  if (typeof textoCrudo !== 'string') {
    return { textoLimpio: '', valorNumerico: NaN };
  }

  // Conservar únicamente dígitos, puntos y comas
  let limpio = textoCrudo.replace(/[^0-9.,]/g, '');
  if (limpio === '') {
    return { textoLimpio: '', valorNumerico: NaN };
  }

  // Si el usuario pegó un número con separador de miles y decimal (ej. "3.000,01" o "3,000.01")
  const tienePunto = limpio.includes('.');
  const tieneComa = limpio.includes(',');
  if (tienePunto && tieneComa) {
    if (limpio.lastIndexOf(',') > limpio.lastIndexOf('.')) {
      limpio = limpio.replace(/\./g, '');
    } else {
      limpio = limpio.replace(/,/g, '');
    }
  }

  // Localizar el primer separador decimal (punto o coma)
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

  const valorNumerico = Number(cadenaEstandar);
  return { textoLimpio, valorNumerico };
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
  const prefijo = dom.selectPrefijo.value;
  const cedula = dom.inputCedula.value.trim();
  const operadora = dom.selectOperadora.value;
  const telefono = dom.inputTelefono.value.trim();
  const nombre = dom.inputNombre ? dom.inputNombre.value.trim().replace(/\s+/g, ' ').slice(0, 25) : '';
  const valorBanco = dom.selectBanco.value;
  const textoMonto = dom.inputMonto.value;

  const [codigoBanco, nombreBanco] = valorBanco.split('|');

  const prefijoValido = PREFIJOS_VALIDOS.includes(prefijo);
  const cedulaValida = /^\d{6,9}$/.test(cedula);
  const operadoraValida = OPERADORAS_VALIDAS.includes(operadora);
  const telefonoValido = /^\d{7}$/.test(telefono);
  const bancoValido = Boolean(codigoBanco && BANCOS_SUDEBAN[codigoBanco] === nombreBanco);

  const { valorNumerico: monto } = normalizarEntradaMonto(textoMonto);
  const montoEscrito = textoMonto.trim().length > 0;
  const montoFueraDeRango = montoEscrito && (!Number.isFinite(monto) || monto <= 0 || monto > LIMITE_MAXIMO_BS);
  const montoValido = montoEscrito && Number.isFinite(monto) && monto > 0 && monto <= LIMITE_MAXIMO_BS;

  // Mostrar u ocultar alerta roja de límite de seguridad en tiempo real
  if (montoFueraDeRango) {
    dom.inputMonto.classList.add('input-error');
    dom.alertaMonto.classList.remove('oculto');
  } else {
    dom.inputMonto.classList.remove('input-error');
    dom.alertaMonto.classList.add('oculto');
  }

  // Actualizar resumen en tiempo real: Comisión condicional | Total: Bs. [monto + comision]
  const comision = obtenerComision(codigoBanco);
  const montoParaResumen = (Number.isFinite(monto) && monto > 0) ? monto : 0;
  if (dom.textoComisionResumen) {
    dom.textoComisionResumen.textContent = `Bs. ${formatearBs(comision)}`;
  }
  dom.textoTotalResumen.textContent = `Bs. ${formatearBs(montoParaResumen + comision)}`;

  const formularioValido = prefijoValido && cedulaValida && operadoraValida && telefonoValido && bancoValido && montoValido;
  dom.btnPagar.disabled = !formularioValido;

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
  if (!datos || typeof datos !== 'object') {
    console.error('Operación abortada: estructura de datos inválida.');
    return;
  }

  const monto = Number(datos.monto);
  if (!Number.isFinite(monto) || monto <= 0 || monto > LIMITE_MAXIMO_BS) {
    dom.inputMonto.classList.add('input-error');
    dom.alertaMonto.classList.remove('oculto');
    dom.btnPagar.disabled = true;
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

  // Cargar plantilla base decodificada y validar fuente local Montserrat justo antes de pintar el Canvas
  await cargarFuenteMontserrat();
  const img = await asegurarImagenPlantilla();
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

  // 4. Exportar el canvas oculto inmediatamente a un Blob PNG de máxima calidad
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error('Error al exportar el comprobante a PNG.'));
    }, 'image/png');
  });

  // Liberar URL anterior para evitar fugas de memoria en sesiones largas
  if (estadoComprobante.objectUrl) {
    URL.revokeObjectURL(estadoComprobante.objectUrl);
  }

  const nuevoObjectUrl = URL.createObjectURL(blob);
  estadoComprobante.blob = blob;
  estadoComprobante.objectUrl = nuevoObjectUrl;
  estadoComprobante.referencia = referencia;

  // Sincronizar zona táctil transparente sobre el número de referencia y el ícono de copiar
  dom.zonaCopiarRef.style.left = `${COORDS.copyHotspot.leftPct}%`;
  dom.zonaCopiarRef.style.top = `${COORDS.copyHotspot.topPct}%`;
  dom.zonaCopiarRef.style.width = `${COORDS.copyHotspot.widthPct}%`;
  dom.zonaCopiarRef.style.height = `${COORDS.copyHotspot.heightPct}%`;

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
  dom.toast.textContent = mensaje;
  dom.toast.classList.add('visible');

  if (estadoComprobante.toastTimer) {
    clearTimeout(estadoComprobante.toastTimer);
  }
  estadoComprobante.toastTimer = setTimeout(() => {
    dom.toast.classList.remove('visible');
  }, 2000);
}

/**
 * Copia la referencia actual al portapapeles con soporte moderno y respaldo clásico.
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

  // Respaldo compatible con iOS WebView / entornos locales
  const areaTemp = document.createElement('textarea');
  areaTemp.value = ref;
  areaTemp.setAttribute('readonly', '');
  areaTemp.style.position = 'fixed';
  areaTemp.style.opacity = '0';
  areaTemp.style.pointerEvents = 'none';
  document.body.appendChild(areaTemp);
  areaTemp.select();
  areaTemp.setSelectionRange(0, ref.length);

  try {
    document.execCommand('copy');
    mostrarToast('Referencia copiada');
  } finally {
    document.body.removeChild(areaTemp);
  }
}

/**
 * Guarda o comparte el comprobante PNG:
 *   1. En iOS Safari PWA: abre la hoja nativa (Web Share Level 2) para "Guardar imagen" en Fotos.
 *   2. En PC o navegadores sin soporte de archivos en Web Share: descarga directa con <a download>.
 */
async function guardarImagenComprobante() {
  const { blob, objectUrl, referencia } = estadoComprobante;
  if (!blob || !objectUrl) return;

  const nombreArchivo = `comprobante-pagomovil-${referencia}.png`;
  let compartidoNativamente = false;

  if (typeof File === 'function' && navigator.canShare && navigator.share) {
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
      // Si el usuario cierra o cancela la hoja nativa de iOS, salir en silencio
      if (err && err.name === 'AbortError') {
        return;
      }
      // Si falló por otra razón técnica, caer al respaldo de descarga directa
      compartidoNativamente = false;
    }
  }

  if (!compartidoNativamente) {
    const enlace = document.createElement('a');
    enlace.href = objectUrl;
    enlace.download = nombreArchivo;
    enlace.rel = 'noopener';
    document.body.appendChild(enlace);
    enlace.click();
    document.body.removeChild(enlace);
  }
}

/* --------------------------------------------------------------------------
 * 8. MANEJADORES DE EVENTOS Y REGISTRO DE SERVICE WORKER (MODO AVIÓN)
 * -------------------------------------------------------------------------- */

function inicializarEventos() {
  // Sanitizar Cédula: exclusivamente dígitos (sin puntos ni letras), máx. 9
  dom.inputCedula.addEventListener('input', () => {
    const limpio = dom.inputCedula.value.replace(/\D+/g, '').slice(0, 9);
    if (dom.inputCedula.value !== limpio) {
      dom.inputCedula.value = limpio;
    }
    validarFormularioTiempoReal();
  });

  // Sanitizar Teléfono: exclusivamente dígitos, exactamente 7
  dom.inputTelefono.addEventListener('input', () => {
    const limpio = dom.inputTelefono.value.replace(/\D+/g, '').slice(0, 7);
    if (dom.inputTelefono.value !== limpio) {
      dom.inputTelefono.value = limpio;
    }
    validarFormularioTiempoReal();
  });

  // Sanitizar y validar Monto en tiempo real aceptando coma (,) o punto (.)
  dom.inputMonto.addEventListener('input', () => {
    const { textoLimpio } = normalizarEntradaMonto(dom.inputMonto.value);
    if (dom.inputMonto.value !== textoLimpio) {
      dom.inputMonto.value = textoLimpio;
    }
    validarFormularioTiempoReal();
  });

  // Revalidar ante cambios en nombre opcional y selectores
  if (dom.inputNombre) {
    dom.inputNombre.addEventListener('input', validarFormularioTiempoReal);
  }
  dom.selectPrefijo.addEventListener('change', validarFormularioTiempoReal);
  dom.selectOperadora.addEventListener('change', validarFormularioTiempoReal);
  dom.selectBanco.addEventListener('change', validarFormularioTiempoReal);

  // Envío del formulario -> Generar comprobante PNG
  dom.formPago.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const { esValido, datos } = validarFormularioTiempoReal();
    if (!esValido || !datos) return;

    dom.btnPagar.disabled = true;
    try {
      await generarComprobante(datos);
    } catch (error) {
      console.error('Error al generar comprobante:', error);
    } finally {
      validarFormularioTiempoReal();
    }
  });

  // Volver al formulario para un nuevo pago
  dom.btnNuevoPago.addEventListener('click', () => {
    dom.vistaComprobante.classList.add('oculto');
    dom.vistaFormulario.classList.remove('oculto');
    dom.inputMonto.value = '';
    validarFormularioTiempoReal();
    window.scrollTo(0, 0);
  });

  // Guardar / Compartir imagen PNG
  dom.btnGuardarImg.addEventListener('click', guardarImagenComprobante);

  // Zona táctil transparente sobre referencia e ícono de copiar
  dom.zonaCopiarRef.addEventListener('click', copiarReferenciaAlPortapapeles);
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
      dom.estadoOffline.classList.add('listo');
      dom.textoOffline.textContent = 'Listo sin conexión';
    }
  } catch (error) {
    console.warn('Verificación de recursos offline pendiente:', error);
  }
}

/**
 * Solicita almacenamiento persistente, precarga en memoria comprobante-base.jpg
 * y Montserrat, y registra ./sw.js verificando el caché crítico completo.
 */
async function inicializarModoOfflinePermanente() {
  // 1. Solicitar persistencia del almacenamiento local para evitar purgas de caché en iOS
  if (navigator.storage && navigator.storage.persist) {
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
    dom.textoOffline.textContent = 'Modo local';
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

    const vigilarInstalacion = (worker) => {
      if (!worker) return;
      worker.addEventListener('statechange', () => {
        if (worker.state === 'activated') {
          verificarYMarcarListoSinConexion(registro);
        }
      });
    };

    vigilarInstalacion(registro.installing);
    vigilarInstalacion(registro.waiting);

    registro.addEventListener('updatefound', () => {
      vigilarInstalacion(registro.installing);
    });

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      verificarYMarcarListoSinConexion(registro);
    });

    await promesaPrecargaMemoria;
    const registroListo = await navigator.serviceWorker.ready;
    await verificarYMarcarListoSinConexion(registroListo || registro);
  } catch (error) {
    console.warn('No se pudo inicializar el Service Worker:', error);
    dom.textoOffline.textContent = 'Sin caché SW';
  }
}

// Inicialización al cargar el documento
inicializarEventos();
validarFormularioTiempoReal();
inicializarModoOfflinePermanente();
