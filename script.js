// Estaciones base (se recalibran automáticamente con los kilómetros exactos de la API)
let ESTACIONES_OFICIALES = [
    { nombre: "Caracas", km: 0.125 },
    { nombre: "Charallave Norte", km: 22.4 },
    { nombre: "Charallave Sur", km: 32.9 },
    { nombre: "Estación Cúa", km: 41.4 }
];

let KM_MIN = 0.125;
let KM_MAX = 41.4;
let flotaTrenesReales = [];
let trenSeleccionadoId = null;

// Recalibra las estaciones y traduce los nombres oficiales a nombres comerciales claros
function calibrarEstacionesDesdeAPI(andenesAPI) {
    if (!Array.isArray(andenesAPI) || andenesAPI.length === 0) return;

    const mapaUnico = new Map();
    andenesAPI.forEach(a => {
        if (a.nombre && typeof a.km === 'number') {
            const nombreOriginal = a.nombre.toLowerCase();
            let nombreCorto = a.nombre;

            if (nombreOriginal.includes('libertador') || nombreOriginal.includes('bolivar') || nombreOriginal.includes('bolívar')) {
                nombreCorto = 'Caracas';
            } else if (nombreOriginal.includes('francisco') || nombreOriginal.includes('miranda')) {
                nombreCorto = 'Charallave Norte';
            } else if (nombreOriginal.includes('simon') || nombreOriginal.includes('simón') || nombreOriginal.includes('rodriguez') || nombreOriginal.includes('rodríguez')) {
                nombreCorto = 'Charallave Sur';
            } else if (nombreOriginal.includes('ezequiel') || nombreOriginal.includes('zamora') || nombreOriginal.includes('cua') || nombreOriginal.includes('cúa')) {
                nombreCorto = 'Cúa';
            }

            mapaUnico.set(nombreCorto, { nombre: nombreCorto, km: a.km });
        }
    });

    const listaOrdenada = Array.from(mapaUnico.values()).sort((a, b) => a.km - b.km);
    if (listaOrdenada.length >= 2) {
        ESTACIONES_OFICIALES = listaOrdenada;
        KM_MIN = listaOrdenada[0].km;
        KM_MAX = listaOrdenada[listaOrdenada.length - 1].km;
    }
}


// Dibuja los puntos de las estaciones en ambas vías con sus kilómetros reales
function inicializarEstaciones() {
    const rangoKm = Math.max(0.1, KM_MAX - KM_MIN);

    ['ida', 'vuelta'].forEach(sentido => {
        const contenedor = document.getElementById(`estaciones-${sentido}`);
        if (!contenedor) return;
        contenedor.innerHTML = '';

        // En 'ida' (Cúa -> Caracas) el orden visual va de KM_MAX (0%) a KM_MIN (100%)
        // En 'vuelta' (Caracas -> Cúa) el orden visual va de KM_MIN (0%) a KM_MAX (100%)
        const listaParaVia = sentido === 'ida'
            ? [...ESTACIONES_OFICIALES].reverse()
            : [...ESTACIONES_OFICIALES];

        listaParaVia.forEach((estacion) => {
            const distanciaDesdeInicio = sentido === 'ida'
                ? (KM_MAX - estacion.km)
                : (estacion.km - KM_MIN);

            const porcentajePosicion = Math.max(0, Math.min((distanciaDesdeInicio / rangoKm) * 100, 100));
            const nodo = document.createElement('div');
            nodo.className = 'nodo-estacion';
            nodo.style.left = `${porcentajePosicion}%`;

            const esMovil = window.innerWidth <= 768;
            const nombreMostrar = esMovil
                ? estacion.nombre.replace('Charallave ', 'Ch. ')
                : estacion.nombre;

            nodo.innerHTML = `
                <div class="punto-estacion"></div>
                <span class="nombre-estacion">${nombreMostrar}</span>
                <span class="tiempo-estacion">Km ${estacion.km.toFixed(1)}</span>
            `;


            contenedor.appendChild(nodo);
        });
    });
}


// Analiza estación actual, tramo, próxima parada y minutos exactos para llegar a ella
function analizarUbicacionExacta(kmActual, sentido, detenidoSeg) {
    const margenAnden = 0.45; // 450 metros de tolerancia alrededor del andén
    const velocidadPromedioKmMin = 41.2 / 38; // ~1.08 km por minuto
    const listaOrdenada = sentido === 'ida'
        ? [...ESTACIONES_OFICIALES].reverse()
        : [...ESTACIONES_OFICIALES];

    // 1. Si está en el andén de una estación
    const estacionCercana = listaOrdenada.find(est => Math.abs(est.km - kmActual) <= margenAnden);

    if (estacionCercana) {
        const idx = listaOrdenada.indexOf(estacionCercana);
        const esTerminalFinal = idx === listaOrdenada.length - 1;
        const siguienteEst = esTerminalFinal ? null : listaOrdenada[idx + 1];

        let tiempoProxima = "En terminal";
        if (!esTerminalFinal) {
            const distSig = Math.abs(siguienteEst.km - kmActual);
            const minSig = Math.max(1, Math.round(distSig / velocidadPromedioKmMin));
            tiempoProxima = `${siguienteEst.nombre} (en ~${minSig} min)`;
        }

                if (detenidoSeg >= 5) {
            const mins = Math.floor(detenidoSeg / 60);
            const segs = detenidoSeg % 60;
            const tiempoAbordando = mins > 0 
                ? (segs > 0 ? `${mins} min ${segs}s` : `${mins} min`) 
                : `${segs}s`;

            return {
                enAnden: true,
                estadoEtiqueta: `En andén (${tiempoAbordando})`,
                ubicacionTexto: `Abordando en ${estacionCercana.nombre} (Km ${kmActual.toFixed(1)})`,
                proximaTexto: tiempoProxima
            };
        } else {
            return {
                enAnden: false,
                estadoEtiqueta: 'Saliendo / Llegando',
                ubicacionTexto: `Andén ${estacionCercana.nombre} (Km ${kmActual.toFixed(1)})`,
                proximaTexto: tiempoProxima
            };
        }

    }

    // 2. Si está en recorrido entre dos estaciones
    let tramoTexto = "En vía";
    let proximaTexto = "Terminal";

    for (let i = 0; i < listaOrdenada.length - 1; i++) {
        const estA = listaOrdenada[i];
        const estB = listaOrdenada[i + 1];
        const minKm = Math.min(estA.km, estB.km);
        const maxKm = Math.max(estA.km, estB.km);

        if (kmActual >= minKm && kmActual <= maxKm) {
            tramoTexto = `${estA.nombre} ➔ ${estB.nombre}`;
            const distFaltante = Math.abs(estB.km - kmActual);
            const minutosFaltantes = Math.max(1, Math.round(distFaltante / velocidadPromedioKmMin));
            proximaTexto = `${estB.nombre} (en ~${minutosFaltantes} min)`;
            break;
        }
    }

    const tiempoTexto = detenidoSeg >= 60 ? `${Math.floor(detenidoSeg / 60)} min` : `${detenidoSeg}s`;
    const notaDetencion = detenidoSeg > 15 ? ` • Pausa ${tiempoTexto}` : '';


    return {
        enAnden: false,
        estadoEtiqueta: detenidoSeg > 15 ? 'Detenido en vía' : 'En recorrido',
        ubicacionTexto: `${tramoTexto} (Km ${kmActual.toFixed(1)}${notaDetencion})`,
        proximaTexto: proximaTexto
    };
}



// Procesa cada tren usando los campos de telemetría
function procesarTrenAPI(trenAPI) {
    const esHaciaCaracas = trenAPI.sentido === 'HACIA_CARACAS' ||
        (trenAPI.haciaNombre || '').toLowerCase().includes('libertador');
    const sentido = esHaciaCaracas ? 'ida' : 'vuelta';

    const kmActual = parseFloat(trenAPI.posicionKm) || KM_MIN;
    const rangoKm = Math.max(0.1, KM_MAX - KM_MIN);
    const distanciaDesdeInicio = esHaciaCaracas ? (KM_MAX - kmActual) : (kmActual - KM_MIN);
    const porcentaje = Math.max(0, Math.min((distanciaDesdeInicio / rangoKm) * 100, 100));

    const detenidoSeg = parseInt(trenAPI.sinAvanzarSeg) || 0;
    const analisis = analizarUbicacionExacta(kmActual, sentido, detenidoSeg);

    const porcentajeRestante = (100 - porcentaje) / 100;
    const restanteTotal = Math.max(0, Math.round(38 * porcentajeRestante));
    const terminalDestino = esHaciaCaracas ? 'Caracas' : 'Cúa';


    return {
        id: `Tren #${trenAPI.trenKey}`,
        sentido: sentido,
        porcentaje: porcentaje,
        enAnden: analisis.enAnden,
        estadoEtiqueta: analisis.estadoEtiqueta,
        ubicacionTexto: analisis.ubicacionTexto,
        proximaTexto: `${analisis.proximaTexto} (Hacia ${terminalDestino})`,
        restanteTotal: restanteTotal
    };
}

async function sincronizarConServidor() {
    const badgeEstado = document.querySelector('.badge-en-marcha');
    try {
        const respuesta = await fetch('/api/trenes', {
    headers: {
        'X-IFE-Monitor': 'ife-oficial-2026'
    }
});
        const datos = await respuesta.json();

        if (!respuesta.ok) {
            if (badgeEstado) {
                badgeEstado.textContent = `● Error API: ${datos.detalle || datos.error}`;
                badgeEstado.style.color = '#ff4d4d';
                badgeEstado.style.borderColor = '#ff4d4d';
            }
            return;
        }

        // Calibrar kilómetros exactos de las estaciones con los datos reales
        if (datos.andenes && datos.andenes.length > 0) {
            calibrarEstacionesDesdeAPI(datos.andenes);
            inicializarEstaciones();
        }

                // Mostrar únicamente trenes en servicio comercial activo (excluye patio y apartaderos)
        flotaTrenesReales = datos.trenes
            .filter(t => {
                const esApartadero = (t.haciaNombre || '').toUpperCase().includes('APARTADERO') || 
                                     (t.estado || '').toUpperCase().includes('APARTADERO') ||
                                     t.enApartadero === true;
                return !t.enPatio && !esApartadero && (parseInt(t.sinAvanzarSeg) || 0) < 14400;
            })
            .map(procesarTrenAPI);




        if (badgeEstado) {
            badgeEstado.textContent = `● Sistema Operativo (${flotaTrenesReales.length} Unidades Activas)`;
            badgeEstado.style.color = '#2ecc71';
            badgeEstado.style.borderColor = '#2ecc71';
        }

        actualizarFlotaVisual();
    } catch (error) {
        if (badgeEstado) {
            badgeEstado.textContent = '● Servidor desconectado (Verifica node server.js)';
            badgeEstado.style.color = '#f1c40f';
            badgeEstado.style.borderColor = '#f1c40f';
        }
        console.error('Error conectando con el servidor:', error);
    }
}

function actualizarFlotaVisual() {
    ['ida', 'vuelta'].forEach(sentido => {
        const capaTrenes = document.getElementById(`trenes-${sentido}`);
        const contenedorTarjetas = document.getElementById(`tarjetas-${sentido}`);
        if (!capaTrenes || !contenedorTarjetas) return;

        capaTrenes.innerHTML = '';
        contenedorTarjetas.innerHTML = '';

        const trenesDeVia = flotaTrenesReales.filter(t => t.sentido === sentido);

        if (trenesDeVia.length === 0) {
            contenedorTarjetas.innerHTML = '<p style="color:#aaa; font-size:0.8rem;">No hay trenes reportados en esta vía actualmente.</p>';
            return;
        }

        trenesDeVia.forEach(tren => {
            const esSeleccionado = tren.id === trenSeleccionadoId;

            const marcador = document.createElement('div');
            marcador.className = `tren-marcador ${tren.enAnden ? 'en-estacion' : ''} ${esSeleccionado ? 'seleccionado' : ''}`;
            marcador.style.left = `${tren.porcentaje}%`;
            marcador.title = `${tren.id} - ${tren.ubicacionTexto}`;
            marcador.onclick = () => { trenSeleccionadoId = tren.id; actualizarFlotaVisual(); };

            marcador.innerHTML = `
                <span class="tren-etiqueta">${tren.id.replace('Tren ', '')}</span>
                <span class="tren-icono">🚆</span>
            `;
            capaTrenes.appendChild(marcador);

            const tarjeta = document.createElement('div');
            tarjeta.className = `tarjeta-tren ${esSeleccionado ? 'seleccionada' : ''}`;
            tarjeta.onclick = () => { trenSeleccionadoId = tren.id; actualizarFlotaVisual(); };

            tarjeta.innerHTML = `
                <div class="tarjeta-tren-header">
                    <span class="tren-id-titulo">🚆 ${tren.id}</span>
                    <span class="estado-pill ${tren.enAnden ? 'anden' : 'marcha'}">
                        ${tren.estadoEtiqueta}
                    </span>
                </div>
                <div class="tarjeta-tren-datos">
                    <span><strong>Ubicación:</strong> ${tren.ubicacionTexto}</span>
                    <span><strong>Siguiente parada:</strong> ${tren.proximaTexto}</span>
                    <span><strong>Fin de recorrido:</strong> ${tren.restanteTotal === 0 ? 'En terminal' : '~' + tren.restanteTotal + ' min'}</span>
                </div>
            `;
            contenedorTarjetas.appendChild(tarjeta);
        });
    });
}



function alternarVelocidad() {
sincronizarConServidor();
}
function calcularTarifa() {
const selectTarifa = document.getElementById('tipo-tarjeta');
const inputCantidad = document.getElementById('cantidad-pasajes');
const spanResultado = document.getElementById('resultado-total');
if (!selectTarifa || !inputCantidad || !spanResultado) return;
const precioUnitario = parseFloat(selectTarifa.value);
let cantidad = parseInt(inputCantidad.value);
if (isNaN(cantidad) || cantidad < 1) {
cantidad = 1;
inputCantidad.value = 1;
}
const total = precioUnitario * cantidad;
spanResultado.textContent = "Bs. " + total.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
document.addEventListener('DOMContentLoaded', () => {
inicializarEstaciones();
calcularTarifa();
sincronizarConServidor();
setInterval(sincronizarConServidor, 2500);
});

// === BOTÓN FLOTANTE PARA RENOVAR TOKEN EN CALIENTE ===
// === BOTÓN FLOTANTE PARA RENOVAR TOKEN EN CALIENTE ===
function crearBotonToken() {
    const btn = document.createElement('button');
    btn.id = 'btn-renovar-token';
    btn.innerHTML = '🔑 Actualizar Token';
    btn.style.cssText = 'position: fixed; bottom: 18px; right: 18px; z-index: 9999; background: rgba(25, 30, 42, 0.92); color: #cbd5e1; border: 1px solid rgba(255, 255, 255, 0.2); padding: 8px 14px; border-radius: 20px; font-size: 0.78rem; font-weight: 600; cursor: pointer; box-shadow: 0 4px 12px rgba(0,0,0,0.4); transition: all 0.2s;';

    btn.onclick = async () => {
        const nuevoToken = prompt('Pega aquí el nuevo Token Bearer de acceso:');
        if (!nuevoToken || !nuevoToken.trim()) return;

        const clave = prompt('Ingresa la clave de administrador:');
        if (!clave || !clave.trim()) return;

        try {
            const res = await fetch('/api/token', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    token: nuevoToken.trim(),
                    clave: clave.trim()
                })
            });

            if (res.ok) {
                btn.style.borderColor = '#2ecc71';
                btn.style.color = '#2ecc71';
                btn.innerHTML = '✅ Token Actualizado';
                sincronizarConServidor();
                setTimeout(() => {
                    btn.style.borderColor = 'rgba(255, 255, 255, 0.2)';
                    btn.style.color = '#cbd5e1';
                    btn.innerHTML = '🔑 Actualizar Token';
                }, 3000);
            } else {
                const errData = await res.json().catch(() => ({}));
                alert('No se pudo actualizar: ' + (errData.error || 'Clave incorrecta'));
            }
        } catch (err) {
            alert('Error de conexión con el servidor.');
        }
    };

    document.body.appendChild(btn);
}


document.addEventListener('DOMContentLoaded', crearBotonToken);
