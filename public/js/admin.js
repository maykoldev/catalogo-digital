/**
 * Lógica del Panel de Super-Administrador
 * Generador Multi-Inquilino de Catálogos Digitales
 */

const adminState = {
  token: localStorage.getItem('admin_token') || '',
  adminUser: null,
  activeClientId: 'all',
  clients: [],
  products: [],
  categories: [],
  stats: null,
  localImages: [],
  storage: {
    bucket: 'productos',
    buckets: [],
    prefix: '',
    breadcrumbs: [],
    rootFolders: [],
    folders: [],
    files: [],
    searchQuery: '',
    selectMode: false,
    loading: false
  },
  activeEditingProductId: null,
  activeEditingClientId: null,
  deleteTarget: null, // { type: 'product'|'client'|'products-bulk', id: ..., ids: [...] }
  selectedProductIds: new Set(),
  galleryTarget: 'product', // 'product' | 'client-logo' | 'client-cover' | 'bulk-row'
  productImages: [], // Lista de imágenes del producto en creación/edición [{ id, url, previewUrl, file, name }]
  bulk: {
    rows: [],
    pickingRowIndex: null,
    uploadingRowIndex: null,
    activeTab: 'direct'
  }
};

// DOM Elements
const adminActiveClientSelect = document.getElementById('admin-active-client-select');
const btnViewActiveCatalog = document.getElementById('btn-view-active-catalog');
const btnCopyActiveLink = document.getElementById('btn-copy-active-link');
const tabProductsBtn = document.getElementById('tab-products-btn');
const tabClientsBtn = document.getElementById('tab-clients-btn');
const viewProducts = document.getElementById('view-products');
const viewClients = document.getElementById('view-clients');
const badgeTotalClients = document.getElementById('badge-total-clients');

// KPIs
const kpiTotalProducts = document.getElementById('kpi-total-products');
const kpiTotalValue = document.getElementById('kpi-total-value');
const kpiLowStock = document.getElementById('kpi-low-stock');
const kpiOutOfStock = document.getElementById('kpi-out-of-stock');

// Tablas & Listas
const adminTableBody = document.getElementById('admin-table-body');
const searchAdminInput = document.getElementById('search-admin');
const filterAdminCategory = document.getElementById('filter-admin-category');
const filterAdminStock = document.getElementById('filter-admin-stock');
const clientsGrid = document.getElementById('clients-grid');
const catalogHeadingTitle = document.getElementById('catalog-heading-title');
const catalogHeadingSubtitle = document.getElementById('catalog-heading-subtitle');

// Modales
const productFormModal = document.getElementById('product-form-modal');
const bulkUploadModal = document.getElementById('bulk-upload-modal');
const clientFormModal = document.getElementById('client-form-modal');
const galleryModal = document.getElementById('gallery-modal');
const deleteModal = document.getElementById('delete-modal');
const accountSettingsModal = document.getElementById('account-settings-modal');
const toastContainer = document.getElementById('toast-container');

// Document Ready
document.addEventListener('DOMContentLoaded', async () => {
  if (!adminState.token) {
    window.location.href = '/login';
    return;
  }

  const valid = await checkAuth();
  if (!valid) return;

  setupNavigationTabs();
  setupEventListeners();
  await loadDashboardData();
});

// Autenticación de Super-Admin
async function checkAuth() {
  try {
    const res = await fetch('/api/auth/me', {
      headers: { 'Authorization': `Bearer ${adminState.token}` }
    });
    if (!res.ok) {
      logout();
      return false;
    }
    const data = await res.json();
    if (data.success) {
      adminState.adminUser = data.user;
      const navUserEl = document.getElementById('admin-navbar-username');
      if (navUserEl && data.user && data.user.username) {
        navUserEl.textContent = data.user.username;
      }
      return true;
    }
    logout();
    return false;
  } catch (err) {
    logout();
    return false;
  }
}

function logout() {
  if (adminState.token) {
    fetch('/api/auth/logout', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${adminState.token}` }
    }).catch(() => {});
  }
  localStorage.removeItem('admin_token');
  window.location.href = '/login';
}

// Navegación por pestañas (Clientes principal, Productos solo al gestionar un cliente)
function setupNavigationTabs() {
  tabProductsBtn.addEventListener('click', () => {
    if (adminState.activeClientId && adminState.activeClientId !== 'all') {
      switchTab('products');
    } else {
      switchTab('clients');
    }
  });
  tabClientsBtn.addEventListener('click', () => switchTab('clients'));

  const backToClientsBtn = document.getElementById('btn-back-to-clients');
  if (backToClientsBtn) {
    backToClientsBtn.addEventListener('click', () => switchTab('clients'));
  }
}

function switchTab(tab) {
  if (tab === 'products' && adminState.activeClientId && adminState.activeClientId !== 'all') {
    const activeClient = adminState.clients.find(c => String(c.id) === String(adminState.activeClientId));
    const tabProdLabel = document.getElementById('tab-products-label');
    if (tabProdLabel) {
      tabProdLabel.textContent = activeClient
        ? `Productos: ${activeClient.nombre}`
        : 'Productos & Inventario';
    }
    tabProductsBtn.style.display = 'flex';
    tabProductsBtn.classList.add('active');
    tabClientsBtn.classList.remove('active');
    viewProducts.style.display = 'block';
    viewClients.style.display = 'none';
  } else {
    adminState.activeClientId = 'all';
    adminState.selectedProductIds.clear();
    if (adminActiveClientSelect) {
      adminActiveClientSelect.value = 'all';
    }
    tabProductsBtn.classList.remove('active');
    tabProductsBtn.style.display = 'none';
    tabClientsBtn.classList.add('active');
    viewProducts.style.display = 'none';
    viewClients.style.display = 'block';
    updateActiveCatalogLink();
    renderClientsGrid();
  }
}

// Event Listeners Generales
function setupEventListeners() {
  document.getElementById('btn-logout').addEventListener('click', logout);

  // Cambio de Catálogo Activo en barra superior
  adminActiveClientSelect.addEventListener('change', (e) => {
    const selectedVal = e.target.value;
    if (!selectedVal || selectedVal === 'all') {
      switchTab('clients');
      return;
    }
    manageClientCatalog(selectedVal);
  });

  // Copiar Enlace Único del Catálogo Activo
  btnCopyActiveLink.addEventListener('click', copyActiveCatalogLink);

  // Botón Nuevo Producto
  document.getElementById('btn-new-product').addEventListener('click', () => {
    openProductForm('create');
  });

  // Botón Carga Masiva (Excel / CSV)
  const btnBulkUpload = document.getElementById('btn-bulk-upload');
  if (btnBulkUpload) {
    btnBulkUpload.addEventListener('click', () => {
      openBulkUploadModal();
    });
  }

  // Botón Nuevo Cliente
  document.getElementById('btn-new-client').addEventListener('click', () => {
    openClientForm('create');
  });

  // Explorador de Storage
  document.getElementById('btn-view-gallery').addEventListener('click', () => {
    openGalleryModal(false, 'browse');
  });

  // Filtros de Productos
  let timer;
  searchAdminInput.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(loadProducts, 250);
  });
  filterAdminCategory.addEventListener('change', loadProducts);
  filterAdminStock.addEventListener('change', loadProducts);

  // Formularios
  document.getElementById('product-form').addEventListener('submit', handleProductFormSubmit);
  document.getElementById('client-form').addEventListener('submit', handleClientFormSubmit);

  // Modales Cierres
  document.getElementById('close-form-modal').addEventListener('click', closeProductForm);
  document.getElementById('cancel-form-btn').addEventListener('click', closeProductForm);
  document.getElementById('close-client-modal').addEventListener('click', closeClientForm);
  document.getElementById('cancel-client-btn').addEventListener('click', closeClientForm);
  document.getElementById('close-gallery-modal').addEventListener('click', () => galleryModal.classList.remove('active'));
  document.getElementById('close-delete-modal').addEventListener('click', closeDeleteModal);
  document.getElementById('cancel-delete-btn').addEventListener('click', closeDeleteModal);
  document.getElementById('confirm-delete-btn').addEventListener('click', executeDelete);

  // Modal de Credenciales de Cuenta Super-Admin
  const btnAccount = document.getElementById('btn-account-settings');
  if (btnAccount && accountSettingsModal) {
    btnAccount.addEventListener('click', openAccountSettingsModal);
    document.getElementById('close-account-modal').addEventListener('click', closeAccountSettingsModal);
    document.getElementById('cancel-account-btn').addEventListener('click', closeAccountSettingsModal);
    document.getElementById('account-settings-form').addEventListener('submit', handleAccountSettingsSubmit);
  }

  setupImageInputListeners();
  setupWholesaleTypeListeners();
  setupClientModalListeners();
  setupStorageExplorerListeners();
  setupBulkUploadListeners();
  setupBulkDeleteListeners();
}

function setupWholesaleTypeListeners() {
  const prefixSelect = document.getElementById('prod-wholesale-prefix');
  const typeSelect = document.getElementById('prod-wholesale-type');
  const minInput = document.getElementById('prod-wholesale-min');
  const priceInput = document.getElementById('prod-wholesale-price');
  const hintEl = document.getElementById('prod-wholesale-hint');
  if (!typeSelect || !minInput) return;

  const updatePreviewHint = () => {
    const prefixWord = prefixSelect && prefixSelect.value === 'docena' ? 'Docena' : 'Al mayor';
    const rawPrice = priceInput && priceInput.value ? Number(priceInput.value).toFixed(2) : '70.00';
    let parenText = '(a partir de 6 unidades)';
    if (typeSelect.value === 'docena') {
      parenText = '(docena)';
    } else if (typeSelect.value === 'custom') {
      const n = Math.max(1, parseInt(minInput.value, 10) || 3);
      parenText = `(a partir de ${n} ${n === 1 ? 'unidad' : 'unidades'})`;
    } else {
      const n = parseInt(typeSelect.value, 10) || 6;
      parenText = `(a partir de ${n} unidades)`;
    }
    if (hintEl) {
      hintEl.textContent = `Vista previa en catálogo: ${prefixWord}: $${rawPrice} ${parenText}`;
    }
  };

  typeSelect.addEventListener('change', () => {
    if (typeSelect.value === 'custom') {
      minInput.style.display = 'block';
      if (!minInput.value) minInput.value = '3';
      minInput.focus();
    } else {
      minInput.style.display = 'none';
    }
    updatePreviewHint();
  });

  if (prefixSelect) prefixSelect.addEventListener('change', updatePreviewHint);
  if (priceInput) priceInput.addEventListener('input', updatePreviewHint);
  minInput.addEventListener('input', updatePreviewHint);
}

function formatAdminWholesalePrefix(p) {
  return p && p.modalidad_mayor === 'docena' ? 'Docena' : 'Al mayor';
}

function formatAdminWholesaleCondition(p) {
  if (p && Number(p.minimo_mayor) >= 1) {
    const n = Math.floor(Number(p.minimo_mayor));
    return `(a partir de ${n} ${n === 1 ? 'unid.' : 'unid.'})`;
  }
  return '(docena)';
}

function openAccountSettingsModal() {
  const form = document.getElementById('account-settings-form');
  if (form) form.reset();
  const usernameInput = document.getElementById('acc-new-username');
  if (usernameInput && adminState.adminUser) {
    usernameInput.value = adminState.adminUser.username || '';
  }
  accountSettingsModal.classList.add('active');
}

function closeAccountSettingsModal() {
  if (accountSettingsModal) {
    accountSettingsModal.classList.remove('active');
  }
}

async function handleAccountSettingsSubmit(e) {
  e.preventDefault();
  const newUsername = document.getElementById('acc-new-username').value.trim();
  const newPassword = document.getElementById('acc-new-password').value;
  const confirmPassword = document.getElementById('acc-confirm-password').value;
  const currentPassword = document.getElementById('acc-current-password').value;
  const saveBtn = document.getElementById('save-account-btn');

  if (newUsername.length < 3 || /\s/.test(newUsername)) {
    showToast('El nombre de usuario debe tener al menos 3 caracteres y sin espacios.', 'error');
    return;
  }

  if (newPassword && newPassword.length < 6) {
    showToast('La nueva contraseña debe tener al menos 6 caracteres.', 'error');
    return;
  }

  if (newPassword && newPassword !== confirmPassword) {
    showToast('Las nuevas contraseñas no coinciden.', 'error');
    return;
  }

  saveBtn.disabled = true;
  saveBtn.textContent = 'Guardando...';

  try {
    const res = await fetch('/api/auth/credentials', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${adminState.token}`
      },
      body: JSON.stringify({
        currentPassword,
        newUsername,
        newPassword: newPassword || undefined
      })
    });
    const result = await res.json();

    if (res.ok && result.success) {
      if (result.token) {
        adminState.token = result.token;
        localStorage.setItem('admin_token', result.token);
      }
      if (result.user) {
        adminState.adminUser = result.user;
        const navUserEl = document.getElementById('admin-navbar-username');
        if (navUserEl) navUserEl.textContent = result.user.username;
      }
      closeAccountSettingsModal();
      showToast('¡Tus credenciales de Super-Administrador fueron actualizadas!');
    } else {
      showToast(result.error || 'No se pudieron actualizar las credenciales.', 'error');
    }
  } catch (err) {
    showToast('Error de conexión al actualizar credenciales.', 'error');
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = 'Guardar Cambios';
  }
}

function setupImageInputListeners() {
  const fileInput = document.getElementById('prod-image-file');
  const urlInput = document.getElementById('prod-image-url');
  const btnAddUrl = document.getElementById('btn-add-image-url');
  const btnClearImages = document.getElementById('btn-clear-prod-images');
  const btnFinishGallerySelect = document.getElementById('btn-finish-gallery-select');

  fileInput.addEventListener('change', (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    let loadedCount = 0;
    files.forEach((file) => {
      const reader = new FileReader();
      reader.onload = (event) => {
        adminState.productImages.push({
          id: `file_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          url: '',
          previewUrl: event.target.result,
          file,
          name: file.name
        });
        loadedCount++;
        if (loadedCount === files.length) {
          renderProductImagesGallery();
          showToast(
            files.length > 1
              ? `${files.length} imágenes agregadas desde tu PC.`
              : `"${file.name}" agregada al producto.`
          );
        }
      };
      reader.readAsDataURL(file);
    });

    // Limpiar el input para permitir agregar más archivos en otra selección
    fileInput.value = '';
  });

  const addUrlsFromInput = () => {
    const raw = (urlInput.value || '').trim();
    if (!raw) return;

    const parts = raw
      .split(/(?:\s*\|\s*|\r?\n|,\s*(?=(?:https?:\/\/|\/|data:image\/)))+/)
      .map((s) => s.trim())
      .filter(Boolean);

    let added = 0;
    parts.forEach((u) => {
      const exists = adminState.productImages.some((item) => item.url === u);
      if (!exists) {
        adminState.productImages.push({
          id: `url_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          url: u,
          previewUrl: u,
          file: null,
          name: u.split('/').pop() || 'Imagen URL'
        });
        added++;
      }
    });

    urlInput.value = '';
    renderProductImagesGallery();
    if (added > 0) {
      showToast(added > 1 ? `${added} imágenes agregadas por URL.` : 'Imagen agregada a la galería del producto.');
    }
  };

  if (btnAddUrl) {
    btnAddUrl.addEventListener('click', addUrlsFromInput);
  }

  urlInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addUrlsFromInput();
    }
  });

  if (btnClearImages) {
    btnClearImages.addEventListener('click', () => {
      adminState.productImages = [];
      urlInput.value = '';
      renderProductImagesGallery();
    });
  }

  if (btnFinishGallerySelect) {
    btnFinishGallerySelect.addEventListener('click', () => {
      galleryModal.classList.remove('active');
    });
  }

  document.getElementById('btn-pick-gallery').addEventListener('click', () => {
    openGalleryModal(true, 'product');
  });
}

function renderProductImagesGallery() {
  const galleryEl = document.getElementById('prod-images-gallery');
  const placeholderEl = document.getElementById('image-preview-placeholder');
  const countBadgeEl = document.getElementById('prod-images-count-badge');
  const clearBtnEl = document.getElementById('btn-clear-prod-images');
  const legacyPreviewEl = document.getElementById('image-preview');

  if (legacyPreviewEl) legacyPreviewEl.style.display = 'none';

  const items = adminState.productImages || [];
  if (countBadgeEl) {
    countBadgeEl.textContent = `${items.length} ${items.length === 1 ? 'imagen' : 'imágenes'}`;
  }
  if (clearBtnEl) {
    clearBtnEl.style.display = items.length > 0 ? 'inline-flex' : 'none';
  }

  if (!galleryEl || !placeholderEl) return;

  if (items.length === 0) {
    galleryEl.style.display = 'none';
    galleryEl.innerHTML = '';
    placeholderEl.style.display = 'flex';
    return;
  }

  placeholderEl.style.display = 'none';
  galleryEl.style.display = 'grid';

  galleryEl.innerHTML = items
    .map((item, idx) => {
      const src = item.previewUrl || item.url;
      const isPrimary = idx === 0;
      const sourceLabel = item.file ? '💻 PC' : '☁️ URL/Storage';
      return `
        <div style="position: relative; border: 2px solid ${isPrimary ? 'var(--primary)' : 'var(--border-light)'}; border-radius: var(--radius-md); overflow: hidden; background: #fff; display: flex; flex-direction: column; box-shadow: var(--shadow-sm);">
          <div style="aspect-ratio: 1/1; width: 100%; background: #f8fafc; position: relative; overflow: hidden;">
            <img
              src="${escapeHtml(src)}"
              alt="${escapeHtml(item.name || `Imagen ${idx + 1}`)}"
              style="width: 100%; height: 100%; object-fit: cover; display: block;"
              onerror="this.src='https://placehold.co/120x120/e2e8f0/475569?text=IMG';"
            />
            <span style="position: absolute; top: 4px; left: 4px; background: ${isPrimary ? 'var(--primary)' : 'rgba(15,23,42,0.75)'}; color: #fff; font-size: 0.65rem; font-weight: 700; padding: 2px 6px; border-radius: 999px;">
              ${isPrimary ? '⭐ Principal' : `#${idx + 1}`}
            </span>
            <button
              type="button"
              onclick="removeProductImageAt(${idx})"
              title="Quitar esta imagen"
              style="position: absolute; top: 4px; right: 4px; width: 22px; height: 22px; border-radius: 50%; background: rgba(239, 68, 68, 0.92); color: #fff; font-size: 0.75rem; font-weight: 800; display: flex; align-items: center; justify-content: center; box-shadow: 0 1px 3px rgba(0,0,0,0.3);"
            >
              ✕
            </button>
          </div>
          <div style="padding: 0.3rem 0.4rem; display: flex; align-items: center; justify-content: space-between; gap: 0.25rem; background: #f8fafc; border-top: 1px solid var(--border-light);">
            <span style="font-size: 0.65rem; color: var(--text-muted); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
              ${sourceLabel}
            </span>
            ${
              !isPrimary
                ? `<button type="button" onclick="setPrimaryProductImage(${idx})" style="font-size: 0.65rem; font-weight: 700; color: var(--primary); background: #eef2ff; border: 1px solid #c7d2fe; border-radius: 4px; padding: 1px 5px;" title="Establecer como foto de portada principal">
                    ⭐ Portada
                  </button>`
                : `<span style="font-size: 0.65rem; font-weight: 700; color: var(--primary);">Portada</span>`
            }
          </div>
        </div>
      `;
    })
    .join('');
}

function removeProductImageAt(index) {
  if (index < 0 || index >= adminState.productImages.length) return;
  adminState.productImages.splice(index, 1);
  renderProductImagesGallery();
}

function setPrimaryProductImage(index) {
  if (index <= 0 || index >= adminState.productImages.length) return;
  const [chosen] = adminState.productImages.splice(index, 1);
  adminState.productImages.unshift(chosen);
  renderProductImagesGallery();
  showToast('Imagen establecida como portada principal del producto.');
}

function setupClientModalListeners() {
  const nameInput = document.getElementById('client-name');
  const slugInput = document.getElementById('client-slug');
  const preview = document.getElementById('client-link-preview');
  const colorPicker = document.getElementById('client-color-picker');
  const colorInput = document.getElementById('client-color');

  nameInput.addEventListener('input', () => {
    if (!adminState.activeEditingClientId) {
      const autoSlug = nameInput.value
        .toLowerCase()
        .trim()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9 -]/g, '')
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-');
      slugInput.value = autoSlug;
      preview.textContent = `${window.location.origin}/c/${autoSlug || 'tu-catalogo'}`;
    }
  });

  slugInput.addEventListener('input', () => {
    preview.textContent = `${window.location.origin}/c/${slugInput.value.trim() || 'tu-catalogo'}`;
  });

  colorPicker.addEventListener('input', (e) => {
    colorInput.value = e.target.value;
  });
  colorInput.addEventListener('input', (e) => {
    colorPicker.value = e.target.value;
  });

  // Listeners para Selector de Tipo de Moneda del Catálogo
  const currencyPresetSelect = document.getElementById('client-currency-preset');
  const customCurrencyGroup = document.getElementById('custom-currency-group');
  const currencySymbolInput = document.getElementById('client-currency-symbol');
  const currencyCodeInput = document.getElementById('client-currency-code');

  if (currencyPresetSelect) {
    currencyPresetSelect.addEventListener('change', () => {
      const val = currencyPresetSelect.value;
      if (val === 'CUSTOM') {
        customCurrencyGroup.style.display = 'block';
      } else {
        customCurrencyGroup.style.display = 'none';
        const parts = val.split('|');
        currencyCodeInput.value = parts[0] || 'USD';
        currencySymbolInput.value = parts[1] || '$';
      }
    });
  }

  // Listeners para Subida y Previsualización de Logotipo
  const logoFileInput = document.getElementById('client-logo-file');
  const logoUrlInput = document.getElementById('client-logo-url');
  const logoPreview = document.getElementById('client-logo-preview');
  const logoPlaceholder = document.getElementById('client-logo-placeholder');

  logoFileInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        logoPreview.src = event.target.result;
        logoPreview.style.display = 'block';
        logoPlaceholder.style.display = 'none';
      };
      reader.readAsDataURL(file);
    }
  });

  logoUrlInput.addEventListener('input', (e) => {
    const val = e.target.value.trim();
    if (val) {
      logoPreview.src = val;
      logoPreview.style.display = 'block';
      logoPlaceholder.style.display = 'none';
    } else {
      logoPreview.style.display = 'none';
      logoPlaceholder.style.display = 'inline';
    }
  });

  document.getElementById('btn-pick-client-logo').addEventListener('click', () => {
    openGalleryModal(true, 'client-logo');
  });

  // Listeners para Subida y Previsualización de Portada / Banner
  const coverFileInput = document.getElementById('client-cover-file');
  const coverUrlInput = document.getElementById('client-cover-url');
  const coverPreview = document.getElementById('client-cover-preview');
  const coverPlaceholder = document.getElementById('client-cover-placeholder');

  coverFileInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        coverPreview.src = event.target.result;
        coverPreview.style.display = 'block';
        coverPlaceholder.style.display = 'none';
      };
      reader.readAsDataURL(file);
    }
  });

  coverUrlInput.addEventListener('input', (e) => {
    const val = e.target.value.trim();
    if (val) {
      coverPreview.src = val;
      coverPreview.style.display = 'block';
      coverPlaceholder.style.display = 'none';
    } else {
      coverPreview.style.display = 'none';
      coverPlaceholder.style.display = 'inline';
    }
  });

  document.getElementById('btn-pick-client-cover').addEventListener('click', () => {
    openGalleryModal(true, 'client-cover');
  });

  const feePeriodSelect = document.getElementById('client-fee-period');
  const feeDueInput = document.getElementById('client-fee-due');
  if (feePeriodSelect && feeDueInput) {
    feePeriodSelect.addEventListener('change', () => {
      const freq = feePeriodSelect.value;
      if (freq === 'ninguna') {
        feeDueInput.value = '';
      } else if (!adminState.activeEditingClientId || !feeDueInput.value) {
        feeDueInput.value = computeNextDueDateStr(freq);
      }
    });
  }
}

/**
 * Calcula la próxima fecha de vencimiento (YYYY-MM-DD) según la frecuencia ('mensual' | 'trimestral' | 'anual')
 */
function computeNextDueDateStr(frecuencia = 'mensual', fromDateStr = '') {
  if (frecuencia === 'ninguna') return '';
  let base = new Date();
  if (fromDateStr && /^\d{4}-\d{2}-\d{2}$/.test(fromDateStr)) {
    const [y, m, d] = fromDateStr.split('-').map(Number);
    const parsed = new Date(y, m - 1, d);
    if (!isNaN(parsed.getTime()) && parsed > base) {
      base = parsed;
    }
  }

  const next = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  if (frecuencia === 'trimestral') {
    next.setMonth(next.getMonth() + 3);
  } else if (frecuencia === 'anual') {
    next.setFullYear(next.getFullYear() + 1);
  } else {
    next.setMonth(next.getMonth() + 1);
  }

  const yyyy = next.getFullYear();
  const mm = String(next.getMonth() + 1).padStart(2, '0');
  const dd = String(next.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function formatDueDateDisplay(dateStr) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return 'Sin fecha asignada';
  const [y, m, d] = dateStr.split('-');
  return `${d}/${m}/${y}`;
}

/**
 * Evalúa el estado de vencimiento de la cuota de mantenimiento de un cliente (exclusivo Super-Admin)
 */
function getClientMaintenanceStatus(client) {
  const freq = (client.cuota_frecuencia || 'mensual').toLowerCase();
  const periodMap = {
    mensual: 'Mensual',
    trimestral: 'Trimestral',
    anual: 'Anual',
    ninguna: 'Sin cuota'
  };
  const periodLabel = periodMap[freq] || 'Mensual';
  const amount = Number(client.cuota_monto) || 0;
  const symbol = '$';
  const code = 'USD';
  const dueStr = (client.cuota_vencimiento || '').trim();

  if (freq === 'ninguna') {
    return {
      state: 'none',
      freq,
      periodLabel,
      amount,
      dueStr: '',
      formattedDue: 'Exento',
      daysDiff: null,
      badgeHtml: '<span class="badge" style="background: #f1f5f9; color: #64748b;">Exento de cuota</span>'
    };
  }

  if (!dueStr || !/^\d{4}-\d{2}-\d{2}$/.test(dueStr)) {
    return {
      state: 'unscheduled',
      freq,
      periodLabel,
      amount,
      dueStr: '',
      formattedDue: 'Sin fecha definida',
      daysDiff: null,
      badgeHtml: `<span class="badge" style="background: #e0e7ff; color: #3730a3;">${periodLabel} (Sin fecha)</span>`
    };
  }

  const [y, m, d] = dueStr.split('-').map(Number);
  const dueDate = new Date(y, m - 1, d);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysDiff = Math.round((dueDate - today) / (1000 * 60 * 60 * 24));
  const formattedDue = formatDueDateDisplay(dueStr);

  if (daysDiff < 0) {
    const overdueDays = Math.abs(daysDiff);
    return {
      state: 'overdue',
      freq,
      periodLabel,
      amount,
      symbol,
      code,
      dueStr,
      formattedDue,
      daysDiff,
      badgeHtml: `<span class="badge badge-stock-out" style="font-size: 0.7rem;">🚨 Vencida hace ${overdueDays} día${overdueDays === 1 ? '' : 's'}</span>`
    };
  }

  if (daysDiff === 0) {
    return {
      state: 'soon',
      freq,
      periodLabel,
      amount,
      symbol,
      code,
      dueStr,
      formattedDue,
      daysDiff,
      badgeHtml: `<span class="badge badge-stock-out" style="font-size: 0.7rem;">⚠️ Vence HOY</span>`
    };
  }

  if (daysDiff <= 7) {
    return {
      state: 'soon',
      freq,
      periodLabel,
      amount,
      symbol,
      code,
      dueStr,
      formattedDue,
      daysDiff,
      badgeHtml: `<span class="badge badge-stock-low" style="font-size: 0.7rem;">⏳ Pronto a vencer (${daysDiff} día${daysDiff === 1 ? '' : 's'})</span>`
    };
  }

  return {
    state: 'ok',
    freq,
    periodLabel,
    amount,
    symbol,
    code,
    dueStr,
    formattedDue,
    daysDiff,
    badgeHtml: `<span class="badge badge-stock-in" style="font-size: 0.7rem;">✅ Al día (en ${daysDiff} días)</span>`
  };
}

// Carga Inicial de Datos (muestra Clientes como página principal sin listar productos globales)
async function loadDashboardData() {
  await Promise.all([loadClients(), loadLocalImages()]);
  switchTab('clients');
}

// Cargar Clientes y popular dropdowns
async function loadClients() {
  try {
    const res = await fetch('/api/admin/clientes', {
      headers: { 'Authorization': `Bearer ${adminState.token}` }
    });
    const result = await res.json();
    if (result.success) {
      adminState.clients = result.data;
      badgeTotalClients.textContent = result.data.length;

      // Actualizar select de clientes en la barra superior
      let optionsHtml = '<option value="all">🏢 Ver Lista de Clientes</option>';
      result.data.forEach(c => {
        optionsHtml += `<option value="${c.id}" ${String(c.id) === String(adminState.activeClientId) ? 'selected' : ''}>
          ${escapeHtml(c.nombre)} (${c.total_productos} prods)
        </option>`;
      });
      adminActiveClientSelect.innerHTML = optionsHtml;

      // Actualizar select de cliente en modal de producto
      const prodClientSelect = document.getElementById('prod-client-id');
      prodClientSelect.innerHTML = result.data.map(c => `
        <option value="${c.id}">${escapeHtml(c.nombre)} (${escapeHtml(c.slug)})</option>
      `).join('');

      renderClientsGrid();
    }
  } catch (err) {
    console.error('Error al cargar clientes:', err);
  }
}

// Renderizar Cuadrícula de Clientes y sus Enlaces Únicos
function renderClientsGrid() {
  const alertsBanner = document.getElementById('clients-due-alerts-banner');

  if (adminState.clients.length === 0) {
    if (alertsBanner) alertsBanner.style.display = 'none';
    clientsGrid.innerHTML = `
      <div style="grid-column: 1/-1; text-align: center; padding: 3rem; background: #fff; border-radius: var(--radius-lg); border: 1px dashed var(--border-light);">
        <p style="color: var(--text-muted); font-size: 1rem;">No hay clientes registrados aún.</p>
        <button class="btn btn-primary" onclick="openClientForm('create')" style="margin-top: 1rem;">
          + Generar Primer Catálogo
        </button>
      </div>
    `;
    return;
  }

  // Evaluar alertas de cuotas vencidas o próximas a vencer (≤ 7 días)
  const alertClients = [];
  adminState.clients.forEach(c => {
    const mStatus = getClientMaintenanceStatus(c);
    if (mStatus.state === 'overdue' || mStatus.state === 'soon') {
      alertClients.push({ client: c, mStatus });
    }
  });

  // Actualizar indicador en la pestaña superior de Clientes si hay cobros pendientes
  if (badgeTotalClients) {
    if (alertClients.length > 0) {
      badgeTotalClients.innerHTML = `${adminState.clients.length} <span title="${alertClients.length} cuota(s) por cobrar o próximas a vencer" style="margin-left: 4px; color: #b91c1c;">⚠️${alertClients.length}</span>`;
    } else {
      badgeTotalClients.textContent = adminState.clients.length;
    }
  }

  if (alertsBanner) {
    if (alertClients.length === 0) {
      alertsBanner.style.display = 'none';
      alertsBanner.innerHTML = '';
    } else {
      alertsBanner.style.display = 'block';
      alertsBanner.innerHTML = `
        <div style="background: #fffbeb; border: 1.5px solid #fcd34d; border-radius: var(--radius-lg); padding: 1rem 1.25rem; box-shadow: var(--shadow-sm);">
          <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 0.75rem;">
            <div style="font-weight: 800; font-size: 0.95rem; color: #92400e; display: flex; align-items: center; gap: 0.5rem;">
              <span>🔔</span>
              <span>Recordatorios de Cobro de Mantenimiento (${alertClients.length} cliente${alertClients.length === 1 ? '' : 's'} pronto a vencer o vencido${alertClients.length === 1 ? '' : 's'})</span>
            </div>
            <span style="font-size: 0.75rem; color: #b45309; font-weight: 600;">🔒 Visible únicamente para Super-Admin</span>
          </div>
          <div style="display: flex; flex-direction: column; gap: 0.5rem;">
            ${alertClients
              .map(({ client, mStatus }) => {
                const feeText =
                  mStatus.amount > 0
                    ? `$${mStatus.amount.toFixed(2)} USD (${mStatus.periodLabel})`
                    : mStatus.periodLabel;
                return `
                  <div style="background: #fff; border: 1px solid #fde68a; border-radius: var(--radius-md); padding: 0.6rem 0.875rem; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 0.75rem;">
                    <div style="display: flex; align-items: center; gap: 0.65rem; flex-wrap: wrap;">
                      ${mStatus.badgeHtml}
                      <strong style="font-size: 0.875rem; color: var(--text-main);">${escapeHtml(client.nombre)}</strong>
                      <span style="font-size: 0.8rem; color: var(--text-muted);">• Cuota: <strong>${feeText}</strong> • Vencimiento: <strong>${mStatus.formattedDue}</strong></span>
                    </div>
                    <div style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;">
                      <button type="button" class="btn btn-whatsapp btn-sm" onclick="sendMaintenanceReminderWhatsApp(${Number(client.id)})">
                        💬 Cobrar por WhatsApp
                      </button>
                      <button type="button" class="btn btn-secondary btn-sm" onclick="renewClientMaintenanceCycle(${Number(client.id)})" title="Marcar cuota como pagada y avanzar al próximo ciclo (${mStatus.periodLabel})">
                        ✅ Ya Pagó (Renovar)
                      </button>
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>
      `;
    }
  }

  clientsGrid.innerHTML = adminState.clients.map(c => {
    const fullUniqueUrl = `${window.location.origin}${c.enlace_publico}`;
    const safeCoverUrl = c.portada_url ? String(c.portada_url).replace(/'/g, '%27').replace(/"/g, '%22') : '';
    const coverStyle = safeCoverUrl ? `background: url('${safeCoverUrl}') center/cover;` : 'background: linear-gradient(135deg, #1e1b4b, #4338ca);';
    const mStatus = getClientMaintenanceStatus(c);
    const feeDisplayAmount =
      mStatus.freq === 'ninguna'
        ? 'Sin cuota'
        : mStatus.amount > 0
          ? `$${mStatus.amount.toFixed(2)} USD / ${mStatus.periodLabel}`
          : `Plan ${mStatus.periodLabel} (USD)`;

    const borderHighlight =
      mStatus.state === 'overdue'
        ? 'border: 2px solid #ef4444;'
        : mStatus.state === 'soon'
          ? 'border: 2px solid #f59e0b;'
          : '';

    return `
      <div class="client-card" style="${borderHighlight}">
        <!-- Banner de Portada y Logo del Cliente en Dashboard -->
        <div style="height: 85px; border-radius: var(--radius-md) var(--radius-md) 0 0; margin: -1.5rem -1.5rem 0.5rem -1.5rem; position: relative; overflow: hidden; ${coverStyle}">
          <div style="position: absolute; inset: 0; background: linear-gradient(180deg, rgba(0,0,0,0.1) 0%, rgba(0,0,0,0.65) 100%);"></div>
          <div style="position: absolute; bottom: 8px; left: 1rem; display: flex; align-items: center; gap: 0.625rem; z-index: 2;">
            <div style="width: 44px; height: 44px; border-radius: 50%; border: 2px solid #fff; overflow: hidden; background: #fff; box-shadow: var(--shadow-sm); display: flex; align-items: center; justify-content: center;">
              <img src="${escapeHtml(c.logo_url || 'https://placehold.co/100x100/4f46e5/ffffff?text=L')}" alt="Logo" style="width: 100%; height: 100%; object-fit: cover;" onerror="this.src='https://placehold.co/100x100/4f46e5/ffffff?text=L';" />
            </div>
            <div style="color: #fff; font-weight: 800; font-size: 1.05rem; text-shadow: 0 1px 3px rgba(0,0,0,0.7);">${escapeHtml(c.nombre)}</div>
          </div>
          <span class="badge ${c.activo ? 'badge-stock-in' : 'badge-stock-out'}" style="position: absolute; top: 8px; right: 8px; z-index: 2;">
            ${c.activo ? 'Activo' : 'Pausado'}
          </span>
        </div>

        <p style="font-size: 0.8125rem; color: var(--text-muted);">${escapeHtml(c.descripcion || 'Sin descripción')}</p>

        <!-- Caja de Enlace Único Estático -->
        <div class="client-link-box">
          <div class="client-link-text" title="${escapeHtml(fullUniqueUrl)}">
            🔗 <a href="${escapeHtml(c.enlace_publico)}" target="_blank" style="color: var(--primary); font-weight: 600;">${escapeHtml(c.enlace_publico)}</a>
          </div>
          <button class="btn btn-secondary btn-sm" onclick="copyClientPublicUrl(${Number(c.id)})" title="Copiar enlace público completo">
            Copiar
          </button>
        </div>

        <!-- Datos de Contacto y Métricas -->
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem; font-size: 0.8125rem; background: var(--bg-surface-secondary); padding: 0.75rem; border-radius: var(--radius-md);">
          <div>
            <span style="color: var(--text-muted); display: block; font-size: 0.75rem;">WhatsApp Cliente:</span>
            <strong>${escapeHtml(c.telefono_whatsapp || 'No asignado')}</strong>
          </div>
          <div>
            <span style="color: var(--text-muted); display: block; font-size: 0.75rem;">Moneda Catálogo:</span>
            <span class="badge" style="background: #e0e7ff; color: #3730a3; font-weight: 700;">${escapeHtml(c.moneda_codigo || 'USD')} (${escapeHtml(c.moneda_simbolo || '$')})</span>
          </div>
          <div>
            <span style="color: var(--text-muted); display: block; font-size: 0.75rem;">Total Productos:</span>
            <strong>${c.total_productos} (${c.total_unidades} unid.)</strong>
          </div>
          <div>
            <span style="color: var(--text-muted); display: block; font-size: 0.75rem;">Valor Catálogo:</span>
            <strong style="color: var(--primary);">${escapeHtml(c.moneda_simbolo || '$')}${Number(c.valor_inventario || 0).toFixed(2)}</strong>
          </div>
        </div>

        <!-- Bloque de Cuota de Mantenimiento y Recordatorio por WhatsApp (Exclusivo Super-Admin) -->
        <div style="background: ${mStatus.state === 'overdue' ? '#fef2f2' : mStatus.state === 'soon' ? '#fffbeb' : '#f8fafc'}; border: 1px solid ${mStatus.state === 'overdue' ? '#fecaca' : mStatus.state === 'soon' ? '#fde68a' : 'var(--border-light)'}; padding: 0.75rem; border-radius: var(--radius-md); font-size: 0.8125rem;">
          <div style="display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; flex-wrap: wrap; margin-bottom: 0.4rem;">
            <span style="font-weight: 800; color: var(--text-main); font-size: 0.78rem;">💳 Mantenimiento: ${feeDisplayAmount}</span>
            ${mStatus.badgeHtml}
          </div>
          <div style="font-size: 0.75rem; color: var(--text-muted); margin-bottom: 0.6rem;">
            Próximo cobro: <strong style="color: var(--text-main);">${mStatus.formattedDue}</strong>
          </div>
          <div style="display: flex; gap: 0.4rem; flex-wrap: wrap;">
            <button
              type="button"
              class="btn btn-whatsapp btn-sm"
              style="flex: 1; font-weight: 700;"
              onclick="sendMaintenanceReminderWhatsApp(${Number(c.id)})"
              title="Abrir WhatsApp del cliente con mensaje precargado recordándole el pago de su cuota de mantenimiento"
            >
              💬 Recordar Pago por WhatsApp
            </button>
            ${
              mStatus.freq !== 'ninguna'
                ? `<button
                    type="button"
                    class="btn btn-secondary btn-sm"
                    onclick="renewClientMaintenanceCycle(${Number(c.id)})"
                    title="Marcar como pagado y avanzar fecha de vencimiento (+1 ciclo ${mStatus.periodLabel.toLowerCase()})"
                  >
                    ✅ Renovar
                  </button>`
                : ''
            }
          </div>
        </div>

        <!-- Acciones del Catálogo del Cliente -->
        <div style="display: flex; gap: 0.5rem; margin-top: auto; padding-top: 0.5rem; border-top: 1px solid var(--border-light); flex-wrap: wrap;">
          <button class="btn btn-primary btn-sm" style="flex: 1;" onclick="manageClientCatalog(${Number(c.id)})">
            📦 Gestionar Productos
          </button>
          <button class="btn btn-secondary btn-sm" style="border-color: var(--primary); color: var(--primary); font-weight: 700;" onclick="openBulkUploadModal(${Number(c.id)})" title="Subir productos masivamente (Excel / CSV) a esta tienda">
            📥 Masivo
          </button>
          <button class="btn btn-secondary btn-sm" onclick="editClient(${Number(c.id)})" title="Editar datos y cuota de mantenimiento">
            ✏️
          </button>
          <button class="btn btn-outline btn-sm" onclick="confirmDelete('client', ${Number(c.id)})" style="color: #ef4444;" title="Eliminar cliente y catálogo">
            🗑️
          </button>
        </div>
      </div>
    `;
  }).join('');
}

/**
 * Redirecciona al WhatsApp del cliente con un mensaje precargado recordándole el pago de su cuota de mantenimiento
 */
function sendMaintenanceReminderWhatsApp(clientId) {
  const client = adminState.clients.find(c => Number(c.id) === Number(clientId));
  if (!client) return;

  const rawPhone = (client.telefono_whatsapp || '').replace(/[^0-9]/g, '');
  if (!rawPhone || rawPhone.length < 7) {
    showToast(`El cliente "${client.nombre}" no tiene un número de WhatsApp válido configurado. Edítalo primero.`, 'error');
    openClientForm('edit', client);
    return;
  }

  const mStatus = getClientMaintenanceStatus(client);
  const fullCatalogUrl = `${window.location.origin}${client.enlace_publico}`;
  const periodWord =
    mStatus.freq === 'trimestral'
      ? 'trimestral'
      : mStatus.freq === 'anual'
        ? 'anual'
        : 'mensual';

  const amountPart =
    mStatus.amount > 0
      ? ` por un monto de *$${mStatus.amount.toFixed(2)} USD*`
      : '';

  let duePart = '';
  if (mStatus.dueStr) {
    if (mStatus.state === 'overdue') {
      duePart = ` (cuya fecha de vencimiento fue el *${mStatus.formattedDue}*)`;
    } else if (mStatus.daysDiff === 0) {
      duePart = ` (con vencimiento el día de *hoy ${mStatus.formattedDue}*)`;
    } else {
      duePart = ` (con fecha de vencimiento el *${mStatus.formattedDue}*)`;
    }
  }

  const message =
    `¡Hola *${client.nombre}*! 👋 Espero que te encuentres excelente.\n\n` +
    `Te escribo para recordarte amablemente el pago de la *cuota de mantenimiento ${periodWord}* de tu Catálogo Digital${amountPart}${duePart}.\n` +
    `🔗 Tu catálogo: ${fullCatalogUrl}\n\n` +
    `Una vez realizado el pago, por favor envíame el comprobante por esta vía para mantener tu catálogo activo y actualizado. ¡Muchas gracias!`;

  const waUrl = `https://wa.me/${rawPhone}?text=${encodeURIComponent(message)}`;
  window.open(waUrl, '_blank');
}

/**
 * Marca la cuota actual como pagada y avanza automáticamente la fecha de vencimiento al siguiente ciclo (mensual/trimestral/anual)
 */
async function renewClientMaintenanceCycle(clientId) {
  const client = adminState.clients.find(c => Number(c.id) === Number(clientId));
  if (!client) return;

  const freq = (client.cuota_frecuencia || 'mensual').toLowerCase();
  const nextDue = computeNextDueDateStr(freq, client.cuota_vencimiento || '');

  try {
    const res = await fetch(`/api/admin/clientes/${client.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${adminState.token}`
      },
      body: JSON.stringify({
        cuota_frecuencia: freq,
        cuota_monto: client.cuota_monto || 0,
        cuota_vencimiento: nextDue
      })
    });

    const result = await res.json();
    if (res.ok && result.success) {
      showToast(`¡Ciclo renovado para "${client.nombre}"! Próximo vencimiento: ${formatDueDateDisplay(nextDue)}`);
      await loadClients();
    } else {
      showToast(result.error || 'No se pudo renovar la fecha de vencimiento.', 'error');
    }
  } catch (err) {
    showToast('Error de red al renovar la cuota del cliente.', 'error');
  }
}

function copyClientPublicUrl(clientId) {
  const client = adminState.clients.find(c => Number(c.id) === Number(clientId));
  if (client) {
    copyToClipboard(`${window.location.origin}${client.enlace_publico}`);
  }
}

// Acceso directo a gestionar productos de un cliente específico
function manageClientCatalog(clientId) {
  adminState.activeClientId = String(clientId);
  adminState.selectedProductIds.clear();
  localStorage.setItem('admin_active_client_id', adminState.activeClientId);
  adminActiveClientSelect.value = adminState.activeClientId;

  switchTab('products');
  updateActiveCatalogLink();
  updateHeadings();
  loadStats();
  loadCategories();
  loadProducts();
}

// Cargar KPIs
async function loadStats() {
  try {
    const params = new URLSearchParams();
    if (adminState.activeClientId !== 'all') {
      params.append('cliente_id', adminState.activeClientId);
    }

    const res = await fetch(`/api/admin/stats?${params.toString()}`, {
      headers: { 'Authorization': `Bearer ${adminState.token}` }
    });
    const result = await res.json();
    if (result.success) {
      adminState.stats = result.data;
      kpiTotalProducts.textContent = result.data.total_productos;

      let symbol = '$';
      if (adminState.activeClientId !== 'all') {
        const activeClient = adminState.clients.find(c => String(c.id) === String(adminState.activeClientId));
        if (activeClient && activeClient.moneda_simbolo) symbol = activeClient.moneda_simbolo;
      }
      kpiTotalValue.textContent = `${symbol}${result.data.valor_total_inventario.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      kpiLowStock.textContent = result.data.stock_bajo;
      kpiOutOfStock.textContent = result.data.agotados;
    }
  } catch (err) {
    console.error('Error al cargar KPIs:', err);
  }
}

// Cargar Categorías
async function loadCategories() {
  try {
    const params = new URLSearchParams();
    if (adminState.activeClientId !== 'all') {
      params.append('cliente_id', adminState.activeClientId);
    }

    const res = await fetch(`/api/categories?${params.toString()}`);
    const result = await res.json();
    if (result.success) {
      adminState.categories = result.data;

      let filterHtml = '<option value="all">Todas las Categorías</option>';
      result.data.forEach(c => {
        filterHtml += `<option value="${c.categoria}">${c.categoria} (${c.count})</option>`;
      });
      filterAdminCategory.innerHTML = filterHtml;

      const datalist = document.getElementById('category-options');
      datalist.innerHTML = result.data.map(c => `<option value="${c.categoria}">`).join('');
    }
  } catch (err) {
    console.error('Error al cargar categorías:', err);
  }
}

// Cargar Productos
async function loadProducts() {
  try {
    adminTableBody.innerHTML = `
      <tr>
        <td colspan="9" style="text-align: center; padding: 2.5rem; color: var(--text-muted);">
          Actualizando inventario...
        </td>
      </tr>
    `;

    const params = new URLSearchParams();
    if (adminState.activeClientId !== 'all') {
      params.append('cliente_id', adminState.activeClientId);
    }

    const query = searchAdminInput.value.trim();
    const cat = filterAdminCategory.value;
    const stockFilter = filterAdminStock.value;

    if (query) params.append('search', query);
    if (cat !== 'all') params.append('categoria', cat);
    if (stockFilter === 'in_stock') params.append('inStock', 'true');
    params.append('sortBy', 'id');
    params.append('sortOrder', 'ASC');

    const res = await fetch(`/api/products?${params.toString()}`);
    const result = await res.json();

    if (result.success) {
      let filtered = result.data;
      if (stockFilter === 'low_stock') {
        filtered = filtered.filter(p => p.inventario <= 5 && p.inventario > 0);
      } else if (stockFilter === 'out_of_stock') {
        filtered = filtered.filter(p => p.inventario === 0);
      }

      adminState.products = filtered;
      renderAdminTable(filtered);
    }
  } catch (err) {
    console.error('Error al cargar productos:', err);
  }
}

// Renderizar Tabla Administrativa
function renderAdminTable(products) {
  if (products.length === 0) {
    adminTableBody.innerHTML = `
      <tr>
        <td colspan="9" style="text-align: center; padding: 3rem; color: var(--text-muted);">
          No se encontraron productos registrados para este catálogo.
        </td>
      </tr>
    `;
    updateBulkSelectionUI();
    return;
  }

  adminTableBody.innerHTML = products.map(p => {
    let stockBadge = '<span class="badge badge-stock-in">Normal</span>';
    if (p.inventario === 0) {
      stockBadge = '<span class="badge badge-stock-out">Agotado</span>';
    } else if (p.inventario <= 5) {
      stockBadge = '<span class="badge badge-stock-low">Stock Bajo</span>';
    }

    const prodClient = adminState.clients.find(c => c.id === p.cliente_id);
    const prodSymbol = (prodClient && prodClient.moneda_simbolo) || '$';
    const imagesCount = Array.isArray(p.imagenes) ? p.imagenes.length : (p.imagen_url ? 1 : 0);
    const isSelected = adminState.selectedProductIds.has(Number(p.id));

    return `
      <tr style="${isSelected ? 'background: #fef2f2;' : ''}">
        <td style="text-align: center;">
          <input
            type="checkbox"
            class="product-row-checkbox"
            data-id="${Number(p.id)}"
            ${isSelected ? 'checked' : ''}
            onchange="toggleSelectProduct(${Number(p.id)}, this.checked)"
            style="width: 17px; height: 17px; accent-color: var(--primary); cursor: pointer;"
            title="Seleccionar este artículo"
          />
        </td>
        <td style="font-weight: 700; color: var(--text-muted);">#${p.id}</td>
        <td>
          <div style="position: relative; width: 48px; height: 48px;">
            <img 
              src="${escapeHtml(p.imagen_url)}" 
              alt="${escapeHtml(p.nombre)}" 
              class="table-thumb" 
              loading="lazy"
              onerror="this.src='https://placehold.co/100x100/e2e8f0/475569?text=IMG';"
            />
            ${
              imagesCount > 1
                ? `<span title="${imagesCount} imágenes en este producto" style="position: absolute; bottom: -4px; right: -6px; background: var(--primary); color: #fff; font-size: 0.65rem; font-weight: 800; padding: 1px 5px; border-radius: 999px; border: 1.5px solid #fff; box-shadow: var(--shadow-sm);">+${imagesCount - 1}</span>`
                : ''
            }
          </div>
        </td>
        <td>
          <div style="display: flex; align-items: center; gap: 0.4rem; flex-wrap: wrap;">
            ${
              p.codigo
                ? `<span class="badge" style="background: #eef2ff; color: #3730a3; border: 1px solid #c7d2fe; font-family: monospace; font-weight: 800; font-size: 0.7rem;" title="Código de producto / grupo">${escapeHtml(p.codigo)}</span>`
                : ''
            }
            <div style="font-weight: 700; color: var(--text-main);">${escapeHtml(p.nombre)}</div>
          </div>
          <div style="font-size: 0.75rem; color: var(--text-muted); max-width: 300px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
            ${escapeHtml(p.descripcion)}
          </div>
        </td>
        <td>
          <span style="font-weight: 600; color: var(--primary); font-size: 0.8125rem;">
            ${escapeHtml(p.cliente_nombre || 'General')}
          </span>
        </td>
        <td>
          <span class="badge badge-category">${escapeHtml(p.categoria)}</span>
        </td>
        <td style="font-weight: 700; font-size: 0.9375rem;">
          <div>${escapeHtml(prodSymbol)}${Number(p.precio).toFixed(2)}</div>
          ${
            p.precio_mayor !== undefined && p.precio_mayor !== null && Number(p.precio_mayor) > 0
              ? `<div style="font-size: 0.72rem; color: #047857; font-weight: 700; margin-top: 2px;">${formatAdminWholesalePrefix(p)}: ${escapeHtml(prodSymbol)}${Number(p.precio_mayor).toFixed(2)} <span style="font-weight: 600;">${formatAdminWholesaleCondition(p)}</span></div>`
              : ''
          }
        </td>
        <td>
          <div class="stock-stepper">
            <button type="button" onclick="quickStockAdjust(${Number(p.id)}, -1)" title="Reducir 1 unidad">-</button>
            <span style="font-weight: 800; min-width: 2rem; text-align: center;">${p.inventario}</span>
            <button type="button" onclick="quickStockAdjust(${Number(p.id)}, 1)" title="Añadir 1 unidad">+</button>
          </div>
          <div style="margin-top: 4px; display: flex; align-items: center; gap: 0.35rem; flex-wrap: wrap;">
            ${stockBadge}
            <span class="badge" style="background: ${p.mostrar_stock ? '#e0e7ff' : '#f1f5f9'}; color: ${p.mostrar_stock ? '#3730a3' : '#64748b'}; font-size: 0.65rem;" title="${p.mostrar_stock ? 'El cliente ve la cantidad disponible en el catálogo' : 'Cantidad oculta en el catálogo público (solo visible para ti)'}">
              ${p.mostrar_stock ? '👁️ Visible' : '🔒 Oculto'}
            </span>
          </div>
        </td>
        <td style="white-space: nowrap; text-align: center;">
          <div style="display: flex; gap: 0.375rem; justify-content: center;">
            <button class="btn btn-secondary btn-sm" onclick="editProduct(${Number(p.id)})" title="Editar producto">
              ✏️
            </button>
            <button class="btn btn-outline btn-sm" onclick="confirmDelete('product', ${Number(p.id)})" style="color: #ef4444; border-color: #fecaca;" title="Eliminar producto">
              🗑️
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  updateBulkSelectionUI();
}

// ==========================================================
// SELECCIÓN Y ELIMINACIÓN MÚLTIPLE DE ARTÍCULOS (EN LOTE)
// ==========================================================

function setupBulkDeleteListeners() {
  const selectAllCheckbox = document.getElementById('select-all-products-checkbox');
  const btnSelectAllVisible = document.getElementById('btn-select-all-visible');
  const btnClearSelection = document.getElementById('btn-clear-selection');
  const btnBulkDeleteSelected = document.getElementById('btn-bulk-delete-selected');
  const btnDeleteSelectedHeader = document.getElementById('btn-delete-selected-header');

  if (selectAllCheckbox) {
    selectAllCheckbox.addEventListener('change', (e) => {
      toggleSelectAllVisibleProducts(e.target.checked);
    });
  }

  if (btnSelectAllVisible) {
    btnSelectAllVisible.addEventListener('click', () => {
      toggleSelectAllVisibleProducts(true);
    });
  }

  if (btnClearSelection) {
    btnClearSelection.addEventListener('click', () => {
      clearProductSelection();
    });
  }

  if (btnBulkDeleteSelected) {
    btnBulkDeleteSelected.addEventListener('click', () => {
      openBulkDeleteModal();
    });
  }

  if (btnDeleteSelectedHeader) {
    btnDeleteSelectedHeader.addEventListener('click', () => {
      openBulkDeleteModal();
    });
  }
}

function toggleSelectProduct(id, isChecked) {
  const numericId = Number(id);
  if (isChecked) {
    adminState.selectedProductIds.add(numericId);
  } else {
    adminState.selectedProductIds.delete(numericId);
  }
  renderAdminTable(adminState.products);
}

function toggleSelectAllVisibleProducts(isChecked) {
  const visibleProducts = adminState.products || [];
  visibleProducts.forEach((p) => {
    const numericId = Number(p.id);
    if (isChecked) {
      adminState.selectedProductIds.add(numericId);
    } else {
      adminState.selectedProductIds.delete(numericId);
    }
  });
  renderAdminTable(visibleProducts);
}

function clearProductSelection() {
  adminState.selectedProductIds.clear();
  renderAdminTable(adminState.products);
}

function updateBulkSelectionUI() {
  const selectedCount = adminState.selectedProductIds.size;
  const visibleProducts = adminState.products || [];
  const visibleSelectedCount = visibleProducts.filter((p) => adminState.selectedProductIds.has(Number(p.id))).length;

  const selectAllCheckbox = document.getElementById('select-all-products-checkbox');
  if (selectAllCheckbox) {
    if (visibleProducts.length === 0) {
      selectAllCheckbox.checked = false;
      selectAllCheckbox.indeterminate = false;
    } else {
      selectAllCheckbox.checked = visibleSelectedCount === visibleProducts.length;
      selectAllCheckbox.indeterminate = visibleSelectedCount > 0 && visibleSelectedCount < visibleProducts.length;
    }
  }

  const bulkBar = document.getElementById('bulk-selection-bar');
  const countLabel = document.getElementById('bulk-selection-count-label');
  const btnBulkDelete = document.getElementById('btn-bulk-delete-selected');
  const btnHeaderDelete = document.getElementById('btn-delete-selected-header');
  const btnHeaderDeleteText = document.getElementById('btn-delete-selected-header-text');

  if (bulkBar) {
    bulkBar.style.display = selectedCount > 0 ? 'flex' : 'none';
  }
  if (countLabel) {
    countLabel.textContent =
      selectedCount === 1
        ? '✅ 1 artículo seleccionado'
        : `✅ ${selectedCount} artículos seleccionados`;
  }
  if (btnBulkDelete) {
    btnBulkDelete.textContent =
      selectedCount === 1
        ? '🗑️ Eliminar 1 artículo seleccionado'
        : `🗑️ Eliminar ${selectedCount} artículos seleccionados`;
  }
  if (btnHeaderDelete) {
    btnHeaderDelete.style.display = selectedCount > 0 ? 'inline-flex' : 'none';
  }
  if (btnHeaderDeleteText) {
    btnHeaderDeleteText.textContent = `Eliminar seleccionados (${selectedCount})`;
  }
}

function openBulkDeleteModal() {
  const ids = Array.from(adminState.selectedProductIds);
  if (ids.length === 0) {
    showToast('Selecciona al menos un artículo para eliminar.', 'error');
    return;
  }

  const selectedNames = ids
    .map((id) => {
      const found = (adminState.products || []).find((p) => Number(p.id) === Number(id));
      return found ? `#${id} ${found.nombre}` : `#${id}`;
    });

  const previewList =
    selectedNames.length <= 5
      ? selectedNames.join(' • ')
      : `${selectedNames.slice(0, 5).join(' • ')} y ${selectedNames.length - 5} más...`;

  adminState.deleteTarget = { type: 'products-bulk', ids };
  document.getElementById('delete-modal-title').textContent =
    ids.length === 1 ? 'Eliminar 1 Artículo' : `Eliminar ${ids.length} Artículos a la vez`;
  document.getElementById('delete-item-heading').textContent =
    ids.length === 1
      ? '¿Estás seguro de eliminar el artículo seleccionado?'
      : `¿Estás seguro de eliminar estos ${ids.length} artículos a la vez?`;
  document.getElementById('delete-item-desc').textContent =
    'Esta acción eliminará de forma permanente todos los artículos marcados del catálogo.';
  document.getElementById('delete-item-info').textContent = previewList;

  deleteModal.classList.add('active');
}

// Ajuste Rápido de Stock
async function quickStockAdjust(id, delta) {
  try {
    const res = await fetch(`/api/products/${id}/stock`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${adminState.token}`
      },
      body: JSON.stringify({ delta })
    });

    const result = await res.json();
    if (result.success) {
      showToast(`Stock actualizado: ${result.data.nombre} (${result.data.inventario} unid.).`);
      loadProducts();
      loadStats();
    } else {
      showToast(result.error || 'Error al ajustar el inventario.', 'error');
    }
  } catch (err) {
    showToast('Error de red al actualizar inventario.', 'error');
  }
}

// Actualizar enlaces del catálogo activo en la barra superior
function updateActiveCatalogLink() {
  if (adminState.activeClientId === 'all') {
    btnViewActiveCatalog.href = '/';
    btnCopyActiveLink.style.display = 'none';
  } else {
    const client = adminState.clients.find(c => String(c.id) === String(adminState.activeClientId));
    if (client) {
      btnViewActiveCatalog.href = client.enlace_publico;
      btnCopyActiveLink.style.display = 'inline-flex';
    } else {
      btnViewActiveCatalog.href = '/';
      btnCopyActiveLink.style.display = 'none';
    }
  }
}

function updateHeadings() {
  if (adminState.activeClientId === 'all') {
    catalogHeadingTitle.textContent = 'Productos de Todos los Clientes (Vista Global)';
    catalogHeadingSubtitle.textContent = 'Visualizando la totalidad de ítems e inventarios del sistema.';
  } else {
    const client = adminState.clients.find(c => String(c.id) === String(adminState.activeClientId));
    if (client) {
      catalogHeadingTitle.textContent = `Catálogo de: ${client.nombre}`;
      catalogHeadingSubtitle.textContent = `Enlace único público: ${window.location.origin}${client.enlace_publico}`;
    }
  }
}

function copyActiveCatalogLink() {
  const client = adminState.clients.find(c => String(c.id) === String(adminState.activeClientId));
  if (client) {
    const fullUrl = `${window.location.origin}${client.enlace_publico}`;
    copyToClipboard(fullUrl);
  }
}

// Modal Producto (Crear / Editar)
function openProductForm(mode, product = null) {
  if (mode === 'create' && adminState.clients.length === 0) {
    showToast('Primero registra la tienda/cliente para poder agregarle productos.', 'error');
    switchTab('clients');
    openClientForm('create');
    return;
  }

  const form = document.getElementById('product-form');
  form.reset();

  const modalTitle = document.getElementById('form-modal-title');
  const preview = document.getElementById('image-preview');
  const placeholder = document.getElementById('image-preview-placeholder');
  const prodClientSelect = document.getElementById('prod-client-id');

  // Si hay un cliente activo seleccionado, preseleccionarlo en el formulario
  if (adminState.activeClientId !== 'all') {
    prodClientSelect.value = adminState.activeClientId;
  }

  adminState.productImages = [];
  const urlInputEl = document.getElementById('prod-image-url');
  if (urlInputEl) urlInputEl.value = '';

  if (mode === 'edit' && product) {
    adminState.activeEditingProductId = product.id;
    const bulkBanner = document.getElementById('prod-modal-bulk-banner');
    if (bulkBanner) bulkBanner.style.display = 'none';
    modalTitle.textContent = `Editar Producto #${product.id}`;
    document.getElementById('prod-id').value = product.id;
    prodClientSelect.value = product.cliente_id;
    const codeInputEl = document.getElementById('prod-code');
    if (codeInputEl) codeInputEl.value = product.codigo || '';
    document.getElementById('prod-name').value = product.nombre;
    document.getElementById('prod-category').value = product.categoria;
    document.getElementById('prod-price').value = product.precio;
    document.getElementById('prod-wholesale-price').value =
      product.precio_mayor !== undefined && product.precio_mayor !== null && Number(product.precio_mayor) > 0
        ? product.precio_mayor
        : '';
    const wholesalePrefixEl = document.getElementById('prod-wholesale-prefix');
    const wholesaleTypeEl = document.getElementById('prod-wholesale-type');
    const wholesaleMinEl = document.getElementById('prod-wholesale-min');
    if (wholesalePrefixEl) {
      wholesalePrefixEl.value = product.modalidad_mayor === 'docena' ? 'docena' : 'unidades';
    }
    if (wholesaleTypeEl && wholesaleMinEl) {
      if (Number(product.minimo_mayor) >= 1) {
        const minQty = Math.floor(Number(product.minimo_mayor));
        if (['3', '6', '12'].includes(String(minQty))) {
          wholesaleTypeEl.value = String(minQty);
          wholesaleMinEl.value = String(minQty);
          wholesaleMinEl.style.display = 'none';
        } else {
          wholesaleTypeEl.value = 'custom';
          wholesaleMinEl.value = String(minQty);
          wholesaleMinEl.style.display = 'block';
        }
      } else {
        wholesaleTypeEl.value = 'docena';
        wholesaleMinEl.value = '';
        wholesaleMinEl.style.display = 'none';
      }
      wholesaleTypeEl.dispatchEvent(new Event('change'));
    }
    document.getElementById('prod-stock').value = product.inventario;
    const showStockEl = document.getElementById('prod-show-stock');
    if (showStockEl) showStockEl.checked = Boolean(product.mostrar_stock);
    document.getElementById('prod-description').value = product.descripcion;

    const existingList =
      Array.isArray(product.imagenes) && product.imagenes.length > 0
        ? product.imagenes
        : product.imagen_url
          ? [product.imagen_url]
          : [];

    const isPlaceholder = (u) =>
      !u || u === '/placeholder.png' || u.includes('placehold.co/400x400/e2e8f0/475569?text=Producto');

    existingList.forEach((imgUrl, idx) => {
      if (!isPlaceholder(imgUrl)) {
        adminState.productImages.push({
          id: `existing_${idx}_${Date.now()}`,
          url: imgUrl,
          previewUrl: imgUrl,
          file: null,
          name: imgUrl.split('/').pop() || `Imagen ${idx + 1}`
        });
      }
    });
  } else {
    adminState.activeEditingProductId = null;
    const bulkBanner = document.getElementById('prod-modal-bulk-banner');
    if (bulkBanner) bulkBanner.style.display = 'flex';
    modalTitle.textContent = 'Registrar Nuevo Producto';
    document.getElementById('prod-id').value = '';
    const codeInputEl = document.getElementById('prod-code');
    if (codeInputEl) codeInputEl.value = '';
    const wholesaleEl = document.getElementById('prod-wholesale-price');
    if (wholesaleEl) wholesaleEl.value = '';
    const wholesalePrefixEl = document.getElementById('prod-wholesale-prefix');
    const wholesaleTypeEl = document.getElementById('prod-wholesale-type');
    const wholesaleMinEl = document.getElementById('prod-wholesale-min');
    if (wholesalePrefixEl) wholesalePrefixEl.value = 'unidades';
    if (wholesaleTypeEl) wholesaleTypeEl.value = '6';
    if (wholesaleMinEl) {
      wholesaleMinEl.value = '';
      wholesaleMinEl.style.display = 'none';
    }
    if (wholesaleTypeEl) wholesaleTypeEl.dispatchEvent(new Event('change'));
    const showStockEl = document.getElementById('prod-show-stock');
    if (showStockEl) showStockEl.checked = false;
  }

  renderProductImagesGallery();
  productFormModal.classList.add('active');
}

function closeProductForm() {
  productFormModal.classList.remove('active');
  adminState.activeEditingProductId = null;
  adminState.productImages = [];
}

function editProduct(id) {
  const p = adminState.products.find(item => item.id === id);
  if (p) openProductForm('edit', p);
}

async function handleProductFormSubmit(e) {
  e.preventDefault();
  const id = adminState.activeEditingProductId;
  const isEditing = Boolean(id);

  // Si el usuario escribió o pegó una URL en el campo de texto sin pulsar "Agregar URL", incluirla automáticamente
  const pendingUrlInput = document.getElementById('prod-image-url');
  const pendingUrlVal = (pendingUrlInput?.value || '').trim();
  if (pendingUrlVal) {
    const parts = pendingUrlVal
      .split(/(?:\s*\|\s*|\r?\n|,\s*(?=(?:https?:\/\/|\/|data:image\/)))+/)
      .map((s) => s.trim())
      .filter(Boolean);
    parts.forEach((u) => {
      if (!adminState.productImages.some((item) => item.url === u)) {
        adminState.productImages.push({
          id: `url_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          url: u,
          previewUrl: u,
          file: null,
          name: 'URL'
        });
      }
    });
    pendingUrlInput.value = '';
  }

  const filesToUpload = [];
  const orderedImageEntries = [];

  for (const item of adminState.productImages) {
    if (item.file) {
      const fileIdx = filesToUpload.length;
      filesToUpload.push(item.file);
      orderedImageEntries.push(`__UPLOAD_FILE_${fileIdx}__`);
    } else if (item.url) {
      orderedImageEntries.push(item.url);
    }
  }

  let formData;
  let headers = { 'Authorization': `Bearer ${adminState.token}` };

  const rawWholesale = document.getElementById('prod-wholesale-price')?.value?.trim() || '';
  const parsedWholesale =
    rawWholesale !== '' && !isNaN(Number(rawWholesale)) && Number(rawWholesale) > 0
      ? parseFloat(rawWholesale)
      : null;

  const wholesalePrefixVal = document.getElementById('prod-wholesale-prefix')?.value || 'unidades';
  const wholesaleTypeVal = document.getElementById('prod-wholesale-type')?.value || '6';
  const rawWholesaleMin = document.getElementById('prod-wholesale-min')?.value?.trim() || '';
  const modalidad_mayor = wholesalePrefixVal === 'docena' ? 'docena' : 'unidades';
  let minimo_mayor = null;

  if (wholesaleTypeVal !== 'docena') {
    if (wholesaleTypeVal === 'custom') {
      const parsedMin = parseInt(rawWholesaleMin, 10);
      minimo_mayor = !isNaN(parsedMin) && parsedMin >= 1 ? parsedMin : 3;
    } else {
      const parsedMin = parseInt(wholesaleTypeVal, 10);
      minimo_mayor = !isNaN(parsedMin) && parsedMin >= 1 ? parsedMin : 6;
    }
  }

  const mostrarStock = Boolean(document.getElementById('prod-show-stock')?.checked);

  const prodCodeVal = document.getElementById('prod-code')?.value?.trim() || '';

  if (filesToUpload.length > 0) {
    formData = new FormData();
    formData.append('cliente_id', document.getElementById('prod-client-id').value);
    formData.append('codigo', prodCodeVal);
    formData.append('nombre', document.getElementById('prod-name').value);
    formData.append('categoria', document.getElementById('prod-category').value);
    formData.append('precio', document.getElementById('prod-price').value);
    formData.append('precio_mayor', parsedWholesale !== null ? String(parsedWholesale) : '');
    formData.append('modalidad_mayor', modalidad_mayor);
    formData.append('minimo_mayor', minimo_mayor !== null ? String(minimo_mayor) : '');
    formData.append('inventario', document.getElementById('prod-stock').value);
    formData.append('mostrar_stock', mostrarStock ? 'true' : 'false');
    formData.append('descripcion', document.getElementById('prod-description').value);
    formData.append('imagenes', JSON.stringify(orderedImageEntries));
    filesToUpload.forEach((f) => {
      formData.append('imagenes', f);
    });
  } else {
    headers['Content-Type'] = 'application/json';
    formData = JSON.stringify({
      cliente_id: parseInt(document.getElementById('prod-client-id').value, 10),
      codigo: prodCodeVal,
      nombre: document.getElementById('prod-name').value,
      categoria: document.getElementById('prod-category').value,
      precio: parseFloat(document.getElementById('prod-price').value),
      precio_mayor: parsedWholesale,
      modalidad_mayor,
      minimo_mayor,
      inventario: parseInt(document.getElementById('prod-stock').value, 10),
      mostrar_stock: mostrarStock,
      descripcion: document.getElementById('prod-description').value,
      imagen_url: orderedImageEntries[0] || '',
      imagenes: orderedImageEntries
    });
  }

  const endpoint = isEditing ? `/api/products/${id}` : '/api/products';
  const method = isEditing ? 'PUT' : 'POST';

  try {
    const res = await fetch(endpoint, { method, headers, body: formData });
    const result = await res.json();

    if (result.success) {
      showToast(isEditing ? 'Producto actualizado con éxito.' : 'Producto creado exitosamente.');
      closeProductForm();
      await loadClients();
      loadProducts();
      loadStats();
      loadCategories();
    } else {
      showToast(result.error || 'Error al guardar producto.', 'error');
    }
  } catch (err) {
    showToast('Error de conexión al guardar producto.', 'error');
  }
}

// Modal Cliente (Crear / Editar)
function openClientForm(mode, client = null) {
  const form = document.getElementById('client-form');
  form.reset();

  const title = document.getElementById('client-modal-title');
  const preview = document.getElementById('client-link-preview');
  const logoPreview = document.getElementById('client-logo-preview');
  const logoPlaceholder = document.getElementById('client-logo-placeholder');
  const coverPreview = document.getElementById('client-cover-preview');
  const coverPlaceholder = document.getElementById('client-cover-placeholder');
  const currencyPresetSelect = document.getElementById('client-currency-preset');
  const customCurrencyGroup = document.getElementById('custom-currency-group');
  const currencySymbolInput = document.getElementById('client-currency-symbol');
  const currencyCodeInput = document.getElementById('client-currency-code');

  if (mode === 'edit' && client) {
    adminState.activeEditingClientId = client.id;
    title.textContent = `Editar Catálogo de: ${client.nombre}`;
    document.getElementById('client-form-id').value = client.id;
    document.getElementById('client-name').value = client.nombre;
    document.getElementById('client-slug').value = client.slug;
    document.getElementById('client-whatsapp').value = client.telefono_whatsapp || '';
    document.getElementById('client-email').value = client.email || '';
    document.getElementById('client-desc').value = client.descripcion || '';
    document.getElementById('client-color').value = client.color_primario || '#4f46e5';
    document.getElementById('client-color-picker').value = client.color_primario || '#4f46e5';
    document.getElementById('client-logo-url').value = client.logo_url || '';
    document.getElementById('client-cover-url').value = client.portada_url || '';

    const feePeriodEl = document.getElementById('client-fee-period');
    const feeAmountEl = document.getElementById('client-fee-amount');
    const feeDueEl = document.getElementById('client-fee-due');
    if (feePeriodEl) feePeriodEl.value = client.cuota_frecuencia || 'mensual';
    if (feeAmountEl) {
      feeAmountEl.value =
        client.cuota_monto !== undefined && client.cuota_monto !== null && Number(client.cuota_monto) > 0
          ? client.cuota_monto
          : '';
    }
    if (feeDueEl) {
      feeDueEl.value =
        client.cuota_vencimiento ||
        (client.cuota_frecuencia === 'ninguna' ? '' : computeNextDueDateStr(client.cuota_frecuencia || 'mensual'));
    }

    // Configuración de moneda
    const clientCode = client.moneda_codigo || 'USD';
    const clientSymbol = client.moneda_simbolo || '$';
    const presetKey = `${clientCode}|${clientSymbol}`;
    const matchedOption = Array.from(currencyPresetSelect.options).find(opt => opt.value === presetKey);

    if (matchedOption) {
      currencyPresetSelect.value = presetKey;
      customCurrencyGroup.style.display = 'none';
      currencySymbolInput.value = clientSymbol;
      currencyCodeInput.value = clientCode;
    } else {
      currencyPresetSelect.value = 'CUSTOM';
      customCurrencyGroup.style.display = 'block';
      currencySymbolInput.value = clientSymbol;
      currencyCodeInput.value = clientCode;
    }

    if (client.logo_url && client.logo_url.trim() !== '') {
      logoPreview.src = client.logo_url;
      logoPreview.style.display = 'block';
      logoPlaceholder.style.display = 'none';
    } else {
      logoPreview.style.display = 'none';
      logoPlaceholder.style.display = 'inline';
    }

    if (client.portada_url && client.portada_url.trim() !== '') {
      coverPreview.src = client.portada_url;
      coverPreview.style.display = 'block';
      coverPlaceholder.style.display = 'none';
    } else {
      coverPreview.style.display = 'none';
      coverPlaceholder.style.display = 'inline';
    }

    preview.textContent = `${window.location.origin}/c/${client.slug}`;
  } else {
    adminState.activeEditingClientId = null;
    title.textContent = 'Generar Nuevo Catálogo de Cliente';
    document.getElementById('client-form-id').value = '';
    document.getElementById('client-color').value = '#4f46e5';
    document.getElementById('client-color-picker').value = '#4f46e5';
    document.getElementById('client-logo-url').value = '';
    document.getElementById('client-cover-url').value = '';
    const feePeriodEl = document.getElementById('client-fee-period');
    const feeAmountEl = document.getElementById('client-fee-amount');
    const feeDueEl = document.getElementById('client-fee-due');
    if (feePeriodEl) feePeriodEl.value = 'mensual';
    if (feeAmountEl) feeAmountEl.value = '';
    if (feeDueEl) feeDueEl.value = computeNextDueDateStr('mensual');
    currencyPresetSelect.value = 'USD|$';
    customCurrencyGroup.style.display = 'none';
    currencySymbolInput.value = '$';
    currencyCodeInput.value = 'USD';
    logoPreview.style.display = 'none';
    logoPlaceholder.style.display = 'inline';
    coverPreview.style.display = 'none';
    coverPlaceholder.style.display = 'inline';
    preview.textContent = `${window.location.origin}/c/tu-catalogo`;
  }

  clientFormModal.classList.add('active');
}

function closeClientForm() {
  clientFormModal.classList.remove('active');
  adminState.activeEditingClientId = null;
}

function editClient(id) {
  const c = adminState.clients.find(item => item.id === id);
  if (c) openClientForm('edit', c);
}

async function handleClientFormSubmit(e) {
  e.preventDefault();
  const id = adminState.activeEditingClientId;
  const isEditing = Boolean(id);

  const logoFile = document.getElementById('client-logo-file').files[0];
  const coverFile = document.getElementById('client-cover-file').files[0];

  const currencyPreset = document.getElementById('client-currency-preset').value;
  let moneda_codigo = 'USD';
  let moneda_simbolo = '$';

  if (currencyPreset === 'CUSTOM') {
    moneda_simbolo = document.getElementById('client-currency-symbol').value.trim() || '$';
    moneda_codigo = document.getElementById('client-currency-code').value.trim().toUpperCase() || 'USD';
  } else {
    const parts = currencyPreset.split('|');
    moneda_codigo = parts[0] || 'USD';
    moneda_simbolo = parts[1] || '$';
  }

  const cuota_frecuencia = document.getElementById('client-fee-period')?.value || 'mensual';
  const rawFeeAmount = document.getElementById('client-fee-amount')?.value?.trim() || '';
  const cuota_monto =
    rawFeeAmount !== '' && !isNaN(Number(rawFeeAmount)) && Number(rawFeeAmount) >= 0
      ? parseFloat(rawFeeAmount)
      : 0;
  const cuota_vencimiento =
    cuota_frecuencia === 'ninguna'
      ? ''
      : (document.getElementById('client-fee-due')?.value?.trim() || '');

  let body;
  let headers = { 'Authorization': `Bearer ${adminState.token}` };

  if (logoFile || coverFile) {
    body = new FormData();
    body.append('nombre', document.getElementById('client-name').value.trim());
    body.append('slug', document.getElementById('client-slug').value.trim());
    body.append('telefono_whatsapp', document.getElementById('client-whatsapp').value.trim());
    body.append('email', document.getElementById('client-email').value.trim());
    body.append('descripcion', document.getElementById('client-desc').value.trim());
    body.append('color_primario', document.getElementById('client-color').value.trim());
    body.append('moneda_simbolo', moneda_simbolo);
    body.append('moneda_codigo', moneda_codigo);
    body.append('cuota_frecuencia', cuota_frecuencia);
    body.append('cuota_monto', String(cuota_monto));
    body.append('cuota_vencimiento', cuota_vencimiento);
    body.append('logo_url', document.getElementById('client-logo-url').value.trim());
    body.append('portada_url', document.getElementById('client-cover-url').value.trim());
    if (logoFile) body.append('logo', logoFile);
    if (coverFile) body.append('portada', coverFile);
  } else {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify({
      nombre: document.getElementById('client-name').value.trim(),
      slug: document.getElementById('client-slug').value.trim(),
      telefono_whatsapp: document.getElementById('client-whatsapp').value.trim(),
      email: document.getElementById('client-email').value.trim(),
      descripcion: document.getElementById('client-desc').value.trim(),
      color_primario: document.getElementById('client-color').value.trim(),
      moneda_simbolo,
      moneda_codigo,
      cuota_frecuencia,
      cuota_monto,
      cuota_vencimiento,
      logo_url: document.getElementById('client-logo-url').value.trim(),
      portada_url: document.getElementById('client-cover-url').value.trim()
    });
  }

  const endpoint = isEditing ? `/api/admin/clientes/${id}` : '/api/admin/clientes';
  const method = isEditing ? 'PUT' : 'POST';

  try {
    const res = await fetch(endpoint, {
      method,
      headers,
      body
    });

    const result = await res.json();
    if (result.success) {
      showToast(isEditing ? 'Cliente y diseño de catálogo actualizados.' : `¡Catálogo '${result.data.nombre}' generado con éxito!`);
      closeClientForm();
      await loadClients();
      updateActiveCatalogLink();
    } else {
      showToast(result.error || 'Error al guardar cliente.', 'error');
    }
  } catch (err) {
    showToast('Error de red al guardar cliente.', 'error');
  }
}

// Modal de Confirmación de Eliminación (Unificado para Producto o Cliente)
function confirmDelete(type, id, fallbackTitle = '') {
  let title = fallbackTitle;
  if (!title) {
    if (type === 'client') {
      const found = adminState.clients.find(item => Number(item.id) === Number(id));
      title = found ? found.nombre : `#${id}`;
    } else {
      const found = adminState.products.find(item => Number(item.id) === Number(id));
      title = found ? found.nombre : `#${id}`;
    }
  }

  adminState.deleteTarget = { type, id: Number(id) };
  document.getElementById('delete-modal-title').textContent = type === 'client' ? 'Eliminar Catálogo de Cliente' : 'Eliminar Producto';
  document.getElementById('delete-item-heading').textContent = type === 'client' 
    ? '¿Estás seguro de eliminar este cliente y todo su catálogo?'
    : '¿Estás seguro de eliminar este producto del catálogo?';
  document.getElementById('delete-item-desc').textContent = type === 'client'
    ? 'Se eliminará el comercio y todos los productos vinculados a este enlace único.'
    : 'Esta acción removerá el ítem de forma permanente.';
  document.getElementById('delete-item-info').textContent = `${type === 'client' ? 'CLIENTE' : 'PRODUCTO'} #${id}: ${title}`;

  deleteModal.classList.add('active');
}

function closeDeleteModal() {
  deleteModal.classList.remove('active');
  adminState.deleteTarget = null;
}

async function executeDelete() {
  if (!adminState.deleteTarget) return;
  const { type, id, ids } = adminState.deleteTarget;
  const confirmBtn = document.getElementById('confirm-delete-btn');
  if (confirmBtn) {
    confirmBtn.disabled = true;
    confirmBtn.textContent = 'Eliminando...';
  }

  const isBulkProducts = type === 'products-bulk';
  const endpoint = isBulkProducts
    ? '/api/products/bulk-delete'
    : type === 'client'
      ? `/api/admin/clientes/${id}`
      : `/api/products/${id}`;

  const fetchOptions = isBulkProducts
    ? {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${adminState.token}`
        },
        body: JSON.stringify({ ids })
      }
    : {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${adminState.token}` }
      };

  try {
    const res = await fetch(endpoint, fetchOptions);
    const result = await res.json();

    if (res.ok && result.success) {
      if (isBulkProducts) {
        (ids || []).forEach((deletedId) => adminState.selectedProductIds.delete(Number(deletedId)));
        showToast(result.message || `${(ids || []).length} artículos eliminados.`);
      } else if (type === 'client') {
        if (String(adminState.activeClientId) === String(id)) {
          adminState.activeClientId = 'all';
          localStorage.setItem('admin_active_client_id', 'all');
        }
        adminState.selectedProductIds.clear();
        showToast('Cliente y catálogo eliminados.');
      } else {
        adminState.selectedProductIds.delete(Number(id));
        showToast('Producto eliminado.');
      }
      closeDeleteModal();
      await loadClients();
      if (adminState.activeClientId && adminState.activeClientId !== 'all') {
        updateActiveCatalogLink();
        updateHeadings();
        loadProducts();
        loadStats();
        loadCategories();
      } else {
        switchTab('clients');
      }
    } else {
      showToast(result.error || 'No se pudo eliminar.', 'error');
    }
  } catch (err) {
    showToast('Error de red al eliminar.', 'error');
  } finally {
    if (confirmBtn) {
      confirmBtn.disabled = false;
      confirmBtn.textContent = 'Sí, Eliminar';
    }
  }
}

// ==========================================================
// EXPLORADOR DE CARPETAS E IMÁGENES EN SUPABASE STORAGE
// ==========================================================

function setupStorageExplorerListeners() {
  const upBtn = document.getElementById('storage-up-btn');
  const refreshBtn = document.getElementById('storage-refresh-btn');
  const searchInput = document.getElementById('storage-search-input');
  const bucketSelect = document.getElementById('storage-bucket-select');

  if (upBtn) {
    upBtn.addEventListener('click', () => {
      const current = adminState.storage.prefix || '';
      if (!current) return;
      const parent = current.includes('/') ? current.substring(0, current.lastIndexOf('/')) : '';
      loadStorageDirectory(parent);
    });
  }

  if (refreshBtn) {
    refreshBtn.addEventListener('click', () => {
      loadStorageDirectory(adminState.storage.prefix, adminState.storage.bucket);
    });
  }

  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      adminState.storage.searchQuery = e.target.value.trim();
      renderStorageExplorer();
    });
  }

  if (bucketSelect) {
    bucketSelect.addEventListener('change', (e) => {
      adminState.storage.bucket = e.target.value;
      adminState.storage.prefix = '';
      loadStorageDirectory('', e.target.value);
    });
  }
}

async function loadLocalImages() {
  try {
    const res = await fetch('/api/admin/storage?prefix=', {
      headers: { 'Authorization': `Bearer ${adminState.token}` }
    });
    const result = await res.json();
    if (result.success) {
      adminState.storage.bucket = result.bucket || 'productos';
      adminState.storage.buckets = result.buckets || [];
      adminState.storage.rootFolders = result.rootFolders || [];
    }
  } catch (err) {}
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getSuggestedStoreFolderName() {
  let clientObj = null;
  if (adminState.galleryTarget === 'product') {
    const selectedId = document.getElementById('prod-client-id')?.value;
    clientObj = adminState.clients.find((c) => String(c.id) === String(selectedId));
  } else if (adminState.galleryTarget === 'client-logo' || adminState.galleryTarget === 'client-cover') {
    const formName = document.getElementById('client-name')?.value?.trim();
    const formSlug = document.getElementById('client-slug')?.value?.trim();
    if (formName || formSlug) {
      clientObj = { nombre: formName || '', slug: formSlug || '' };
    }
  } else if (adminState.galleryTarget === 'bulk-row') {
    const bulkClientId = document.getElementById('bulk-client-id')?.value;
    clientObj = adminState.clients.find((c) => String(c.id) === String(bulkClientId));
  } else if (adminState.activeClientId !== 'all') {
    clientObj = adminState.clients.find((c) => String(c.id) === String(adminState.activeClientId));
  }

  if (!clientObj) return null;

  const norm = (s) =>
    String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]/g, '');

  const targetName = norm(clientObj.nombre);
  const targetSlug = norm(clientObj.slug);

  const match = (adminState.storage.rootFolders || []).find((f) => {
    const fn = norm(f.name);
    return fn && (fn === targetName || fn === targetSlug || targetName.includes(fn) || fn.includes(targetName));
  });

  return match ? match.path : null;
}

async function openGalleryModal(selectMode = false, target = 'product') {
  adminState.galleryTarget = target;
  adminState.storage.selectMode = Boolean(selectMode);
  adminState.storage.searchQuery = '';

  const searchInput = document.getElementById('storage-search-input');
  if (searchInput) searchInput.value = '';

  const titleEl = document.getElementById('gallery-modal-title');
  if (titleEl) {
    if (selectMode && target === 'product') {
      titleEl.textContent = '🗂️ Seleccionar Imagen del Producto (Storage)';
    } else if (selectMode && target === 'client-logo') {
      titleEl.textContent = '🗂️ Seleccionar Logotipo desde Storage';
    } else if (selectMode && target === 'client-cover') {
      titleEl.textContent = '🗂️ Seleccionar Foto de Portada desde Storage';
    } else {
      titleEl.textContent = '🗂️ Explorador de Carpetas e Imágenes en Storage';
    }
  }

  galleryModal.classList.add('active');
  await loadStorageDirectory(adminState.storage.prefix, adminState.storage.bucket);
}

async function loadStorageDirectory(prefix = '', bucket = adminState.storage.bucket) {
  const container = document.getElementById('gallery-grid');
  const statusBar = document.getElementById('storage-status-bar');
  adminState.storage.loading = true;

  if (container) {
    container.innerHTML = `
      <div style="grid-column: 1/-1; text-align: center; padding: 3rem 1rem; color: var(--text-muted);">
        ⏳ Cargando carpetas e imágenes desde Supabase Storage...
      </div>
    `;
  }
  if (statusBar) statusBar.textContent = '';

  try {
    const params = new URLSearchParams({
      bucket: bucket || 'productos',
      prefix: prefix || ''
    });

    const res = await fetch(`/api/admin/storage?${params.toString()}`, {
      headers: { 'Authorization': `Bearer ${adminState.token}` }
    });
    const result = await res.json();

    if (!res.ok || !result.success) {
      throw new Error(result.error || 'No se pudo consultar Supabase Storage.');
    }

    adminState.storage.bucket = result.bucket || 'productos';
    adminState.storage.buckets = result.buckets || [];
    adminState.storage.prefix = result.prefix || '';
    adminState.storage.breadcrumbs = result.breadcrumbs || [];
    adminState.storage.rootFolders = result.rootFolders || [];
    adminState.storage.folders = result.folders || [];
    adminState.storage.files = result.files || [];
    adminState.localImages = result.files || [];

    renderStorageExplorer();
  } catch (err) {
    if (container) {
      container.innerHTML = `
        <div style="grid-column: 1/-1; text-align: center; padding: 2.5rem 1rem; color: #ef4444;">
          ⚠️ ${escapeHtml(err.message || 'Error al cargar Storage')}
        </div>
      `;
    }
  } finally {
    adminState.storage.loading = false;
  }
}

function getCurrentlySelectedUrlForTarget() {
  if (adminState.galleryTarget === 'client-logo') {
    return document.getElementById('client-logo-url')?.value?.trim() || '';
  }
  if (adminState.galleryTarget === 'client-cover') {
    return document.getElementById('client-cover-url')?.value?.trim() || '';
  }
  if (adminState.galleryTarget === 'product') {
    return document.getElementById('prod-image-url')?.value?.trim() || '';
  }
  return '';
}

function renderStorageExplorer() {
  const { bucket, buckets, prefix, breadcrumbs, rootFolders, folders, files, searchQuery, selectMode } = adminState.storage;
  const upBtn = document.getElementById('storage-up-btn');
  const crumbsEl = document.getElementById('storage-breadcrumbs');
  const quickFoldersEl = document.getElementById('storage-quick-folders');
  const bucketSelect = document.getElementById('storage-bucket-select');
  const statusBar = document.getElementById('storage-status-bar');
  const container = document.getElementById('gallery-grid');

  // 1. Botón Volver
  if (upBtn) {
    upBtn.style.display = prefix ? 'inline-flex' : 'none';
  }

  // 2. Selector de Bucket (visible solo si hay más de 1 bucket)
  if (bucketSelect) {
    if (buckets && buckets.length > 1) {
      bucketSelect.style.display = 'inline-block';
      bucketSelect.innerHTML = buckets
        .map((b) => `<option value="${escapeHtml(b.name)}" ${b.name === bucket ? 'selected' : ''}>🗄️ ${escapeHtml(b.name)}</option>`)
        .join('');
    } else {
      bucketSelect.style.display = 'none';
    }
  }

  // 3. Breadcrumbs interactivos
  if (crumbsEl) {
    crumbsEl.innerHTML = '';
    (breadcrumbs || []).forEach((crumb, idx) => {
      if (idx > 0) {
        const sep = document.createElement('span');
        sep.textContent = '›';
        sep.style.color = 'var(--text-subtle)';
        sep.style.fontWeight = '700';
        crumbsEl.appendChild(sep);
      }

      const btn = document.createElement('button');
      btn.type = 'button';
      const isLast = idx === breadcrumbs.length - 1;
      btn.className = `storage-crumb-btn ${isLast ? 'active' : ''}`;
      btn.textContent = idx === 0 ? `🏠 ${crumb.label}` : `📁 ${crumb.label}`;
      btn.addEventListener('click', () => {
        if (!isLast) loadStorageDirectory(crumb.prefix);
      });
      crumbsEl.appendChild(btn);
    });
  }

  // 4. Barra rápida de carpetas por tienda (1 clic para saltar entre tiendas)
  const suggestedFolder = getSuggestedStoreFolderName();
  if (quickFoldersEl) {
    if (rootFolders && rootFolders.length > 0) {
      quickFoldersEl.style.display = 'flex';
      quickFoldersEl.innerHTML = '';

      const label = document.createElement('span');
      label.textContent = 'Tiendas / Carpetas:';
      label.style.fontSize = '0.78rem';
      label.style.fontWeight = '700';
      label.style.color = 'var(--text-muted)';
      quickFoldersEl.appendChild(label);

      const allPill = document.createElement('button');
      allPill.type = 'button';
      allPill.className = `storage-folder-pill ${prefix === '' ? 'active' : ''}`;
      allPill.textContent = '🏠 Todas';
      allPill.addEventListener('click', () => loadStorageDirectory(''));
      quickFoldersEl.appendChild(allPill);

      rootFolders.forEach((rf) => {
        const isActive = prefix === rf.path || prefix.startsWith(`${rf.path}/`);
        const isSuggested = suggestedFolder && suggestedFolder === rf.path;
        const pill = document.createElement('button');
        pill.type = 'button';
        pill.className = `storage-folder-pill ${isActive ? 'active' : ''}`;
        pill.textContent = `${isSuggested ? '⭐ ' : '📁 '}${rf.name}`;
        pill.addEventListener('click', () => loadStorageDirectory(rf.path));
        quickFoldersEl.appendChild(pill);
      });
    } else {
      quickFoldersEl.style.display = 'none';
    }
  }

  // 5. Filtrado local por búsqueda dentro del nivel actual
  const q = (searchQuery || '').toLowerCase();
  const visibleFolders = q
    ? folders.filter((f) => f.name.toLowerCase().includes(q))
    : folders;
  const visibleFiles = q
    ? files.filter((f) => f.name.toLowerCase().includes(q))
    : files;

  // 6. Barra de estado descriptiva
  if (statusBar) {
    if (!prefix) {
      statusBar.textContent =
        visibleFolders.length > 0 && visibleFiles.length === 0
          ? `Selecciona una carpeta de tienda para ver sus productos (${visibleFolders.length} carpeta${visibleFolders.length === 1 ? '' : 's'} disponible${visibleFolders.length === 1 ? '' : 's'}).`
          : `Mostrando raíz del bucket '${bucket}': ${visibleFolders.length} carpeta(s) y ${visibleFiles.length} imagen(es).`;
    } else {
      statusBar.textContent = `📂 Carpeta actual: ${prefix} — ${visibleFolders.length > 0 ? `${visibleFolders.length} subcarpeta(s), ` : ''}${visibleFiles.length} imagen${visibleFiles.length === 1 ? '' : 'es'} encontrada${visibleFiles.length === 1 ? '' : 's'}.`;
    }
  }

  // 7. Renderizado de Tarjetas de Carpetas + Tarjetas de Imágenes
  if (!container) return;
  container.innerHTML = '';

  if (visibleFolders.length === 0 && visibleFiles.length === 0) {
    container.innerHTML = `
      <div style="grid-column: 1/-1; text-align: center; padding: 3rem 1rem; background: var(--bg-surface-secondary); border-radius: var(--radius-md); border: 1px dashed var(--border-light); color: var(--text-muted);">
        <div style="font-size: 2.25rem; margin-bottom: 0.5rem;">📭</div>
        <div style="font-weight: 700; color: var(--text-main); margin-bottom: 0.25rem;">
          ${q ? 'No hay coincidencias con tu búsqueda en esta carpeta' : 'Esta carpeta aún no tiene imágenes'}
        </div>
        <div style="font-size: 0.8125rem;">
          ${prefix ? `Sube imágenes dentro de "${escapeHtml(prefix)}" en Supabase Storage y pulsa Actualizar.` : 'Crea carpetas por tienda o sube imágenes en el bucket de Supabase Storage.'}
        </div>
      </div>
    `;
    return;
  }

  // Renderizar carpetas primero
  visibleFolders.forEach((folder) => {
    const isSuggested = suggestedFolder && suggestedFolder === folder.path;
    const card = document.createElement('div');
    card.className = 'storage-folder-card';
    if (isSuggested) {
      card.style.borderColor = 'var(--primary)';
      card.style.background = '#eef2ff';
    }

    card.innerHTML = `
      <div style="font-size: 2.6rem; line-height: 1;">📁</div>
      <div style="font-weight: 800; font-size: 0.95rem; color: var(--text-main); word-break: break-word;">
        ${escapeHtml(folder.name)}
      </div>
      ${
        isSuggested
          ? '<span class="badge" style="background: var(--primary); color: #fff; font-size: 0.68rem;">⭐ Tienda seleccionada</span>'
          : '<span style="font-size: 0.75rem; color: var(--primary); font-weight: 600;">Abrir carpeta →</span>'
      }
    `;

    card.addEventListener('click', () => {
      loadStorageDirectory(folder.path);
    });

    container.appendChild(card);
  });

  // Renderizar archivos de imagen
  const currentSelectedUrl = getCurrentlySelectedUrlForTarget();
  const isProductMultiSelect =
    selectMode && (adminState.galleryTarget === 'product' || adminState.galleryTarget === 'bulk-row');
  const activeMultiImages =
    adminState.galleryTarget === 'bulk-row'
      ? (adminState.bulk.pickingRowIndex !== null && adminState.bulk.rows[adminState.bulk.pickingRowIndex]
          ? ensureBulkRowImages(adminState.bulk.rows[adminState.bulk.pickingRowIndex])
          : [])
      : adminState.productImages;
  const multiSelectBar = document.getElementById('gallery-multiselect-bar');
  const multiSelectText = document.getElementById('gallery-multiselect-text');
  const finishGalleryBtn = document.getElementById('btn-finish-gallery-select');

  if (multiSelectBar) {
    if (isProductMultiSelect) {
      multiSelectBar.style.display = 'flex';
      const count = activeMultiImages.length;
      const targetLabel =
        adminState.galleryTarget === 'bulk-row' && adminState.bulk.pickingRowIndex !== null
          ? `el producto #${adminState.bulk.pickingRowIndex + 1}`
          : 'este producto';
      if (multiSelectText) {
        multiSelectText.textContent =
          count > 0
            ? `✅ ${count} ${count === 1 ? 'imagen seleccionada' : 'imágenes seleccionadas'} para ${targetLabel}. Haz clic en más fotos para agregarlas o quitarlas.`
            : `Haz clic en una o varias imágenes para agregarlas a ${targetLabel}.`;
      }
      if (finishGalleryBtn) {
        finishGalleryBtn.textContent = `✅ Listo (${count} ${count === 1 ? 'imagen' : 'imágenes'})`;
      }
    } else {
      multiSelectBar.style.display = 'none';
    }
  }

  visibleFiles.forEach((img) => {
    const prodImgIdx = isProductMultiSelect
      ? activeMultiImages.findIndex((item) => item.url === img.url)
      : -1;
    const isSelected = isProductMultiSelect
      ? prodImgIdx !== -1
      : Boolean(currentSelectedUrl && currentSelectedUrl === img.url);

    const card = document.createElement('div');
    card.className = 'storage-file-card';
    if (isSelected) {
      card.style.borderColor = '#16a34a';
      card.style.boxShadow = '0 0 0 2px rgba(22, 163, 74, 0.18)';
    }

    const thumbWrap = document.createElement('div');
    thumbWrap.style.cssText =
      'aspect-ratio: 1/1; overflow: hidden; border-radius: var(--radius-sm); background: #fff; cursor: pointer; position: relative;';
    thumbWrap.title = selectMode
      ? isProductMultiSelect
        ? 'Haz clic para agregar o quitar esta imagen del producto'
        : 'Haz clic para elegir esta imagen'
      : img.filename;

    const imgEl = document.createElement('img');
    imgEl.src = img.url;
    imgEl.alt = img.filename;
    imgEl.loading = 'lazy';
    imgEl.style.cssText = 'width: 100%; height: 100%; object-fit: cover; display: block;';
    thumbWrap.appendChild(imgEl);

    if (isSelected) {
      const badge = document.createElement('span');
      badge.textContent = isProductMultiSelect
        ? prodImgIdx === 0
          ? '⭐ #1 Principal'
          : `✓ #${prodImgIdx + 1}`
        : '✓ Seleccionada';
      badge.style.cssText =
        'position: absolute; top: 6px; right: 6px; background: #16a34a; color: #fff; font-size: 0.68rem; font-weight: 700; padding: 2px 6px; border-radius: 999px;';
      thumbWrap.appendChild(badge);
    }

    thumbWrap.addEventListener('click', () => {
      if (selectMode) {
        selectGalleryImage(img.url, img.filename);
      } else {
        copyToClipboard(img.url);
      }
    });

    const nameEl = document.createElement('div');
    nameEl.style.cssText =
      'font-size: 0.75rem; color: var(--text-main); font-weight: 600; word-break: break-word; line-height: 1.25;';
    nameEl.textContent = img.filename;

    const footerEl = document.createElement('div');
    footerEl.style.cssText =
      'display: flex; justify-content: space-between; align-items: center; margin-top: auto; gap: 0.35rem;';

    const sizeEl = document.createElement('span');
    sizeEl.style.cssText = 'font-size: 0.7rem; color: var(--text-subtle);';
    sizeEl.textContent = `${img.sizeKb} KB`;

    const actionBtn = document.createElement('button');
    actionBtn.type = 'button';
    actionBtn.className = isProductMultiSelect && isSelected ? 'btn btn-secondary btn-sm' : 'btn btn-primary btn-sm';
    if (isProductMultiSelect && isSelected) {
      actionBtn.style.color = '#ef4444';
      actionBtn.style.borderColor = '#fecaca';
    }
    actionBtn.textContent = selectMode
      ? isProductMultiSelect
        ? isSelected
          ? '✕ Quitar'
          : '➕ Agregar'
        : 'Seleccionar'
      : 'Copiar URL';
    actionBtn.addEventListener('click', () => {
      if (selectMode) {
        selectGalleryImage(img.url, img.filename);
      } else {
        copyToClipboard(img.url);
      }
    });

    footerEl.appendChild(sizeEl);
    footerEl.appendChild(actionBtn);

    card.appendChild(thumbWrap);
    card.appendChild(nameEl);
    card.appendChild(footerEl);
    container.appendChild(card);
  });
}

function selectGalleryImage(url, filename = '') {
  if (adminState.galleryTarget === 'client-logo') {
    document.getElementById('client-logo-url').value = url;
    const preview = document.getElementById('client-logo-preview');
    preview.src = url;
    preview.style.display = 'block';
    document.getElementById('client-logo-placeholder').style.display = 'none';
    galleryModal.classList.remove('active');
    showToast('Logotipo seleccionado desde Storage.');
  } else if (adminState.galleryTarget === 'client-cover') {
    document.getElementById('client-cover-url').value = url;
    const preview = document.getElementById('client-cover-preview');
    preview.src = url;
    preview.style.display = 'block';
    document.getElementById('client-cover-placeholder').style.display = 'none';
    galleryModal.classList.remove('active');
    showToast('Portada seleccionada desde Storage.');
  } else if (adminState.galleryTarget === 'bulk-row') {
    const rowIdx = adminState.bulk.pickingRowIndex;
    if (rowIdx !== null && adminState.bulk.rows[rowIdx]) {
      const row = adminState.bulk.rows[rowIdx];
      const imgs = ensureBulkRowImages(row);
      const existingIdx = imgs.findIndex((item) => item.url === url);
      if (existingIdx !== -1) {
        imgs.splice(existingIdx, 1);
        showToast(`Imagen quitada del producto #${rowIdx + 1}.`);
      } else {
        imgs.push({
          id: `bulk_storage_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          url,
          previewUrl: url,
          file: null,
          name: filename || url.split('/').pop() || 'Storage'
        });
        showToast(`Imagen agregada al producto #${rowIdx + 1} (${imgs.length} foto${imgs.length === 1 ? '' : 's'}).`);
      }
      row.imagen_url = imgs[0] ? imgs[0].url || '' : '';
      renderBulkPreviewTable();
      renderStorageExplorer();
    }
  } else {
    // Selección múltiple para imágenes de un producto
    const existingIdx = adminState.productImages.findIndex((item) => item.url === url);
    if (existingIdx !== -1) {
      adminState.productImages.splice(existingIdx, 1);
      showToast('Imagen quitada del producto.');
    } else {
      adminState.productImages.push({
        id: `storage_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        url,
        previewUrl: url,
        file: null,
        name: filename || url.split('/').pop() || 'Storage'
      });
      showToast(`Imagen agregada (${adminState.productImages.length} en el producto).`);
    }
    renderProductImagesGallery();
    renderStorageExplorer();
  }
}

// ==========================================================
// SUBIDA DE VARIOS PRODUCTOS A LA VEZ (DIRECTA MULTI-FOTO + EXCEL/CSV)
// ==========================================================

const BULK_ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const BULK_MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10MB por foto

function createEmptyBulkRow(overrides = {}) {
  const row = {
    codigo: '',
    nombre: '',
    categoria: 'General',
    precio: 0,
    precio_mayor: null,
    modalidad_mayor: 'docena',
    minimo_mayor: null,
    inventario: 10,
    mostrar_stock: false,
    descripcion: '',
    imagen_url: '',
    images: [],
    ...overrides
  };
  ensureBulkRowImages(row);
  return row;
}

function ensureBulkRowImages(row) {
  if (!row) return [];
  if (!Array.isArray(row.images)) {
    row.images = [];
    const seen = new Set();
    const rawList = Array.isArray(row.imagenes) ? row.imagenes : [];
    rawList.forEach((url) => {
      const clean = String(url || '').trim();
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        row.images.push({
          id: `bulk_init_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          url: clean,
          previewUrl: clean,
          file: null,
          name: clean.split('/').pop() || 'Imagen'
        });
      }
    });
    const singleUrl = String(row.imagen_url || '').trim();
    if (singleUrl && !seen.has(singleUrl)) {
      seen.add(singleUrl);
      row.images.unshift({
        id: `bulk_init_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        url: singleUrl,
        previewUrl: singleUrl,
        file: null,
        name: singleUrl.split('/').pop() || 'Imagen'
      });
    }
  }
  row.imagen_url = row.images[0] ? row.images[0].url || '' : '';
  return row.images;
}

function normalizeBulkRow(raw = {}) {
  const row = createEmptyBulkRow({
    codigo: raw.codigo !== undefined && raw.codigo !== null ? String(raw.codigo).trim() : '',
    nombre: raw.nombre !== undefined && raw.nombre !== null ? String(raw.nombre) : '',
    categoria: raw.categoria && String(raw.categoria).trim() ? String(raw.categoria).trim() : 'General',
    precio: raw.precio !== undefined && raw.precio !== null && raw.precio !== '' ? Number(raw.precio) : 0,
    precio_mayor:
      raw.precio_mayor !== undefined && raw.precio_mayor !== null && raw.precio_mayor !== '' && Number(raw.precio_mayor) > 0
        ? Number(raw.precio_mayor)
        : null,
    modalidad_mayor: raw.modalidad_mayor === 'unidades' ? 'unidades' : 'docena',
    minimo_mayor:
      raw.minimo_mayor !== undefined && raw.minimo_mayor !== null && raw.minimo_mayor !== '' && Number(raw.minimo_mayor) >= 1
        ? Math.floor(Number(raw.minimo_mayor))
        : null,
    inventario:
      raw.inventario !== undefined && raw.inventario !== null && raw.inventario !== ''
        ? Math.max(0, parseInt(raw.inventario, 10) || 0)
        : 10,
    mostrar_stock: Boolean(raw.mostrar_stock),
    descripcion: raw.descripcion ? String(raw.descripcion) : '',
    imagen_url: raw.imagen_url ? String(raw.imagen_url).trim() : '',
    imagenes: Array.isArray(raw.imagenes) ? raw.imagenes : undefined,
    images: Array.isArray(raw.images) ? raw.images : undefined
  });
  ensureBulkRowImages(row);
  return row;
}

function isBulkRowCompletelyEmpty(row) {
  if (!row) return true;
  const imgs = ensureBulkRowImages(row);
  return (
    String(row.nombre || '').trim() === '' &&
    String(row.codigo || '').trim() === '' &&
    String(row.descripcion || '').trim() === '' &&
    imgs.length === 0 &&
    (!row.precio || Number(row.precio) === 0) &&
    !row.precio_mayor
  );
}

function revokeBulkRowPreviewUrls(row) {
  if (!row || !Array.isArray(row.images)) return;
  row.images.forEach((img) => {
    if (img && img.file && img.previewUrl && img.previewUrl.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(img.previewUrl);
      } catch (_) {}
    }
  });
}

function revokeAllBulkPreviewUrls() {
  (adminState.bulk.rows || []).forEach(revokeBulkRowPreviewUrls);
}

function cleanFilenameToProductName(filename = '') {
  return String(filename || '')
    .replace(/\.[^/.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function filterValidBulkImageFiles(fileList) {
  const valid = [];
  let rejectedType = 0;
  let rejectedSize = 0;

  Array.from(fileList || []).forEach((file) => {
    if (!file) return;
    if (!BULK_ALLOWED_IMAGE_TYPES.includes(file.type)) {
      rejectedType += 1;
      return;
    }
    if (file.size > BULK_MAX_IMAGE_BYTES) {
      rejectedSize += 1;
      return;
    }
    valid.push(file);
  });

  if (rejectedType > 0) {
    showToast(`${rejectedType} archivo(s) omitido(s): solo se admiten JPG, PNG, WEBP o GIF.`, 'error');
  }
  if (rejectedSize > 0) {
    showToast(`${rejectedSize} imagen(es) omitida(s): superan el límite de 10 MB.`, 'error');
  }

  return valid;
}

function buildLocalImageEntry(file) {
  return {
    id: `bulk_file_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    url: '',
    previewUrl: URL.createObjectURL(file),
    file,
    name: file.name || 'Foto'
  };
}

function findMatchingStorageFolderForClient(clientObj) {
  if (!clientObj) return '';
  const norm = (s) =>
    String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]/g, '');

  const targetName = norm(clientObj.nombre);
  const targetSlug = norm(clientObj.slug);

  const match = (adminState.storage.rootFolders || []).find((f) => {
    const fn = norm(f.name);
    return fn && (fn === targetName || fn === targetSlug || targetName.includes(fn) || fn.includes(targetName));
  });
  return match ? match.path : '';
}

function switchBulkModalTab(tabName = 'direct') {
  adminState.bulk.activeTab = tabName === 'file' ? 'file' : 'direct';
  const directBtn = document.getElementById('btn-bulk-tab-direct');
  const fileBtn = document.getElementById('btn-bulk-tab-file');
  const directPanel = document.getElementById('bulk-panel-direct');
  const filePanel = document.getElementById('bulk-panel-file');

  if (directBtn) directBtn.classList.toggle('active', adminState.bulk.activeTab === 'direct');
  if (fileBtn) fileBtn.classList.toggle('active', adminState.bulk.activeTab === 'file');
  if (directPanel) directPanel.style.display = adminState.bulk.activeTab === 'direct' ? 'block' : 'none';
  if (filePanel) filePanel.style.display = adminState.bulk.activeTab === 'file' ? 'block' : 'none';
}

function updateBulkTargetStoreBadge() {
  const selectEl = document.getElementById('bulk-client-id');
  const badgeEl = document.getElementById('bulk-target-store-badge');
  const submitBtn = document.getElementById('submit-bulk-btn');
  if (!selectEl || !badgeEl) return;

  const rows = adminState.bulk.rows || [];
  const totalPhotos = rows.reduce((acc, r) => acc + ensureBulkRowImages(r).length, 0);
  const client = adminState.clients.find((c) => String(c.id) === String(selectEl.value));

  if (client) {
    badgeEl.textContent = `🏪 Tienda destino: ${client.nombre} (${client.moneda_simbolo || '$'}) — ${rows.length} producto(s), ${totalPhotos} foto(s)`;
    if (submitBtn) {
      submitBtn.textContent =
        rows.length > 0
          ? `🚀 Guardar ${rows.length} Producto${rows.length === 1 ? '' : 's'} en ${client.nombre}`
          : `🚀 Guardar Productos en ${client.nombre}`;
    }
  } else {
    badgeEl.textContent = '';
  }
}

function addEmptyBulkRow(scrollIntoView = true) {
  const batchDefaults = readBulkBatchDefaults();
  const initialOverrides = {};
  if (batchDefaults.codigo) initialOverrides.codigo = batchDefaults.codigo;
  if (batchDefaults.categoria) initialOverrides.categoria = batchDefaults.categoria;
  if (batchDefaults.precio !== null) initialOverrides.precio = batchDefaults.precio;
  if (batchDefaults.precio_mayor !== null) initialOverrides.precio_mayor = batchDefaults.precio_mayor;
  if (batchDefaults.modalidad_mayor) initialOverrides.modalidad_mayor = batchDefaults.modalidad_mayor;
  if (batchDefaults.condicion_set) initialOverrides.minimo_mayor = batchDefaults.minimo_mayor;
  if (batchDefaults.inventario !== null) initialOverrides.inventario = batchDefaults.inventario;
  if (batchDefaults.mostrar_stock !== null) initialOverrides.mostrar_stock = batchDefaults.mostrar_stock;
  if (batchDefaults.descripcion) initialOverrides.descripcion = batchDefaults.descripcion;

  adminState.bulk.rows.push(createEmptyBulkRow(initialOverrides));
  renderBulkPreviewTable();

  if (scrollIntoView) {
    const listEl = document.getElementById('bulk-preview-list');
    if (listEl) {
      listEl.scrollTop = listEl.scrollHeight;
    }
  }
}

function createBulkRowsFromPhotos(fileList) {
  const validFiles = filterValidBulkImageFiles(fileList);
  if (validFiles.length === 0) return;

  if (adminState.bulk.rows.length === 1 && isBulkRowCompletelyEmpty(adminState.bulk.rows[0])) {
    revokeBulkRowPreviewUrls(adminState.bulk.rows[0]);
    adminState.bulk.rows = [];
  }

  const batchDefaults = readBulkBatchDefaults();
  const startIndex = adminState.bulk.rows.length;

  validFiles.forEach((file, idx) => {
    const cleanName = cleanFilenameToProductName(file.name) || `Producto ${startIndex + idx + 1}`;
    const imgEntry = buildLocalImageEntry(file);
    const row = createEmptyBulkRow({
      codigo: batchDefaults.codigo || '',
      nombre: cleanName,
      categoria: batchDefaults.categoria || 'General',
      precio: batchDefaults.precio !== null ? batchDefaults.precio : 0,
      precio_mayor: batchDefaults.precio_mayor !== null ? batchDefaults.precio_mayor : null,
      modalidad_mayor: batchDefaults.modalidad_mayor || 'docena',
      minimo_mayor: batchDefaults.condicion_set ? batchDefaults.minimo_mayor : null,
      inventario: batchDefaults.inventario !== null ? batchDefaults.inventario : 10,
      mostrar_stock: batchDefaults.mostrar_stock !== null ? batchDefaults.mostrar_stock : false,
      descripcion: batchDefaults.descripcion || '',
      images: [imgEntry]
    });
    adminState.bulk.rows.push(row);
  });

  renderBulkPreviewTable();
  showToast(`Se agregaron ${validFiles.length} producto(s) con sus fotos. Puedes añadir más fotos a cualquiera de ellos.`);
}

function addFilesToBulkRow(rowIndex, fileList) {
  const row = adminState.bulk.rows[rowIndex];
  if (!row) return;
  const validFiles = filterValidBulkImageFiles(fileList);
  if (validFiles.length === 0) return;

  const imgs = ensureBulkRowImages(row);
  validFiles.forEach((file) => {
    imgs.push(buildLocalImageEntry(file));
  });
  row.imagen_url = imgs[0] ? imgs[0].url || '' : '';

  renderBulkPreviewTable();
  showToast(
    `${validFiles.length} ${validFiles.length === 1 ? 'foto agregada' : 'fotos agregadas'} al producto #${rowIndex + 1} (total: ${imgs.length}).`
  );
}

function readBulkBatchDefaults() {
  const codigo = (document.getElementById('bulk-batch-codigo')?.value || '').trim();
  const categoria = (document.getElementById('bulk-batch-categoria')?.value || '').trim();
  const rawPrecio = (document.getElementById('bulk-batch-precio')?.value || '').trim();
  const rawMayor = (document.getElementById('bulk-batch-precio-mayor')?.value || '').trim();
  const modalidad = document.getElementById('bulk-batch-modalidad')?.value || '';
  const condicion = document.getElementById('bulk-batch-condicion')?.value || '';
  const rawInv = (document.getElementById('bulk-batch-inventario')?.value || '').trim();
  const rawShowStock = document.getElementById('bulk-batch-mostrar-stock')?.value || '';
  const descripcion = (document.getElementById('bulk-batch-descripcion')?.value || '').trim();

  const precio = rawPrecio !== '' && !isNaN(Number(rawPrecio)) && Number(rawPrecio) >= 0 ? Number(rawPrecio) : null;
  const precio_mayor = rawMayor !== '' && !isNaN(Number(rawMayor)) && Number(rawMayor) > 0 ? Number(rawMayor) : null;
  const inventario = rawInv !== '' && !isNaN(Number(rawInv)) && Number(rawInv) >= 0 ? Math.floor(Number(rawInv)) : null;
  const mostrar_stock = rawShowStock === 'true' ? true : rawShowStock === 'false' ? false : null;

  let condicion_set = false;
  let minimo_mayor = null;
  if (condicion === 'docena') {
    condicion_set = true;
    minimo_mayor = null;
  } else if (condicion && !isNaN(Number(condicion)) && Number(condicion) >= 1) {
    condicion_set = true;
    minimo_mayor = Math.floor(Number(condicion));
  }

  return {
    codigo,
    categoria,
    precio,
    precio_mayor,
    modalidad_mayor: modalidad || '',
    condicion_set,
    minimo_mayor,
    inventario,
    mostrar_stock,
    descripcion
  };
}

function clearBulkBatchInputs() {
  [
    'bulk-batch-codigo',
    'bulk-batch-categoria',
    'bulk-batch-precio',
    'bulk-batch-precio-mayor',
    'bulk-batch-modalidad',
    'bulk-batch-condicion',
    'bulk-batch-inventario',
    'bulk-batch-mostrar-stock',
    'bulk-batch-descripcion'
  ].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
}

function applyBulkBatchDefaults(onlyEmpty = false) {
  const rows = adminState.bulk.rows || [];
  if (rows.length === 0) {
    showToast('Agrega al menos un producto primero.', 'error');
    return;
  }

  const d = readBulkBatchDefaults();
  const hasAny =
    Boolean(d.codigo) ||
    Boolean(d.categoria) ||
    d.precio !== null ||
    d.precio_mayor !== null ||
    Boolean(d.modalidad_mayor) ||
    d.condicion_set ||
    d.inventario !== null ||
    d.mostrar_stock !== null ||
    Boolean(d.descripcion);

  if (!hasAny) {
    showToast('Completa al menos un campo en la barra de valores en lote para aplicarlo.', 'error');
    return;
  }

  rows.forEach((row) => {
    if (d.codigo && (!onlyEmpty || !String(row.codigo || '').trim())) {
      row.codigo = d.codigo;
    }
    if (d.categoria && (!onlyEmpty || !String(row.categoria || '').trim() || row.categoria === 'General')) {
      row.categoria = d.categoria;
    }
    if (d.precio !== null && (!onlyEmpty || !row.precio || Number(row.precio) === 0)) {
      row.precio = d.precio;
    }
    if (d.precio_mayor !== null && (!onlyEmpty || !row.precio_mayor)) {
      row.precio_mayor = d.precio_mayor;
    }
    if (d.modalidad_mayor && (!onlyEmpty || !row.modalidad_mayor)) {
      row.modalidad_mayor = d.modalidad_mayor;
    }
    if (d.condicion_set && (!onlyEmpty || row.minimo_mayor === null)) {
      row.minimo_mayor = d.minimo_mayor;
    }
    if (d.inventario !== null && (!onlyEmpty || row.inventario === null || row.inventario === undefined || row.inventario === '')) {
      row.inventario = d.inventario;
    }
    if (d.mostrar_stock !== null) {
      row.mostrar_stock = d.mostrar_stock;
    }
    if (d.descripcion && (!onlyEmpty || !String(row.descripcion || '').trim())) {
      row.descripcion = d.descripcion;
    }
  });

  renderBulkPreviewTable();
  showToast(
    onlyEmpty
      ? `Valores aplicados a los campos vacíos en ${rows.length} producto(s).`
      : `Valores comunes aplicados a todos los ${rows.length} producto(s).`
  );
}

function setupBulkUploadListeners() {
  if (!bulkUploadModal) return;

  const closeBtn = document.getElementById('close-bulk-modal');
  const cancelBtn = document.getElementById('cancel-bulk-btn');
  const switchFromProdBtn = document.getElementById('btn-switch-to-bulk');
  if (switchFromProdBtn) {
    switchFromProdBtn.addEventListener('click', () => {
      const selectedClient = document.getElementById('prod-client-id')?.value || null;
      closeProductForm();
      openBulkUploadModal(selectedClient);
    });
  }

  const clientSelect = document.getElementById('bulk-client-id');
  const folderSelect = document.getElementById('bulk-storage-folder');
  const fileInput = document.getElementById('bulk-file-input');
  const multiPhotosInput = document.getElementById('bulk-multi-photos-input');
  const rowPhotosInput = document.getElementById('bulk-row-photos-input');
  const dropzone = document.getElementById('bulk-multi-dropzone');
  const btnPhotosPerProduct = document.getElementById('btn-bulk-photos-per-product');
  const btnTabDirect = document.getElementById('btn-bulk-tab-direct');
  const btnTabFile = document.getElementById('btn-bulk-tab-file');
  const btnXlsxTpl = document.getElementById('btn-download-xlsx-template');
  const btnCsvTpl = document.getElementById('btn-download-csv-template');
  const btnFolderXlsx = document.getElementById('btn-download-folder-xlsx');
  const btnLoadFolderRows = document.getElementById('btn-load-folder-rows');
  const btnAddRow = document.getElementById('btn-add-bulk-row');
  const btnAddRowTop = document.getElementById('btn-add-bulk-row-top');
  const btnAddRowBottom = document.getElementById('btn-add-bulk-row-bottom');
  const btnClearRows = document.getElementById('btn-clear-bulk-rows');
  const btnApplyBatchAll = document.getElementById('btn-apply-batch-all');
  const btnApplyBatchEmpty = document.getElementById('btn-apply-batch-empty');
  const submitBtn = document.getElementById('submit-bulk-btn');

  if (closeBtn) closeBtn.addEventListener('click', closeBulkUploadModal);
  if (cancelBtn) cancelBtn.addEventListener('click', closeBulkUploadModal);

  if (btnTabDirect) btnTabDirect.addEventListener('click', () => switchBulkModalTab('direct'));
  if (btnTabFile) btnTabFile.addEventListener('click', () => switchBulkModalTab('file'));

  if (clientSelect) {
    clientSelect.addEventListener('change', () => {
      const client = adminState.clients.find((c) => String(c.id) === String(clientSelect.value));
      const matchedFolder = findMatchingStorageFolderForClient(client);
      if (folderSelect && matchedFolder) {
        folderSelect.value = matchedFolder;
      }
      updateBulkTargetStoreBadge();
    });
  }

  if (btnPhotosPerProduct && multiPhotosInput) {
    btnPhotosPerProduct.addEventListener('click', () => {
      multiPhotosInput.value = '';
      multiPhotosInput.click();
    });
  }

  if (multiPhotosInput) {
    multiPhotosInput.addEventListener('change', (e) => {
      if (e.target.files && e.target.files.length > 0) {
        createBulkRowsFromPhotos(e.target.files);
      }
      multiPhotosInput.value = '';
    });
  }

  if (rowPhotosInput) {
    rowPhotosInput.addEventListener('change', (e) => {
      const targetIdx = adminState.bulk.uploadingRowIndex;
      if (targetIdx !== null && e.target.files && e.target.files.length > 0) {
        addFilesToBulkRow(targetIdx, e.target.files);
      }
      rowPhotosInput.value = '';
      adminState.bulk.uploadingRowIndex = null;
    });
  }

  if (dropzone) {
    dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.classList.add('drag-over');
    });
    dropzone.addEventListener('dragleave', () => {
      dropzone.classList.remove('drag-over');
    });
    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('drag-over');
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        createBulkRowsFromPhotos(e.dataTransfer.files);
      }
    });
  }

  if (btnXlsxTpl) {
    btnXlsxTpl.addEventListener('click', () => {
      window.location.href = '/api/products/bulk/template?format=xlsx';
    });
  }

  if (btnCsvTpl) {
    btnCsvTpl.addEventListener('click', () => {
      window.location.href = '/api/products/bulk/template?format=csv';
    });
  }

  if (btnFolderXlsx) {
    btnFolderXlsx.addEventListener('click', () => {
      const folder = folderSelect ? folderSelect.value : '';
      if (!folder) {
        showToast('Selecciona primero la carpeta de fotos de la tienda en Storage.', 'error');
        return;
      }
      window.location.href = `/api/products/bulk/template?format=xlsx&prefill=true&folder=${encodeURIComponent(folder)}`;
    });
  }

  if (btnLoadFolderRows) {
    btnLoadFolderRows.addEventListener('click', loadFolderImagesAsBulkRows);
  }

  if (btnAddRow) btnAddRow.addEventListener('click', () => addEmptyBulkRow(true));
  if (btnAddRowTop) btnAddRowTop.addEventListener('click', () => addEmptyBulkRow(true));
  if (btnAddRowBottom) btnAddRowBottom.addEventListener('click', () => addEmptyBulkRow(true));

  if (btnApplyBatchAll) btnApplyBatchAll.addEventListener('click', () => applyBulkBatchDefaults(false));
  if (btnApplyBatchEmpty) btnApplyBatchEmpty.addEventListener('click', () => applyBulkBatchDefaults(true));

  if (btnClearRows) {
    btnClearRows.addEventListener('click', () => {
      revokeAllBulkPreviewUrls();
      adminState.bulk.rows = [];
      if (fileInput) fileInput.value = '';
      const statusEl = document.getElementById('bulk-file-status');
      if (statusEl) statusEl.textContent = 'Lista limpiada.';
      const progressEl = document.getElementById('bulk-upload-progress');
      if (progressEl) progressEl.textContent = '';
      renderBulkPreviewTable();
    });
  }

  if (fileInput) {
    fileInput.addEventListener('change', handleBulkFileChange);
  }

  if (submitBtn) {
    submitBtn.addEventListener('click', submitBulkProducts);
  }
}

async function openBulkUploadModal(preselectedClientId = null) {
  if (adminState.clients.length === 0) {
    showToast('Primero registra una tienda/cliente para poder cargarle productos.', 'error');
    switchTab('clients');
    openClientForm('create');
    return;
  }

  // Asegurar que la lista de carpetas raíz de Storage esté cargada
  if (!adminState.storage.rootFolders || adminState.storage.rootFolders.length === 0) {
    await loadLocalImages();
  }

  const clientSelect = document.getElementById('bulk-client-id');
  const folderSelect = document.getElementById('bulk-storage-folder');
  const fileInput = document.getElementById('bulk-file-input');
  const statusEl = document.getElementById('bulk-file-status');
  const progressEl = document.getElementById('bulk-upload-progress');

  const targetClientId =
    preselectedClientId !== null && preselectedClientId !== undefined
      ? String(preselectedClientId)
      : adminState.activeClientId !== 'all'
        ? String(adminState.activeClientId)
        : String(adminState.clients[0].id);

  if (clientSelect) {
    clientSelect.innerHTML = adminState.clients
      .map(
        (c) =>
          `<option value="${c.id}" ${String(c.id) === targetClientId ? 'selected' : ''}>🏪 ${escapeHtml(c.nombre)} (${escapeHtml(c.moneda_codigo || 'USD')} ${escapeHtml(c.moneda_simbolo || '$')})</option>`
      )
      .join('');
  }

  const selectedClient = adminState.clients.find((c) => String(c.id) === targetClientId) || adminState.clients[0];
  const matchedFolder = findMatchingStorageFolderForClient(selectedClient);

  if (folderSelect) {
    let folderOpts = '<option value="">-- Automática (subidas) --</option>';
    (adminState.storage.rootFolders || []).forEach((rf) => {
      folderOpts += `<option value="${escapeHtml(rf.path)}" ${rf.path === matchedFolder ? 'selected' : ''}>📁 ${escapeHtml(rf.name)}</option>`;
    });
    folderSelect.innerHTML = folderOpts;
  }

  if (fileInput) fileInput.value = '';
  if (statusEl) statusEl.textContent = 'Ningún archivo cargado aún.';
  if (progressEl) progressEl.textContent = '';

  revokeAllBulkPreviewUrls();
  clearBulkBatchInputs();
  switchBulkModalTab('direct');

  // Iniciar con 1 producto listo para llenar (si el usuario arrastra fotos o carga Excel, se reemplaza automáticamente)
  adminState.bulk.rows = [createEmptyBulkRow()];
  adminState.bulk.pickingRowIndex = null;
  adminState.bulk.uploadingRowIndex = null;
  renderBulkPreviewTable();
  updateBulkTargetStoreBadge();

  bulkUploadModal.classList.add('active');
}

function closeBulkUploadModal() {
  revokeAllBulkPreviewUrls();
  if (bulkUploadModal) {
    bulkUploadModal.classList.remove('active');
  }
}

async function handleBulkFileChange(e) {
  const file = e.target.files && e.target.files[0];
  if (!file) return;

  const statusEl = document.getElementById('bulk-file-status');
  const folderSelect = document.getElementById('bulk-storage-folder');
  const storageFolder = folderSelect ? folderSelect.value : '';

  if (statusEl) {
    statusEl.textContent = `⏳ Procesando "${file.name}"...`;
  }

  const formData = new FormData();
  formData.append('archivo', file);
  formData.append('storage_folder', storageFolder);

  try {
    const res = await fetch('/api/products/bulk/parse', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${adminState.token}`
      },
      body: formData
    });

    const result = await res.json();
    if (!res.ok || !result.success) {
      showToast(result.error || 'Error al analizar el archivo Excel/CSV.', 'error');
      if (statusEl) statusEl.textContent = '⚠️ Error al leer el archivo.';
      return;
    }

    revokeAllBulkPreviewUrls();
    adminState.bulk.rows = (result.data || []).map((r) => normalizeBulkRow(r));
    if (statusEl) {
      statusEl.textContent = `✅ "${file.name}" cargado (${adminState.bulk.rows.length} fila${adminState.bulk.rows.length === 1 ? '' : 's'})`;
    }
    renderBulkPreviewTable();
    showToast(`Se cargaron ${adminState.bulk.rows.length} productos en la lista.`);
  } catch (err) {
    showToast('Error de red al procesar el archivo.', 'error');
    if (statusEl) statusEl.textContent = '⚠️ Error de conexión.';
  }
}

async function loadFolderImagesAsBulkRows() {
  const folderSelect = document.getElementById('bulk-storage-folder');
  const folder = folderSelect ? folderSelect.value : '';
  const statusEl = document.getElementById('bulk-file-status');

  if (!folder) {
    showToast('Selecciona primero la carpeta de fotos de la tienda en Storage.', 'error');
    return;
  }

  if (statusEl) statusEl.textContent = `⏳ Cargando imágenes de la carpeta "${folder}"...`;

  try {
    const res = await fetch(`/api/admin/storage?prefix=${encodeURIComponent(folder)}`, {
      headers: { 'Authorization': `Bearer ${adminState.token}` }
    });
    const result = await res.json();
    if (!res.ok || !result.success) {
      showToast(result.error || 'No se pudo leer la carpeta de Storage.', 'error');
      return;
    }

    const files = result.files || [];
    if (files.length === 0) {
      showToast(`La carpeta "${folder}" no tiene imágenes aún.`, 'error');
      if (statusEl) statusEl.textContent = `La carpeta "${folder}" está vacía.`;
      return;
    }

    revokeAllBulkPreviewUrls();
    adminState.bulk.rows = files.map((f, idx) =>
      normalizeBulkRow({
        codigo: '',
        nombre: cleanFilenameToProductName(f.name) || `Producto ${idx + 1}`,
        categoria: 'General',
        precio: 0,
        precio_mayor: null,
        modalidad_mayor: 'docena',
        minimo_mayor: null,
        inventario: 10,
        mostrar_stock: false,
        descripcion: '',
        imagen_url: f.url,
        imagenes: [f.url]
      })
    );

    if (statusEl) {
      statusEl.textContent = `✅ ${files.length} foto(s) cargadas desde la carpeta "${folder}".`;
    }
    renderBulkPreviewTable();
    showToast(`Se cargaron ${files.length} fotos de "${folder}". Completa nombres y precios para guardar.`);
  } catch (err) {
    showToast('Error al cargar imágenes de la carpeta.', 'error');
  }
}

function renderBulkPreviewTable() {
  const container = document.getElementById('bulk-preview-container');
  const batchBar = document.getElementById('bulk-batch-defaults-bar');
  const listEl = document.getElementById('bulk-preview-list');
  const summaryEl = document.getElementById('bulk-preview-summary');
  const submitBtn = document.getElementById('submit-bulk-btn');
  const rows = adminState.bulk.rows || [];

  if (!container || !listEl) return;

  if (rows.length === 0) {
    container.style.display = 'none';
    if (batchBar) batchBar.style.display = 'none';
    listEl.innerHTML = '';
    if (submitBtn) submitBtn.disabled = true;
    updateBulkTargetStoreBadge();
    return;
  }

  container.style.display = 'block';
  if (batchBar) batchBar.style.display = 'block';

  const totalPhotos = rows.reduce((acc, r) => acc + ensureBulkRowImages(r).length, 0);
  if (summaryEl) {
    summaryEl.textContent = `Productos en este lote: ${rows.length} (${totalPhotos} ${totalPhotos === 1 ? 'foto' : 'fotos'} en total)`;
  }
  if (submitBtn) submitBtn.disabled = false;
  updateBulkTargetStoreBadge();

  listEl.innerHTML = rows
    .map((r, idx) => {
      const imgs = ensureBulkRowImages(r);
      const mayorVal = r.precio_mayor !== null && r.precio_mayor !== undefined && r.precio_mayor !== '' ? r.precio_mayor : '';
      const prefixVal = r.modalidad_mayor === 'docena' ? 'docena' : 'unidades';
      const hasMin = Number(r.minimo_mayor) >= 1;
      const minQty = hasMin ? Math.floor(Number(r.minimo_mayor)) : null;
      const isPresetMin = hasMin && ['3', '6', '12'].includes(String(minQty));
      const selectModeVal = !hasMin ? 'docena' : isPresetMin ? String(minQty) : 'custom';

      const photoThumbsHtml =
        imgs.length > 0
          ? `<div class="bulk-photo-strip">
              ${imgs
                .map((img, imgIdx) => {
                  const src = img.previewUrl || img.url || '';
                  const isCover = imgIdx === 0;
                  return `
                    <div class="bulk-photo-thumb ${isCover ? 'is-cover' : ''}" title="${escapeHtml(img.name || `Foto ${imgIdx + 1}`)}">
                      <img
                        src="${escapeHtml(src)}"
                        alt="Foto ${imgIdx + 1}"
                        onerror="this.src='https://placehold.co/80x80/e2e8f0/475569?text=IMG';"
                      />
                      <span class="bulk-photo-badge">${isCover ? '⭐ #1' : `#${imgIdx + 1}`}</span>
                      <div class="bulk-photo-actions">
                        ${
                          !isCover
                            ? `<button type="button" class="bulk-photo-btn" style="background: rgba(79,70,229,0.9); color: #fff;" onclick="setBulkRowCoverImage(${idx}, ${imgIdx})" title="Usar como portada (#1)">⭐</button>`
                            : ''
                        }
                        <button type="button" class="bulk-photo-btn" style="background: rgba(239,68,68,0.92); color: #fff;" onclick="removeBulkRowImage(${idx}, ${imgIdx})" title="Quitar foto">✕</button>
                      </div>
                    </div>
                  `;
                })
                .join('')}
            </div>`
          : `<div style="text-align: center; padding: 0.75rem 0.4rem; color: var(--text-muted); font-size: 0.74rem; line-height: 1.35;">
              <div style="font-size: 1.35rem; margin-bottom: 0.2rem;">🖼️</div>
              <div>Arrastra 1 o más fotos aquí o usa los botones de abajo</div>
            </div>`;

      return `
        <div
          class="bulk-product-card"
          id="bulk-product-card-${idx}"
          ondragover="handleBulkCardDragOver(event, ${idx})"
          ondragleave="handleBulkCardDragLeave(event, ${idx})"
          ondrop="handleBulkCardDrop(event, ${idx})"
        >
          <div class="bulk-product-card-header">
            <div style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;">
              <span class="badge" style="background: var(--primary); color: #fff; font-size: 0.75rem; font-weight: 800;">
                Producto #${idx + 1}
              </span>
              <span style="font-size: 0.76rem; color: var(--text-muted); font-weight: 600;">
                ${imgs.length === 0 ? 'Sin fotos aún' : `${imgs.length} ${imgs.length === 1 ? 'foto' : 'fotos'} (la #1 será la portada)`}
              </span>
            </div>

            <div style="display: flex; align-items: center; gap: 0.4rem;">
              <button type="button" class="btn btn-secondary btn-sm" style="font-size: 0.72rem; padding: 0.2rem 0.55rem;" onclick="duplicateBulkRow(${idx})" title="Duplicar los datos de este producto">
                📋 Duplicar
              </button>
              <button type="button" class="btn btn-outline btn-sm" style="color: #ef4444; font-size: 0.72rem; padding: 0.2rem 0.55rem;" onclick="removeBulkRow(${idx})" title="Eliminar este producto del lote">
                ✕ Quitar
              </button>
            </div>
          </div>

          <div class="bulk-product-card-body">
            <!-- Galería Multi-Foto del Producto -->
            <div class="bulk-photos-panel">
              ${photoThumbsHtml}
              <div style="display: flex; gap: 0.35rem; flex-wrap: wrap; margin-top: 0.15rem;">
                <button type="button" class="btn btn-primary btn-sm" style="flex: 1; font-size: 0.72rem; padding: 0.3rem 0.45rem; white-space: nowrap;" onclick="triggerBulkRowFilePicker(${idx})" title="Subir una o varias fotos desde tu PC o celular para este producto">
                  📤 + Fotos PC
                </button>
                <button type="button" class="btn btn-secondary btn-sm" style="flex: 1; font-size: 0.72rem; padding: 0.3rem 0.45rem; white-space: nowrap;" onclick="pickBulkRowImage(${idx})" title="Seleccionar una o varias fotos desde Supabase Storage">
                  🗂️ + Storage
                </button>
                <button type="button" class="btn btn-secondary btn-sm" style="font-size: 0.72rem; padding: 0.3rem 0.45rem;" onclick="addBulkRowImageUrl(${idx})" title="Pegar URL de imagen externa">
                  🔗
                </button>
              </div>
            </div>

            <!-- Campos del Producto -->
            <div class="bulk-fields-grid">
              <div style="grid-column: span 3;">
                <label class="bulk-field-label">Código / Grupo</label>
                <input
                  type="text"
                  class="form-control"
                  style="padding: 0.35rem 0.55rem; font-size: 0.8125rem; font-family: monospace;"
                  value="${escapeHtml(r.codigo || '')}"
                  placeholder="Ej: 8820"
                  oninput="updateBulkRowField(${idx}, 'codigo', this.value)"
                />
              </div>

              <div style="grid-column: span 6;">
                <label class="bulk-field-label">Nombre del Producto *</label>
                <input
                  type="text"
                  class="form-control"
                  style="padding: 0.35rem 0.55rem; font-size: 0.8125rem; font-weight: 600;"
                  value="${escapeHtml(r.nombre || '')}"
                  placeholder="Ej: Perforador de Flor 2 Pulgadas"
                  oninput="updateBulkRowField(${idx}, 'nombre', this.value)"
                />
              </div>

              <div style="grid-column: span 3;">
                <label class="bulk-field-label">Categoría</label>
                <input
                  type="text"
                  class="form-control"
                  list="category-options"
                  style="padding: 0.35rem 0.55rem; font-size: 0.8125rem;"
                  value="${escapeHtml(r.categoria || 'General')}"
                  placeholder="Categoría"
                  oninput="updateBulkRowField(${idx}, 'categoria', this.value)"
                />
              </div>

              <div style="grid-column: span 3;">
                <label class="bulk-field-label">Precio Detal *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  class="form-control"
                  style="padding: 0.35rem 0.55rem; font-size: 0.8125rem;"
                  value="${r.precio !== undefined && r.precio !== null ? r.precio : 0}"
                  oninput="updateBulkRowField(${idx}, 'precio', this.value)"
                />
              </div>

              <div style="grid-column: span 6;">
                <label class="bulk-field-label">Precio al Mayor y Condición (Opcional)</label>
                <div style="display: flex; gap: 0.3rem; align-items: center; flex-wrap: nowrap;">
                  <select
                    class="form-select"
                    style="padding: 0.35rem 1.2rem 0.35rem 0.4rem; font-size: 0.74rem; font-weight: 700; width: 92px; flex-shrink: 0;"
                    title="Etiqueta: Al mayor o Docena"
                    onchange="updateBulkRowField(${idx}, 'modalidad_mayor', this.value)"
                  >
                    <option value="unidades" ${prefixVal === 'unidades' ? 'selected' : ''}>Al mayor</option>
                    <option value="docena" ${prefixVal === 'docena' ? 'selected' : ''}>Docena</option>
                  </select>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    class="form-control"
                    style="padding: 0.35rem 0.45rem; font-size: 0.8125rem; width: 82px; flex-shrink: 0;"
                    value="${mayorVal}"
                    placeholder="Precio"
                    oninput="updateBulkRowField(${idx}, 'precio_mayor', this.value)"
                  />
                  <select
                    class="form-select"
                    style="padding: 0.35rem 1.2rem 0.35rem 0.4rem; font-size: 0.74rem; flex: 1; min-width: 96px;"
                    onchange="updateBulkRowWholesaleType(${idx}, this.value)"
                  >
                    <option value="6" ${selectModeVal === '6' ? 'selected' : ''}>≥ 6 unid.</option>
                    <option value="3" ${selectModeVal === '3' ? 'selected' : ''}>≥ 3 unid.</option>
                    <option value="12" ${selectModeVal === '12' ? 'selected' : ''}>≥ 12 unid.</option>
                    <option value="docena" ${selectModeVal === 'docena' ? 'selected' : ''}>(docena)</option>
                    <option value="custom" ${selectModeVal === 'custom' ? 'selected' : ''}>≥ X unid.</option>
                  </select>
                  <input
                    type="number"
                    step="1"
                    min="1"
                    class="form-control"
                    style="display: ${selectModeVal === 'custom' ? 'block' : 'none'}; width: 52px; padding: 0.35rem 0.3rem; font-size: 0.76rem; text-align: center; flex-shrink: 0;"
                    value="${minQty || 3}"
                    title="Cantidad mínima de unidades"
                    oninput="updateBulkRowField(${idx}, 'minimo_mayor', this.value)"
                  />
                </div>
              </div>

              <div style="grid-column: span 3;">
                <label class="bulk-field-label">Stock / Inventario</label>
                <div style="display: flex; align-items: center; gap: 0.4rem;">
                  <input
                    type="number"
                    step="1"
                    min="0"
                    class="form-control"
                    style="padding: 0.35rem 0.5rem; font-size: 0.8125rem; width: 82px;"
                    value="${r.inventario !== undefined && r.inventario !== null ? r.inventario : 10}"
                    oninput="updateBulkRowField(${idx}, 'inventario', this.value)"
                  />
                  <label style="display: inline-flex; align-items: center; gap: 0.25rem; font-size: 0.72rem; color: var(--text-muted); cursor: pointer; white-space: nowrap;" title="Mostrar cantidad de stock al cliente público">
                    <input
                      type="checkbox"
                      ${r.mostrar_stock ? 'checked' : ''}
                      onchange="updateBulkRowField(${idx}, 'mostrar_stock', this.checked)"
                    />
                    Visible
                  </label>
                </div>
              </div>

              <div style="grid-column: span 12;">
                <label class="bulk-field-label">Descripción (Opcional)</label>
                <input
                  type="text"
                  class="form-control"
                  style="padding: 0.35rem 0.55rem; font-size: 0.8125rem;"
                  value="${escapeHtml(r.descripcion || '')}"
                  placeholder="Detalles, medidas, material..."
                  oninput="updateBulkRowField(${idx}, 'descripcion', this.value)"
                />
              </div>
            </div>
          </div>
        </div>
      `;
    })
    .join('');
}

function handleBulkCardDragOver(event, rowIndex) {
  event.preventDefault();
  const card = document.getElementById(`bulk-product-card-${rowIndex}`);
  if (card) card.classList.add('drag-over');
}

function handleBulkCardDragLeave(event, rowIndex) {
  const card = document.getElementById(`bulk-product-card-${rowIndex}`);
  if (card) card.classList.remove('drag-over');
}

function handleBulkCardDrop(event, rowIndex) {
  event.preventDefault();
  const card = document.getElementById(`bulk-product-card-${rowIndex}`);
  if (card) card.classList.remove('drag-over');
  if (event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files.length > 0) {
    addFilesToBulkRow(rowIndex, event.dataTransfer.files);
  }
}

function triggerBulkRowFilePicker(rowIndex) {
  const input = document.getElementById('bulk-row-photos-input');
  if (!input) return;
  adminState.bulk.uploadingRowIndex = rowIndex;
  input.value = '';
  input.click();
}

function addBulkRowImageUrl(rowIndex) {
  const row = adminState.bulk.rows[rowIndex];
  if (!row) return;
  const pasted = prompt(`Pega la URL de la imagen para el Producto #${rowIndex + 1}:`);
  const cleanUrl = String(pasted || '').trim();
  if (!cleanUrl) return;
  const imgs = ensureBulkRowImages(row);
  if (imgs.some((item) => item.url === cleanUrl)) {
    showToast('Esa imagen ya está en este producto.', 'error');
    return;
  }
  imgs.push({
    id: `bulk_url_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    url: cleanUrl,
    previewUrl: cleanUrl,
    file: null,
    name: cleanUrl.split('/').pop() || 'URL'
  });
  row.imagen_url = imgs[0] ? imgs[0].url || '' : '';
  renderBulkPreviewTable();
  showToast(`Imagen agregada al producto #${rowIndex + 1}.`);
}

function setBulkRowCoverImage(rowIndex, imgIndex) {
  const row = adminState.bulk.rows[rowIndex];
  if (!row) return;
  const imgs = ensureBulkRowImages(row);
  if (imgIndex <= 0 || imgIndex >= imgs.length) return;
  const [selected] = imgs.splice(imgIndex, 1);
  imgs.unshift(selected);
  row.imagen_url = imgs[0] ? imgs[0].url || '' : '';
  renderBulkPreviewTable();
  showToast('Imagen marcada como portada principal (#1).');
}

function removeBulkRowImage(rowIndex, imgIndex) {
  const row = adminState.bulk.rows[rowIndex];
  if (!row) return;
  const imgs = ensureBulkRowImages(row);
  const removed = imgs[imgIndex];
  if (removed && removed.file && removed.previewUrl && removed.previewUrl.startsWith('blob:')) {
    try {
      URL.revokeObjectURL(removed.previewUrl);
    } catch (_) {}
  }
  imgs.splice(imgIndex, 1);
  row.imagen_url = imgs[0] ? imgs[0].url || '' : '';
  renderBulkPreviewTable();
}

function duplicateBulkRow(rowIndex) {
  const src = adminState.bulk.rows[rowIndex];
  if (!src) return;
  const srcImgs = ensureBulkRowImages(src);
  // Solo copiar imágenes que ya tienen URL remota (los archivos locales nuevos no se duplican para evitar subir dos veces el mismo archivo innecesariamente)
  const clonedImages = srcImgs
    .filter((img) => img.url && !img.file)
    .map((img) => ({
      id: `bulk_dup_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      url: img.url,
      previewUrl: img.url,
      file: null,
      name: img.name
    }));

  const copy = createEmptyBulkRow({
    codigo: src.codigo || '',
    nombre: src.nombre ? `${src.nombre} (copia)` : '',
    categoria: src.categoria || 'General',
    precio: src.precio || 0,
    precio_mayor: src.precio_mayor ?? null,
    modalidad_mayor: src.modalidad_mayor || 'docena',
    minimo_mayor: src.minimo_mayor ?? null,
    inventario: src.inventario !== undefined ? src.inventario : 10,
    mostrar_stock: Boolean(src.mostrar_stock),
    descripcion: src.descripcion || '',
    images: clonedImages
  });

  adminState.bulk.rows.splice(rowIndex + 1, 0, copy);
  renderBulkPreviewTable();
  showToast(`Producto #${rowIndex + 1} duplicado.`);
}

function updateBulkRowWholesaleType(rowIndex, modeValue) {
  const row = adminState.bulk.rows[rowIndex];
  if (!row) return;
  if (modeValue === 'docena') {
    row.minimo_mayor = null;
  } else if (modeValue === 'custom') {
    if (!row.minimo_mayor || Number(row.minimo_mayor) < 1) {
      row.minimo_mayor = 4;
    }
  } else {
    row.minimo_mayor = parseInt(modeValue, 10) || 6;
  }
  renderBulkPreviewTable();
}

function updateBulkRowField(rowIndex, field, value) {
  const row = adminState.bulk.rows[rowIndex];
  if (!row) return;
  if (field === 'precio') {
    row.precio = value === '' ? 0 : parseFloat(value);
  } else if (field === 'precio_mayor') {
    row.precio_mayor = value === '' || Number(value) <= 0 ? null : parseFloat(value);
  } else if (field === 'modalidad_mayor') {
    row.modalidad_mayor = value === 'docena' ? 'docena' : 'unidades';
  } else if (field === 'minimo_mayor') {
    row.minimo_mayor = value === '' || Number(value) < 1 ? 1 : Math.floor(Number(value));
  } else if (field === 'inventario') {
    row.inventario = value === '' ? 0 : Math.max(0, parseInt(value, 10) || 0);
  } else if (field === 'mostrar_stock') {
    row.mostrar_stock = Boolean(value);
  } else {
    row[field] = value;
  }
}

function removeBulkRow(rowIndex) {
  const removed = adminState.bulk.rows[rowIndex];
  revokeBulkRowPreviewUrls(removed);
  adminState.bulk.rows.splice(rowIndex, 1);
  renderBulkPreviewTable();
}

function pickBulkRowImage(rowIndex) {
  adminState.bulk.pickingRowIndex = rowIndex;
  const folderSelect = document.getElementById('bulk-storage-folder');
  if (folderSelect && folderSelect.value) {
    adminState.storage.prefix = folderSelect.value;
  }
  openGalleryModal(true, 'bulk-row');
}

async function uploadPendingBulkImages(validRows, targetFolder, onProgress) {
  const pendingRefs = [];
  validRows.forEach((row) => {
    const imgs = ensureBulkRowImages(row);
    imgs.forEach((img) => {
      if (img && img.file && !img.url) {
        pendingRefs.push({ row, img });
      }
    });
  });

  if (pendingRefs.length === 0) return 0;

  const CHUNK_SIZE = 8;
  let uploadedCount = 0;

  for (let i = 0; i < pendingRefs.length; i += CHUNK_SIZE) {
    const chunk = pendingRefs.slice(i, i + CHUNK_SIZE);
    if (typeof onProgress === 'function') {
      onProgress(uploadedCount, pendingRefs.length);
    }

    const formData = new FormData();
    formData.append('folder', targetFolder);
    chunk.forEach(({ img }) => {
      formData.append('imagenes', img.file);
    });

    const res = await fetch('/api/admin/upload-image', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${adminState.token}`
      },
      body: formData
    });

    const result = await res.json();
    if (!res.ok || !result.success || !Array.isArray(result.urls) || result.urls.length !== chunk.length) {
      throw new Error(result.error || 'Error al subir una o más imágenes a Storage.');
    }

    chunk.forEach(({ row, img }, idx) => {
      const publicUrl = result.urls[idx];
      if (img.previewUrl && img.previewUrl.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(img.previewUrl);
        } catch (_) {}
      }
      img.url = publicUrl;
      img.previewUrl = publicUrl;
      img.file = null;
      const imgs = ensureBulkRowImages(row);
      row.imagen_url = imgs[0] ? imgs[0].url || '' : '';
    });

    uploadedCount += chunk.length;
    if (typeof onProgress === 'function') {
      onProgress(uploadedCount, pendingRefs.length);
    }
  }

  return uploadedCount;
}

async function submitBulkProducts() {
  const clientSelect = document.getElementById('bulk-client-id');
  const folderSelect = document.getElementById('bulk-storage-folder');
  const submitBtn = document.getElementById('submit-bulk-btn');
  const progressEl = document.getElementById('bulk-upload-progress');
  const cliente_id = clientSelect ? clientSelect.value : '';

  if (!cliente_id || cliente_id === 'all') {
    showToast('Selecciona la tienda específica a la que pertenecen estos productos.', 'error');
    return;
  }

  const allRows = adminState.bulk.rows || [];
  const unnamedWithData = [];
  allRows.forEach((r, idx) => {
    const hasName = String(r.nombre || '').trim() !== '';
    if (!hasName && !isBulkRowCompletelyEmpty(r)) {
      unnamedWithData.push(idx + 1);
    }
  });

  if (unnamedWithData.length > 0) {
    showToast(
      `Falta el nombre en el/los producto(s) #${unnamedWithData.join(', #')}. Complétalos o quítalos antes de guardar.`,
      'error'
    );
    return;
  }

  const validRows = allRows.filter((r) => r && String(r.nombre || '').trim() !== '');
  if (validRows.length === 0) {
    showToast('Agrega al menos un producto con nombre válido para guardar.', 'error');
    return;
  }

  const clientObj = adminState.clients.find((c) => String(c.id) === String(cliente_id));
  const selectedFolder = folderSelect ? String(folderSelect.value || '').trim() : '';
  const targetFolder =
    selectedFolder ||
    findMatchingStorageFolderForClient(clientObj) ||
    (clientObj && clientObj.slug ? clientObj.slug : 'subidas');

  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = '⏳ Preparando carga...';
  }
  if (progressEl) {
    progressEl.textContent = '';
  }

  try {
    // Paso 1: Subir todas las fotos locales pendientes (1, 2 o más por producto) en lotes seguros
    await uploadPendingBulkImages(validRows, targetFolder, (done, total) => {
      const msg = `⏳ Subiendo fotos (${done}/${total})...`;
      if (submitBtn) submitBtn.textContent = msg;
      if (progressEl) progressEl.textContent = `Subiendo imágenes a Storage/${targetFolder}: ${done} de ${total}`;
    });

    // Paso 2: Construir el payload final con TODAS las imágenes de cada producto en orden
    const payloadProducts = validRows.map((r) => {
      const urls = ensureBulkRowImages(r)
        .map((img) => String(img.url || '').trim())
        .filter(Boolean);
      return {
        codigo: String(r.codigo || '').trim(),
        nombre: String(r.nombre || '').trim(),
        categoria: String(r.categoria || 'General').trim() || 'General',
        precio: r.precio !== undefined && r.precio !== null && r.precio !== '' ? Number(r.precio) : 0,
        precio_mayor:
          r.precio_mayor !== undefined && r.precio_mayor !== null && r.precio_mayor !== '' && Number(r.precio_mayor) > 0
            ? Number(r.precio_mayor)
            : null,
        modalidad_mayor: r.modalidad_mayor === 'unidades' ? 'unidades' : 'docena',
        minimo_mayor:
          r.minimo_mayor !== undefined && r.minimo_mayor !== null && r.minimo_mayor !== '' && Number(r.minimo_mayor) >= 1
            ? Math.floor(Number(r.minimo_mayor))
            : null,
        inventario:
          r.inventario !== undefined && r.inventario !== null && r.inventario !== ''
            ? Math.max(0, parseInt(r.inventario, 10) || 0)
            : 10,
        mostrar_stock: Boolean(r.mostrar_stock),
        descripcion: String(r.descripcion || '').trim(),
        imagen_url: urls[0] || '',
        imagenes: urls
      };
    });

    if (submitBtn) {
      submitBtn.textContent = `⏳ Guardando ${payloadProducts.length} producto(s)...`;
    }
    if (progressEl) {
      progressEl.textContent = `Registrando ${payloadProducts.length} producto(s) en el catálogo...`;
    }

    const res = await fetch('/api/products/bulk', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${adminState.token}`
      },
      body: JSON.stringify({
        cliente_id: Number(cliente_id),
        products: payloadProducts
      })
    });

    const result = await res.json();
    if (res.ok && result.success) {
      showToast(result.message || `¡${result.count} productos guardados con éxito!`);
      closeBulkUploadModal();

      // Enfocar el panel en la tienda donde se acaban de subir los productos
      adminState.activeClientId = String(cliente_id);
      localStorage.setItem('admin_active_client_id', adminState.activeClientId);
      await loadClients();
      updateActiveCatalogLink();
      updateHeadings();
      await Promise.all([loadProducts(), loadStats(), loadCategories()]);
      switchTab('products');
    } else {
      showToast(result.error || 'No se pudo completar el guardado de productos.', 'error');
    }
  } catch (err) {
    showToast(err.message || 'Error de conexión durante la subida de productos.', 'error');
  } finally {
    if (progressEl) progressEl.textContent = '';
    if (submitBtn) {
      submitBtn.disabled = false;
      updateBulkTargetStoreBadge();
    }
  }
}

// Utilidad: Copiar al Portapapeles
function copyToClipboard(text) {
  navigator.clipboard.writeText(text).then(() => {
    showToast(`Enlace copiado al portapapeles: ${text}`);
  }).catch(() => {
    prompt('Copia este enlace único:', text);
  });
}

// Toast
function showToast(message, type = 'success') {
  const toast = document.createElement('div');
  toast.className = `toast ${type === 'error' ? 'toast-error' : 'toast-success'}`;
  toast.textContent = message;

  toastContainer.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 0.3s ease';
    setTimeout(() => toast.remove(), 300);
  }, 3200);
}
