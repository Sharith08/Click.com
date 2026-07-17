// CONFIGURACIÓN BASE DEL API
const API_BASE_URL =
  window.location.port === "5500" || window.location.port === "5501"
    ? "http://localhost:3000"
    : "";

// CONFIGURACIÓN DEL MÓDULO DE VENTAS
const SALE_CONFIG = {

  iconBasePath: "./icons/",
  productsApiUrl: `${API_BASE_URL}/api/products`,

  icons: {
    logo: "logo.png",
    dashboard: "dashboard2.png",
    sale: "carrito1.png",
    expense: "factura2.png",
    inventory: "Inventario2.png",
    corresponsal: "corresponsal2.png",
    records: "factura2.png",
    shortcuts: "acceso-directo2.png",
    notifications: "notificacion2.png",
    logout: "cerrar-sesion.png",
    search: "lupa.png",
    save: "Guardar.png",
  },

  // Endpoint del backend para guardar ventas
  apiUrl: `${API_BASE_URL}/api/sales`,
};

const SALE_LIMITS = {
  maxDescriptionLength: 100,
  maxQuantity: 1000,
  maxMoney: 5000000,
  suspiciousQuantity: 200,
  suspiciousMoney: 1000000,
};

// INICIALIZACIÓN DEL SISTEMA
document.addEventListener("DOMContentLoaded", () => {
  applyIcons();
  setupLogout();
  setupMobileMenu();
  setupSaleForm();
  setupInventoryProductSelector();
});

// CARGA DINÁMICA DE ÍCONOS
function applyIcons() {
  document.querySelectorAll(".js-icon").forEach((iconElement) => {
    const iconKey = iconElement.dataset.icon;
    const iconFile = SALE_CONFIG.icons[iconKey];

    if (!iconFile) return;

    iconElement.src = `${SALE_CONFIG.iconBasePath}${iconFile}`;
    iconElement.addEventListener("error", () => {
      iconElement.style.visibility = "hidden";
    });
  });
}

let inventoryProductsCache = [];
let selectedInventoryProduct = null;

async function setupInventoryProductSelector() {
  const productInput = document.getElementById("product");
  const productIdInput = document.getElementById("product-id");
  const suggestionsBox = document.getElementById("product-suggestions");
  const saleTypeSelect = document.getElementById("sale-type");
  const descriptionInput = document.getElementById("description");
  const quantityInput = document.getElementById("quantity");
  const amountInput = document.getElementById("amount");

  if (
    !productInput ||
    !productIdInput ||
    !suggestionsBox ||
    !saleTypeSelect ||
    !descriptionInput ||
    !amountInput
  ) {
    return;
  }

  try {
    const response = await fetch(SALE_CONFIG.productsApiUrl, {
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

  function updateInventorySaleAmount() {
    if (!selectedInventoryProduct) {
      return;
    }

    const unitPrice = Number(selectedInventoryProduct.salePrice) || 0;
    const quantityValue = String(quantityInput?.value || "").trim();
    const quantity = quantityValue ? Number(quantityValue) : null;

    if (quantity && Number.isInteger(quantity) && quantity > 0) {
      amountInput.value = unitPrice * quantity;
      return;
    }

    amountInput.value = unitPrice;
  }

  productInput.addEventListener("input", () => {
    const query = productInput.value.trim().toLowerCase();

    if (!query) {
      selectedInventoryProduct = null;
      productIdInput.value = "";
      renderProductSuggestions([]);
      return;
    }

    const filtered = inventoryProductsCache.filter((product) =>
      product.name.toLowerCase().includes(query) ||
      product.id.toLowerCase().includes(query) ||
      product.category.toLowerCase().includes(query)
    );

    selectedInventoryProduct = null;
    productIdInput.value = "";
    renderProductSuggestions(filtered);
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

    renderProductSuggestions(filtered);
  });

  quantityInput?.addEventListener("input", () => {
    if (!selectedInventoryProduct) return;
    updateInventorySaleAmount();
  });

  document.addEventListener("click", (event) => {
    if (!event.target.closest(".product-picker")) {
      suggestionsBox.hidden = true;
    }
  });

  function renderProductSuggestions(products) {
    if (!suggestionsBox) return;

    const manualItem = `
      <div class="product-suggestions__manual" data-manual-option="true">
        Venta manual (sin producto)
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
              <span class="product-suggestions__price">${formatCurrency(product.salePrice)}</span>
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
      selectedInventoryProduct = null;
      productIdInput.value = "";
      productInput.value = "";
      saleTypeSelect.value = "";
      descriptionInput.value = "";
      if (quantityInput) quantityInput.value = "";
      amountInput.value = "";
      suggestionsBox.hidden = true;
    });

    suggestionsBox.querySelectorAll("[data-product-id]").forEach((item) => {
      item.addEventListener("click", () => {
        const productId = item.dataset.productId;
        const product = inventoryProductsCache.find((entry) => entry.id === productId);

        if (!product) return;

        selectedInventoryProduct = product;
        productIdInput.value = product.id;
        productInput.value = product.name;
        saleTypeSelect.value = normalizeSaleTypeFromCategory(product.category);
        descriptionInput.value = product.name;

        updateInventorySaleAmount();
        suggestionsBox.hidden = true;
      });
    });
  }
}

function normalizeSaleTypeFromCategory(category) {
  const normalized = String(category || "").trim().toLowerCase();

  if (normalized === "papelería" || normalized === "papeleria") return "Papelería";
  if (normalized === "comida") return "Comida";
  if (normalized === "juguetería" || normalized === "jugueteria") return "Juguetería";
  return "Otros";
}

// CONFIGURACIÓN DEL FORMULARIO
function setupSaleForm() {
  const form = document.getElementById("sale-form");
  const message = document.getElementById("form-message");

  // Evento al enviar el formulario
  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const submitButton = form.querySelector(".save-button");

    // Obtiene los datos del formulario
    const sale = getSaleData(form);

    const validation = validateSale(sale);

    if (!validation.valid) {
      showMessage(message, validation.message, true);
      return;
    }
    if (sale.quantity !== null && sale.quantity > SALE_LIMITS.suspiciousQuantity) {
      const confirmed = window.confirm(
        `La cantidad ${sale.quantity} parece inusualmente alta. ¿Deseas continuar?`
      );

      if (!confirmed) {
        return;
      }
    }

    if (sale.amount > SALE_LIMITS.suspiciousMoney) {
      const confirmed = window.confirm(
        `El monto ${formatCurrency(sale.amount)} parece inusualmente alto. ¿Deseas continuar?`
      );

      if (!confirmed) {
        return;
      }
    }

    // Bloquea el botón para evitar doble envío
    submitButton.disabled = true;
    showMessage(message, "Guardando venta...", false);

    try {
      // Envía la venta al backend
      await saveSale(sale);

      //Limpia el formulario
      form.reset();
      showSuccessModal();

      setTimeout(() => {
        window.location.href = "dashboard.html";
      }, 1300);
    } catch (error) {
      showMessage(
        message,
        error.message || "No se pudo guardar la venta. Intenta nuevamente.",
        true
      );
    } finally {
      submitButton.disabled = false;
    }
  });
}

// OBTENER DATOS DEL FORMULARIO
function getSaleData(form) {
  const formData = new FormData(form);

  const quantityRaw = String(formData.get("quantity") || "").trim();
  const amountRaw = String(formData.get("amount") || "").trim();

  return {
    productId: String(formData.get("productId") || "").trim(),
    product: String(formData.get("product") || "").trim(),
    saleType: String(formData.get("saleType") || "").trim(),
    description: String(formData.get("description") || "").trim().replace(/\s+/g, " "),
    quantityRaw,
    amountRaw,
    quantity: quantityRaw ? Number(quantityRaw) : null,
    amount: amountRaw ? Number(amountRaw) : 0,
    paymentMethod: String(formData.get("paymentMethod") || "").trim(),
    createdAt: new Date().toISOString(),
  };
}

// VALIDACIÓN DE DATOS
function validateSale(sale) {
  if (!sale.saleType) {
    return { valid: false, message: "Selecciona el tipo de venta." };
  }

  if (!sale.description || sale.description.length < 3) {
    return { valid: false, message: "La descripción debe tener al menos 3 caracteres." };
  }

  if (sale.description.length > SALE_LIMITS.maxDescriptionLength) {
    return { valid: false, message: "La descripción no puede superar 100 caracteres." };
  }

  if (!sale.amountRaw) {
    return { valid: false, message: "Ingresa el monto de la venta." };
  }

  if (!Number.isFinite(sale.amount) || sale.amount <= 0) {
    return { valid: false, message: "El monto debe ser un número mayor a 0." };
  }

  if (sale.amount > SALE_LIMITS.maxMoney) {
    return { valid: false, message: "El monto excede el límite permitido." };
  }

  if (!sale.paymentMethod) {
    return { valid: false, message: "Selecciona un medio de pago." };
  }

  if (sale.quantityRaw) {
    if (!Number.isInteger(sale.quantity) || sale.quantity <= 0) {
      return { valid: false, message: "La cantidad debe ser un número entero mayor a 0." };
    }

    if (sale.quantity > SALE_LIMITS.maxQuantity) {
      return { valid: false, message: "La cantidad excede el límite permitido." };
    }
  }

  if (sale.productId && sale.quantity === null) {
    return { valid: false, message: "La cantidad es obligatoria para productos del inventario." };
  }

  return { valid: true };
}

// ENVÍO AL BACKEND
async function saveSale(sale) {
  const response = await fetch(SALE_CONFIG.apiUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(sale),
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || "No se pudo guardar la venta");
  }

  return data;
}

function showMessage(messageElement, text, isError) {
  messageElement.textContent = text;
  messageElement.classList.toggle("form-message--error", isError);
}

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
