// CONFIGURACIÓN BASE DEL API
const API_BASE_URL =
  window.location.port === "5500" || window.location.port === "5501"
    ? "http://localhost:3000"
    : "";

// CONFIGURACIÓN DEL MÓDULO DE GASTOS
const EXPENSE_CONFIG = {
  iconBasePath: "./icons/",
  productsApiUrl: `${API_BASE_URL}/api/products`,

  icons: {
    logo: "logo.png",
    dashboard: "dashboard2.png",
    sale: "carrito2.png",
    expense: "factura1.png",
    inventory: "Inventario2.png",
    corresponsal: "corresponsal2.png",
    records: "factura2.png",
    shortcuts: "acceso-directo2.png",
    notifications: "notificacion2.png",
    logout: "cerrar-sesion.png",
    search: "lupa.png",
    save: "Guardar.png",
  },

  // Endpoint del backend para gestionar gastos
  apiUrl: `${API_BASE_URL}/api/expenses`,
};

const EXPENSE_LIMITS = {
  maxDescriptionLength: 100,
  maxQuantity: 1000,
  maxMoney: 5000000,
  suspiciousQuantity: 200,
  suspiciousMoney: 1000000,
};

// INICIALIZACIÓN DE LA PÁGINA
document.addEventListener("DOMContentLoaded", () => {
  applyIcons();
  setupLogout();
  setupMobileMenu();
  setupExpenseForm(); // Configura el formulario de gastos
  setupInventoryProductSelector();
});

function applyIcons() {
  // Selecciona todos los elementos que deben tener íconos dinámicos
  document.querySelectorAll(".js-icon").forEach((iconElement) => {
    const iconKey = iconElement.dataset.icon;
    const iconFile = EXPENSE_CONFIG.icons[iconKey];

    if (!iconFile) return;

    iconElement.src = `${EXPENSE_CONFIG.iconBasePath}${iconFile}`;
    iconElement.addEventListener("error", () => {
      iconElement.style.visibility = "hidden";
    });
  });
}

// CONFIGURACIÓN DEL FORMULARIO
function setupExpenseForm() {
  const form = document.getElementById("expense-form");
  const message = document.getElementById("form-message");

  if (!form) return;

  // Evento al enviar el formulario
  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const submitButton = form.querySelector(".save-button");
    // Obtiene los datos del formulario
    const expense = getExpenseData(form);

    const validation = validateExpense(expense);

    if (!validation.valid) {
      showMessage(message, validation.message, true);
      return;
    }

    if (expense.quantity !== null && expense.quantity > EXPENSE_LIMITS.suspiciousQuantity) {
      const confirmed = window.confirm(
        `La cantidad ${expense.quantity} parece inusualmente alta. ¿Deseas continuar?`
      );

      if (!confirmed) {
        return;
      }
    }

    if (expense.amount > EXPENSE_LIMITS.suspiciousMoney) {
      const confirmed = window.confirm(
        `El valor ${formatCurrency(expense.amount)} parece inusualmente alto. ¿Deseas continuar?`
      );

      if (!confirmed) {
        return;
      }
    }

    // Desactiva el botón para evitar múltiples envíos
    submitButton.disabled = true;
    showMessage(message, "Guardando gasto...", false);

    try {
      // Guarda el gasto en el backend
      await saveExpense(expense);
      form.reset();
      showMessage(message, "", false);
      showSuccessModal();

      setTimeout(() => {
        window.location.href = "dashboard.html";
      }, 1300);
    } catch (error) {
      console.error(error);
      showMessage(message, "No se pudo guardar el gasto.", true);
    } finally {
      submitButton.disabled = false;
    }
  });
}

// OBTENER DATOS DEL FORMULARIO
function getExpenseData(form) {
  const formData = new FormData(form);
  const quantityRaw = String(formData.get("quantity") || "").trim();
  const amountRaw = String(formData.get("amount") || "").trim();

  return {
    productId: String(formData.get("productId") || "").trim(),
    product: String(formData.get("product") || "").trim(),
    description: String(formData.get("description") || "").trim().replace(/\s+/g, " "),
    category: String(formData.get("category") || "").trim(),
    quantityRaw,
    amountRaw,
    quantity: quantityRaw ? Number(quantityRaw) : null,
    amount: amountRaw ? Number(amountRaw) : 0,
  };
}

let inventoryProductsCache = [];

async function setupInventoryProductSelector() {
  const productInput = document.getElementById("product");
  const productIdInput = document.getElementById("product-id");
  const suggestionsBox = document.getElementById("product-suggestions");
  const descriptionInput = document.getElementById("description");
  const categorySelect = document.getElementById("category");
  const amountInput = document.getElementById("amount");

  if (!productInput || !productIdInput || !suggestionsBox) return;

  try {
    const response = await fetch(EXPENSE_CONFIG.productsApiUrl, {
      headers: { Accept: "application/json" },
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "No se pudo cargar el inventario");
    }

    inventoryProductsCache = Array.isArray(data) ? data : [];
  } catch (error) {
    console.error("ERROR CARGAR PRODUCTOS INVENTARIO:", error);
  }

  productInput.addEventListener("input", () => {
    const query = productInput.value.trim().toLowerCase();

    if (!query) {
      productIdInput.value = "";
      renderProductSuggestions([]);
      return;
    }

    const filtered = inventoryProductsCache.filter((product) =>
      product.name.toLowerCase().includes(query) ||
      product.id.toLowerCase().includes(query) ||
      product.category.toLowerCase().includes(query)
    );

    productIdInput.value = "";
    renderProductSuggestions(filtered, query);
  });

  productInput.addEventListener("focus", () => {
    const query = productInput.value.trim().toLowerCase();
    const filtered = query
      ? inventoryProductsCache.filter((product) =>
        product.name.toLowerCase().includes(query) ||
        product.id.toLowerCase().includes(query) ||
        product.category.toLowerCase().includes(query)
      )
      : inventoryProductsCache.slice(0, 6);

    renderProductSuggestions(filtered, query);
  });

  document.addEventListener("click", (event) => {
    if (!event.target.closest(".product-picker")) {
      suggestionsBox.hidden = true;
    }
  });

  function renderProductSuggestions(products, query = "") {
    const manualItem = `
      <div class="product-suggestions__manual" data-manual-option="true">
        Gasto manual (sin producto)
      </div>
    `;

    if (!products.length) {
      suggestionsBox.innerHTML = `
        ${manualItem}
        <div class="product-suggestions__empty">No se encontraron productos del inventario.</div>
      `;
      suggestionsBox.hidden = false;
    } else {
      suggestionsBox.innerHTML = `
        ${manualItem}
        ${products.map((product) => `
          <div class="product-suggestions__item" data-product-id="${escapeHtml(product.id)}">
            <div class="product-suggestions__title">
              <span class="product-suggestions__name">${escapeHtml(product.name)}</span>
              <span class="product-suggestions__price">${formatCurrency(product.cost)}</span>
            </div>
            <div class="product-suggestions__meta">
              <span>${escapeHtml(product.id)} • ${escapeHtml(product.category)}</span>
              <span class="product-suggestions__stock">Stock: ${Number(product.stock)}</span>
            </div>
          </div>
        `).join("")}
      `;
      suggestionsBox.hidden = false;
    }

    suggestionsBox.querySelector("[data-manual-option='true']")?.addEventListener("click", () => {
      productIdInput.value = "";
      categorySelect.value = "";
      descriptionInput.value = "";
      amountInput.value = "";
      suggestionsBox.hidden = true;
    });

    suggestionsBox.querySelectorAll("[data-product-id]").forEach((item) => {
      item.addEventListener("click", () => {
        const productId = item.dataset.productId;
        const product = inventoryProductsCache.find((entry) => entry.id === productId);

        if (!product) return;

        productIdInput.value = product.id;
        productInput.value = product.name;
        descriptionInput.value = product.name;
        categorySelect.value = "Inventario";
        amountInput.value = Number(product.cost) || 0;

        suggestionsBox.hidden = true;
      });
    });
  }
}

// VALIDACIÓN DE DATOS
function validateExpense(expense) {
  const isInventoryExpense = expense.category.toLowerCase() === "inventario";

  if (!expense.description || expense.description.length < 3) {
    return { valid: false, message: "La descripción debe tener al menos 3 caracteres." };
  }

  if (expense.description.length > EXPENSE_LIMITS.maxDescriptionLength) {
    return { valid: false, message: "La descripción no puede superar 100 caracteres." };
  }

  if (!expense.category) {
    return { valid: false, message: "Selecciona una categoría." };
  }

  if (!expense.amountRaw) {
    return { valid: false, message: "Ingresa el monto o valor unitario." };
  }

  if (!Number.isFinite(expense.amount) || expense.amount <= 0) {
    return { valid: false, message: "El monto debe ser un número mayor a 0." };
  }

  if (expense.amount > EXPENSE_LIMITS.maxMoney) {
    return { valid: false, message: "El monto excede el límite permitido." };
  }

  if (expense.quantityRaw) {
    if (!Number.isInteger(expense.quantity) || expense.quantity <= 0) {
      return { valid: false, message: "La cantidad debe ser un número entero mayor a 0." };
    }

    if (expense.quantity > EXPENSE_LIMITS.maxQuantity) {
      return { valid: false, message: "La cantidad excede el límite permitido." };
    }
  }

  if (isInventoryExpense && expense.quantity === null) {
    return { valid: false, message: "La cantidad es obligatoria para gastos de inventario." };
  }

  return { valid: true };
}

// GUARDAR GASTO EN EL BACKEND
async function saveExpense(expense) {
  const response = await fetch(EXPENSE_CONFIG.apiUrl, {
    method: "POST", //Crear gasto
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(expense), //Convertir a JSON
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || "Error al guardar gasto");
  }

  return data;
}

// MOSTRAR MENSAJES
function showMessage(messageElement, text, isError) {
  messageElement.textContent = text;
  messageElement.classList.toggle("form-message--error", isError);
}

// LOGOUT (CERRAR SESIÓN)
function setupLogout() {
  const logoutButton = document.querySelector(".logout-button");

  if (!logoutButton) return;

  logoutButton.addEventListener("click", () => {

    // Limpia datos del usuario
    localStorage.removeItem("smartcontrol_user");
    localStorage.removeItem("smartcontrol_token");
    sessionStorage.clear();

    window.location.href = "index.html";
  });
}

function showSuccessModal() {
  const modal = document.getElementById("success-modal");

  if (!modal) return;

  modal.hidden = false;
}

function formatCurrency(value) {
  return new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Number(value) || 0);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

// MENÚ RESPONSIVE (MOBILE)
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

  // Eventos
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
