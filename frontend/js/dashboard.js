// Define la URL del backend según el entorno
const API_BASE_URL =
    window.location.port === "5500" || window.location.port === "5501"
        ? "http://localhost:3000"
        : "";

// Configuración del dashboard
const DASHBOARD_CONFIG = {
    iconBasePath: "./icons/",

    icons: {
        logo: "logo.png",
        dashboard: "dashboard1.png",
        sale: "carrito2.png",
        expense: "factura2.png",
        inventory: "Inventario2.png",
        corresponsal: "corresponsal2.png",
        records: "factura2.png",
        shortcuts: "acceso-directo2.png",
        notifications: "notificacion2.png",
        logout: "cerrar-sesion.png",
        alert: "alerta.png",
        boxAlert: "box-alert.png",
        salesCard: "ventas-blue.png",
        expensesCard: "gastos-red.png",
        profitCard: "ganancias.png",
        calendarCard: "calendario.png",
        trend: "flecha.png",
    },

    // Endpoint que trae resumen del backend
    apiUrl: `${API_BASE_URL}/api/dashboard/summary`,

};

// Datos por defecto (si falla backend)
const fallbackData = {
    alerts: {
        out: null,
        warning: null,
    },
    cards: {
        salesDay: 0,
        expensesDay: 0,
        netProfit: 0,
        monthTotal: 0,
    },
    topProducts: [],
    salesByType: [],
};

// Formateador de moneda colombiana
const currencyFormatter = new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
});

// Guarda los datos actuales del dashboard
let currentDashboardData = fallbackData;

// Se ejecuta al cargar la página
document.addEventListener("DOMContentLoaded", async () => {
    applyIcons();
    setupLogout();
    setupMobileMenu();
    setupReportButtons();

    renderDashboard(fallbackData); // muestra datos vacíos inicialmente

    // Carga datos reales desde backend
    const dashboardData = await loadDashboardData();

    // Renderiza datos reales
    renderDashboard(dashboardData);
});

// ICONOS
function applyIcons() {
    document.querySelectorAll(".js-icon").forEach((iconElement) => {
        const iconKey = iconElement.dataset.icon;
        const iconFile = DASHBOARD_CONFIG.icons[iconKey];

        if (!iconFile) return;

        iconElement.src = `${DASHBOARD_CONFIG.iconBasePath}${iconFile}`;
        iconElement.addEventListener("error", () => {
            iconElement.style.visibility = "hidden";
        });
    });
}

// CARGAR DATOS BACKEND
async function loadDashboardData() {
    try {
        const response = await fetch(DASHBOARD_CONFIG.apiUrl, {
            headers: {
                Accept: "application/json",
            },
        });

        if (!response.ok) {
            throw new Error("Dashboard API unavailable");
        }

        return await response.json();
    } catch (error) {
        // Si falla, usa datos por defecto
        return fallbackData;
    }
}

// RENDER PRINCIPAL
function renderDashboard(data) {
    currentDashboardData = data;

    // Renderiza alerta de stock
    renderStockAlerts(data.alerts);

    // Renderiza tarjetas principales
    document.getElementById("sales-day").textContent = formatMoney(data.cards.salesDay);
    document.getElementById("expenses-day").textContent = formatMoney(data.cards.expensesDay);
    document.getElementById("net-profit").textContent = formatMoney(data.cards.netProfit);
    document.getElementById("month-total").textContent = formatMoney(data.cards.monthTotal);

    renderDashboardState(data);
    renderTopProducts(data.topProducts);
    drawSalesByTypeChart(data.salesByType);
}

// ALERTA DE STOCK
function renderStockAlerts(alerts) {
    const outAlert = document.getElementById("stock-alert-out");
    const warningAlert = document.getElementById("stock-alert-warning");

    if (outAlert) {
        if (!alerts?.out || alerts.out.count <= 0) {
            outAlert.hidden = true;
        } else {
            outAlert.hidden = false;

            const outCount = Number(alerts.out.count) || 0;
            const outTitle = document.getElementById("alert-out-count");
            const outProduct = document.getElementById("alert-out-product");

            if (outTitle) {
                outTitle.textContent =
                    outCount === 1
                        ? "1 producto agotado"
                        : `${outCount} productos agotados`;
            }

            if (outProduct) {
                outProduct.textContent = alerts.out.summary || "";
            }
        }
    }

    if (warningAlert) {
        if (!alerts?.warning || alerts.warning.count <= 0) {
            warningAlert.hidden = true;
        } else {
            warningAlert.hidden = false;

            const warningCount = Number(alerts.warning.count) || 0;
            const warningTitle = document.getElementById("alert-warning-count");
            const warningProduct = document.getElementById("alert-warning-product");

            if (warningTitle) {
                warningTitle.textContent =
                    warningCount === 1
                        ? "Stock bajo o crítico en 1 producto"
                        : `Stock bajo o crítico en ${warningCount} productos`;
            }

            if (warningProduct) {
                warningProduct.textContent = alerts.warning.summary || "";
            }
        }
    }
}

// ESTADO DEL DASHBOARD
function renderDashboardState(data) {

    // Verifica si hay datos
    const hasSales =
        data.cards.monthTotal > 0 ||
        data.topProducts.length > 0 ||
        data.salesByType.length > 0;

    // Muestra u oculta secciones
    document.querySelector(".top-products").hidden = !hasSales;
    document.querySelector(".chart-panel").hidden = !hasSales;
    document.getElementById("empty-dashboard").hidden = hasSales;
}

// TOP PRODUCTOS
function renderTopProducts(products) {
    const list = document.getElementById("top-products-list");
    list.innerHTML = "";

    // Muestra máximo 5 productos
    products.slice(0, 5).forEach((product, index) => {
        const row = document.createElement("article");
        row.className = "product-row";

        // Inserta datos dinámicamente
        row.innerHTML = `
      <span class="product-rank">${index + 1}</span>
      <div>
        <p class="product-name">${escapeHtml(product.name)}</p>
        <p class="product-units">${product.units} unidades vendidas</p>
      </div>
      <div class="product-income-wrap">
        <p class="product-income">${formatMoney(product.income)}</p>
        <p class="product-income-label">Ingresos totales</p>
      </div>
    `;

        list.appendChild(row);
    });
}

// GRÁFICA DE VENTAS
function drawSalesByTypeChart(items) {
    const canvas = document.getElementById("sales-type-chart");
    const context = canvas.getContext("2d");

    // Ajusta resolución del canvas
    const dpr = window.devicePixelRatio || 1;
    const cssWidth = canvas.clientWidth || 600;
    const cssHeight = canvas.clientHeight || 320;

    canvas.width = Math.floor(cssWidth * dpr);
    canvas.height = Math.floor(cssHeight * dpr);
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, cssWidth, cssHeight);

    if (!items || items.length === 0) return;

    // Configuración de márgenes
    const padding = {
        top: 22,
        right: 24,
        bottom: 48,
        left: 78,
    };

    const chartWidth = cssWidth - padding.left - padding.right;
    const chartHeight = cssHeight - padding.top - padding.bottom;

    // Valor máximo
    const rawMaxValue = Math.max(...items.map((item) => Number(item.value) || 0));
    const maxValue = getNiceMaxValue(rawMaxValue);
    const ticks = getChartTicks(maxValue, 5);

    context.font = "14px Arial, Helvetica, sans-serif";
    context.lineWidth = 1;

    ticks.forEach((tick) => {
        const y = padding.top + chartHeight - (tick / maxValue) * chartHeight;

        context.strokeStyle = tick === 0 ? "#7f828a" : "#e1e5ec";
        context.beginPath();
        context.moveTo(padding.left, y);
        context.lineTo(padding.left + chartWidth, y);
        context.stroke();

        context.fillStyle = "#4f5663";
        context.textAlign = "right";
        context.textBaseline = "middle";
        context.fillText(formatChartMoney(tick), padding.left - 12, y);
    });

    context.strokeStyle = "#7f828a";
    context.beginPath();
    context.moveTo(padding.left, padding.top);
    context.lineTo(padding.left, padding.top + chartHeight);
    context.lineTo(padding.left + chartWidth, padding.top + chartHeight);
    context.stroke();

    const gap = 28;
    const barArea = chartWidth - gap * 2;
    const slotWidth = barArea / items.length;
    const barWidth = Math.min(260, Math.max(48, slotWidth * 0.62));

    // Dibuja barras
    items.forEach((item, index) => {
        const value = Number(item.value) || 0;
        const x = padding.left + gap + slotWidth * index + (slotWidth - barWidth) / 2;
        const barHeight = (value / maxValue) * chartHeight;
        const y = padding.top + chartHeight - barHeight;

        roundRect(context, x, y, barWidth, barHeight, 8, "#3164e5");

        context.fillStyle = "#666a73";
        context.textAlign = "center";
        context.textBaseline = "top";
        context.font = "14px Arial, Helvetica, sans-serif";
        context.fillText(item.label, x + barWidth / 2, padding.top + chartHeight + 14);
    });
}

// UTILIDADES
// Ajusta valores para gráfica
function getNiceMaxValue(value) {
    if (value <= 0) return 1000;

    const magnitude = 10 ** Math.floor(Math.log10(value));
    const normalized = value / magnitude;

    let niceNormalized;

    if (normalized <= 1) {
        niceNormalized = 1;
    } else if (normalized <= 2) {
        niceNormalized = 2;
    } else if (normalized <= 5) {
        niceNormalized = 5;
    } else {
        niceNormalized = 10;
    }

    return niceNormalized * magnitude;
}

function getChartTicks(maxValue, tickCount) {
    const step = maxValue / tickCount;
    const ticks = [];

    for (let index = 0; index <= tickCount; index += 1) {
        ticks.push(step * index);
    }

    return ticks;
}

function formatChartMoney(value) {
    if (value >= 1000000) {
        return `$${removeTrailingZero(value / 1000000)}M`;
    }

    if (value >= 1000) {
        return `$${removeTrailingZero(value / 1000)}k`;
    }

    return `$${Math.round(value)}`;
}

function removeTrailingZero(value) {
    return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function roundRect(context, x, y, width, height, radius, color) {
    const safeRadius = Math.min(radius, width / 2, height / 2);

    context.fillStyle = color;
    context.beginPath();
    context.moveTo(x + safeRadius, y);
    context.lineTo(x + width - safeRadius, y);
    context.quadraticCurveTo(x + width, y, x + width, y + safeRadius);
    context.lineTo(x + width, y + height);
    context.lineTo(x, y + height);
    context.lineTo(x, y + safeRadius);
    context.quadraticCurveTo(x, y, x + safeRadius, y);
    context.closePath();
    context.fill();
}

// Formatea dinero
function formatMoney(value) {
    return currencyFormatter.format(value).replace("COP", "$").trim();
}

// Evita inyección HTML
function escapeHtml(value) {
    return String(value)
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
}

// Redibuja gráfica al cambiar tamaño
window.addEventListener("resize", () => {
    drawSalesByTypeChart(currentDashboardData.salesByType);
});

// LOGOUT
function setupLogout() {
    const logoutButton = document.querySelector(".logout-button");

    if (!logoutButton) return;

    logoutButton.addEventListener("click", () => {
        localStorage.removeItem("smartcontrol_user");
        localStorage.removeItem("smartcontrol_token");
        sessionStorage.clear();

        window.location.href = "index.html";
    });
}

// MENÚ RESPONSIVE
function setupMobileMenu() {
    const openButton = document.querySelector(".mobile-menu-button");
    const closeButton = document.querySelector(".sidebar-close-button");
    const overlay = document.querySelector(".sidebar-overlay");
    const navLinks = document.querySelectorAll(".sidebar .nav-item");

    if (!openButton || !overlay) return;

    const openMenu = () => {
        document.body.classList.add("menu-open");
        overlay.hidden = false;
        openButton.setAttribute("aria-expanded", "true");
    };

    const closeMenu = () => {
        document.body.classList.remove("menu-open");
        openButton.setAttribute("aria-expanded", "false");

        setTimeout(() => {
            if (!document.body.classList.contains("menu-open")) {
                overlay.hidden = true;
            }
        }, 200);
    };

    openButton.addEventListener("click", openMenu);
    closeButton?.addEventListener("click", closeMenu);
    overlay.addEventListener("click", closeMenu);

    navLinks.forEach((link) => {
        link.addEventListener("click", closeMenu);
    });

    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
            closeMenu();
        }
    });
}

function setupReportButtons() {
    const monthButton = document.getElementById("download-month-report");
    const yearButton = document.getElementById("download-year-report");

    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth() + 1;

    monthButton?.addEventListener("click", () => {
        window.open(`${API_BASE_URL}/api/reports/pdf?year=${year}&month=${month}`, "_blank");
    });

    yearButton?.addEventListener("click", () => {
        const startDate = `${year}-01-01`;
        const endDate = `${year}-12-31`;

        window.open(`${API_BASE_URL}/api/reports/pdf?startDate=${startDate}&endDate=${endDate}`, "_blank");
    });
}

