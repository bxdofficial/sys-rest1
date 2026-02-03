// =============================================
// نظام كاشير المطعم - Restaurant POS System
// by Yousef Khames Elasuoty
// Designed by nawi
// =============================================

// State Management
const state = {
  user: null,
  token: localStorage.getItem('pos_token'),
  currentPage: 'login',
  cart: [],
  products: [],
  categories: [],
  orders: [],
  settings: {},
  currentShift: null,
  selectedCategory: null,
  notifications: [],
  lowStockAlerts: []
};

// API Helper
const api = {
  baseUrl: '/api',
  
  async request(endpoint, options = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (state.token) {
      headers['Authorization'] = `Bearer ${state.token}`;
    }
    
    try {
      const response = await fetch(`${this.baseUrl}${endpoint}`, {
        ...options,
        headers: { ...headers, ...options.headers }
      });
      
      const data = await response.json();
      
      if (!response.ok) {
        if (response.status === 401) {
          logout();
        }
        throw new Error(data.error || 'حدث خطأ');
      }
      
      return data;
    } catch (error) {
      console.error('API Error:', error);
      throw error;
    }
  },
  
  get(endpoint) { return this.request(endpoint); },
  post(endpoint, data) { return this.request(endpoint, { method: 'POST', body: JSON.stringify(data) }); },
  put(endpoint, data) { return this.request(endpoint, { method: 'PUT', body: JSON.stringify(data) }); },
  delete(endpoint) { return this.request(endpoint, { method: 'DELETE' }); }
};

// Utility Functions
const formatCurrency = (amount) => `${(amount || 0).toFixed(2)} ج.م`;
const formatDate = (date) => new Date(date).toLocaleDateString('ar-EG');
const formatDateTime = (date) => new Date(date).toLocaleString('ar-EG');
const formatTime = (date) => new Date(date).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });

function showToast(message, type = 'success') {
  const colors = { success: 'bg-green-500', error: 'bg-red-500', warning: 'bg-yellow-500', info: 'bg-blue-500' };
  const icons = { success: 'check-circle', error: 'times-circle', warning: 'exclamation-triangle', info: 'info-circle' };
  
  const toast = document.createElement('div');
  toast.className = `fixed top-4 left-4 ${colors[type]} text-white px-6 py-3 rounded-lg shadow-lg z-50 flex items-center gap-3 slide-in`;
  toast.innerHTML = `<i class="fas fa-${icons[type]}"></i><span>${message}</span>`;
  document.body.appendChild(toast);
  
  setTimeout(() => { toast.style.opacity = '0'; setTimeout(() => toast.remove(), 300); }, 3000);
}

function showModal(title, content, actions = []) {
  const modal = document.createElement('div');
  modal.className = 'fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4';
  modal.innerHTML = `
    <div class="bg-white rounded-2xl shadow-2xl max-w-lg w-full max-h-[90vh] overflow-hidden fade-in">
      <div class="bg-gradient-to-l from-primary to-secondary text-white p-4 flex justify-between items-center">
        <h3 class="text-xl font-bold">${title}</h3>
        <button onclick="this.closest('.fixed').remove()" class="hover:bg-white/20 p-2 rounded-lg transition">
          <i class="fas fa-times"></i>
        </button>
      </div>
      <div class="p-6 overflow-y-auto max-h-[60vh]">${content}</div>
      ${actions.length ? `<div class="p-4 border-t flex gap-3 justify-end">${actions.join('')}</div>` : ''}
    </div>
  `;
  document.body.appendChild(modal);
  modal.onclick = (e) => { if (e.target === modal) modal.remove(); };
  return modal;
}

// Authentication
async function login(email, password) {
  try {
    const data = await api.post('/auth/login', { email, password });
    state.token = data.token;
    state.user = data.user;
    localStorage.setItem('pos_token', data.token);
    localStorage.setItem('pos_user', JSON.stringify(data.user));
    showToast(`مرحباً ${data.user.name}!`);
    await initializeApp();
  } catch (error) {
    showToast(error.message, 'error');
  }
}

async function pinLogin(pin) {
  try {
    const data = await api.post('/auth/pin-login', { pin });
    state.token = data.token;
    state.user = data.user;
    localStorage.setItem('pos_token', data.token);
    localStorage.setItem('pos_user', JSON.stringify(data.user));
    showToast(`مرحباً ${data.user.name}!`);
    await initializeApp();
  } catch (error) {
    showToast(error.message, 'error');
  }
}

function logout() {
  state.token = null;
  state.user = null;
  state.cart = [];
  state.currentShift = null;
  localStorage.removeItem('pos_token');
  localStorage.removeItem('pos_user');
  renderApp();
}

function hasPermission(permission) {
  if (!state.user) return false;
  if (state.user.isOwner) return true;
  return state.user.permissions?.includes(permission);
}

// Initialize App
async function initializeApp() {
  try {
    // Load user from storage if exists
    if (!state.user && state.token) {
      const savedUser = localStorage.getItem('pos_user');
      if (savedUser) state.user = JSON.parse(savedUser);
    }
    
    if (state.token && state.user) {
      // Load initial data
      const [categories, products, settings, currentShift, alerts] = await Promise.all([
        api.get('/categories'),
        api.get('/products'),
        api.get('/settings'),
        api.get('/shifts/current').catch(() => null),
        api.get('/notifications/alerts').catch(() => ({ lowStock: [] }))
      ]);
      
      state.categories = categories;
      state.products = products;
      state.settings = settings;
      state.currentShift = currentShift;
      state.lowStockAlerts = alerts.lowStock || [];
      state.currentPage = 'pos';
    }
  } catch (error) {
    console.error('Init error:', error);
  }
  
  renderApp();
}

// Cart Functions
function addToCart(product, size = null) {
  const existingIndex = state.cart.findIndex(item => 
    item.product_id === product.id && item.size_id === (size?.id || null)
  );
  
  if (existingIndex > -1) {
    state.cart[existingIndex].quantity++;
    state.cart[existingIndex].total_price = state.cart[existingIndex].unit_price * state.cart[existingIndex].quantity;
  } else {
    const unitPrice = product.price + (size?.price_modifier || 0);
    state.cart.push({
      product_id: product.id,
      product_name: product.name,
      size_id: size?.id || null,
      size_name: size?.name || null,
      quantity: 1,
      unit_price: unitPrice,
      total_price: unitPrice,
      addons: [],
      notes: ''
    });
  }
  
  renderCart();
}

function updateCartItemQuantity(index, change) {
  state.cart[index].quantity += change;
  if (state.cart[index].quantity <= 0) {
    state.cart.splice(index, 1);
  } else {
    state.cart[index].total_price = state.cart[index].unit_price * state.cart[index].quantity;
  }
  renderCart();
}

function removeFromCart(index) {
  state.cart.splice(index, 1);
  renderCart();
}

function clearCart() {
  state.cart = [];
  renderCart();
}

function getCartTotal() {
  return state.cart.reduce((sum, item) => sum + item.total_price, 0);
}

// Render Functions
function renderApp() {
  const app = document.getElementById('app');
  
  if (!state.token || !state.user) {
    app.innerHTML = renderLoginPage();
  } else {
    app.innerHTML = renderMainLayout();
  }
}

function renderLoginPage() {
  return `
    <div class="min-h-screen gradient-bg flex items-center justify-center p-4">
      <div class="bg-white rounded-3xl shadow-2xl overflow-hidden w-full max-w-md">
        <div class="bg-gradient-to-l from-blue-600 to-indigo-700 p-8 text-white text-center">
          <div class="w-20 h-20 bg-white/20 rounded-full flex items-center justify-center mx-auto mb-4">
            <i class="fas fa-utensils text-4xl"></i>
          </div>
          <h1 class="text-2xl font-bold mb-2">نظام كاشير المطعم</h1>
          <p class="text-blue-100">سجل دخولك للمتابعة</p>
        </div>
        
        <div class="p-8">
          <div id="loginTabs" class="flex mb-6 bg-gray-100 rounded-xl p-1">
            <button onclick="showLoginTab('email')" id="emailTab" class="flex-1 py-2 rounded-lg bg-white shadow font-semibold transition">
              <i class="fas fa-envelope ml-2"></i>البريد
            </button>
            <button onclick="showLoginTab('pin')" id="pinTab" class="flex-1 py-2 rounded-lg font-semibold transition text-gray-500">
              <i class="fas fa-key ml-2"></i>رمز PIN
            </button>
          </div>
          
          <form id="emailLoginForm" onsubmit="handleEmailLogin(event)">
            <div class="space-y-4">
              <div>
                <label class="block text-gray-700 text-sm font-semibold mb-2">البريد الإلكتروني</label>
                <div class="relative">
                  <i class="fas fa-envelope absolute right-4 top-1/2 -translate-y-1/2 text-gray-400"></i>
                  <input type="email" id="loginEmail" required 
                    class="w-full pr-12 pl-4 py-3 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:outline-none transition"
                    placeholder="أدخل بريدك الإلكتروني">
                </div>
              </div>
              <div>
                <label class="block text-gray-700 text-sm font-semibold mb-2">كلمة المرور</label>
                <div class="relative">
                  <i class="fas fa-lock absolute right-4 top-1/2 -translate-y-1/2 text-gray-400"></i>
                  <input type="password" id="loginPassword" required 
                    class="w-full pr-12 pl-4 py-3 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:outline-none transition"
                    placeholder="أدخل كلمة المرور">
                </div>
              </div>
              <button type="submit" class="w-full bg-gradient-to-l from-blue-600 to-indigo-700 text-white py-3 rounded-xl font-bold hover:shadow-lg transition transform hover:scale-[1.02]">
                <i class="fas fa-sign-in-alt ml-2"></i>تسجيل الدخول
              </button>
            </div>
          </form>
          
          <form id="pinLoginForm" class="hidden" onsubmit="handlePinLogin(event)">
            <div class="space-y-4">
              <label class="block text-gray-700 text-sm font-semibold mb-2 text-center">أدخل رمز PIN</label>
              <div class="flex justify-center gap-3">
                ${[1,2,3,4].map((i) => `
                  <input type="password" maxlength="1" id="pin${i}" 
                    class="w-14 h-14 text-center text-2xl font-bold border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:outline-none transition"
                    oninput="handlePinInput(${i})" onkeydown="handlePinKeydown(event, ${i})">
                `).join('')}
              </div>
              <button type="submit" class="w-full bg-gradient-to-l from-blue-600 to-indigo-700 text-white py-3 rounded-xl font-bold hover:shadow-lg transition transform hover:scale-[1.02] mt-4">
                <i class="fas fa-sign-in-alt ml-2"></i>دخول
              </button>
            </div>
          </form>
        </div>
        
        <div class="bg-gray-50 p-4 text-center text-sm text-gray-500">
          <p>by <span class="font-semibold text-gray-700">Yousef Khames Elasuoty</span></p>
          <p>Designed by <span class="font-semibold text-indigo-600">nawi</span></p>
        </div>
      </div>
    </div>
  `;
}

function showLoginTab(tab) {
  document.getElementById('emailLoginForm').classList.toggle('hidden', tab !== 'email');
  document.getElementById('pinLoginForm').classList.toggle('hidden', tab !== 'pin');
  document.getElementById('emailTab').classList.toggle('bg-white', tab === 'email');
  document.getElementById('emailTab').classList.toggle('shadow', tab === 'email');
  document.getElementById('emailTab').classList.toggle('text-gray-500', tab !== 'email');
  document.getElementById('pinTab').classList.toggle('bg-white', tab === 'pin');
  document.getElementById('pinTab').classList.toggle('shadow', tab === 'pin');
  document.getElementById('pinTab').classList.toggle('text-gray-500', tab !== 'pin');
}

function handlePinInput(num) {
  const input = document.getElementById(`pin${num}`);
  if (input.value && num < 4) {
    document.getElementById(`pin${num + 1}`).focus();
  }
}

function handlePinKeydown(e, num) {
  if (e.key === 'Backspace' && !e.target.value && num > 1) {
    document.getElementById(`pin${num - 1}`).focus();
  }
}

async function handleEmailLogin(e) {
  e.preventDefault();
  const email = document.getElementById('loginEmail').value;
  const password = document.getElementById('loginPassword').value;
  await login(email, password);
}

async function handlePinLogin(e) {
  e.preventDefault();
  const pin = [1,2,3,4].map(i => document.getElementById(`pin${i}`).value).join('');
  if (pin.length === 4) {
    await pinLogin(pin);
  } else {
    showToast('أدخل رمز PIN كاملاً', 'error');
  }
}

function renderMainLayout() {
  return `
    <div class="flex h-screen bg-gray-100">
      ${renderSidebar()}
      <div class="flex-1 flex flex-col overflow-hidden">
        ${renderHeader()}
        <main class="flex-1 overflow-y-auto p-6" id="mainContent">
          ${renderCurrentPage()}
        </main>
      </div>
    </div>
  `;
}

function renderSidebar() {
  const menuItems = [
    { id: 'pos', icon: 'cash-register', label: 'نقطة البيع', permission: 'pos_access' },
    { id: 'orders', icon: 'receipt', label: 'الطلبات', permission: 'orders_view' },
    { id: 'products', icon: 'hamburger', label: 'المنتجات', permission: 'products_view' },
    { id: 'inventory', icon: 'boxes-stacked', label: 'المخزون', permission: 'inventory_view' },
    { id: 'reports', icon: 'chart-line', label: 'التقارير', permission: 'reports_daily' },
    { id: 'employees', icon: 'users', label: 'الموظفين', permission: 'employees_view' },
    { id: 'settings', icon: 'cog', label: 'الإعدادات', permission: 'settings_view' }
  ];
  
  return `
    <aside class="w-64 bg-white shadow-lg flex flex-col">
      <div class="p-4 bg-gradient-to-l from-blue-600 to-indigo-700 text-white">
        <div class="flex items-center gap-3">
          <div class="w-12 h-12 bg-white/20 rounded-xl flex items-center justify-center">
            <i class="fas fa-utensils text-xl"></i>
          </div>
          <div>
            <h1 class="font-bold">${state.settings.restaurant_name || 'المطعم'}</h1>
            <p class="text-xs text-blue-100">نظام الكاشير</p>
          </div>
        </div>
      </div>
      
      <nav class="flex-1 p-4 space-y-1">
        ${menuItems.filter(item => hasPermission(item.permission)).map(item => `
          <button onclick="navigateTo('${item.id}')" 
            class="sidebar-item w-full flex items-center gap-3 px-4 py-3 rounded-xl text-gray-700 hover:text-blue-600 transition ${state.currentPage === item.id ? 'active text-blue-600' : ''}">
            <i class="fas fa-${item.icon} w-5 text-center"></i>
            <span class="font-medium">${item.label}</span>
          </button>
        `).join('')}
      </nav>
      
      <div class="p-4 border-t">
        <div class="flex items-center gap-3 mb-4">
          <div class="w-10 h-10 bg-blue-100 rounded-full flex items-center justify-center text-blue-600">
            <i class="fas fa-user"></i>
          </div>
          <div class="flex-1 min-w-0">
            <p class="font-semibold text-gray-800 truncate">${state.user?.name}</p>
            <p class="text-xs text-gray-500">${state.user?.roleAr || state.user?.role}</p>
          </div>
        </div>
        <button onclick="logout()" class="w-full flex items-center justify-center gap-2 px-4 py-2 bg-red-50 text-red-600 rounded-xl hover:bg-red-100 transition">
          <i class="fas fa-sign-out-alt"></i>
          <span>تسجيل خروج</span>
        </button>
      </div>
      
      <div class="p-3 bg-gray-50 text-center text-xs text-gray-400">
        <p>by <span class="font-medium text-gray-600">Yousef Khames Elasuoty</span></p>
        <p>Designed by <span class="font-medium text-indigo-500">nawi</span></p>
      </div>
    </aside>
  `;
}

function renderHeader() {
  return `
    <header class="bg-white shadow-sm px-6 py-4 flex items-center justify-between">
      <div class="flex items-center gap-4">
        <h2 class="text-xl font-bold text-gray-800">${getPageTitle()}</h2>
        ${state.currentShift ? `
          <span class="px-3 py-1 bg-green-100 text-green-700 rounded-full text-sm font-medium">
            <i class="fas fa-circle text-xs ml-1 pulse-dot"></i>
            شيفت نشط
          </span>
        ` : `
          <button onclick="startShift()" class="px-3 py-1 bg-blue-100 text-blue-700 rounded-full text-sm font-medium hover:bg-blue-200 transition">
            <i class="fas fa-play ml-1"></i>
            بدء شيفت
          </button>
        `}
      </div>
      
      <div class="flex items-center gap-4">
        <div class="text-left">
          <p class="text-sm text-gray-500">${new Date().toLocaleDateString('ar-EG', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</p>
          <p class="text-lg font-bold text-gray-800" id="currentTime">${formatTime(new Date())}</p>
        </div>
        
        <button onclick="showNotifications()" class="relative p-2 text-gray-500 hover:text-blue-600 hover:bg-blue-50 rounded-xl transition">
          <i class="fas fa-bell text-xl"></i>
          ${state.lowStockAlerts.length > 0 ? `
            <span class="absolute -top-1 -right-1 w-5 h-5 bg-red-500 text-white text-xs rounded-full flex items-center justify-center">${state.lowStockAlerts.length}</span>
          ` : ''}
        </button>
        
        ${state.currentShift ? `
          <button onclick="endShift()" class="px-4 py-2 bg-orange-500 text-white rounded-xl hover:bg-orange-600 transition">
            <i class="fas fa-stop-circle ml-2"></i>
            إنهاء الشيفت
          </button>
        ` : ''}
      </div>
    </header>
  `;
}

function getPageTitle() {
  const titles = {
    pos: 'نقطة البيع',
    orders: 'الطلبات',
    products: 'إدارة المنتجات',
    inventory: 'إدارة المخزون',
    reports: 'التقارير والتحليلات',
    employees: 'إدارة الموظفين',
    settings: 'الإعدادات'
  };
  return titles[state.currentPage] || '';
}

function navigateTo(page) {
  state.currentPage = page;
  document.getElementById('mainContent').innerHTML = renderCurrentPage();
  
  // Update sidebar active state
  document.querySelectorAll('.sidebar-item').forEach(item => {
    item.classList.remove('active', 'text-blue-600');
  });
  event.target.closest('.sidebar-item')?.classList.add('active', 'text-blue-600');
}

function renderCurrentPage() {
  switch (state.currentPage) {
    case 'pos': return renderPOSPage();
    case 'orders': return renderOrdersPage();
    case 'products': return renderProductsPage();
    case 'inventory': return renderInventoryPage();
    case 'reports': return renderReportsPage();
    case 'employees': return renderEmployeesPage();
    case 'settings': return renderSettingsPage();
    default: return renderPOSPage();
  }
}

// POS Page
function renderPOSPage() {
  return `
    <div class="flex gap-6 h-full">
      <!-- Products Section -->
      <div class="flex-1 flex flex-col">
        <!-- Categories -->
        <div class="flex gap-2 mb-4 overflow-x-auto pb-2">
          <button onclick="filterByCategory(null)" 
            class="px-4 py-2 rounded-xl font-medium whitespace-nowrap transition ${!state.selectedCategory ? 'bg-blue-600 text-white' : 'bg-white text-gray-700 hover:bg-gray-50'}">
            <i class="fas fa-th-large ml-2"></i>الكل
          </button>
          ${state.categories.map(cat => `
            <button onclick="filterByCategory(${cat.id})" 
              class="px-4 py-2 rounded-xl font-medium whitespace-nowrap transition ${state.selectedCategory === cat.id ? 'text-white' : 'bg-white text-gray-700 hover:bg-gray-50'}"
              style="${state.selectedCategory === cat.id ? `background-color: ${cat.color}` : ''}">
              <i class="fas fa-${cat.icon || 'utensils'} ml-2"></i>${cat.name}
            </button>
          `).join('')}
        </div>
        
        <!-- Search -->
        <div class="relative mb-4">
          <i class="fas fa-search absolute right-4 top-1/2 -translate-y-1/2 text-gray-400"></i>
          <input type="text" placeholder="البحث عن منتج..." oninput="searchProducts(this.value)"
            class="w-full pr-12 pl-4 py-3 bg-white rounded-xl border-0 shadow-sm focus:ring-2 focus:ring-blue-500 focus:outline-none">
        </div>
        
        <!-- Products Grid -->
        <div class="flex-1 overflow-y-auto">
          <div class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4" id="productsGrid">
            ${renderProductsGrid()}
          </div>
        </div>
      </div>
      
      <!-- Cart Section -->
      <div class="w-96 bg-white rounded-2xl shadow-lg flex flex-col">
        <div class="p-4 border-b">
          <div class="flex items-center justify-between mb-3">
            <h3 class="text-lg font-bold text-gray-800">
              <i class="fas fa-shopping-cart ml-2 text-blue-600"></i>
              الطلب الحالي
            </h3>
            <button onclick="clearCart()" class="text-red-500 hover:text-red-600 text-sm">
              <i class="fas fa-trash-alt ml-1"></i>مسح
            </button>
          </div>
          <div class="flex gap-2">
            <select id="orderType" class="flex-1 px-3 py-2 bg-gray-100 rounded-lg text-sm focus:outline-none">
              <option value="dine_in">داخل المطعم</option>
              <option value="takeaway">سفري</option>
              <option value="delivery">توصيل</option>
            </select>
            <input type="text" id="tableNumber" placeholder="رقم الطاولة" 
              class="w-24 px-3 py-2 bg-gray-100 rounded-lg text-sm focus:outline-none">
          </div>
        </div>
        
        <!-- Cart Items -->
        <div class="flex-1 overflow-y-auto p-4" id="cartItems">
          ${renderCartItems()}
        </div>
        
        <!-- Cart Totals -->
        <div class="p-4 border-t bg-gray-50">
          <div class="space-y-2 mb-4">
            <div class="flex justify-between text-gray-600">
              <span>المجموع الفرعي</span>
              <span>${formatCurrency(getCartTotal())}</span>
            </div>
            <div class="flex justify-between text-gray-600">
              <span>الضريبة (14%)</span>
              <span>${formatCurrency(getCartTotal() * 0.14)}</span>
            </div>
            <div class="flex justify-between text-xl font-bold text-gray-800 pt-2 border-t">
              <span>الإجمالي</span>
              <span class="text-blue-600">${formatCurrency(getCartTotal() * 1.14)}</span>
            </div>
          </div>
          
          <div class="grid grid-cols-2 gap-3">
            <button onclick="processPayment('cash')" ${state.cart.length === 0 ? 'disabled' : ''} 
              class="py-3 bg-green-500 text-white rounded-xl font-bold hover:bg-green-600 transition disabled:opacity-50 disabled:cursor-not-allowed">
              <i class="fas fa-money-bill-wave ml-2"></i>نقداً
            </button>
            <button onclick="processPayment('card')" ${state.cart.length === 0 ? 'disabled' : ''} 
              class="py-3 bg-blue-500 text-white rounded-xl font-bold hover:bg-blue-600 transition disabled:opacity-50 disabled:cursor-not-allowed">
              <i class="fas fa-credit-card ml-2"></i>بطاقة
            </button>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderProductsGrid() {
  let filteredProducts = state.products;
  
  if (state.selectedCategory) {
    filteredProducts = filteredProducts.filter(p => p.category_id === state.selectedCategory);
  }
  
  if (filteredProducts.length === 0) {
    return `
      <div class="col-span-full text-center py-12 text-gray-500">
        <i class="fas fa-box-open text-4xl mb-4"></i>
        <p>لا توجد منتجات</p>
      </div>
    `;
  }
  
  return filteredProducts.map(product => `
    <div class="product-card bg-white rounded-xl shadow-sm overflow-hidden cursor-pointer hover:shadow-md"
      onclick="handleProductClick(${product.id})">
      <div class="h-32 bg-gradient-to-br from-gray-100 to-gray-200 flex items-center justify-center" 
        style="background-color: ${product.category_color}20">
        <i class="fas fa-utensils text-4xl" style="color: ${product.category_color}"></i>
      </div>
      <div class="p-3">
        <h4 class="font-semibold text-gray-800 truncate">${product.name}</h4>
        <p class="text-sm text-gray-500">${product.category_name || ''}</p>
        <div class="flex justify-between items-center mt-2">
          <span class="text-blue-600 font-bold">${formatCurrency(product.price)}</span>
          ${product.sizes?.length > 1 ? '<span class="text-xs text-gray-400">متعدد الأحجام</span>' : ''}
        </div>
      </div>
    </div>
  `).join('');
}

function handleProductClick(productId) {
  const product = state.products.find(p => p.id === productId);
  if (!product) return;
  
  if (product.sizes && product.sizes.length > 1) {
    showSizeSelector(product);
  } else {
    addToCart(product, product.sizes?.[0] || null);
  }
}

function showSizeSelector(product) {
  const content = `
    <div class="space-y-3">
      ${product.sizes.map(size => `
        <button onclick="selectProductSize(${product.id}, ${size.id}); this.closest('.fixed').remove();"
          class="w-full flex items-center justify-between p-4 bg-gray-50 hover:bg-blue-50 rounded-xl transition">
          <span class="font-semibold">${size.name}</span>
          <span class="text-blue-600 font-bold">${formatCurrency(product.price + (size.price_modifier || 0))}</span>
        </button>
      `).join('')}
    </div>
  `;
  showModal(`اختر الحجم - ${product.name}`, content);
}

function selectProductSize(productId, sizeId) {
  const product = state.products.find(p => p.id === productId);
  const size = product?.sizes?.find(s => s.id === sizeId);
  if (product) addToCart(product, size);
}

function filterByCategory(categoryId) {
  state.selectedCategory = categoryId;
  document.getElementById('productsGrid').innerHTML = renderProductsGrid();
  
  // Update category buttons
  document.querySelectorAll('[onclick^="filterByCategory"]').forEach(btn => {
    const catId = btn.getAttribute('onclick').match(/\d+/)?.[0];
    if (catId == categoryId || (!categoryId && btn.getAttribute('onclick').includes('null'))) {
      btn.classList.add('bg-blue-600', 'text-white');
      btn.classList.remove('bg-white', 'text-gray-700');
    } else {
      btn.classList.remove('bg-blue-600', 'text-white');
      btn.classList.add('bg-white', 'text-gray-700');
    }
  });
}

function searchProducts(query) {
  const grid = document.getElementById('productsGrid');
  const filtered = state.products.filter(p => 
    p.name.includes(query) || p.name_en?.toLowerCase().includes(query.toLowerCase())
  );
  
  if (query && state.selectedCategory) {
    state.selectedCategory = null;
  }
  
  grid.innerHTML = filtered.length > 0 ? filtered.map(product => `
    <div class="product-card bg-white rounded-xl shadow-sm overflow-hidden cursor-pointer hover:shadow-md"
      onclick="handleProductClick(${product.id})">
      <div class="h-32 bg-gradient-to-br from-gray-100 to-gray-200 flex items-center justify-center">
        <i class="fas fa-utensils text-4xl text-gray-400"></i>
      </div>
      <div class="p-3">
        <h4 class="font-semibold text-gray-800 truncate">${product.name}</h4>
        <p class="text-sm text-gray-500">${product.category_name || ''}</p>
        <span class="text-blue-600 font-bold">${formatCurrency(product.price)}</span>
      </div>
    </div>
  `).join('') : `<div class="col-span-full text-center py-12 text-gray-500"><i class="fas fa-search text-4xl mb-4"></i><p>لا توجد نتائج</p></div>`;
}

function renderCartItems() {
  if (state.cart.length === 0) {
    return `
      <div class="h-full flex flex-col items-center justify-center text-gray-400">
        <i class="fas fa-shopping-basket text-5xl mb-4"></i>
        <p>السلة فارغة</p>
        <p class="text-sm">اختر منتجات لإضافتها</p>
      </div>
    `;
  }
  
  return state.cart.map((item, index) => `
    <div class="flex items-center gap-3 p-3 bg-gray-50 rounded-xl mb-3 fade-in">
      <div class="flex-1">
        <h4 class="font-semibold text-gray-800">${item.product_name}</h4>
        ${item.size_name ? `<p class="text-xs text-gray-500">${item.size_name}</p>` : ''}
        <p class="text-blue-600 font-bold">${formatCurrency(item.total_price)}</p>
      </div>
      <div class="flex items-center gap-2">
        <button onclick="updateCartItemQuantity(${index}, -1)" class="w-8 h-8 bg-gray-200 rounded-lg hover:bg-gray-300 transition">
          <i class="fas fa-minus text-sm"></i>
        </button>
        <span class="w-8 text-center font-bold">${item.quantity}</span>
        <button onclick="updateCartItemQuantity(${index}, 1)" class="w-8 h-8 bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition">
          <i class="fas fa-plus text-sm"></i>
        </button>
      </div>
      <button onclick="removeFromCart(${index})" class="text-red-500 hover:text-red-600 p-2">
        <i class="fas fa-times"></i>
      </button>
    </div>
  `).join('');
}

function renderCart() {
  const cartItems = document.getElementById('cartItems');
  if (cartItems) cartItems.innerHTML = renderCartItems();
  
  // Update totals
  const total = getCartTotal();
  const tax = total * 0.14;
  document.querySelector('.space-y-2')?.querySelectorAll('span:last-child').forEach((span, i) => {
    if (i === 0) span.textContent = formatCurrency(total);
    if (i === 1) span.textContent = formatCurrency(tax);
  });
  document.querySelector('.text-xl.font-bold span:last-child').textContent = formatCurrency(total + tax);
}

async function processPayment(method) {
  if (state.cart.length === 0) {
    showToast('السلة فارغة', 'error');
    return;
  }
  
  const orderType = document.getElementById('orderType')?.value || 'dine_in';
  const tableNumber = document.getElementById('tableNumber')?.value || null;
  
  try {
    const order = await api.post('/orders', {
      order_type: orderType,
      table_number: tableNumber,
      items: state.cart,
      payment_method: method
    });
    
    showToast(`تم إنشاء الطلب #${order.order_number}`);
    printReceipt(order);
    clearCart();
  } catch (error) {
    showToast(error.message, 'error');
  }
}

function printReceipt(order) {
  const content = `
    <div class="text-center">
      <i class="fas fa-check-circle text-green-500 text-6xl mb-4"></i>
      <h3 class="text-2xl font-bold text-gray-800 mb-2">تم الطلب بنجاح!</h3>
      <p class="text-gray-600 mb-4">رقم الطلب: <span class="font-bold text-blue-600">${order.order_number}</span></p>
      <div class="bg-gray-50 rounded-xl p-4 text-right">
        <p class="text-lg font-bold text-gray-800">الإجمالي: ${formatCurrency(order.total)}</p>
      </div>
    </div>
  `;
  showModal('إيصال', content, [
    `<button onclick="this.closest('.fixed').remove()" class="px-6 py-2 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition">موافق</button>`
  ]);
}

// Shift Management
async function startShift() {
  const content = `
    <div class="space-y-4">
      <p class="text-gray-600">أدخل مبلغ النقد الافتتاحي في الدرج:</p>
      <div class="relative">
        <i class="fas fa-money-bill-wave absolute right-4 top-1/2 -translate-y-1/2 text-gray-400"></i>
        <input type="number" id="openingCash" value="0" min="0" step="0.01"
          class="w-full pr-12 pl-4 py-3 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:outline-none number-input">
      </div>
    </div>
  `;
  showModal('بدء شيفت جديد', content, [
    `<button onclick="this.closest('.fixed').remove()" class="px-4 py-2 border border-gray-300 rounded-xl hover:bg-gray-50 transition">إلغاء</button>`,
    `<button onclick="confirmStartShift()" class="px-6 py-2 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition">بدء الشيفت</button>`
  ]);
}

async function confirmStartShift() {
  const openingCash = parseFloat(document.getElementById('openingCash')?.value) || 0;
  
  try {
    const shift = await api.post('/shifts/start', { opening_cash: openingCash });
    state.currentShift = { id: shift.id, opening_cash: openingCash };
    showToast('تم بدء الشيفت بنجاح');
    document.querySelector('.fixed')?.remove();
    renderApp();
  } catch (error) {
    showToast(error.message, 'error');
  }
}

async function endShift() {
  if (!state.currentShift) return;
  
  const content = `
    <div class="space-y-4">
      <p class="text-gray-600">أدخل مبلغ النقد في الدرج عند الإغلاق:</p>
      <div class="relative">
        <i class="fas fa-money-bill-wave absolute right-4 top-1/2 -translate-y-1/2 text-gray-400"></i>
        <input type="number" id="closingCash" value="0" min="0" step="0.01"
          class="w-full pr-12 pl-4 py-3 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:outline-none number-input">
      </div>
      <div>
        <label class="block text-gray-700 text-sm font-semibold mb-2">ملاحظات (اختياري)</label>
        <textarea id="shiftNotes" rows="3" class="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:outline-none resize-none"></textarea>
      </div>
    </div>
  `;
  showModal('إنهاء الشيفت', content, [
    `<button onclick="this.closest('.fixed').remove()" class="px-4 py-2 border border-gray-300 rounded-xl hover:bg-gray-50 transition">إلغاء</button>`,
    `<button onclick="confirmEndShift()" class="px-6 py-2 bg-orange-500 text-white rounded-xl hover:bg-orange-600 transition">إنهاء الشيفت</button>`
  ]);
}

async function confirmEndShift() {
  const closingCash = parseFloat(document.getElementById('closingCash')?.value) || 0;
  const notes = document.getElementById('shiftNotes')?.value || '';
  
  try {
    const result = await api.post(`/shifts/${state.currentShift.id}/end`, { closing_cash: closingCash, notes });
    state.currentShift = null;
    showShiftReport(result.summary);
    document.querySelector('.fixed')?.remove();
  } catch (error) {
    showToast(error.message, 'error');
  }
}

function showShiftReport(summary) {
  const content = `
    <div class="space-y-4">
      <div class="grid grid-cols-2 gap-4">
        <div class="bg-blue-50 p-4 rounded-xl">
          <p class="text-sm text-gray-600">النقد الافتتاحي</p>
          <p class="text-xl font-bold text-blue-600">${formatCurrency(summary.opening_cash)}</p>
        </div>
        <div class="bg-green-50 p-4 rounded-xl">
          <p class="text-sm text-gray-600">إجمالي المبيعات</p>
          <p class="text-xl font-bold text-green-600">${formatCurrency(summary.total_sales)}</p>
        </div>
        <div class="bg-purple-50 p-4 rounded-xl">
          <p class="text-sm text-gray-600">عدد الطلبات</p>
          <p class="text-xl font-bold text-purple-600">${summary.total_orders}</p>
        </div>
        <div class="bg-orange-50 p-4 rounded-xl">
          <p class="text-sm text-gray-600">النقد المتوقع</p>
          <p class="text-xl font-bold text-orange-600">${formatCurrency(summary.expected_cash)}</p>
        </div>
      </div>
      <div class="bg-gray-50 p-4 rounded-xl">
        <p class="text-sm text-gray-600">النقد الفعلي عند الإغلاق</p>
        <p class="text-xl font-bold">${formatCurrency(summary.closing_cash)}</p>
      </div>
      <div class="${summary.difference >= 0 ? 'bg-green-50' : 'bg-red-50'} p-4 rounded-xl">
        <p class="text-sm text-gray-600">الفرق</p>
        <p class="text-xl font-bold ${summary.difference >= 0 ? 'text-green-600' : 'text-red-600'}">${formatCurrency(summary.difference)}</p>
      </div>
    </div>
  `;
  showModal('تقرير إغلاق الشيفت', content, [
    `<button onclick="this.closest('.fixed').remove(); renderApp();" class="px-6 py-2 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition">موافق</button>`
  ]);
}

// Notifications
function showNotifications() {
  const content = `
    <div class="space-y-4">
      ${state.lowStockAlerts.length > 0 ? `
        <div class="bg-red-50 border border-red-200 rounded-xl p-4">
          <h4 class="font-bold text-red-800 mb-3"><i class="fas fa-exclamation-triangle ml-2"></i>تنبيهات نفاذ المخزون</h4>
          <div class="space-y-2">
            ${state.lowStockAlerts.map(item => `
              <div class="flex justify-between items-center bg-white p-3 rounded-lg">
                <span class="font-medium">${item.name}</span>
                <span class="text-red-600">${item.current_stock} ${item.unit} (الحد: ${item.min_stock})</span>
              </div>
            `).join('')}
          </div>
        </div>
      ` : `
        <div class="text-center py-8 text-gray-500">
          <i class="fas fa-bell-slash text-4xl mb-4"></i>
          <p>لا توجد تنبيهات</p>
        </div>
      `}
    </div>
  `;
  showModal('التنبيهات', content);
}

// Orders Page
function renderOrdersPage() {
  return `
    <div class="space-y-6">
      <!-- Filters -->
      <div class="flex flex-wrap gap-4 items-center">
        <div class="flex bg-white rounded-xl p-1 shadow-sm">
          <button onclick="filterOrders('all')" class="px-4 py-2 rounded-lg bg-blue-600 text-white font-medium">الكل</button>
          <button onclick="filterOrders('pending')" class="px-4 py-2 rounded-lg text-gray-600 hover:bg-gray-100">قيد الانتظار</button>
          <button onclick="filterOrders('preparing')" class="px-4 py-2 rounded-lg text-gray-600 hover:bg-gray-100">قيد التحضير</button>
          <button onclick="filterOrders('completed')" class="px-4 py-2 rounded-lg text-gray-600 hover:bg-gray-100">مكتمل</button>
        </div>
        <input type="date" class="px-4 py-2 bg-white rounded-xl shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
      </div>
      
      <!-- Orders Grid -->
      <div class="grid md:grid-cols-2 lg:grid-cols-3 gap-4" id="ordersGrid">
        <div class="col-span-full text-center py-12 text-gray-500">
          <i class="fas fa-spinner fa-spin text-4xl mb-4"></i>
          <p>جاري تحميل الطلبات...</p>
        </div>
      </div>
    </div>
  `;
}

async function loadOrders(status = null) {
  try {
    const params = new URLSearchParams();
    if (status && status !== 'all') params.append('status', status);
    
    const orders = await api.get(`/orders?${params.toString()}`);
    state.orders = orders;
    renderOrdersGrid();
  } catch (error) {
    showToast(error.message, 'error');
  }
}

function renderOrdersGrid() {
  const grid = document.getElementById('ordersGrid');
  if (!grid) return;
  
  if (state.orders.length === 0) {
    grid.innerHTML = `
      <div class="col-span-full text-center py-12 text-gray-500">
        <i class="fas fa-receipt text-4xl mb-4"></i>
        <p>لا توجد طلبات</p>
      </div>
    `;
    return;
  }
  
  grid.innerHTML = state.orders.map(order => {
    const statusColors = {
      pending: 'bg-yellow-100 text-yellow-800',
      preparing: 'bg-blue-100 text-blue-800',
      ready: 'bg-purple-100 text-purple-800',
      completed: 'bg-green-100 text-green-800',
      cancelled: 'bg-red-100 text-red-800'
    };
    const statusLabels = {
      pending: 'قيد الانتظار',
      preparing: 'قيد التحضير',
      ready: 'جاهز',
      completed: 'مكتمل',
      cancelled: 'ملغي'
    };
    
    return `
      <div class="bg-white rounded-xl shadow-sm p-4 card-hover cursor-pointer" onclick="viewOrder(${order.id})">
        <div class="flex justify-between items-start mb-3">
          <div>
            <h4 class="font-bold text-gray-800">#${order.order_number}</h4>
            <p class="text-sm text-gray-500">${formatDateTime(order.created_at)}</p>
          </div>
          <span class="px-3 py-1 rounded-full text-sm font-medium ${statusColors[order.order_status]}">
            ${statusLabels[order.order_status]}
          </span>
        </div>
        <div class="flex justify-between items-center">
          <div class="text-sm text-gray-600">
            <p><i class="fas fa-user ml-1"></i>${order.cashier_name || 'غير محدد'}</p>
            ${order.table_number ? `<p><i class="fas fa-chair ml-1"></i>طاولة ${order.table_number}</p>` : ''}
          </div>
          <p class="text-lg font-bold text-blue-600">${formatCurrency(order.total_amount)}</p>
        </div>
      </div>
    `;
  }).join('');
}

async function filterOrders(status) {
  await loadOrders(status);
}

async function viewOrder(orderId) {
  try {
    const order = await api.get(`/orders/${orderId}`);
    
    const content = `
      <div class="space-y-4">
        <div class="grid grid-cols-2 gap-4">
          <div><p class="text-sm text-gray-500">رقم الطلب</p><p class="font-bold">${order.order_number}</p></div>
          <div><p class="text-sm text-gray-500">التاريخ</p><p class="font-bold">${formatDateTime(order.created_at)}</p></div>
          <div><p class="text-sm text-gray-500">الكاشير</p><p class="font-bold">${order.cashier_name}</p></div>
          <div><p class="text-sm text-gray-500">نوع الطلب</p><p class="font-bold">${order.order_type === 'dine_in' ? 'داخلي' : order.order_type === 'takeaway' ? 'سفري' : 'توصيل'}</p></div>
        </div>
        
        <div class="border-t pt-4">
          <h4 class="font-bold mb-3">العناصر</h4>
          <div class="space-y-2">
            ${order.items.map(item => `
              <div class="flex justify-between items-center bg-gray-50 p-3 rounded-lg">
                <div>
                  <p class="font-medium">${item.product_name}</p>
                  ${item.size_name ? `<p class="text-xs text-gray-500">${item.size_name}</p>` : ''}
                </div>
                <div class="text-left">
                  <p class="font-bold">${formatCurrency(item.total_price)}</p>
                  <p class="text-xs text-gray-500">×${item.quantity}</p>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
        
        <div class="border-t pt-4 space-y-2">
          <div class="flex justify-between"><span class="text-gray-600">المجموع الفرعي</span><span>${formatCurrency(order.subtotal)}</span></div>
          ${order.discount_amount > 0 ? `<div class="flex justify-between text-green-600"><span>الخصم</span><span>-${formatCurrency(order.discount_amount)}</span></div>` : ''}
          <div class="flex justify-between"><span class="text-gray-600">الضريبة</span><span>${formatCurrency(order.tax_amount)}</span></div>
          <div class="flex justify-between text-xl font-bold pt-2 border-t"><span>الإجمالي</span><span class="text-blue-600">${formatCurrency(order.total_amount)}</span></div>
        </div>
      </div>
    `;
    
    const statusActions = order.order_status !== 'completed' && order.order_status !== 'cancelled' ? `
      <button onclick="updateOrderStatus(${order.id}, 'completed'); this.closest('.fixed').remove();" class="px-4 py-2 bg-green-500 text-white rounded-xl hover:bg-green-600 transition">
        <i class="fas fa-check ml-2"></i>إكمال
      </button>
    ` : '';
    
    showModal(`تفاصيل الطلب`, content, [
      `<button onclick="this.closest('.fixed').remove()" class="px-4 py-2 border border-gray-300 rounded-xl hover:bg-gray-50 transition">إغلاق</button>`,
      statusActions
    ]);
  } catch (error) {
    showToast(error.message, 'error');
  }
}

async function updateOrderStatus(orderId, status) {
  try {
    await api.put(`/orders/${orderId}/status`, { status });
    showToast('تم تحديث حالة الطلب');
    loadOrders();
  } catch (error) {
    showToast(error.message, 'error');
  }
}

// Products Management Page
function renderProductsPage() {
  return `
    <div class="space-y-6">
      <!-- Header -->
      <div class="flex justify-between items-center">
        <div class="flex gap-2">
          <button onclick="showProductsTab('products')" id="productsTabBtn" class="px-4 py-2 bg-blue-600 text-white rounded-xl font-medium">المنتجات</button>
          <button onclick="showProductsTab('categories')" id="categoriesTabBtn" class="px-4 py-2 bg-white text-gray-700 rounded-xl font-medium hover:bg-gray-50">التصنيفات</button>
          <button onclick="showProductsTab('addons')" id="addonsTabBtn" class="px-4 py-2 bg-white text-gray-700 rounded-xl font-medium hover:bg-gray-50">الإضافات</button>
        </div>
        <button onclick="showAddProductModal()" class="px-4 py-2 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition">
          <i class="fas fa-plus ml-2"></i>إضافة منتج
        </button>
      </div>
      
      <!-- Content -->
      <div id="productsContent">
        ${renderProductsList()}
      </div>
    </div>
  `;
}

function renderProductsList() {
  return `
    <div class="bg-white rounded-xl shadow-sm overflow-hidden">
      <table class="w-full">
        <thead class="bg-gray-50">
          <tr>
            <th class="text-right px-6 py-4 font-semibold text-gray-700">المنتج</th>
            <th class="text-right px-6 py-4 font-semibold text-gray-700">التصنيف</th>
            <th class="text-right px-6 py-4 font-semibold text-gray-700">السعر</th>
            <th class="text-right px-6 py-4 font-semibold text-gray-700">التكلفة</th>
            <th class="text-right px-6 py-4 font-semibold text-gray-700">الحالة</th>
            <th class="text-center px-6 py-4 font-semibold text-gray-700">إجراءات</th>
          </tr>
        </thead>
        <tbody class="divide-y">
          ${state.products.map(product => `
            <tr class="hover:bg-gray-50">
              <td class="px-6 py-4">
                <div class="flex items-center gap-3">
                  <div class="w-10 h-10 bg-gray-100 rounded-lg flex items-center justify-center">
                    <i class="fas fa-utensils text-gray-400"></i>
                  </div>
                  <div>
                    <p class="font-medium text-gray-800">${product.name}</p>
                    <p class="text-sm text-gray-500">${product.name_en || ''}</p>
                  </div>
                </div>
              </td>
              <td class="px-6 py-4"><span class="px-3 py-1 rounded-full text-sm" style="background-color: ${product.category_color}20; color: ${product.category_color}">${product.category_name || '-'}</span></td>
              <td class="px-6 py-4 font-bold text-gray-800">${formatCurrency(product.price)}</td>
              <td class="px-6 py-4 text-gray-600">${formatCurrency(product.cost)}</td>
              <td class="px-6 py-4">
                <span class="px-3 py-1 rounded-full text-sm ${product.is_active ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}">
                  ${product.is_active ? 'نشط' : 'غير نشط'}
                </span>
              </td>
              <td class="px-6 py-4 text-center">
                <button onclick="editProduct(${product.id})" class="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition"><i class="fas fa-edit"></i></button>
                <button onclick="deleteProduct(${product.id})" class="p-2 text-red-600 hover:bg-red-50 rounded-lg transition"><i class="fas fa-trash"></i></button>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function showAddProductModal() {
  const content = `
    <form id="productForm" onsubmit="saveProduct(event)" class="space-y-4">
      <div class="grid grid-cols-2 gap-4">
        <div>
          <label class="block text-gray-700 text-sm font-semibold mb-2">اسم المنتج *</label>
          <input type="text" name="name" required class="w-full px-4 py-2 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:outline-none">
        </div>
        <div>
          <label class="block text-gray-700 text-sm font-semibold mb-2">الاسم بالإنجليزية</label>
          <input type="text" name="name_en" class="w-full px-4 py-2 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:outline-none">
        </div>
      </div>
      <div>
        <label class="block text-gray-700 text-sm font-semibold mb-2">التصنيف *</label>
        <select name="category_id" required class="w-full px-4 py-2 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:outline-none">
          <option value="">اختر التصنيف</option>
          ${state.categories.map(cat => `<option value="${cat.id}">${cat.name}</option>`).join('')}
        </select>
      </div>
      <div class="grid grid-cols-2 gap-4">
        <div>
          <label class="block text-gray-700 text-sm font-semibold mb-2">السعر *</label>
          <input type="number" name="price" required step="0.01" min="0" class="w-full px-4 py-2 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:outline-none number-input">
        </div>
        <div>
          <label class="block text-gray-700 text-sm font-semibold mb-2">التكلفة</label>
          <input type="number" name="cost" step="0.01" min="0" class="w-full px-4 py-2 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:outline-none number-input">
        </div>
      </div>
      <div>
        <label class="block text-gray-700 text-sm font-semibold mb-2">الوصف</label>
        <textarea name="description" rows="2" class="w-full px-4 py-2 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:outline-none resize-none"></textarea>
      </div>
    </form>
  `;
  
  showModal('إضافة منتج جديد', content, [
    `<button type="button" onclick="this.closest('.fixed').remove()" class="px-4 py-2 border border-gray-300 rounded-xl hover:bg-gray-50 transition">إلغاء</button>`,
    `<button type="submit" form="productForm" class="px-6 py-2 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition">حفظ</button>`
  ]);
}

async function saveProduct(e) {
  e.preventDefault();
  const form = e.target;
  const formData = new FormData(form);
  const data = Object.fromEntries(formData.entries());
  data.price = parseFloat(data.price);
  data.cost = parseFloat(data.cost) || 0;
  data.category_id = parseInt(data.category_id);
  
  try {
    await api.post('/products', data);
    showToast('تم إضافة المنتج بنجاح');
    document.querySelector('.fixed')?.remove();
    const products = await api.get('/products');
    state.products = products;
    document.getElementById('productsContent').innerHTML = renderProductsList();
  } catch (error) {
    showToast(error.message, 'error');
  }
}

async function deleteProduct(id) {
  if (!confirm('هل أنت متأكد من حذف هذا المنتج؟')) return;
  
  try {
    await api.delete(`/products/${id}`);
    showToast('تم حذف المنتج');
    state.products = state.products.filter(p => p.id !== id);
    document.getElementById('productsContent').innerHTML = renderProductsList();
  } catch (error) {
    showToast(error.message, 'error');
  }
}

// Inventory Page
function renderInventoryPage() {
  return `
    <div class="space-y-6">
      <!-- Header -->
      <div class="flex justify-between items-center">
        <div class="flex gap-2">
          <button onclick="showInventoryTab('ingredients')" id="ingredientsTabBtn" class="px-4 py-2 bg-blue-600 text-white rounded-xl font-medium">المواد الخام</button>
          <button onclick="showInventoryTab('movements')" id="movementsTabBtn" class="px-4 py-2 bg-white text-gray-700 rounded-xl font-medium hover:bg-gray-50">حركة المخزون</button>
          <button onclick="showInventoryTab('count')" id="countTabBtn" class="px-4 py-2 bg-white text-gray-700 rounded-xl font-medium hover:bg-gray-50">الجرد</button>
        </div>
        <div class="flex gap-2">
          ${state.lowStockAlerts.length > 0 ? `
            <span class="px-4 py-2 bg-red-100 text-red-700 rounded-xl font-medium">
              <i class="fas fa-exclamation-triangle ml-2"></i>${state.lowStockAlerts.length} مادة تحتاج تزويد
            </span>
          ` : ''}
          <button onclick="showAddIngredientModal()" class="px-4 py-2 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition">
            <i class="fas fa-plus ml-2"></i>إضافة مادة
          </button>
        </div>
      </div>
      
      <!-- Content -->
      <div id="inventoryContent">
        <div class="text-center py-12">
          <i class="fas fa-spinner fa-spin text-4xl text-gray-400 mb-4"></i>
          <p class="text-gray-500">جاري التحميل...</p>
        </div>
      </div>
    </div>
  `;
}

async function loadIngredients() {
  try {
    const ingredients = await api.get('/ingredients');
    const content = document.getElementById('inventoryContent');
    
    content.innerHTML = `
      <div class="bg-white rounded-xl shadow-sm overflow-hidden">
        <table class="w-full">
          <thead class="bg-gray-50">
            <tr>
              <th class="text-right px-6 py-4 font-semibold text-gray-700">المادة</th>
              <th class="text-right px-6 py-4 font-semibold text-gray-700">الوحدة</th>
              <th class="text-right px-6 py-4 font-semibold text-gray-700">المخزون الحالي</th>
              <th class="text-right px-6 py-4 font-semibold text-gray-700">الحد الأدنى</th>
              <th class="text-right px-6 py-4 font-semibold text-gray-700">سعر الوحدة</th>
              <th class="text-right px-6 py-4 font-semibold text-gray-700">الحالة</th>
              <th class="text-center px-6 py-4 font-semibold text-gray-700">إجراءات</th>
            </tr>
          </thead>
          <tbody class="divide-y">
            ${ingredients.map(item => `
              <tr class="hover:bg-gray-50">
                <td class="px-6 py-4">
                  <p class="font-medium text-gray-800">${item.name}</p>
                  <p class="text-sm text-gray-500">${item.name_en || ''}</p>
                </td>
                <td class="px-6 py-4 text-gray-600">${item.unit}</td>
                <td class="px-6 py-4 font-bold ${item.current_stock <= item.min_stock ? 'text-red-600' : 'text-gray-800'}">${item.current_stock}</td>
                <td class="px-6 py-4 text-gray-600">${item.min_stock}</td>
                <td class="px-6 py-4 text-gray-600">${formatCurrency(item.cost_per_unit)}</td>
                <td class="px-6 py-4">
                  <span class="px-3 py-1 rounded-full text-sm ${item.current_stock <= item.min_stock ? 'bg-red-100 text-red-800' : 'bg-green-100 text-green-800'}">
                    ${item.current_stock <= item.min_stock ? 'يحتاج تزويد' : 'متوفر'}
                  </span>
                </td>
                <td class="px-6 py-4 text-center">
                  <button onclick="adjustStock(${item.id}, '${item.name}')" class="p-2 text-green-600 hover:bg-green-50 rounded-lg transition" title="تعديل المخزون"><i class="fas fa-boxes"></i></button>
                  <button onclick="editIngredient(${item.id})" class="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition" title="تعديل"><i class="fas fa-edit"></i></button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  } catch (error) {
    showToast(error.message, 'error');
  }
}

function showAddIngredientModal() {
  const content = `
    <form id="ingredientForm" onsubmit="saveIngredient(event)" class="space-y-4">
      <div class="grid grid-cols-2 gap-4">
        <div>
          <label class="block text-gray-700 text-sm font-semibold mb-2">اسم المادة *</label>
          <input type="text" name="name" required class="w-full px-4 py-2 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:outline-none">
        </div>
        <div>
          <label class="block text-gray-700 text-sm font-semibold mb-2">الوحدة *</label>
          <input type="text" name="unit" required placeholder="كيلو، لتر، قطعة..." class="w-full px-4 py-2 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:outline-none">
        </div>
      </div>
      <div class="grid grid-cols-3 gap-4">
        <div>
          <label class="block text-gray-700 text-sm font-semibold mb-2">سعر الوحدة</label>
          <input type="number" name="cost_per_unit" step="0.01" min="0" class="w-full px-4 py-2 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:outline-none number-input">
        </div>
        <div>
          <label class="block text-gray-700 text-sm font-semibold mb-2">المخزون الحالي</label>
          <input type="number" name="current_stock" step="0.01" min="0" value="0" class="w-full px-4 py-2 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:outline-none number-input">
        </div>
        <div>
          <label class="block text-gray-700 text-sm font-semibold mb-2">الحد الأدنى</label>
          <input type="number" name="min_stock" step="0.01" min="0" value="0" class="w-full px-4 py-2 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:outline-none number-input">
        </div>
      </div>
    </form>
  `;
  
  showModal('إضافة مادة خام جديدة', content, [
    `<button type="button" onclick="this.closest('.fixed').remove()" class="px-4 py-2 border border-gray-300 rounded-xl hover:bg-gray-50 transition">إلغاء</button>`,
    `<button type="submit" form="ingredientForm" class="px-6 py-2 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition">حفظ</button>`
  ]);
}

async function saveIngredient(e) {
  e.preventDefault();
  const form = e.target;
  const formData = new FormData(form);
  const data = Object.fromEntries(formData.entries());
  
  try {
    await api.post('/ingredients', data);
    showToast('تم إضافة المادة الخام بنجاح');
    document.querySelector('.fixed')?.remove();
    loadIngredients();
  } catch (error) {
    showToast(error.message, 'error');
  }
}

function adjustStock(id, name) {
  const content = `
    <form id="adjustStockForm" onsubmit="submitStockAdjustment(event, ${id})" class="space-y-4">
      <p class="text-gray-600 mb-4">تعديل مخزون: <span class="font-bold">${name}</span></p>
      <div class="grid grid-cols-2 gap-4">
        <div>
          <label class="block text-gray-700 text-sm font-semibold mb-2">نوع الحركة *</label>
          <select name="type" required class="w-full px-4 py-2 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:outline-none">
            <option value="add">إضافة (وارد)</option>
            <option value="remove">خصم (صادر)</option>
          </select>
        </div>
        <div>
          <label class="block text-gray-700 text-sm font-semibold mb-2">الكمية *</label>
          <input type="number" name="quantity" required step="0.01" min="0.01" class="w-full px-4 py-2 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:outline-none number-input">
        </div>
      </div>
      <div>
        <label class="block text-gray-700 text-sm font-semibold mb-2">سعر الوحدة (للواردات)</label>
        <input type="number" name="unit_cost" step="0.01" min="0" class="w-full px-4 py-2 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:outline-none number-input">
      </div>
      <div>
        <label class="block text-gray-700 text-sm font-semibold mb-2">ملاحظات</label>
        <textarea name="notes" rows="2" class="w-full px-4 py-2 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:outline-none resize-none"></textarea>
      </div>
    </form>
  `;
  
  showModal('تعديل المخزون', content, [
    `<button type="button" onclick="this.closest('.fixed').remove()" class="px-4 py-2 border border-gray-300 rounded-xl hover:bg-gray-50 transition">إلغاء</button>`,
    `<button type="submit" form="adjustStockForm" class="px-6 py-2 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition">تأكيد</button>`
  ]);
}

async function submitStockAdjustment(e, id) {
  e.preventDefault();
  const form = e.target;
  const formData = new FormData(form);
  const data = Object.fromEntries(formData.entries());
  data.quantity = parseFloat(data.quantity);
  data.unit_cost = parseFloat(data.unit_cost) || 0;
  
  try {
    await api.post(`/ingredients/${id}/adjust`, data);
    showToast('تم تعديل المخزون بنجاح');
    document.querySelector('.fixed')?.remove();
    loadIngredients();
    
    // Refresh alerts
    const alerts = await api.get('/notifications/alerts');
    state.lowStockAlerts = alerts.lowStock || [];
  } catch (error) {
    showToast(error.message, 'error');
  }
}

// Reports Page
function renderReportsPage() {
  return `
    <div class="space-y-6">
      <!-- Report Tabs -->
      <div class="flex gap-2 overflow-x-auto pb-2">
        <button onclick="loadReport('daily')" class="px-4 py-2 bg-blue-600 text-white rounded-xl font-medium whitespace-nowrap">التقرير اليومي</button>
        <button onclick="loadReport('weekly')" class="px-4 py-2 bg-white text-gray-700 rounded-xl font-medium hover:bg-gray-50 whitespace-nowrap">التقرير الأسبوعي</button>
        <button onclick="loadReport('monthly')" class="px-4 py-2 bg-white text-gray-700 rounded-xl font-medium hover:bg-gray-50 whitespace-nowrap">التقرير الشهري</button>
        <button onclick="loadReport('best-sellers')" class="px-4 py-2 bg-white text-gray-700 rounded-xl font-medium hover:bg-gray-50 whitespace-nowrap">الأكثر مبيعاً</button>
        <button onclick="loadReport('food-cost')" class="px-4 py-2 bg-white text-gray-700 rounded-xl font-medium hover:bg-gray-50 whitespace-nowrap">تكلفة الطعام</button>
        <button onclick="loadReport('employees')" class="px-4 py-2 bg-white text-gray-700 rounded-xl font-medium hover:bg-gray-50 whitespace-nowrap">أداء الموظفين</button>
      </div>
      
      <!-- Report Content -->
      <div id="reportContent">
        <div class="text-center py-12 text-gray-500">
          <i class="fas fa-chart-line text-6xl mb-4"></i>
          <p>اختر نوع التقرير لعرضه</p>
        </div>
      </div>
    </div>
  `;
}

async function loadReport(type) {
  const content = document.getElementById('reportContent');
  content.innerHTML = `<div class="text-center py-12"><i class="fas fa-spinner fa-spin text-4xl text-gray-400"></i></div>`;
  
  try {
    let data;
    switch (type) {
      case 'daily':
        data = await api.get('/reports/daily');
        content.innerHTML = renderDailyReport(data);
        break;
      case 'weekly':
        data = await api.get('/reports/weekly');
        content.innerHTML = renderWeeklyReport(data);
        break;
      case 'monthly':
        data = await api.get('/reports/monthly');
        content.innerHTML = renderMonthlyReport(data);
        break;
      case 'best-sellers':
        data = await api.get('/reports/best-sellers');
        content.innerHTML = renderBestSellersReport(data);
        break;
      case 'food-cost':
        data = await api.get('/reports/food-cost');
        content.innerHTML = renderFoodCostReport(data);
        break;
      case 'employees':
        data = await api.get('/reports/employee-performance');
        content.innerHTML = renderEmployeePerformanceReport(data);
        break;
    }
  } catch (error) {
    showToast(error.message, 'error');
  }
}

function renderDailyReport(data) {
  return `
    <div class="space-y-6">
      <!-- Summary Cards -->
      <div class="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div class="bg-white rounded-xl p-6 shadow-sm card-hover">
          <div class="flex items-center gap-4">
            <div class="w-12 h-12 bg-blue-100 rounded-xl flex items-center justify-center">
              <i class="fas fa-receipt text-blue-600 text-xl"></i>
            </div>
            <div>
              <p class="text-sm text-gray-500">إجمالي الطلبات</p>
              <p class="text-2xl font-bold text-gray-800">${data.summary?.total_orders || 0}</p>
            </div>
          </div>
        </div>
        <div class="bg-white rounded-xl p-6 shadow-sm card-hover">
          <div class="flex items-center gap-4">
            <div class="w-12 h-12 bg-green-100 rounded-xl flex items-center justify-center">
              <i class="fas fa-coins text-green-600 text-xl"></i>
            </div>
            <div>
              <p class="text-sm text-gray-500">إجمالي المبيعات</p>
              <p class="text-2xl font-bold text-green-600">${formatCurrency(data.summary?.total_sales || 0)}</p>
            </div>
          </div>
        </div>
        <div class="bg-white rounded-xl p-6 shadow-sm card-hover">
          <div class="flex items-center gap-4">
            <div class="w-12 h-12 bg-orange-100 rounded-xl flex items-center justify-center">
              <i class="fas fa-percentage text-orange-600 text-xl"></i>
            </div>
            <div>
              <p class="text-sm text-gray-500">الخصومات</p>
              <p class="text-2xl font-bold text-orange-600">${formatCurrency(data.summary?.total_discounts || 0)}</p>
            </div>
          </div>
        </div>
        <div class="bg-white rounded-xl p-6 shadow-sm card-hover">
          <div class="flex items-center gap-4">
            <div class="w-12 h-12 bg-purple-100 rounded-xl flex items-center justify-center">
              <i class="fas fa-calculator text-purple-600 text-xl"></i>
            </div>
            <div>
              <p class="text-sm text-gray-500">متوسط الطلب</p>
              <p class="text-2xl font-bold text-purple-600">${formatCurrency(data.summary?.avg_order_value || 0)}</p>
            </div>
          </div>
        </div>
      </div>
      
      <!-- Top Products -->
      <div class="bg-white rounded-xl p-6 shadow-sm">
        <h3 class="text-lg font-bold text-gray-800 mb-4"><i class="fas fa-trophy text-yellow-500 ml-2"></i>الأصناف الأكثر طلباً اليوم</h3>
        <div class="space-y-3">
          ${(data.topProducts || []).map((item, index) => `
            <div class="flex items-center gap-4 p-3 bg-gray-50 rounded-xl">
              <span class="w-8 h-8 bg-blue-600 text-white rounded-full flex items-center justify-center font-bold">${index + 1}</span>
              <div class="flex-1">
                <p class="font-medium text-gray-800">${item.product_name}</p>
                <p class="text-sm text-gray-500">${item.qty} وحدة</p>
              </div>
              <span class="text-lg font-bold text-blue-600">${formatCurrency(item.total)}</span>
            </div>
          `).join('') || '<p class="text-gray-500 text-center py-4">لا توجد بيانات</p>'}
        </div>
      </div>
    </div>
  `;
}

function renderWeeklyReport(data) {
  return `
    <div class="space-y-6">
      <div class="grid grid-cols-3 gap-4">
        <div class="bg-white rounded-xl p-6 shadow-sm">
          <p class="text-sm text-gray-500">إجمالي الطلبات</p>
          <p class="text-3xl font-bold text-gray-800">${data.summary?.total_orders || 0}</p>
        </div>
        <div class="bg-white rounded-xl p-6 shadow-sm">
          <p class="text-sm text-gray-500">إجمالي المبيعات</p>
          <p class="text-3xl font-bold text-green-600">${formatCurrency(data.summary?.total_sales || 0)}</p>
        </div>
        <div class="bg-white rounded-xl p-6 shadow-sm">
          <p class="text-sm text-gray-500">متوسط الطلب</p>
          <p class="text-3xl font-bold text-blue-600">${formatCurrency(data.summary?.avg_order_value || 0)}</p>
        </div>
      </div>
      
      <div class="bg-white rounded-xl p-6 shadow-sm">
        <h3 class="text-lg font-bold text-gray-800 mb-4">المبيعات اليومية</h3>
        <div class="space-y-2">
          ${(data.dailyData || []).map(day => `
            <div class="flex items-center gap-4">
              <span class="w-24 text-sm text-gray-500">${formatDate(day.date)}</span>
              <div class="flex-1 bg-gray-100 rounded-full h-4 overflow-hidden">
                <div class="bg-blue-500 h-full rounded-full" style="width: ${(day.sales / (data.summary?.total_sales || 1) * 100)}%"></div>
              </div>
              <span class="w-24 text-left font-medium">${formatCurrency(day.sales)}</span>
            </div>
          `).join('') || '<p class="text-gray-500 text-center py-4">لا توجد بيانات</p>'}
        </div>
      </div>
    </div>
  `;
}

function renderMonthlyReport(data) {
  return `
    <div class="space-y-6">
      <div class="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div class="bg-white rounded-xl p-6 shadow-sm">
          <p class="text-sm text-gray-500">إجمالي الطلبات</p>
          <p class="text-2xl font-bold text-gray-800">${data.summary?.total_orders || 0}</p>
        </div>
        <div class="bg-white rounded-xl p-6 shadow-sm">
          <p class="text-sm text-gray-500">إجمالي المبيعات</p>
          <p class="text-2xl font-bold text-green-600">${formatCurrency(data.summary?.total_sales || 0)}</p>
        </div>
        <div class="bg-white rounded-xl p-6 shadow-sm">
          <p class="text-sm text-gray-500">الخصومات</p>
          <p class="text-2xl font-bold text-orange-600">${formatCurrency(data.summary?.total_discounts || 0)}</p>
        </div>
        <div class="bg-white rounded-xl p-6 shadow-sm">
          <p class="text-sm text-gray-500">الضرائب</p>
          <p class="text-2xl font-bold text-purple-600">${formatCurrency(data.summary?.total_tax || 0)}</p>
        </div>
      </div>
      
      <div class="bg-white rounded-xl p-6 shadow-sm">
        <h3 class="text-lg font-bold text-gray-800 mb-4">الأصناف الأكثر ربحية</h3>
        <div class="grid md:grid-cols-2 gap-4">
          ${(data.topProducts || []).slice(0, 6).map(item => `
            <div class="flex items-center gap-4 p-3 bg-gray-50 rounded-xl">
              <div class="flex-1">
                <p class="font-medium text-gray-800">${item.product_name}</p>
                <p class="text-sm text-gray-500">${item.qty} وحدة مباعة</p>
              </div>
              <span class="text-lg font-bold text-green-600">${formatCurrency(item.total)}</span>
            </div>
          `).join('') || '<p class="text-gray-500 text-center py-4 col-span-2">لا توجد بيانات</p>'}
        </div>
      </div>
    </div>
  `;
}

function renderBestSellersReport(data) {
  return `
    <div class="bg-white rounded-xl shadow-sm overflow-hidden">
      <table class="w-full">
        <thead class="bg-gray-50">
          <tr>
            <th class="text-right px-6 py-4 font-semibold text-gray-700">#</th>
            <th class="text-right px-6 py-4 font-semibold text-gray-700">المنتج</th>
            <th class="text-right px-6 py-4 font-semibold text-gray-700">الكمية المباعة</th>
            <th class="text-right px-6 py-4 font-semibold text-gray-700">عدد الطلبات</th>
            <th class="text-right px-6 py-4 font-semibold text-gray-700">إجمالي الإيرادات</th>
          </tr>
        </thead>
        <tbody class="divide-y">
          ${(data || []).map((item, index) => `
            <tr class="hover:bg-gray-50">
              <td class="px-6 py-4"><span class="w-8 h-8 ${index < 3 ? 'bg-yellow-400' : 'bg-gray-200'} rounded-full flex items-center justify-center font-bold ${index < 3 ? 'text-white' : ''}">${index + 1}</span></td>
              <td class="px-6 py-4 font-medium text-gray-800">${item.product_name}</td>
              <td class="px-6 py-4 text-gray-600">${item.total_qty}</td>
              <td class="px-6 py-4 text-gray-600">${item.order_count}</td>
              <td class="px-6 py-4 font-bold text-green-600">${formatCurrency(item.total_revenue)}</td>
            </tr>
          `).join('') || '<tr><td colspan="5" class="text-center py-8 text-gray-500">لا توجد بيانات</td></tr>'}
        </tbody>
      </table>
    </div>
  `;
}

function renderFoodCostReport(data) {
  return `
    <div class="bg-white rounded-xl shadow-sm overflow-hidden">
      <table class="w-full">
        <thead class="bg-gray-50">
          <tr>
            <th class="text-right px-6 py-4 font-semibold text-gray-700">المنتج</th>
            <th class="text-right px-6 py-4 font-semibold text-gray-700">سعر البيع</th>
            <th class="text-right px-6 py-4 font-semibold text-gray-700">التكلفة</th>
            <th class="text-right px-6 py-4 font-semibold text-gray-700">الربح</th>
            <th class="text-right px-6 py-4 font-semibold text-gray-700">هامش الربح</th>
          </tr>
        </thead>
        <tbody class="divide-y">
          ${(data || []).map(item => `
            <tr class="hover:bg-gray-50">
              <td class="px-6 py-4 font-medium text-gray-800">${item.name}</td>
              <td class="px-6 py-4 text-gray-600">${formatCurrency(item.price)}</td>
              <td class="px-6 py-4 text-gray-600">${formatCurrency(item.cost)}</td>
              <td class="px-6 py-4 font-bold text-green-600">${formatCurrency(item.profit)}</td>
              <td class="px-6 py-4">
                <span class="px-3 py-1 rounded-full text-sm ${item.profit_margin >= 50 ? 'bg-green-100 text-green-800' : item.profit_margin >= 30 ? 'bg-yellow-100 text-yellow-800' : 'bg-red-100 text-red-800'}">
                  ${item.profit_margin?.toFixed(1)}%
                </span>
              </td>
            </tr>
          `).join('') || '<tr><td colspan="5" class="text-center py-8 text-gray-500">لا توجد بيانات</td></tr>'}
        </tbody>
      </table>
    </div>
  `;
}

function renderEmployeePerformanceReport(data) {
  return `
    <div class="bg-white rounded-xl shadow-sm overflow-hidden">
      <table class="w-full">
        <thead class="bg-gray-50">
          <tr>
            <th class="text-right px-6 py-4 font-semibold text-gray-700">الموظف</th>
            <th class="text-right px-6 py-4 font-semibold text-gray-700">عدد الطلبات</th>
            <th class="text-right px-6 py-4 font-semibold text-gray-700">إجمالي المبيعات</th>
            <th class="text-right px-6 py-4 font-semibold text-gray-700">متوسط الطلب</th>
          </tr>
        </thead>
        <tbody class="divide-y">
          ${(data || []).map(emp => `
            <tr class="hover:bg-gray-50">
              <td class="px-6 py-4">
                <div class="flex items-center gap-3">
                  <div class="w-10 h-10 bg-blue-100 rounded-full flex items-center justify-center text-blue-600">
                    <i class="fas fa-user"></i>
                  </div>
                  <span class="font-medium text-gray-800">${emp.name}</span>
                </div>
              </td>
              <td class="px-6 py-4 text-gray-600">${emp.total_orders || 0}</td>
              <td class="px-6 py-4 font-bold text-green-600">${formatCurrency(emp.total_sales || 0)}</td>
              <td class="px-6 py-4 text-blue-600">${formatCurrency(emp.avg_order_value || 0)}</td>
            </tr>
          `).join('') || '<tr><td colspan="4" class="text-center py-8 text-gray-500">لا توجد بيانات</td></tr>'}
        </tbody>
      </table>
    </div>
  `;
}

// Employees Page
function renderEmployeesPage() {
  return `
    <div class="space-y-6">
      <div class="flex justify-between items-center">
        <div class="flex gap-2">
          <button onclick="showEmployeesTab('employees')" class="px-4 py-2 bg-blue-600 text-white rounded-xl font-medium">الموظفين</button>
          <button onclick="showEmployeesTab('roles')" class="px-4 py-2 bg-white text-gray-700 rounded-xl font-medium hover:bg-gray-50">الرتب والصلاحيات</button>
        </div>
        <button onclick="showAddEmployeeModal()" class="px-4 py-2 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition">
          <i class="fas fa-plus ml-2"></i>إضافة موظف
        </button>
      </div>
      
      <div id="employeesContent">
        <div class="text-center py-12">
          <i class="fas fa-spinner fa-spin text-4xl text-gray-400"></i>
        </div>
      </div>
    </div>
  `;
}

async function loadEmployees() {
  try {
    const [users, roles] = await Promise.all([
      api.get('/users'),
      api.get('/roles')
    ]);
    
    const content = document.getElementById('employeesContent');
    content.innerHTML = `
      <div class="bg-white rounded-xl shadow-sm overflow-hidden">
        <table class="w-full">
          <thead class="bg-gray-50">
            <tr>
              <th class="text-right px-6 py-4 font-semibold text-gray-700">الموظف</th>
              <th class="text-right px-6 py-4 font-semibold text-gray-700">البريد الإلكتروني</th>
              <th class="text-right px-6 py-4 font-semibold text-gray-700">الرتبة</th>
              <th class="text-right px-6 py-4 font-semibold text-gray-700">آخر دخول</th>
              <th class="text-right px-6 py-4 font-semibold text-gray-700">الحالة</th>
              <th class="text-center px-6 py-4 font-semibold text-gray-700">إجراءات</th>
            </tr>
          </thead>
          <tbody class="divide-y">
            ${users.map(user => `
              <tr class="hover:bg-gray-50">
                <td class="px-6 py-4">
                  <div class="flex items-center gap-3">
                    <div class="w-10 h-10 bg-blue-100 rounded-full flex items-center justify-center text-blue-600">
                      ${user.is_owner ? '<i class="fas fa-crown text-yellow-500"></i>' : '<i class="fas fa-user"></i>'}
                    </div>
                    <div>
                      <p class="font-medium text-gray-800">${user.name}</p>
                      <p class="text-sm text-gray-500">${user.phone || ''}</p>
                    </div>
                  </div>
                </td>
                <td class="px-6 py-4 text-gray-600">${user.email}</td>
                <td class="px-6 py-4">
                  <span class="px-3 py-1 bg-blue-100 text-blue-800 rounded-full text-sm font-medium">
                    ${user.role_name_ar || user.role_name}
                  </span>
                </td>
                <td class="px-6 py-4 text-gray-500 text-sm">${user.last_login ? formatDateTime(user.last_login) : 'لم يسجل دخول'}</td>
                <td class="px-6 py-4">
                  <span class="px-3 py-1 rounded-full text-sm ${user.is_active ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}">
                    ${user.is_active ? 'نشط' : 'غير نشط'}
                  </span>
                </td>
                <td class="px-6 py-4 text-center">
                  ${!user.is_owner ? `
                    <button onclick="editEmployee(${user.id})" class="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition"><i class="fas fa-edit"></i></button>
                    <button onclick="toggleEmployeeStatus(${user.id}, ${user.is_active})" class="p-2 ${user.is_active ? 'text-red-600 hover:bg-red-50' : 'text-green-600 hover:bg-green-50'} rounded-lg transition">
                      <i class="fas fa-${user.is_active ? 'ban' : 'check'}"></i>
                    </button>
                  ` : '<span class="text-gray-400">المالك</span>'}
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
    
    // Store roles for later use
    window.availableRoles = roles;
  } catch (error) {
    showToast(error.message, 'error');
  }
}

function showAddEmployeeModal() {
  const roles = window.availableRoles || [];
  
  const content = `
    <form id="employeeForm" onsubmit="saveEmployee(event)" class="space-y-4">
      <div class="grid grid-cols-2 gap-4">
        <div>
          <label class="block text-gray-700 text-sm font-semibold mb-2">الاسم *</label>
          <input type="text" name="name" required class="w-full px-4 py-2 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:outline-none">
        </div>
        <div>
          <label class="block text-gray-700 text-sm font-semibold mb-2">الهاتف</label>
          <input type="tel" name="phone" class="w-full px-4 py-2 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:outline-none">
        </div>
      </div>
      <div>
        <label class="block text-gray-700 text-sm font-semibold mb-2">البريد الإلكتروني *</label>
        <input type="email" name="email" required class="w-full px-4 py-2 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:outline-none">
      </div>
      <div>
        <label class="block text-gray-700 text-sm font-semibold mb-2">كلمة المرور *</label>
        <input type="password" name="password" required minlength="6" class="w-full px-4 py-2 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:outline-none">
      </div>
      <div class="grid grid-cols-2 gap-4">
        <div>
          <label class="block text-gray-700 text-sm font-semibold mb-2">الرتبة *</label>
          <select name="role_id" required class="w-full px-4 py-2 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:outline-none">
            <option value="">اختر الرتبة</option>
            ${roles.filter(r => r.name !== 'owner').map(role => `<option value="${role.id}">${role.name_ar}</option>`).join('')}
          </select>
        </div>
        <div>
          <label class="block text-gray-700 text-sm font-semibold mb-2">رمز PIN (4 أرقام)</label>
          <input type="text" name="pin_code" maxlength="4" pattern="[0-9]{4}" class="w-full px-4 py-2 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:outline-none">
        </div>
      </div>
    </form>
  `;
  
  showModal('إضافة موظف جديد', content, [
    `<button type="button" onclick="this.closest('.fixed').remove()" class="px-4 py-2 border border-gray-300 rounded-xl hover:bg-gray-50 transition">إلغاء</button>`,
    `<button type="submit" form="employeeForm" class="px-6 py-2 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition">حفظ</button>`
  ]);
}

async function saveEmployee(e) {
  e.preventDefault();
  const form = e.target;
  const formData = new FormData(form);
  const data = Object.fromEntries(formData.entries());
  data.role_id = parseInt(data.role_id);
  
  try {
    await api.post('/users', data);
    showToast('تم إضافة الموظف بنجاح');
    document.querySelector('.fixed')?.remove();
    loadEmployees();
  } catch (error) {
    showToast(error.message, 'error');
  }
}

async function toggleEmployeeStatus(id, currentStatus) {
  if (!confirm(currentStatus ? 'هل تريد إلغاء تنشيط هذا الموظف؟' : 'هل تريد تنشيط هذا الموظف؟')) return;
  
  try {
    await api.put(`/users/${id}`, { is_active: currentStatus ? 0 : 1 });
    showToast(currentStatus ? 'تم إلغاء تنشيط الموظف' : 'تم تنشيط الموظف');
    loadEmployees();
  } catch (error) {
    showToast(error.message, 'error');
  }
}

// Settings Page
function renderSettingsPage() {
  return `
    <div class="max-w-3xl space-y-6">
      <div class="bg-white rounded-xl shadow-sm p-6">
        <h3 class="text-lg font-bold text-gray-800 mb-4"><i class="fas fa-store ml-2 text-blue-600"></i>معلومات المطعم</h3>
        <form onsubmit="saveSettings(event)" class="space-y-4">
          <div class="grid grid-cols-2 gap-4">
            <div>
              <label class="block text-gray-700 text-sm font-semibold mb-2">اسم المطعم</label>
              <input type="text" name="restaurant_name" value="${state.settings.restaurant_name || ''}" class="w-full px-4 py-2 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:outline-none">
            </div>
            <div>
              <label class="block text-gray-700 text-sm font-semibold mb-2">الاسم بالإنجليزية</label>
              <input type="text" name="restaurant_name_en" value="${state.settings.restaurant_name_en || ''}" class="w-full px-4 py-2 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:outline-none">
            </div>
          </div>
          <div class="grid grid-cols-2 gap-4">
            <div>
              <label class="block text-gray-700 text-sm font-semibold mb-2">العملة</label>
              <input type="text" name="currency" value="${state.settings.currency || 'ج.م'}" class="w-full px-4 py-2 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:outline-none">
            </div>
            <div>
              <label class="block text-gray-700 text-sm font-semibold mb-2">نسبة الضريبة %</label>
              <input type="number" name="tax_rate" value="${state.settings.tax_rate || '14'}" step="0.1" min="0" max="100" class="w-full px-4 py-2 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:outline-none number-input">
            </div>
          </div>
          <div>
            <label class="block text-gray-700 text-sm font-semibold mb-2">رأس الفاتورة</label>
            <textarea name="receipt_header" rows="2" class="w-full px-4 py-2 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:outline-none resize-none">${state.settings.receipt_header || ''}</textarea>
          </div>
          <div>
            <label class="block text-gray-700 text-sm font-semibold mb-2">تذييل الفاتورة</label>
            <textarea name="receipt_footer" rows="2" class="w-full px-4 py-2 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:outline-none resize-none">${state.settings.receipt_footer || ''}</textarea>
          </div>
          <button type="submit" class="px-6 py-2 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition">
            <i class="fas fa-save ml-2"></i>حفظ الإعدادات
          </button>
        </form>
      </div>
      
      <div class="bg-white rounded-xl shadow-sm p-6">
        <h3 class="text-lg font-bold text-gray-800 mb-4"><i class="fas fa-bell ml-2 text-yellow-500"></i>إعدادات التنبيهات</h3>
        <div class="space-y-4">
          <label class="flex items-center gap-3 cursor-pointer">
            <input type="checkbox" ${state.settings.low_stock_alert === '1' ? 'checked' : ''} onchange="updateSetting('low_stock_alert', this.checked ? '1' : '0')" class="w-5 h-5 rounded text-blue-600">
            <span>تفعيل تنبيهات نفاذ المخزون</span>
          </label>
          <div class="flex items-center gap-4">
            <span class="text-gray-700">أيام التنبيه قبل انتهاء الصلاحية:</span>
            <input type="number" value="${state.settings.expiry_alert_days || '7'}" min="1" max="30" onchange="updateSetting('expiry_alert_days', this.value)" class="w-20 px-3 py-2 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:outline-none number-input">
          </div>
        </div>
      </div>
    </div>
  `;
}

async function saveSettings(e) {
  e.preventDefault();
  const form = e.target;
  const formData = new FormData(form);
  const data = Object.fromEntries(formData.entries());
  
  try {
    await api.put('/settings', data);
    state.settings = { ...state.settings, ...data };
    showToast('تم حفظ الإعدادات بنجاح');
  } catch (error) {
    showToast(error.message, 'error');
  }
}

async function updateSetting(key, value) {
  try {
    await api.put('/settings', { [key]: value });
    state.settings[key] = value;
    showToast('تم التحديث');
  } catch (error) {
    showToast(error.message, 'error');
  }
}

// Initialize
document.addEventListener('DOMContentLoaded', () => {
  initializeApp();
  
  // Update time every second
  setInterval(() => {
    const timeEl = document.getElementById('currentTime');
    if (timeEl) timeEl.textContent = formatTime(new Date());
  }, 1000);
});

// Navigation events - load data when needed
const originalNavigateTo = navigateTo;
navigateTo = async function(page) {
  state.currentPage = page;
  document.getElementById('mainContent').innerHTML = renderCurrentPage();
  
  // Load page-specific data
  if (page === 'orders') await loadOrders();
  if (page === 'inventory') await loadIngredients();
  if (page === 'employees') await loadEmployees();
  if (page === 'reports') setTimeout(() => loadReport('daily'), 100);
};

// Make functions globally available
window.showLoginTab = showLoginTab;
window.handlePinInput = handlePinInput;
window.handlePinKeydown = handlePinKeydown;
window.handleEmailLogin = handleEmailLogin;
window.handlePinLogin = handlePinLogin;
window.logout = logout;
window.navigateTo = navigateTo;
window.filterByCategory = filterByCategory;
window.searchProducts = searchProducts;
window.handleProductClick = handleProductClick;
window.selectProductSize = selectProductSize;
window.updateCartItemQuantity = updateCartItemQuantity;
window.removeFromCart = removeFromCart;
window.clearCart = clearCart;
window.processPayment = processPayment;
window.startShift = startShift;
window.confirmStartShift = confirmStartShift;
window.endShift = endShift;
window.confirmEndShift = confirmEndShift;
window.showNotifications = showNotifications;
window.filterOrders = filterOrders;
window.viewOrder = viewOrder;
window.updateOrderStatus = updateOrderStatus;
window.showAddProductModal = showAddProductModal;
window.saveProduct = saveProduct;
window.deleteProduct = deleteProduct;
window.editProduct = () => showToast('قريباً', 'info');
window.showInventoryTab = (tab) => { if (tab === 'ingredients') loadIngredients(); };
window.showAddIngredientModal = showAddIngredientModal;
window.saveIngredient = saveIngredient;
window.adjustStock = adjustStock;
window.submitStockAdjustment = submitStockAdjustment;
window.editIngredient = () => showToast('قريباً', 'info');
window.loadReport = loadReport;
window.showEmployeesTab = (tab) => { if (tab === 'employees') loadEmployees(); };
window.showAddEmployeeModal = showAddEmployeeModal;
window.saveEmployee = saveEmployee;
window.editEmployee = () => showToast('قريباً', 'info');
window.toggleEmployeeStatus = toggleEmployeeStatus;
window.saveSettings = saveSettings;
window.updateSetting = updateSetting;
window.showProductsTab = (tab) => { if (tab === 'products') document.getElementById('productsContent').innerHTML = renderProductsList(); };
