const API_BASE_URL =
  window.location.port === "5500" || window.location.port === "5501"
    ? "http://localhost:3000"
    : "";

const RECORDS_CONFIG = {
  apiUrl: `${API_BASE_URL}/api/records`,
  iconBasePath: "./icons/",
  icons: {
    logo: "logo.png",
    dashboard: "dashboard2.png",
    sale: "carrito2.png",
    expense: "factura2.png",
    inventory: "Inventario2.png",
    corresponsal: "corresponsal2.png",
    records: "factura1.png",
    shortcuts: "acceso-directo2.png",
    notifications: "notificacion2.png",
    logout: "cerrar-sesion.png",
  },
};

const state = {
  type: "sales",
  records: [],
  editingRecord: null,
};

document.addEventListener("DOMContentLoaded", () => {
  applyIcons();
  setupLogout();
  setupMobileMenu();
  setupTabs();
  setupFilters();
  setupEditModal();
  loadRecords();
});

function applyIcons() {
  document.querySelectorAll(".js-icon").forEach((iconElement) => {
    const iconFile = RECORDS_CONFIG.icons[iconElement.dataset.icon];
    if (!iconFile) return;
    iconElement.src = `${RECORDS_CONFIG.iconBasePath}${iconFile}`;
  });
}

function setupTabs() {
  document.querySelectorAll(".tab-button").forEach((button) => {
    button.addEventListener("click", () => {
      state.type = button.dataset.type;
      document.querySelectorAll(".tab-button").forEach((item) => item.classList.remove("tab-button--active"));
      button.classList.add("tab-button--active");
      loadRecords();
    });
  });
}

function setupFilters() {
  ["search-records", "from-date", "to-date"].forEach((id) => {
    document.getElementById(id)?.addEventListener("input", debounce(loadRecords, 250));
  });

  document.getElementById("clear-filters")?.addEventListener("click", () => {
    document.getElementById("search-records").value = "";
    document.getElementById("from-date").value = "";
    document.getElementById("to-date").value = "";
    loadRecords();
  });
}

async function loadRecords() {
  const search = document.getElementById("search-records")?.value || "";
  const from = document.getElementById("from-date")?.value || "";
  const to = document.getElementById("to-date")?.value || "";

  const params = new URLSearchParams();
  if (search) params.set("search", search);
  if (from) params.set("from", from);
  if (to) params.set("to", to);

  try {
    const response = await fetch(`${RECORDS_CONFIG.apiUrl}/${state.type}?${params.toString()}`, {
      headers: { Accept: "application/json" },
    });

    const data = await response.json();

    if (!response.ok) throw new Error(data.message || "No se pudieron cargar los registros");

    state.records = Array.isArray(data) ? data : [];
    renderTable();
  } catch (error) {
    showMessage("records-message", error.message, true);
    state.records = [];
    renderTable();
  }
}

function renderTable() {
  const head = document.getElementById("records-head");
  const body = document.getElementById("records-body");
  const empty = document.getElementById("empty-state");

  head.innerHTML = getTableHead();
  body.innerHTML = state.records.map(getRowMarkup).join("");
  empty.hidden = state.records.length > 0;

  body.querySelectorAll("[data-action='edit']").forEach((button) => {
    button.addEventListener("click", () => openEditModal(button.dataset.id));
  });

  body.querySelectorAll("[data-action='delete']").forEach((button) => {
    button.addEventListener("click", () => deleteRecord(button.dataset.id));
  });
}

function getTableHead() {
  if (state.type === "sales") {
    return `<tr><th>ID</th><th>Fecha</th><th>Producto</th><th>Tipo</th><th>Descripción</th><th>Cant.</th><th>Monto</th><th>Pago</th><th>Acciones</th></tr>`;
  }

  if (state.type === "expenses") {
    return `<tr><th>ID</th><th>Fecha</th><th>Producto</th><th>Descripción</th><th>Categoría</th><th>Cant.</th><th>Valor unit.</th><th>Total</th><th>Acciones</th></tr>`;
  }

  return `<tr><th>ID</th><th>Fecha</th><th>Tipo</th><th>Entidad</th><th>Especificación</th><th>Monto</th><th>Comisión</th><th>Acciones</th></tr>`;
}

function getRowMarkup(record) {
  const actions = `
    <td class="actions-cell">
      <button class="action-button action-button--edit" data-action="edit" data-id="${record.id}" type="button">Editar</button>
      <button class="action-button action-button--delete" data-action="delete" data-id="${record.id}" type="button">Eliminar</button>
    </td>
  `;

  if (state.type === "sales") {
    return `<tr>
      <td>${record.id}</td>
      <td>${formatDate(record.createdAt)}</td>
      <td>${escapeHtml(record.product || "-")}</td>
      <td>${escapeHtml(record.saleType)}</td>
      <td>${escapeHtml(record.description)}</td>
      <td>${record.quantity ?? "-"}</td>
      <td>${formatCurrency(record.amount)}</td>
      <td>${escapeHtml(record.paymentMethod)}</td>
      ${actions}
    </tr>`;
  }

  if (state.type === "expenses") {
    return `<tr>
      <td>${record.id}</td>
      <td>${formatDate(record.createdAt)}</td>
      <td>${escapeHtml(record.product || "-")}</td>
      <td>${escapeHtml(record.description)}</td>
      <td>${escapeHtml(record.category)}</td>
      <td>${record.quantity ?? "-"}</td>
      <td>${record.unitAmount === null ? "-" : formatCurrency(record.unitAmount)}</td>
      <td>${formatCurrency(record.amount)}</td>
      ${actions}
    </tr>`;
  }

  return `<tr>
    <td>${record.id}</td>
    <td>${formatDate(record.createdAt)}</td>
    <td>${escapeHtml(record.transactionType)}</td>
    <td>${escapeHtml(record.entity)}</td>
    <td>${escapeHtml(record.specification || "-")}</td>
    <td>${formatCurrency(record.amount)}</td>
    <td>${formatCurrency(record.commission)}</td>
    ${actions}
  </tr>`;
}

function openEditModal(id) {
  const record = state.records.find((item) => String(item.id) === String(id));
  if (!record) return;

  state.editingRecord = record;

  document.getElementById("edit-title").textContent = getEditTitle();
  document.getElementById("edit-fields").innerHTML = getEditFields(record);
  document.getElementById("edit-message").textContent = "";
  document.getElementById("edit-modal").hidden = false;
}

function getEditTitle() {
  if (state.type === "sales") return "Editar venta";
  if (state.type === "expenses") return "Editar gasto";
  return "Editar corresponsal";
}

function getEditFields(record) {
  if (state.type === "sales") {
    return `
      ${input("saleType", "Tipo de venta", record.saleType)}
      ${input("description", "Descripción", record.description)}
      ${input("quantity", "Cantidad", record.quantity ?? "", "number")}
      ${input("amount", "Monto", record.amount, "number")}
      ${select("paymentMethod", "Medio de pago", ["Efectivo", "Nequi", "Transferencia", "Tarjeta"], record.paymentMethod)}
    `;
  }

  if (state.type === "expenses") {
    return `
      ${input("description", "Descripción", record.description)}
      ${select("category", "Categoría", ["Inventario", "Servicios", "Arriendo", "Transporte", "Otros"], record.category)}
      ${input("quantity", "Cantidad", record.quantity ?? "", "number")}
      ${input("amount", "Monto o valor unitario", record.unitAmount ?? record.amount, "number")}
    `;
  }

  return `
    ${input("transactionType", "Tipo de transacción", record.transactionType)}
    ${input("entity", "Entidad", record.entity)}
    ${input("specification", "Especificación", record.specification)}
    ${input("amount", "Monto movido", record.amount, "number")}
    ${input("commission", "Comisión ganada", record.commission, "number")}
  `;
}

function setupEditModal() {
  document.getElementById("cancel-edit")?.addEventListener("click", closeEditModal);
  document.querySelector(".edit-modal__backdrop")?.addEventListener("click", closeEditModal);

  document.getElementById("edit-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    await saveEdit(new FormData(event.target));
  });
}

async function saveEdit(formData) {
  const payload = Object.fromEntries(formData.entries());

  try {
    const response = await fetch(`${RECORDS_CONFIG.apiUrl}/${state.type}/${state.editingRecord.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(payload),
    });

    const data = await response.json();

    if (!response.ok) throw new Error(data.message || "No se pudo actualizar");

    closeEditModal();
    await loadRecords();
  } catch (error) {
    showMessage("edit-message", error.message, true);
  }
}

async function deleteRecord(id) {
  const confirmed = window.confirm("¿Seguro que deseas eliminar este registro?");
  if (!confirmed) return;

  try {
    const response = await fetch(`${RECORDS_CONFIG.apiUrl}/${state.type}/${id}`, {
      method: "DELETE",
      headers: { Accept: "application/json" },
    });

    const data = await response.json();

    if (!response.ok) throw new Error(data.message || "No se pudo eliminar");

    await loadRecords();
  } catch (error) {
    showMessage("records-message", error.message, true);
  }
}

function closeEditModal() {
  document.getElementById("edit-modal").hidden = true;
  state.editingRecord = null;
}

function input(name, label, value, type = "text") {
  return `<label class="edit-field">
    <span>${label}</span>
    <input name="${name}" type="${type}" step="1" value="${escapeAttribute(value ?? "")}">
  </label>`;
}

function select(name, label, options, value) {
  return `<label class="edit-field">
    <span>${label}</span>
    <select name="${name}">
      ${options.map((option) => `<option value="${escapeAttribute(option)}" ${option === value ? "selected" : ""}>${escapeHtml(option)}</option>`).join("")}
    </select>
  </label>`;
}

function showMessage(id, text, isError) {
  const element = document.getElementById(id);
  if (!element) return;
  element.textContent = text;
  element.classList.toggle("form-message--error", isError);
}

function formatCurrency(value) {
  return new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Number(value) || 0);
}

function formatDate(value) {
  return new Date(value).toLocaleString("es-CO", {
    dateStyle: "short",
    timeStyle: "short",
  });
}

function escapeHtml(value) {
  return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function escapeAttribute(value) {
  return escapeHtml(value);
}

function debounce(callback, wait) {
  let timeoutId;
  return (...args) => {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => callback(...args), wait);
  };
}

function setupLogout() {
  document.querySelector(".logout-button")?.addEventListener("click", () => {
    localStorage.removeItem("smartcontrol_user");
    localStorage.removeItem("smartcontrol_token");
    sessionStorage.clear();
    window.location.href = "index.html";
  });
}

function setupMobileMenu() {
  const openButton = document.querySelector(".mobile-menu-button");
  const closeButton = document.querySelector(".sidebar-close-button");
  const overlay = document.querySelector(".sidebar-overlay");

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
      if (!document.body.classList.contains("menu-open")) overlay.hidden = true;
    }, 200);
  };

  openButton.addEventListener("click", openMenu);
  closeButton?.addEventListener("click", closeMenu);
  overlay.addEventListener("click", closeMenu);
}