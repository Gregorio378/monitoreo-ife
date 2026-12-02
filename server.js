const http = require('http');
const fs = require('fs');
const path = require('path');

const PUERTO = process.env.PORT || 3000;
const URL_ORIGEN = 'https://ws-prd.enlaparadave.com/api/tren/operacion?tliId=1';
const CLAVE_ADMIN = process.env.CLAVE_TOKEN || 'ife2026'; // Clave para actualizar el token en internet
let tokenActual = (process.env.TOKEN_IFE || '').trim();

const TIPOS_MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

const server = http.createServer(async (req, res) => {
  // 1. Permitir únicamente peticiones desde tu dominio oficial
  const origenPermitido = 'https://monitoreo-ife.onrender.com';
  res.setHeader('Access-Control-Allow-Origin', origenPermitido);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-IFE-Monitor');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }


  // 1. Actualizar token en caliente (protegido con clave)
  if (req.url === '/api/token' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      try {
        const datos = JSON.parse(body);
        if (datos.clave !== CLAVE_ADMIN) {
          res.writeHead(403, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Clave incorrecta' }));
          return;
        }
        if (datos.token) {
          tokenActual = datos.token.replace(/^Bearer\s+/i, '').trim();
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true }));
        } else {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Token vacío' }));
        }
      } catch (e) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Formato inválido' }));
      }
    });
    return;
  }

  // 2. Obtener datos de los trenes (protegido contra acceso externo)
  if (req.url === '/api/trenes' && req.method === 'GET') {
    const referer = req.headers['referer'] || '';
    const llaveApp = req.headers['x-ife-monitor'] || '';

    if (!referer.startsWith(origenPermitido) || llaveApp !== 'ife-oficial-2026') {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Acceso denegado: origen no autorizado' }));
      return;
    }
    if (!tokenActual) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Sin token', detalle: 'Haz clic en Actualizar Token.' }));
      return;
    }

    try {
      const respuesta = await fetch(URL_ORIGEN, {
        headers: {
          'Authorization': `Bearer ${tokenActual}`,
          'Accept': 'application/json, text/plain, */*',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          'Origin': 'https://enlaparadave.com',
          'Referer': 'https://enlaparadave.com'
        }
      });

      const textoCrudo = await respuesta.text();

      if (!respuesta.ok || textoCrudo.trim().startsWith('<')) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Token vencido', detalle: 'El token expiró. Renuévalo con el botón.' }));
        return;
      }

      const datos = JSON.parse(textoCrudo);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        linea: datos.linea || 'Tramo Ezequiel Zamora I',
        generadoEn: datos.generadoEn || null,
        andenes: Array.isArray(datos.andenes) ? datos.andenes : [],
        trenes: Array.isArray(datos.trenes) ? datos.trenes : []
      }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Error de conexión', detalle: err.message }));
    }
    return;
  }

  // 3. Servir archivos de tu página web (index.html, style.css, script.js, imágenes)
  let rutaArchivo = req.url === '/' ? '/index.html' : req.url.split('?')[0];
  const rutaCompleta = path.join(__dirname, path.normalize(rutaArchivo));

  if (!rutaCompleta.startsWith(__dirname)) {
    res.writeHead(403);
    res.end('Acceso denegado');
    return;
  }

  fs.readFile(rutaCompleta, (err, contenido) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Archivo no encontrado');
      return;
    }
    const ext = path.extname(rutaCompleta).toLowerCase();
    res.writeHead(200, { 'Content-Type': TIPOS_MIME[ext] || 'application/octet-stream' });
    res.end(contenido);
  });
});

server.listen(PUERTO, () => {
  console.log(`Servidor web y API activos en puerto ${PUERTO}`);
});
