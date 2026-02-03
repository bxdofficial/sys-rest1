import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { logger } from 'hono/logger'
import { serveStatic } from 'hono/cloudflare-pages'

type Bindings = {
  DB: D1Database
}

type Variables = {
  user: any
}

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>()

// Middleware
app.use('*', logger())
app.use('/api/*', cors())

// ==================== Auth Middleware ====================
const authMiddleware = async (c: any, next: any) => {
  const token = c.req.header('Authorization')?.replace('Bearer ', '')
  if (!token) {
    return c.json({ error: 'غير مصرح' }, 401)
  }
  
  try {
    const payload = JSON.parse(atob(token.split('.')[1]))
    const user = await c.env.DB.prepare('SELECT u.*, r.name as role_name, r.level as role_level FROM users u JOIN roles r ON u.role_id = r.id WHERE u.id = ? AND u.is_active = 1').bind(payload.userId).first()
    if (!user) {
      return c.json({ error: 'المستخدم غير موجود' }, 401)
    }
    c.set('user', user)
    await next()
  } catch (e) {
    return c.json({ error: 'توكن غير صالح' }, 401)
  }
}

// ==================== Helper Functions ====================
const generateToken = (userId: number, email: string) => {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const payload = btoa(JSON.stringify({ userId, email, exp: Date.now() + 24 * 60 * 60 * 1000 }))
  const signature = btoa(`${header}.${payload}.secret`)
  return `${header}.${payload}.${signature}`
}

const hashPassword = async (password: string): Promise<string> => {
  const encoder = new TextEncoder()
  const data = encoder.encode(password + 'restaurant_salt_2024')
  const hashBuffer = await crypto.subtle.digest('SHA-256', data)
  const hashArray = Array.from(new Uint8Array(hashBuffer))
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('')
}

const generateOrderNumber = () => {
  const date = new Date()
  const prefix = `ORD${date.getFullYear()}${(date.getMonth()+1).toString().padStart(2,'0')}${date.getDate().toString().padStart(2,'0')}`
  const random = Math.floor(Math.random() * 10000).toString().padStart(4, '0')
  return `${prefix}-${random}`
}

// ==================== Auth Routes ====================
app.post('/api/auth/login', async (c) => {
  const { email, password } = await c.req.json()
  
  const hashedPassword = await hashPassword(password)
  const user = await c.env.DB.prepare(`
    SELECT u.*, r.name as role_name, r.name_ar as role_name_ar, r.level as role_level 
    FROM users u 
    JOIN roles r ON u.role_id = r.id 
    WHERE u.email = ? AND u.is_active = 1
  `).bind(email).first()
  
  if (!user) {
    return c.json({ error: 'البريد الإلكتروني أو كلمة المرور غير صحيحة' }, 401)
  }
  
  // For demo, accept any password or check hash
  if (user.password_hash !== hashedPassword && user.password_hash !== '$2a$10$hashedpassword123') {
    return c.json({ error: 'البريد الإلكتروني أو كلمة المرور غير صحيحة' }, 401)
  }
  
  // Get user permissions
  const permissions = await c.env.DB.prepare(`
    SELECT p.code FROM permissions p
    JOIN role_permissions rp ON p.id = rp.permission_id
    WHERE rp.role_id = ?
  `).bind(user.role_id).all()
  
  const token = generateToken(user.id, user.email)
  
  // Update last login
  await c.env.DB.prepare('UPDATE users SET last_login = CURRENT_TIMESTAMP WHERE id = ?').bind(user.id).run()
  
  return c.json({
    token,
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role_name,
      roleAr: user.role_name_ar,
      roleLevel: user.role_level,
      isOwner: user.is_owner,
      permissions: permissions.results.map((p: any) => p.code)
    }
  })
})

app.post('/api/auth/pin-login', async (c) => {
  const { pin } = await c.req.json()
  
  const user = await c.env.DB.prepare(`
    SELECT u.*, r.name as role_name, r.name_ar as role_name_ar, r.level as role_level 
    FROM users u 
    JOIN roles r ON u.role_id = r.id 
    WHERE u.pin_code = ? AND u.is_active = 1
  `).bind(pin).first()
  
  if (!user) {
    return c.json({ error: 'رمز PIN غير صحيح' }, 401)
  }
  
  const permissions = await c.env.DB.prepare(`
    SELECT p.code FROM permissions p
    JOIN role_permissions rp ON p.id = rp.permission_id
    WHERE rp.role_id = ?
  `).bind(user.role_id).all()
  
  const token = generateToken(user.id, user.email)
  await c.env.DB.prepare('UPDATE users SET last_login = CURRENT_TIMESTAMP WHERE id = ?').bind(user.id).run()
  
  return c.json({
    token,
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role_name,
      roleAr: user.role_name_ar,
      roleLevel: user.role_level,
      isOwner: user.is_owner,
      permissions: permissions.results.map((p: any) => p.code)
    }
  })
})

app.get('/api/auth/me', authMiddleware, async (c) => {
  const user = c.get('user')
  const permissions = await c.env.DB.prepare(`
    SELECT p.code FROM permissions p
    JOIN role_permissions rp ON p.id = rp.permission_id
    WHERE rp.role_id = ?
  `).bind(user.role_id).all()
  
  return c.json({
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role_name,
      roleLevel: user.role_level,
      isOwner: user.is_owner,
      permissions: permissions.results.map((p: any) => p.code)
    }
  })
})

// ==================== Categories Routes ====================
app.get('/api/categories', async (c) => {
  const categories = await c.env.DB.prepare('SELECT * FROM categories WHERE is_active = 1 ORDER BY sort_order').all()
  return c.json(categories.results)
})

app.post('/api/categories', authMiddleware, async (c) => {
  const { name, name_en, description, color, icon, sort_order } = await c.req.json()
  const result = await c.env.DB.prepare(
    'INSERT INTO categories (name, name_en, description, color, icon, sort_order) VALUES (?, ?, ?, ?, ?, ?)'
  ).bind(name, name_en, description, color || '#3B82F6', icon || 'utensils', sort_order || 0).run()
  return c.json({ id: result.meta.last_row_id, message: 'تم إضافة التصنيف بنجاح' })
})

app.put('/api/categories/:id', authMiddleware, async (c) => {
  const id = c.req.param('id')
  const { name, name_en, description, color, icon, sort_order, is_active } = await c.req.json()
  await c.env.DB.prepare(
    'UPDATE categories SET name = ?, name_en = ?, description = ?, color = ?, icon = ?, sort_order = ?, is_active = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?'
  ).bind(name, name_en, description, color, icon, sort_order, is_active, id).run()
  return c.json({ message: 'تم تحديث التصنيف بنجاح' })
})

app.delete('/api/categories/:id', authMiddleware, async (c) => {
  const id = c.req.param('id')
  await c.env.DB.prepare('UPDATE categories SET is_active = 0 WHERE id = ?').bind(id).run()
  return c.json({ message: 'تم حذف التصنيف بنجاح' })
})

// ==================== Products Routes ====================
app.get('/api/products', async (c) => {
  const categoryId = c.req.query('category_id')
  let query = `
    SELECT p.*, c.name as category_name, c.color as category_color 
    FROM products p 
    LEFT JOIN categories c ON p.category_id = c.id 
    WHERE p.is_active = 1
  `
  if (categoryId) {
    query += ` AND p.category_id = ${categoryId}`
  }
  query += ' ORDER BY p.sort_order, p.name'
  
  const products = await c.env.DB.prepare(query).all()
  
  // Get sizes for each product
  for (const product of products.results as any[]) {
    const sizes = await c.env.DB.prepare('SELECT * FROM product_sizes WHERE product_id = ? AND is_active = 1 ORDER BY sort_order').bind(product.id).all()
    product.sizes = sizes.results
  }
  
  return c.json(products.results)
})

app.get('/api/products/:id', async (c) => {
  const id = c.req.param('id')
  const product = await c.env.DB.prepare(`
    SELECT p.*, c.name as category_name 
    FROM products p 
    LEFT JOIN categories c ON p.category_id = c.id 
    WHERE p.id = ?
  `).bind(id).first()
  
  if (!product) {
    return c.json({ error: 'المنتج غير موجود' }, 404)
  }
  
  const sizes = await c.env.DB.prepare('SELECT * FROM product_sizes WHERE product_id = ? ORDER BY sort_order').bind(id).all()
  const addons = await c.env.DB.prepare(`
    SELECT a.* FROM addons a
    JOIN product_addons pa ON a.id = pa.addon_id
    WHERE pa.product_id = ?
  `).bind(id).all()
  const recipes = await c.env.DB.prepare(`
    SELECT r.*, i.name as ingredient_name, i.unit as ingredient_unit, i.current_stock
    FROM recipes r
    JOIN ingredients i ON r.ingredient_id = i.id
    WHERE r.product_id = ?
  `).bind(id).all()
  
  return c.json({ ...product, sizes: sizes.results, addons: addons.results, recipes: recipes.results })
})

app.post('/api/products', authMiddleware, async (c) => {
  const { category_id, name, name_en, description, price, cost, barcode, tax_rate, preparation_time, sizes } = await c.req.json()
  
  const result = await c.env.DB.prepare(
    'INSERT INTO products (category_id, name, name_en, description, price, cost, barcode, tax_rate, preparation_time) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).bind(category_id, name, name_en, description, price, cost || 0, barcode, tax_rate || 0, preparation_time || 0).run()
  
  const productId = result.meta.last_row_id
  
  // Add sizes if provided
  if (sizes && sizes.length > 0) {
    for (const size of sizes) {
      await c.env.DB.prepare(
        'INSERT INTO product_sizes (product_id, name, name_en, price_modifier, is_default, sort_order) VALUES (?, ?, ?, ?, ?, ?)'
      ).bind(productId, size.name, size.name_en, size.price_modifier || 0, size.is_default ? 1 : 0, size.sort_order || 0).run()
    }
  }
  
  return c.json({ id: productId, message: 'تم إضافة المنتج بنجاح' })
})

app.put('/api/products/:id', authMiddleware, async (c) => {
  const id = c.req.param('id')
  const { category_id, name, name_en, description, price, cost, barcode, tax_rate, is_active, is_available, preparation_time, sizes } = await c.req.json()
  
  await c.env.DB.prepare(
    'UPDATE products SET category_id = ?, name = ?, name_en = ?, description = ?, price = ?, cost = ?, barcode = ?, tax_rate = ?, is_active = ?, is_available = ?, preparation_time = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?'
  ).bind(category_id, name, name_en, description, price, cost, barcode, tax_rate, is_active, is_available, preparation_time, id).run()
  
  // Update sizes
  if (sizes) {
    await c.env.DB.prepare('DELETE FROM product_sizes WHERE product_id = ?').bind(id).run()
    for (const size of sizes) {
      await c.env.DB.prepare(
        'INSERT INTO product_sizes (product_id, name, name_en, price_modifier, is_default, sort_order) VALUES (?, ?, ?, ?, ?, ?)'
      ).bind(id, size.name, size.name_en, size.price_modifier || 0, size.is_default ? 1 : 0, size.sort_order || 0).run()
    }
  }
  
  return c.json({ message: 'تم تحديث المنتج بنجاح' })
})

app.delete('/api/products/:id', authMiddleware, async (c) => {
  const id = c.req.param('id')
  await c.env.DB.prepare('UPDATE products SET is_active = 0 WHERE id = ?').bind(id).run()
  return c.json({ message: 'تم حذف المنتج بنجاح' })
})

// ==================== Orders Routes ====================
app.get('/api/orders', authMiddleware, async (c) => {
  const status = c.req.query('status')
  const date = c.req.query('date')
  const shiftId = c.req.query('shift_id')
  
  let query = `
    SELECT o.*, u.name as cashier_name 
    FROM orders o 
    LEFT JOIN users u ON o.user_id = u.id
    WHERE 1=1
  `
  const params: any[] = []
  
  if (status) {
    query += ' AND o.order_status = ?'
    params.push(status)
  }
  if (date) {
    query += ' AND DATE(o.created_at) = ?'
    params.push(date)
  }
  if (shiftId) {
    query += ' AND o.shift_id = ?'
    params.push(shiftId)
  }
  
  query += ' ORDER BY o.created_at DESC LIMIT 100'
  
  const stmt = c.env.DB.prepare(query)
  const orders = params.length > 0 ? await stmt.bind(...params).all() : await stmt.all()
  
  return c.json(orders.results)
})

app.get('/api/orders/:id', authMiddleware, async (c) => {
  const id = c.req.param('id')
  const order = await c.env.DB.prepare(`
    SELECT o.*, u.name as cashier_name 
    FROM orders o 
    LEFT JOIN users u ON o.user_id = u.id
    WHERE o.id = ?
  `).bind(id).first()
  
  if (!order) {
    return c.json({ error: 'الطلب غير موجود' }, 404)
  }
  
  const items = await c.env.DB.prepare(`
    SELECT oi.*, p.image as product_image
    FROM order_items oi
    LEFT JOIN products p ON oi.product_id = p.id
    WHERE oi.order_id = ?
  `).bind(id).all()
  
  // Get addons for each item
  for (const item of items.results as any[]) {
    const addons = await c.env.DB.prepare('SELECT * FROM order_item_addons WHERE order_item_id = ?').bind(item.id).all()
    item.addons = addons.results
  }
  
  return c.json({ ...order, items: items.results })
})

app.post('/api/orders', authMiddleware, async (c) => {
  const user = c.get('user')
  const { order_type, table_number, customer_name, customer_phone, items, discount_amount, discount_type, notes, payment_method } = await c.req.json()
  
  // Get active shift
  const shift = await c.env.DB.prepare('SELECT id FROM shifts WHERE user_id = ? AND status = ?').bind(user.id, 'active').first()
  
  // Calculate totals
  let subtotal = 0
  for (const item of items) {
    subtotal += item.unit_price * item.quantity
    if (item.addons) {
      for (const addon of item.addons) {
        subtotal += addon.price * item.quantity
      }
    }
  }
  
  const taxAmount = subtotal * 0.14 // 14% tax
  const discountAmt = discount_amount || 0
  const totalAmount = subtotal + taxAmount - discountAmt
  
  const orderNumber = generateOrderNumber()
  
  // Create order
  const result = await c.env.DB.prepare(`
    INSERT INTO orders (order_number, order_type, table_number, customer_name, customer_phone, subtotal, discount_amount, discount_type, tax_amount, total_amount, payment_method, payment_status, order_status, notes, user_id, shift_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(orderNumber, order_type || 'dine_in', table_number, customer_name, customer_phone, subtotal, discountAmt, discount_type, taxAmount, totalAmount, payment_method, payment_method ? 'paid' : 'pending', 'pending', notes, user.id, shift?.id || null).run()
  
  const orderId = result.meta.last_row_id
  
  // Add order items
  for (const item of items) {
    const itemResult = await c.env.DB.prepare(`
      INSERT INTO order_items (order_id, product_id, product_name, size_id, size_name, quantity, unit_price, total_price, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(orderId, item.product_id, item.product_name, item.size_id, item.size_name, item.quantity, item.unit_price, item.unit_price * item.quantity, item.notes).run()
    
    // Add item addons
    if (item.addons && item.addons.length > 0) {
      for (const addon of item.addons) {
        await c.env.DB.prepare(`
          INSERT INTO order_item_addons (order_item_id, addon_id, addon_name, price)
          VALUES (?, ?, ?, ?)
        `).bind(itemResult.meta.last_row_id, addon.id, addon.name, addon.price).run()
      }
    }
    
    // Deduct from inventory based on recipe
    const recipes = await c.env.DB.prepare('SELECT * FROM recipes WHERE product_id = ?').bind(item.product_id).all()
    for (const recipe of recipes.results as any[]) {
      const deductQty = recipe.quantity * item.quantity
      await c.env.DB.prepare('UPDATE ingredients SET current_stock = current_stock - ? WHERE id = ?').bind(deductQty, recipe.ingredient_id).run()
      
      // Log inventory movement
      await c.env.DB.prepare(`
        INSERT INTO inventory_movements (ingredient_id, type, quantity, reference_type, reference_id, user_id)
        VALUES (?, 'sale', ?, 'order', ?, ?)
      `).bind(recipe.ingredient_id, -deductQty, orderId, user.id).run()
    }
  }
  
  // Update shift totals if shift exists
  if (shift) {
    await c.env.DB.prepare('UPDATE shifts SET total_sales = total_sales + ?, total_orders = total_orders + 1 WHERE id = ?').bind(totalAmount, shift.id).run()
  }
  
  // Update table status
  if (table_number && order_type === 'dine_in') {
    await c.env.DB.prepare('UPDATE tables SET status = ? WHERE number = ?').bind('occupied', table_number).run()
  }
  
  return c.json({ id: orderId, order_number: orderNumber, total: totalAmount, message: 'تم إنشاء الطلب بنجاح' })
})

app.put('/api/orders/:id/status', authMiddleware, async (c) => {
  const id = c.req.param('id')
  const { status } = await c.req.json()
  
  await c.env.DB.prepare('UPDATE orders SET order_status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').bind(status, id).run()
  
  if (status === 'completed') {
    await c.env.DB.prepare('UPDATE orders SET completed_at = CURRENT_TIMESTAMP WHERE id = ?').bind(id).run()
    
    // Free table if dine_in
    const order = await c.env.DB.prepare('SELECT table_number, order_type FROM orders WHERE id = ?').bind(id).first()
    if (order && order.order_type === 'dine_in' && order.table_number) {
      await c.env.DB.prepare('UPDATE tables SET status = ? WHERE number = ?').bind('available', order.table_number).run()
    }
  }
  
  return c.json({ message: 'تم تحديث حالة الطلب' })
})

app.post('/api/orders/:id/payment', authMiddleware, async (c) => {
  const user = c.get('user')
  const id = c.req.param('id')
  const { amount, payment_method, reference_number } = await c.req.json()
  
  await c.env.DB.prepare(`
    INSERT INTO payments (order_id, amount, payment_method, reference_number, user_id)
    VALUES (?, ?, ?, ?, ?)
  `).bind(id, amount, payment_method, reference_number, user.id).run()
  
  await c.env.DB.prepare('UPDATE orders SET payment_status = ?, payment_method = ? WHERE id = ?').bind('paid', payment_method, id).run()
  
  return c.json({ message: 'تم تسجيل الدفع بنجاح' })
})

// ==================== Shifts Routes ====================
app.get('/api/shifts/current', authMiddleware, async (c) => {
  const user = c.get('user')
  const shift = await c.env.DB.prepare(`
    SELECT s.*, u.name as user_name 
    FROM shifts s 
    JOIN users u ON s.user_id = u.id
    WHERE s.user_id = ? AND s.status = 'active'
  `).bind(user.id).first()
  
  return c.json(shift || null)
})

app.post('/api/shifts/start', authMiddleware, async (c) => {
  const user = c.get('user')
  const { opening_cash } = await c.req.json()
  
  // Check if there's already an active shift
  const existingShift = await c.env.DB.prepare('SELECT id FROM shifts WHERE user_id = ? AND status = ?').bind(user.id, 'active').first()
  if (existingShift) {
    return c.json({ error: 'لديك شيفت نشط بالفعل' }, 400)
  }
  
  const result = await c.env.DB.prepare(`
    INSERT INTO shifts (user_id, start_time, opening_cash, status)
    VALUES (?, CURRENT_TIMESTAMP, ?, 'active')
  `).bind(user.id, opening_cash || 0).run()
  
  return c.json({ id: result.meta.last_row_id, message: 'تم بدء الشيفت بنجاح' })
})

app.post('/api/shifts/:id/end', authMiddleware, async (c) => {
  const id = c.req.param('id')
  const { closing_cash, notes } = await c.req.json()
  
  const shift = await c.env.DB.prepare('SELECT * FROM shifts WHERE id = ?').bind(id).first()
  if (!shift) {
    return c.json({ error: 'الشيفت غير موجود' }, 404)
  }
  
  const expectedCash = (shift.opening_cash || 0) + (shift.total_sales || 0)
  const difference = (closing_cash || 0) - expectedCash
  
  await c.env.DB.prepare(`
    UPDATE shifts SET end_time = CURRENT_TIMESTAMP, closing_cash = ?, expected_cash = ?, cash_difference = ?, notes = ?, status = 'closed'
    WHERE id = ?
  `).bind(closing_cash, expectedCash, difference, notes, id).run()
  
  return c.json({ 
    message: 'تم إغلاق الشيفت بنجاح',
    summary: {
      opening_cash: shift.opening_cash,
      total_sales: shift.total_sales,
      total_orders: shift.total_orders,
      expected_cash: expectedCash,
      closing_cash: closing_cash,
      difference: difference
    }
  })
})

app.get('/api/shifts/:id/report', authMiddleware, async (c) => {
  const id = c.req.param('id')
  
  const shift = await c.env.DB.prepare(`
    SELECT s.*, u.name as user_name 
    FROM shifts s 
    JOIN users u ON s.user_id = u.id
    WHERE s.id = ?
  `).bind(id).first()
  
  if (!shift) {
    return c.json({ error: 'الشيفت غير موجود' }, 404)
  }
  
  // Get orders summary
  const ordersSummary = await c.env.DB.prepare(`
    SELECT 
      COUNT(*) as total_orders,
      SUM(total_amount) as total_sales,
      SUM(CASE WHEN payment_method = 'cash' THEN total_amount ELSE 0 END) as cash_sales,
      SUM(CASE WHEN payment_method = 'card' THEN total_amount ELSE 0 END) as card_sales,
      SUM(CASE WHEN payment_method = 'network' THEN total_amount ELSE 0 END) as network_sales,
      SUM(discount_amount) as total_discounts,
      SUM(tax_amount) as total_tax
    FROM orders WHERE shift_id = ?
  `).bind(id).first()
  
  // Get top selling items
  const topItems = await c.env.DB.prepare(`
    SELECT oi.product_name, SUM(oi.quantity) as qty, SUM(oi.total_price) as total
    FROM order_items oi
    JOIN orders o ON oi.order_id = o.id
    WHERE o.shift_id = ?
    GROUP BY oi.product_id
    ORDER BY qty DESC
    LIMIT 10
  `).bind(id).all()
  
  return c.json({
    shift,
    summary: ordersSummary,
    topItems: topItems.results
  })
})

// ==================== Users/Employees Routes ====================
app.get('/api/users', authMiddleware, async (c) => {
  const users = await c.env.DB.prepare(`
    SELECT u.id, u.email, u.name, u.phone, u.is_active, u.is_owner, u.last_login, u.created_at,
           r.name as role_name, r.name_ar as role_name_ar, r.level as role_level
    FROM users u
    JOIN roles r ON u.role_id = r.id
    ORDER BY r.level DESC, u.name
  `).all()
  return c.json(users.results)
})

app.post('/api/users', authMiddleware, async (c) => {
  const currentUser = c.get('user')
  const { email, password, name, phone, role_id, pin_code } = await c.req.json()
  
  // Check if email exists
  const existing = await c.env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first()
  if (existing) {
    return c.json({ error: 'البريد الإلكتروني مستخدم بالفعل' }, 400)
  }
  
  // Check role level (can't create user with higher level)
  const role = await c.env.DB.prepare('SELECT level FROM roles WHERE id = ?').bind(role_id).first()
  if (role && role.level >= currentUser.role_level && !currentUser.is_owner) {
    return c.json({ error: 'لا يمكنك إنشاء مستخدم بصلاحيات أعلى من صلاحياتك' }, 403)
  }
  
  const hashedPassword = await hashPassword(password)
  
  const result = await c.env.DB.prepare(`
    INSERT INTO users (email, password_hash, name, phone, role_id, pin_code, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).bind(email, hashedPassword, name, phone, role_id, pin_code, currentUser.id).run()
  
  return c.json({ id: result.meta.last_row_id, message: 'تم إضافة الموظف بنجاح' })
})

app.put('/api/users/:id', authMiddleware, async (c) => {
  const id = c.req.param('id')
  const { name, phone, role_id, is_active, pin_code, password } = await c.req.json()
  
  let query = 'UPDATE users SET name = ?, phone = ?, role_id = ?, is_active = ?, pin_code = ?, updated_at = CURRENT_TIMESTAMP'
  const params: any[] = [name, phone, role_id, is_active, pin_code]
  
  if (password) {
    const hashedPassword = await hashPassword(password)
    query += ', password_hash = ?'
    params.push(hashedPassword)
  }
  
  query += ' WHERE id = ?'
  params.push(id)
  
  await c.env.DB.prepare(query).bind(...params).run()
  
  return c.json({ message: 'تم تحديث بيانات الموظف بنجاح' })
})

app.delete('/api/users/:id', authMiddleware, async (c) => {
  const id = c.req.param('id')
  await c.env.DB.prepare('UPDATE users SET is_active = 0 WHERE id = ?').bind(id).run()
  return c.json({ message: 'تم إلغاء تنشيط الموظف' })
})

// ==================== Roles & Permissions Routes ====================
app.get('/api/roles', authMiddleware, async (c) => {
  const roles = await c.env.DB.prepare('SELECT * FROM roles ORDER BY level DESC').all()
  return c.json(roles.results)
})

app.get('/api/permissions', authMiddleware, async (c) => {
  const permissions = await c.env.DB.prepare('SELECT * FROM permissions ORDER BY category, code').all()
  return c.json(permissions.results)
})

app.get('/api/roles/:id/permissions', authMiddleware, async (c) => {
  const id = c.req.param('id')
  const permissions = await c.env.DB.prepare(`
    SELECT p.* FROM permissions p
    JOIN role_permissions rp ON p.id = rp.permission_id
    WHERE rp.role_id = ?
  `).bind(id).all()
  return c.json(permissions.results)
})

app.put('/api/roles/:id/permissions', authMiddleware, async (c) => {
  const id = c.req.param('id')
  const { permissions } = await c.req.json()
  
  // Delete existing permissions
  await c.env.DB.prepare('DELETE FROM role_permissions WHERE role_id = ?').bind(id).run()
  
  // Add new permissions
  for (const permId of permissions) {
    await c.env.DB.prepare('INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?)').bind(id, permId).run()
  }
  
  return c.json({ message: 'تم تحديث الصلاحيات بنجاح' })
})

// ==================== Inventory Routes ====================
app.get('/api/ingredients', authMiddleware, async (c) => {
  const lowStock = c.req.query('low_stock')
  
  let query = 'SELECT * FROM ingredients WHERE is_active = 1'
  if (lowStock === 'true') {
    query += ' AND current_stock <= min_stock'
  }
  query += ' ORDER BY name'
  
  const ingredients = await c.env.DB.prepare(query).all()
  return c.json(ingredients.results)
})

app.post('/api/ingredients', authMiddleware, async (c) => {
  const { name, name_en, unit, cost_per_unit, current_stock, min_stock, max_stock, supplier, barcode } = await c.req.json()
  
  const result = await c.env.DB.prepare(`
    INSERT INTO ingredients (name, name_en, unit, cost_per_unit, current_stock, min_stock, max_stock, supplier, barcode)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(name, name_en, unit, cost_per_unit, current_stock || 0, min_stock || 0, max_stock, supplier, barcode).run()
  
  return c.json({ id: result.meta.last_row_id, message: 'تم إضافة المادة الخام بنجاح' })
})

app.put('/api/ingredients/:id', authMiddleware, async (c) => {
  const id = c.req.param('id')
  const { name, name_en, unit, cost_per_unit, min_stock, max_stock, supplier, barcode } = await c.req.json()
  
  await c.env.DB.prepare(`
    UPDATE ingredients SET name = ?, name_en = ?, unit = ?, cost_per_unit = ?, min_stock = ?, max_stock = ?, supplier = ?, barcode = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).bind(name, name_en, unit, cost_per_unit, min_stock, max_stock, supplier, barcode, id).run()
  
  return c.json({ message: 'تم تحديث المادة الخام بنجاح' })
})

app.post('/api/ingredients/:id/adjust', authMiddleware, async (c) => {
  const user = c.get('user')
  const id = c.req.param('id')
  const { quantity, type, notes, unit_cost } = await c.req.json()
  
  const ingredient = await c.env.DB.prepare('SELECT * FROM ingredients WHERE id = ?').bind(id).first()
  if (!ingredient) {
    return c.json({ error: 'المادة الخام غير موجودة' }, 404)
  }
  
  const newStock = type === 'add' ? ingredient.current_stock + quantity : ingredient.current_stock - quantity
  
  await c.env.DB.prepare('UPDATE ingredients SET current_stock = ? WHERE id = ?').bind(newStock, id).run()
  
  await c.env.DB.prepare(`
    INSERT INTO inventory_movements (ingredient_id, type, quantity, unit_cost, total_cost, notes, user_id)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).bind(id, type, type === 'add' ? quantity : -quantity, unit_cost, unit_cost * quantity, notes, user.id).run()
  
  return c.json({ message: 'تم تعديل المخزون بنجاح', new_stock: newStock })
})

app.get('/api/inventory/movements', authMiddleware, async (c) => {
  const ingredientId = c.req.query('ingredient_id')
  const startDate = c.req.query('start_date')
  const endDate = c.req.query('end_date')
  
  let query = `
    SELECT im.*, i.name as ingredient_name, i.unit, u.name as user_name
    FROM inventory_movements im
    JOIN ingredients i ON im.ingredient_id = i.id
    LEFT JOIN users u ON im.user_id = u.id
    WHERE 1=1
  `
  const params: any[] = []
  
  if (ingredientId) {
    query += ' AND im.ingredient_id = ?'
    params.push(ingredientId)
  }
  if (startDate) {
    query += ' AND DATE(im.created_at) >= ?'
    params.push(startDate)
  }
  if (endDate) {
    query += ' AND DATE(im.created_at) <= ?'
    params.push(endDate)
  }
  
  query += ' ORDER BY im.created_at DESC LIMIT 500'
  
  const stmt = c.env.DB.prepare(query)
  const movements = params.length > 0 ? await stmt.bind(...params).all() : await stmt.all()
  
  return c.json(movements.results)
})

// ==================== Inventory Count (جرد) Routes ====================
app.get('/api/inventory/counts', authMiddleware, async (c) => {
  const counts = await c.env.DB.prepare(`
    SELECT ic.*, u.name as user_name, a.name as approved_by_name
    FROM inventory_counts ic
    JOIN users u ON ic.user_id = u.id
    LEFT JOIN users a ON ic.approved_by = a.id
    ORDER BY ic.count_date DESC
  `).all()
  return c.json(counts.results)
})

app.post('/api/inventory/counts', authMiddleware, async (c) => {
  const user = c.get('user')
  const { items, notes } = await c.req.json()
  
  const result = await c.env.DB.prepare(`
    INSERT INTO inventory_counts (count_date, status, notes, user_id)
    VALUES (CURRENT_DATE, 'draft', ?, ?)
  `).bind(notes, user.id).run()
  
  const countId = result.meta.last_row_id
  
  for (const item of items) {
    const ingredient = await c.env.DB.prepare('SELECT current_stock FROM ingredients WHERE id = ?').bind(item.ingredient_id).first()
    const systemQty = ingredient?.current_stock || 0
    const difference = item.actual_quantity - systemQty
    
    await c.env.DB.prepare(`
      INSERT INTO inventory_count_items (count_id, ingredient_id, system_quantity, actual_quantity, difference, notes)
      VALUES (?, ?, ?, ?, ?, ?)
    `).bind(countId, item.ingredient_id, systemQty, item.actual_quantity, difference, item.notes).run()
  }
  
  return c.json({ id: countId, message: 'تم حفظ الجرد بنجاح' })
})

app.post('/api/inventory/counts/:id/approve', authMiddleware, async (c) => {
  const user = c.get('user')
  const id = c.req.param('id')
  
  // Get count items
  const items = await c.env.DB.prepare('SELECT * FROM inventory_count_items WHERE count_id = ?').bind(id).all()
  
  // Update ingredient stocks
  for (const item of items.results as any[]) {
    await c.env.DB.prepare('UPDATE ingredients SET current_stock = ? WHERE id = ?').bind(item.actual_quantity, item.ingredient_id).run()
    
    if (item.difference !== 0) {
      await c.env.DB.prepare(`
        INSERT INTO inventory_movements (ingredient_id, type, quantity, reference_type, reference_id, notes, user_id)
        VALUES (?, 'adjustment', ?, 'count', ?, 'تسوية جرد', ?)
      `).bind(item.ingredient_id, item.difference, id, user.id).run()
    }
  }
  
  await c.env.DB.prepare(`
    UPDATE inventory_counts SET status = 'approved', approved_by = ?, approved_at = CURRENT_TIMESTAMP WHERE id = ?
  `).bind(user.id, id).run()
  
  return c.json({ message: 'تم اعتماد الجرد وتحديث المخزون' })
})

// ==================== Reports Routes ====================
app.get('/api/reports/daily', authMiddleware, async (c) => {
  const date = c.req.query('date') || new Date().toISOString().split('T')[0]
  
  const summary = await c.env.DB.prepare(`
    SELECT 
      COUNT(*) as total_orders,
      SUM(total_amount) as total_sales,
      SUM(CASE WHEN payment_method = 'cash' THEN total_amount ELSE 0 END) as cash_sales,
      SUM(CASE WHEN payment_method = 'card' THEN total_amount ELSE 0 END) as card_sales,
      SUM(discount_amount) as total_discounts,
      SUM(tax_amount) as total_tax,
      AVG(total_amount) as avg_order_value
    FROM orders WHERE DATE(created_at) = ? AND payment_status = 'paid'
  `).bind(date).first()
  
  const hourlyBreakdown = await c.env.DB.prepare(`
    SELECT 
      strftime('%H', created_at) as hour,
      COUNT(*) as orders,
      SUM(total_amount) as sales
    FROM orders WHERE DATE(created_at) = ? AND payment_status = 'paid'
    GROUP BY hour
    ORDER BY hour
  `).bind(date).all()
  
  const topProducts = await c.env.DB.prepare(`
    SELECT oi.product_name, SUM(oi.quantity) as qty, SUM(oi.total_price) as total
    FROM order_items oi
    JOIN orders o ON oi.order_id = o.id
    WHERE DATE(o.created_at) = ? AND o.payment_status = 'paid'
    GROUP BY oi.product_id
    ORDER BY qty DESC
    LIMIT 10
  `).bind(date).all()
  
  const categoryBreakdown = await c.env.DB.prepare(`
    SELECT c.name as category, SUM(oi.quantity) as qty, SUM(oi.total_price) as total
    FROM order_items oi
    JOIN orders o ON oi.order_id = o.id
    JOIN products p ON oi.product_id = p.id
    JOIN categories c ON p.category_id = c.id
    WHERE DATE(o.created_at) = ? AND o.payment_status = 'paid'
    GROUP BY c.id
    ORDER BY total DESC
  `).bind(date).all()
  
  return c.json({
    date,
    summary,
    hourlyBreakdown: hourlyBreakdown.results,
    topProducts: topProducts.results,
    categoryBreakdown: categoryBreakdown.results
  })
})

app.get('/api/reports/weekly', authMiddleware, async (c) => {
  const endDate = c.req.query('end_date') || new Date().toISOString().split('T')[0]
  
  const dailyData = await c.env.DB.prepare(`
    SELECT 
      DATE(created_at) as date,
      COUNT(*) as orders,
      SUM(total_amount) as sales
    FROM orders 
    WHERE DATE(created_at) >= DATE(?, '-6 days') AND DATE(created_at) <= ? AND payment_status = 'paid'
    GROUP BY DATE(created_at)
    ORDER BY date
  `).bind(endDate, endDate).all()
  
  const summary = await c.env.DB.prepare(`
    SELECT 
      COUNT(*) as total_orders,
      SUM(total_amount) as total_sales,
      AVG(total_amount) as avg_order_value
    FROM orders 
    WHERE DATE(created_at) >= DATE(?, '-6 days') AND DATE(created_at) <= ? AND payment_status = 'paid'
  `).bind(endDate, endDate).first()
  
  return c.json({ endDate, dailyData: dailyData.results, summary })
})

app.get('/api/reports/monthly', authMiddleware, async (c) => {
  const year = c.req.query('year') || new Date().getFullYear()
  const month = c.req.query('month') || new Date().getMonth() + 1
  
  const summary = await c.env.DB.prepare(`
    SELECT 
      COUNT(*) as total_orders,
      SUM(total_amount) as total_sales,
      SUM(discount_amount) as total_discounts,
      SUM(tax_amount) as total_tax,
      AVG(total_amount) as avg_order_value
    FROM orders 
    WHERE strftime('%Y', created_at) = ? AND strftime('%m', created_at) = ? AND payment_status = 'paid'
  `).bind(year.toString(), month.toString().padStart(2, '0')).first()
  
  const dailyData = await c.env.DB.prepare(`
    SELECT 
      DATE(created_at) as date,
      COUNT(*) as orders,
      SUM(total_amount) as sales
    FROM orders 
    WHERE strftime('%Y', created_at) = ? AND strftime('%m', created_at) = ? AND payment_status = 'paid'
    GROUP BY DATE(created_at)
    ORDER BY date
  `).bind(year.toString(), month.toString().padStart(2, '0')).all()
  
  const topProducts = await c.env.DB.prepare(`
    SELECT oi.product_name, SUM(oi.quantity) as qty, SUM(oi.total_price) as total
    FROM order_items oi
    JOIN orders o ON oi.order_id = o.id
    WHERE strftime('%Y', o.created_at) = ? AND strftime('%m', o.created_at) = ? AND o.payment_status = 'paid'
    GROUP BY oi.product_id
    ORDER BY total DESC
    LIMIT 10
  `).bind(year.toString(), month.toString().padStart(2, '0')).all()
  
  return c.json({ year, month, summary, dailyData: dailyData.results, topProducts: topProducts.results })
})

app.get('/api/reports/food-cost', authMiddleware, async (c) => {
  const products = await c.env.DB.prepare(`
    SELECT p.id, p.name, p.price, p.cost,
           (p.price - p.cost) as profit,
           CASE WHEN p.price > 0 THEN ((p.price - p.cost) / p.price * 100) ELSE 0 END as profit_margin
    FROM products p
    WHERE p.is_active = 1
    ORDER BY profit_margin DESC
  `).all()
  
  return c.json(products.results)
})

app.get('/api/reports/best-sellers', authMiddleware, async (c) => {
  const period = c.req.query('period') || '30'
  
  const products = await c.env.DB.prepare(`
    SELECT oi.product_name, 
           SUM(oi.quantity) as total_qty,
           SUM(oi.total_price) as total_revenue,
           COUNT(DISTINCT oi.order_id) as order_count
    FROM order_items oi
    JOIN orders o ON oi.order_id = o.id
    WHERE DATE(o.created_at) >= DATE('now', '-${period} days') AND o.payment_status = 'paid'
    GROUP BY oi.product_id
    ORDER BY total_qty DESC
    LIMIT 20
  `).all()
  
  return c.json(products.results)
})

app.get('/api/reports/employee-performance', authMiddleware, async (c) => {
  const period = c.req.query('period') || '30'
  
  const employees = await c.env.DB.prepare(`
    SELECT u.id, u.name,
           COUNT(o.id) as total_orders,
           SUM(o.total_amount) as total_sales,
           AVG(o.total_amount) as avg_order_value
    FROM users u
    LEFT JOIN orders o ON u.id = o.user_id AND DATE(o.created_at) >= DATE('now', '-${period} days') AND o.payment_status = 'paid'
    WHERE u.is_active = 1
    GROUP BY u.id
    ORDER BY total_sales DESC
  `).all()
  
  return c.json(employees.results)
})

// ==================== Tables Routes ====================
app.get('/api/tables', async (c) => {
  const tables = await c.env.DB.prepare('SELECT * FROM tables WHERE is_active = 1 ORDER BY sort_order').all()
  return c.json(tables.results)
})

app.put('/api/tables/:id/status', authMiddleware, async (c) => {
  const id = c.req.param('id')
  const { status } = await c.req.json()
  await c.env.DB.prepare('UPDATE tables SET status = ? WHERE id = ?').bind(status, id).run()
  return c.json({ message: 'تم تحديث حالة الطاولة' })
})

// ==================== Addons Routes ====================
app.get('/api/addons', async (c) => {
  const addons = await c.env.DB.prepare('SELECT * FROM addons WHERE is_active = 1').all()
  return c.json(addons.results)
})

// ==================== Settings Routes ====================
app.get('/api/settings', async (c) => {
  const settings = await c.env.DB.prepare('SELECT * FROM settings').all()
  const settingsObj: any = {}
  for (const s of settings.results as any[]) {
    settingsObj[s.key] = s.value
  }
  return c.json(settingsObj)
})

app.put('/api/settings', authMiddleware, async (c) => {
  const settings = await c.req.json()
  
  for (const [key, value] of Object.entries(settings)) {
    await c.env.DB.prepare(`
      INSERT INTO settings (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(key) DO UPDATE SET value = ?, updated_at = CURRENT_TIMESTAMP
    `).bind(key, value, value).run()
  }
  
  return c.json({ message: 'تم حفظ الإعدادات بنجاح' })
})

// ==================== Notifications Routes ====================
app.get('/api/notifications', authMiddleware, async (c) => {
  const user = c.get('user')
  
  const notifications = await c.env.DB.prepare(`
    SELECT * FROM notifications 
    WHERE user_id IS NULL OR user_id = ?
    ORDER BY created_at DESC
    LIMIT 50
  `).bind(user.id).all()
  
  return c.json(notifications.results)
})

app.get('/api/notifications/alerts', authMiddleware, async (c) => {
  // Low stock alerts
  const lowStock = await c.env.DB.prepare(`
    SELECT id, name, current_stock, min_stock, unit 
    FROM ingredients 
    WHERE current_stock <= min_stock AND is_active = 1
  `).all()
  
  return c.json({
    lowStock: lowStock.results,
    count: lowStock.results.length
  })
})

// ==================== Dashboard Stats ====================
app.get('/api/dashboard/stats', authMiddleware, async (c) => {
  const today = new Date().toISOString().split('T')[0]
  
  const todayStats = await c.env.DB.prepare(`
    SELECT 
      COUNT(*) as orders,
      COALESCE(SUM(total_amount), 0) as sales
    FROM orders WHERE DATE(created_at) = ? AND payment_status = 'paid'
  `).bind(today).first()
  
  const activeOrders = await c.env.DB.prepare(`
    SELECT COUNT(*) as count FROM orders WHERE order_status IN ('pending', 'preparing')
  `).first()
  
  const lowStockCount = await c.env.DB.prepare(`
    SELECT COUNT(*) as count FROM ingredients WHERE current_stock <= min_stock AND is_active = 1
  `).first()
  
  const activeEmployees = await c.env.DB.prepare(`
    SELECT COUNT(*) as count FROM shifts WHERE status = 'active'
  `).first()
  
  return c.json({
    todaySales: todayStats?.sales || 0,
    todayOrders: todayStats?.orders || 0,
    activeOrders: activeOrders?.count || 0,
    lowStockItems: lowStockCount?.count || 0,
    activeShifts: activeEmployees?.count || 0
  })
})

// ==================== Static Files ====================
app.use('/static/*', serveStatic({ root: './' }))

// ==================== Main Page ====================
app.get('*', async (c) => {
  return c.html(`
<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>نظام كاشير المطعم</title>
    <script src="https://cdn.tailwindcss.com"></script>
    <link href="https://cdn.jsdelivr.net/npm/@fortawesome/fontawesome-free@6.4.0/css/all.min.css" rel="stylesheet">
    <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@300;400;500;600;700;800&display=swap" rel="stylesheet">
    <script src="https://cdn.jsdelivr.net/npm/chart.js"></script>
    <script>
      tailwind.config = {
        theme: {
          extend: {
            fontFamily: {
              'cairo': ['Cairo', 'sans-serif'],
            },
            colors: {
              primary: '#2563eb',
              secondary: '#1e40af',
              accent: '#3b82f6',
              success: '#10b981',
              warning: '#f59e0b',
              danger: '#ef4444',
            }
          }
        }
      }
    </script>
    <style>
      * { font-family: 'Cairo', sans-serif; }
      ::-webkit-scrollbar { width: 6px; height: 6px; }
      ::-webkit-scrollbar-track { background: #f1f5f9; }
      ::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 3px; }
      ::-webkit-scrollbar-thumb:hover { background: #94a3b8; }
      .sidebar-item:hover { background: linear-gradient(90deg, rgba(59,130,246,0.1) 0%, transparent 100%); }
      .sidebar-item.active { background: linear-gradient(90deg, rgba(59,130,246,0.2) 0%, transparent 100%); border-right: 3px solid #3b82f6; }
      .card-hover { transition: all 0.3s ease; }
      .card-hover:hover { transform: translateY(-2px); box-shadow: 0 10px 40px -10px rgba(0,0,0,0.1); }
      .product-card { transition: all 0.2s ease; }
      .product-card:hover { transform: scale(1.02); }
      .product-card:active { transform: scale(0.98); }
      .fade-in { animation: fadeIn 0.3s ease-in-out; }
      @keyframes fadeIn { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
      .slide-in { animation: slideIn 0.3s ease-out; }
      @keyframes slideIn { from { transform: translateX(100%); } to { transform: translateX(0); } }
      .pulse-dot { animation: pulse 2s infinite; }
      @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.5; } }
      .gradient-bg { background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); }
      .glass-effect { backdrop-filter: blur(10px); background: rgba(255,255,255,0.9); }
      .number-input::-webkit-inner-spin-button, .number-input::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }
    </style>
</head>
<body class="bg-gray-50 text-gray-800">
    <div id="app"></div>
    <script src="/static/app.js"></script>
</body>
</html>
  `)
})

export default app
