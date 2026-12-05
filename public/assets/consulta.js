/* ============================================================
   Inventario HVAC - consulta pública
   Solo consume /api/public/consulta (sin costos ni márgenes).
   ============================================================ */

const $ = (selector) => document.querySelector(selector);

const usdFmt = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const bsFmt = new Intl.NumberFormat('es-VE', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const numFmt = new Intl.NumberFormat('es-VE', { maximumFractionDigits: 2 });
const dateTimeFmt = new Intl.DateTimeFormat('es-VE', {
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

let currentQuery = '';
let debounceTimer = null;
let controller = null;

const WHATSAPP_NUMERO = '584126666397';
const WHATSAPP_ICONO = `<svg viewBox="0 0 448 512" fill="currentColor" aria-hidden="true" focusable="false"><path d="M380.9 97.1C339 55.1 283.2 32 223.9 32c-122.4 0-222 99.6-222 222 0 39.1 10.2 77.3 29.6 111L0 480l117.7-30.9c32.4 17.7 68.9 27 106.1 27h.1c122.3 0 224.1-99.6 224.1-222 0-59.3-25.2-115-67.1-157zm-157 341.6c-33.2 0-65.7-8.9-94-25.7l-6.7-4-69.8 18.3L72 359.2l-4.4-7c-18.5-29.4-28.2-63.3-28.2-98.2 0-101.7 82.8-184.5 184.6-184.5 49.3 0 95.6 19.2 130.4 54.1 34.8 34.9 56.2 81.2 56.1 130.5 0 101.8-84.9 184.6-186.6 184.6zm101.2-138.2c-5.5-2.8-32.8-16.2-37.9-18-5.1-1.9-8.8-2.8-12.5 2.8-3.7 5.6-14.3 18-17.6 21.8-3.2 3.7-6.5 4.2-12 1.4-32.6-16.3-54-29.1-75.5-66-5.7-9.8 5.7-9.1 16.3-30.3 1.8-3.7.9-6.9-.5-9.7-1.4-2.8-12.5-30.1-17.1-41.2-4.5-10.8-9.1-9.3-12.5-9.5-3.2-.2-6.9-.2-10.6-.2-3.7 0-9.7 1.4-14.8 6.9-5.1 5.6-19.4 19-19.4 46.3 0 27.3 19.9 53.7 22.6 57.4 2.8 3.7 39.1 59.7 94.8 83.8 35.2 15.2 49 16.5 66.6 13.9 10.7-1.6 32.8-13.4 37.4-26.4 4.6-13 4.6-24.1 3.2-26.4-1.3-2.5-5-3.9-10.5-6.6z"></path></svg>`;

function whatsappUrl(message) {
  return `https://wa.me/${WHATSAPP_NUMERO}?text=${encodeURIComponent(message)}`;
}

function whatsappProducto(product) {
  const codigo = product.codigo ? ` (código ${product.codigo})` : '';
  return whatsappUrl(
    `Hola, vengo de la Tienda Mérida. Quisiera consultar disponibilidad de: ${product.nombre}${codigo}. ¿Me pueden ayudar?`
  );
}

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => {
    switch (char) {
      case '&': return '&amp;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '"': return '&quot;';
      case "'": return '&#39;';
      default: return char;
    }
  });
}

const moneyUsd = (value) => usdFmt.format(Number(value) || 0);
const moneyBs = (value) => `Bs ${bsFmt.format(Number(value) || 0)}`;
const number = (value) => numFmt.format(Number(value) || 0);

function stateBadge(estado) {
  if (estado === 'agotado') return '<span class="badge out"><span class="dot"></span>Agotado</span>';
  if (estado === 'bajo') return '<span class="badge low"><span class="dot"></span>Últimas unidades</span>';
  return '<span class="badge ok"><span class="dot"></span>Disponible</span>';
}

function renderSkeleton(count = 8) {
  $('#results').innerHTML = Array.from({ length: count }).map(() => `
    <div class="product-card">
      <div class="skeleton media-skeleton"></div>
      <div class="skeleton" style="height:16px; width:80%;"></div>
      <div class="skeleton" style="height:12px; width:45%;"></div>
      <div class="skeleton" style="height:12px; width:100%;"></div>
      <div class="skeleton" style="height:28px; width:100%; margin-top:8px;"></div>
    </div>
  `).join('');
}

function cardMedia(product) {
  if (!product.imagen) return '';
  return `
    <div class="card-media">
      <img src="${esc(product.imagen)}" alt="${esc(product.imagen_alt || product.nombre)}" loading="lazy" decoding="async">
    </div>
  `;
}

function render(data) {
  const products = data.productos || [];
  $('#resultCount').textContent = products.length === 1
    ? 'Mostrando 1 producto'
    : `Mostrando ${products.length} productos`;

  $('#rateInfo').textContent = data.tasa_bcv
    ? `Tasa BCV: Bs ${number(data.tasa_bcv)} / USD · Precios con IVA incluido`
    : 'Precios con IVA incluido';

  $('#updatedAt').textContent = data.actualizado
    ? `Actualizado: ${dateTimeFmt.format(new Date(data.actualizado))}`
    : '';

  if (!products.length) {
    $('#results').innerHTML = '';
    $('#emptyState').classList.remove('hidden');
    $('#emptyState').innerHTML = `
      <strong>No encontramos ese repuesto</strong>
      Prueba con otro código, nombre o palabra clave.
      <br>
      <a class="btn soft sm empty-wa" href="${whatsappUrl('Hola, vengo de la Tienda Mérida. Busqué un repuesto en el catálogo y no lo encontré. ¿Me pueden ayudar a ubicarlo?')}" target="_blank" rel="noopener noreferrer">
        ${WHATSAPP_ICONO}
        Preguntar por WhatsApp
      </a>
    `;
    return;
  }

  $('#emptyState').classList.add('hidden');

  $('#results').innerHTML = products.map((product) => `
    <article class="product-card">
      ${cardMedia(product)}
      <div class="head">
        <div>
          <h3>${esc(product.nombre)}</h3>
          ${product.marca ? `<div class="brand">${esc(product.marca)}</div>` : ''}
        </div>
        ${stateBadge(product.estado)}
      </div>
      ${product.descripcion ? `<p class="desc">${esc(product.descripcion)}</p>` : ''}
      <div class="cat">
        ${esc(product.categoria)}${product.presentacion ? ` · ${esc(product.presentacion)}` : ''}
      </div>
      <div class="prices">
        <div class="price-primary">
          ${product.precio_disponible
            ? `<div class="bs">${moneyBs(product.precio_bs)}</div>
               <div class="tiny muted">IVA incluido</div>`
            : `<div class="bs">Consultar precio</div>
               <div class="tiny muted">Disponible en tienda</div>`}
        </div>
        <div class="price-reference">
          ${product.precio_disponible
            ? `<div class="usd">${moneyUsd(product.precio_usd)}</div>
               <div class="tiny muted">referencial</div>`
            : ''}
        </div>
      </div>
      <a class="product-wa" href="${whatsappProducto(product)}" target="_blank" rel="noopener noreferrer" aria-label="Consultar ${esc(product.nombre)} por WhatsApp">
        ${WHATSAPP_ICONO}
        <span>Consultar este repuesto</span>
      </a>
    </article>
  `).join('');
}

function renderError(message) {
  $('#results').innerHTML = '';
  $('#resultCount').textContent = 'No se pudo cargar el catálogo';
  $('#rateInfo').textContent = '';
  $('#emptyState').classList.remove('hidden');
  $('#emptyState').innerHTML = `
    <strong>No pudimos conectar con el inventario</strong>
    ${esc(message)}<br><br>
    <button type="button" class="btn ghost sm" id="retryBtn">Reintentar</button>
  `;
  $('#retryBtn')?.addEventListener('click', () => load());
}

async function load() {
  if (controller) controller.abort();
  controller = new AbortController();
  renderSkeleton();

  const params = new URLSearchParams();
  if (currentQuery) params.set('q', currentQuery);

  try {
    const response = await fetch(`/api/public/consulta?${params.toString()}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || `Error ${response.status}`);
    }

    const data = await response.json();
    render(data);
  } catch (error) {
    if (error.name === 'AbortError') return;
    renderError(error.message || 'Error de conexión');
  }
}

function onSearch(value) {
  currentQuery = value.trim();
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(load, 300);
}

$('#searchForm').addEventListener('submit', (event) => {
  event.preventDefault();
  clearTimeout(debounceTimer);
  currentQuery = $('#searchInput').value.trim();
  load();
});

$('#searchInput').addEventListener('input', (event) => onSearch(event.target.value));

load();
