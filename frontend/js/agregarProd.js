// Define la URL del backend dependiendo si está en desarrollo o producción
const API_BASE_URL =
    window.location.port === "5500" || window.location.port === "5501"
        ? "http://localhost:3000"
        : "";

// Configuración general del módulo de productos
const PRODUCT_CONFIG = {
    iconBasePath: "./icons/",
    icons: {
        logo: "logo.png",
        dashboard: "dashboard2.png",
        sale: "carrito2.png",
        expense: "factura2.png",
        inventory: "Inventario1.png",
        corresponsal: "corresponsal2.png",
        records: "factura2.png",
        shortcuts: "acceso-directo2.png",
        notifications: "notificacion2.png",
        logout: "cerrar-sesion.png",
    },
    apiUrl: `${API_BASE_URL}/api/products`, // endpoint del backend

    // Prefijos para generar IDs según categoría
    categoryPrefixes: {
        "Papelería": "PAP",
        "Juguetería": "JUG",
        "Comida": "COM",
        "Otros": "OTR",
    },
};

const PRODUCT_LIMITS = {
    maxNameLength: 50,
    maxMoney: 5000000,
    maxStock: 10000,
    suspiciousStock: 5000,
    suspiciousMoney: 1000000,
};

// Se ejecuta al cargar la página
document.addEventListener("DOMContentLoaded", () => {
    applyIcons();
    setupLogout();
    setupMobileMenu();
    setupProductForm(); // formulario de productos
    loadProductIfEditing(); // carga datos si se está editando
});

// Aplica iconos dinámicamente
function applyIcons() {
    document.querySelectorAll(".js-icon").forEach((iconElement) => {
        const iconKey = iconElement.dataset.icon;
        const iconFile = PRODUCT_CONFIG.icons[iconKey]; // busca en config

        if (!iconFile) return;

        iconElement.src = `${PRODUCT_CONFIG.iconBasePath}${iconFile}`;

        // Si falla la carga, oculta el icono
        iconElement.addEventListener("error", () => {
            iconElement.style.visibility = "hidden";
        });
    });
}

// Configura el formulario de productos
function setupProductForm() {
    const form = document.getElementById("product-form");
    const message = document.getElementById("form-message");

    if (!form || !message) return;

    form.addEventListener("submit", async (event) => {
        event.preventDefault();

        const submitButton = form.querySelector(".save-button");

        // Obtiene datos del formulario
        const product = getProductData(form);

        // Validación básica
        const validation = validateProduct(product);

        if (!validation.valid) {
            showMessage(message, validation.message, true);
            return;
        }

        if (product.stock > PRODUCT_LIMITS.suspiciousStock) {
            const confirmed = window.confirm(
                `El stock ${product.stock} parece bastante alto. ¿Deseas continuar?`
            );

            if (!confirmed) {
                return;
            }
        }

        if (
            product.salePrice > PRODUCT_LIMITS.suspiciousMoney ||
            product.cost > PRODUCT_LIMITS.suspiciousMoney
        ) {
            const confirmed = window.confirm(
                "El precio o el costo parecen inusualmente altos. ¿Deseas continuar?"
            );

            if (!confirmed) {
                return;
            }
        }

        if (product.minStock > product.stock) {
            const confirmed = window.confirm(
                "El stock mínimo es mayor que el stock actual. El producto quedará en alerta inmediata. ¿Deseas continuar?"
            );

            if (!confirmed) {
                return;
            }
        }

        submitButton.disabled = true;
        showMessage(message, "Guardando producto...", false);

        try {
            // guarda en backend
            await saveProduct(product);

            // Redirige al inventario
            window.location.href = "inventario.html";
        } catch (error) {
            showMessage(message, "No se pudo guardar el producto. Intenta nuevamente.", true);
        } finally {
            submitButton.disabled = false;
        }
    });
}

// Si hay un ID en la URL, carga producto para editar

async function loadProductIfEditing() {
    const productId = new URLSearchParams(window.location.search).get("id");

    if (!productId) return;

    try {
        const products = await fetchProducts();

        // Busca el producto por ID
        const product = products.find((item) => item.id === productId);

        if (!product) return;

        // Llena el formulario con datos existentes
        setValue("product-name", product.name);
        setValue("product-category", product.category);
        setValue("supplier", product.supplier || "");
        setValue("sale-price", product.salePrice);
        setValue("cost", product.cost);
        setValue("stock", product.stock);
        setValue("min-stock", product.minStock);

        // Cambia textos del formulario
        setText("form-title", "Editar Producto");
        setText("save-button-text", "Guardar");
    } catch (error) {
        console.error("ERROR CARGAR PRODUCTO:", error);
    }
}

// Obtiene productos desde el backend
async function fetchProducts() {
    const response = await fetch(PRODUCT_CONFIG.apiUrl, {
        method: "GET",
        headers: {
            Accept: "application/json",
        },
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || "No se pudo cargar el inventario");
    }

    return Array.isArray(data) ? data : [];
}

// Obtiene datos del formulario
function getProductData(form) {
    const formData = new FormData(form);
    const editingId = new URLSearchParams(window.location.search).get("id");

    const salePriceRaw = String(formData.get("salePrice") || "").trim();
    const costRaw = String(formData.get("cost") || "").trim();
    const stockRaw = String(formData.get("stock") || "").trim();
    const minStockRaw = String(formData.get("minStock") || "").trim();

    return {
        id: editingId || "",
        name: String(formData.get("name") || "").trim().replace(/\s+/g, " "),
        category: String(formData.get("category") || "").trim(),
        supplier: String(formData.get("supplier") || "").trim().replace(/\s+/g, " "),
        salePriceRaw,
        costRaw,
        stockRaw,
        minStockRaw,
        salePrice: salePriceRaw ? Number(salePriceRaw) : NaN,
        cost: costRaw ? Number(costRaw) : NaN,
        stock: stockRaw ? Number(stockRaw) : NaN,
        minStock: minStockRaw ? Number(minStockRaw) : NaN,
    };
}

// Valida que los datos sean correctos
function validateProduct(product) {
    if (!product.name || product.name.length < 2) {
        return { valid: false, message: "El nombre del producto debe tener al menos 2 caracteres." };
    }

    if (product.name.length > PRODUCT_LIMITS.maxNameLength) {
        return { valid: false, message: "El nombre del producto no puede superar 50 caracteres." };
    }

    if (!product.category) {
        return { valid: false, message: "Selecciona una categoría." };
    }

    if (product.supplier && product.supplier.length > 100) {
        return { valid: false, message: "El proveedor no puede superar 100 caracteres." };
    }

    if (!Number.isFinite(product.salePrice) || product.salePrice < 0) {
        return { valid: false, message: "El precio de venta no es válido." };
    }

    if (product.salePrice > PRODUCT_LIMITS.maxMoney) {
        return { valid: false, message: "El precio de venta excede el límite permitido." };
    }

    if (!Number.isFinite(product.cost) || product.cost < 0) {
        return { valid: false, message: "El costo no es válido." };
    }

    if (product.cost > PRODUCT_LIMITS.maxMoney) {
        return { valid: false, message: "El costo excede el límite permitido." };
    }

    if (!Number.isInteger(product.stock) || product.stock < 0) {
        return { valid: false, message: "El stock debe ser un entero mayor o igual a 0." };
    }

    if (product.stock > PRODUCT_LIMITS.maxStock) {
        return { valid: false, message: "El stock excede el límite permitido." };
    }

    if (!Number.isInteger(product.minStock) || product.minStock < 0) {
        return { valid: false, message: "El stock mínimo debe ser un entero mayor o igual a 0." };
    }

    if (product.minStock > PRODUCT_LIMITS.maxStock) {
        return { valid: false, message: "El stock mínimo excede el límite permitido." };
    }

    return { valid: true };
}

// Guarda producto (POST o PUT)
async function saveProduct(product) {

    // Genera ID si es nuevo
    const productToSave = await buildProductToSave(product);

    const response = await fetch(PRODUCT_CONFIG.apiUrl, {
        method: product.id ? "PUT" : "POST", // decide si crear o actualizar
        headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
        },
        body: JSON.stringify(productToSave),
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || "No se pudo guardar el producto");
    }

    return data;
}

// Prepara producto antes de guardarlo
async function buildProductToSave(product) {

    // Si ya tiene ID, solo lo devuelve
    if (product.id) {
        return product;
    }

    const products = await fetchProducts();

    return {
        ...product,
        id: generateProductId(product.category, products), // genera ID único
    };
}

// Genera ID tipo PAP-001, JUG-002, etc.
function generateProductId(category, products) {
    const prefix = PRODUCT_CONFIG.categoryPrefixes[category] || "OTR";

    // Filtra productos de la misma categoría
    const categoryProducts = products.filter((product) => String(product.id).startsWith(`${prefix}-`));

    // Encuentra el número más alto
    const nextNumber =
        categoryProducts.reduce((max, product) => {
            const numericPart = Number(String(product.id).split("-")[1] || 0);
            return Math.max(max, numericPart);
        }, 0) + 1;

    // Retorna ID con formato
    return `${prefix}-${String(nextNumber).padStart(3, "0")}`;
}

// Muestra mensajes en el formulario
function showMessage(messageElement, text, isError) {
    messageElement.textContent = text;
    messageElement.classList.toggle("form-message--error", isError);
}

// Asigna valor a inputs por ID
function setValue(id, value) {
    const element = document.getElementById(id);
    if (element) {
        element.value = String(value);
    }
}

// Asigna texto a elemento
function setText(id, value) {
    const element = document.getElementById(id);
    if (element) {
        element.textContent = value;
    }
}

// Logout del usuario
function setupLogout() {
    const logoutButton = document.querySelector(".logout-button");

    if (!logoutButton) return;

    logoutButton.addEventListener("click", () => {
        // Limpia datos de sesión
        localStorage.removeItem("smartcontrol_user");
        localStorage.removeItem("smartcontrol_token");
        sessionStorage.clear();
        // Redirige al login
        window.location.href = "index.html";
    });
}

// Menú responsive
function setupMobileMenu() {
    const openButton = document.querySelector(".mobile-menu-button");
    const closeButton = document.querySelector(".sidebar-close-button");
    const overlay = document.querySelector(".sidebar-overlay");
    const navLinks = document.querySelectorAll(".sidebar .nav-item");

    if (!openButton || !overlay) return;

    // Abre menú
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

    // Cierra menú al seleccionar opción
    navLinks.forEach((link) => {
        link.addEventListener("click", closeMenu);
    });

    // Cierra con ESC
    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
            closeMenu();
        }
    });
}