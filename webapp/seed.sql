-- =============================================
-- بيانات تجريبية لنظام الكاشير
-- =============================================

-- إدراج الصلاحيات
INSERT OR IGNORE INTO permissions (code, name_ar, name_en, category) VALUES
-- صلاحيات النقاط البيع
('pos_access', 'الوصول للكاشير', 'POS Access', 'pos'),
('pos_discount', 'تطبيق الخصومات', 'Apply Discounts', 'pos'),
('pos_void_order', 'إلغاء الطلبات', 'Void Orders', 'pos'),
('pos_refund', 'استرجاع المبالغ', 'Process Refunds', 'pos'),
('pos_open_drawer', 'فتح الدرج', 'Open Cash Drawer', 'pos'),

-- صلاحيات الطلبات
('orders_view', 'عرض الطلبات', 'View Orders', 'orders'),
('orders_edit', 'تعديل الطلبات', 'Edit Orders', 'orders'),
('orders_delete', 'حذف الطلبات', 'Delete Orders', 'orders'),

-- صلاحيات المنتجات
('products_view', 'عرض المنتجات', 'View Products', 'products'),
('products_create', 'إضافة منتجات', 'Create Products', 'products'),
('products_edit', 'تعديل المنتجات', 'Edit Products', 'products'),
('products_delete', 'حذف المنتجات', 'Delete Products', 'products'),
('products_pricing', 'تعديل الأسعار', 'Edit Pricing', 'products'),

-- صلاحيات المخزون
('inventory_view', 'عرض المخزون', 'View Inventory', 'inventory'),
('inventory_manage', 'إدارة المخزون', 'Manage Inventory', 'inventory'),
('inventory_count', 'عمل الجرد', 'Inventory Count', 'inventory'),
('inventory_adjust', 'تعديل المخزون', 'Adjust Inventory', 'inventory'),

-- صلاحيات التقارير
('reports_shift', 'تقرير الشيفت', 'Shift Report', 'reports'),
('reports_daily', 'التقارير اليومية', 'Daily Reports', 'reports'),
('reports_weekly', 'التقارير الأسبوعية', 'Weekly Reports', 'reports'),
('reports_monthly', 'التقارير الشهرية', 'Monthly Reports', 'reports'),
('reports_analytics', 'التحليلات المتقدمة', 'Advanced Analytics', 'reports'),
('reports_financial', 'التقارير المالية', 'Financial Reports', 'reports'),

-- صلاحيات الموظفين
('employees_view', 'عرض الموظفين', 'View Employees', 'employees'),
('employees_create', 'إضافة موظفين', 'Create Employees', 'employees'),
('employees_edit', 'تعديل الموظفين', 'Edit Employees', 'employees'),
('employees_delete', 'حذف الموظفين', 'Delete Employees', 'employees'),
('employees_permissions', 'إدارة الصلاحيات', 'Manage Permissions', 'employees'),

-- صلاحيات الإعدادات
('settings_view', 'عرض الإعدادات', 'View Settings', 'settings'),
('settings_edit', 'تعديل الإعدادات', 'Edit Settings', 'settings'),
('settings_system', 'إعدادات النظام', 'System Settings', 'settings');

-- إدراج الرتب الأساسية
INSERT OR IGNORE INTO roles (name, name_ar, level, description, is_system) VALUES
('owner', 'المالك', 100, 'صاحب المطعم - صلاحيات كاملة', 1),
('manager', 'المدير', 80, 'مدير المطعم', 1),
('supervisor', 'المشرف', 60, 'مشرف الشيفت', 1),
('cashier', 'الكاشير', 40, 'موظف الكاشير', 1),
('waiter', 'النادل', 20, 'موظف الخدمة', 1);

-- ربط صلاحيات المالك (كل الصلاحيات)
INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
SELECT 1, id FROM permissions;

-- ربط صلاحيات المدير
INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
SELECT 2, id FROM permissions WHERE code NOT IN ('settings_system', 'employees_delete');

-- ربط صلاحيات المشرف
INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
SELECT 3, id FROM permissions WHERE code IN (
    'pos_access', 'pos_discount', 'pos_void_order', 'pos_open_drawer',
    'orders_view', 'orders_edit',
    'products_view',
    'inventory_view', 'inventory_count',
    'reports_shift', 'reports_daily',
    'employees_view'
);

-- ربط صلاحيات الكاشير
INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
SELECT 4, id FROM permissions WHERE code IN (
    'pos_access', 'pos_discount',
    'orders_view',
    'products_view',
    'reports_shift'
);

-- ربط صلاحيات النادل
INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
SELECT 5, id FROM permissions WHERE code IN (
    'pos_access',
    'orders_view',
    'products_view'
);

-- إدراج المالك الافتراضي
INSERT OR IGNORE INTO users (email, password_hash, name, phone, role_id, is_active, is_owner, pin_code) VALUES
('Yousef.Khames.Elasuoty@gmail.com', '$2a$10$hashedpassword123', 'يوسف خميس الأسيوطي', '', 1, 1, 1, '1234');

-- إدراج التصنيفات
INSERT OR IGNORE INTO categories (name, name_en, color, icon, sort_order) VALUES
('الوجبات الرئيسية', 'Main Dishes', '#EF4444', 'drumstick-bite', 1),
('المشويات', 'Grills', '#F97316', 'fire', 2),
('الساندويتشات', 'Sandwiches', '#EAB308', 'hamburger', 3),
('السلطات', 'Salads', '#22C55E', 'leaf', 4),
('المشروبات', 'Beverages', '#3B82F6', 'glass-water', 5),
('الحلويات', 'Desserts', '#EC4899', 'ice-cream', 6),
('المقبلات', 'Appetizers', '#8B5CF6', 'utensils', 7);

-- إدراج بعض المنتجات
INSERT OR IGNORE INTO products (category_id, name, name_en, price, cost, is_active) VALUES
(1, 'وجبة دجاج مشوي', 'Grilled Chicken Meal', 85.00, 35.00, 1),
(1, 'وجبة لحم مشوي', 'Grilled Beef Meal', 120.00, 55.00, 1),
(1, 'وجبة سمك مشوي', 'Grilled Fish Meal', 95.00, 40.00, 1),
(2, 'مشاوي مشكلة', 'Mixed Grill', 150.00, 65.00, 1),
(2, 'كباب', 'Kebab', 80.00, 35.00, 1),
(2, 'شيش طاووق', 'Shish Tawook', 75.00, 30.00, 1),
(3, 'ساندويتش شاورما دجاج', 'Chicken Shawarma Sandwich', 35.00, 12.00, 1),
(3, 'ساندويتش شاورما لحم', 'Beef Shawarma Sandwich', 45.00, 18.00, 1),
(3, 'ساندويتش فلافل', 'Falafel Sandwich', 20.00, 5.00, 1),
(4, 'سلطة خضراء', 'Green Salad', 25.00, 8.00, 1),
(4, 'سلطة فتوش', 'Fattoush Salad', 30.00, 10.00, 1),
(4, 'تبولة', 'Tabbouleh', 28.00, 9.00, 1),
(5, 'عصير برتقال طازج', 'Fresh Orange Juice', 20.00, 6.00, 1),
(5, 'عصير مانجو', 'Mango Juice', 22.00, 7.00, 1),
(5, 'مياه معدنية', 'Mineral Water', 5.00, 2.00, 1),
(5, 'مشروب غازي', 'Soft Drink', 10.00, 3.00, 1),
(6, 'كنافة', 'Kunafa', 35.00, 12.00, 1),
(6, 'أم علي', 'Om Ali', 30.00, 10.00, 1),
(7, 'حمص', 'Hummus', 20.00, 5.00, 1),
(7, 'متبل', 'Mutabbal', 22.00, 6.00, 1);

-- إدراج أحجام المنتجات
INSERT OR IGNORE INTO product_sizes (product_id, name, name_en, price_modifier, is_default, sort_order) VALUES
(1, 'عادي', 'Regular', 0, 1, 1),
(1, 'كبير', 'Large', 20.00, 0, 2),
(7, 'صغير', 'Small', -10.00, 0, 1),
(7, 'عادي', 'Regular', 0, 1, 2),
(7, 'كبير', 'Large', 15.00, 0, 3);

-- إدراج الإضافات
INSERT OR IGNORE INTO addons (name, name_en, price) VALUES
('جبنة إضافية', 'Extra Cheese', 5.00),
('صوص حار', 'Hot Sauce', 2.00),
('ثوم', 'Garlic', 3.00),
('بطاطس', 'Fries', 15.00),
('أرز إضافي', 'Extra Rice', 10.00);

-- إدراج المواد الخام
INSERT OR IGNORE INTO ingredients (name, name_en, unit, cost_per_unit, current_stock, min_stock) VALUES
('دجاج', 'Chicken', 'كيلو', 45.00, 50.00, 10.00),
('لحم بقري', 'Beef', 'كيلو', 120.00, 30.00, 5.00),
('أرز', 'Rice', 'كيلو', 15.00, 100.00, 20.00),
('زيت نباتي', 'Vegetable Oil', 'لتر', 25.00, 40.00, 10.00),
('طماطم', 'Tomatoes', 'كيلو', 8.00, 25.00, 5.00),
('خيار', 'Cucumber', 'كيلو', 6.00, 20.00, 5.00),
('خس', 'Lettuce', 'كيلو', 10.00, 15.00, 3.00),
('بصل', 'Onion', 'كيلو', 5.00, 30.00, 5.00),
('ثوم', 'Garlic', 'كيلو', 20.00, 10.00, 2.00),
('ملح', 'Salt', 'كيلو', 3.00, 20.00, 5.00),
('فلفل أسود', 'Black Pepper', 'كيلو', 80.00, 5.00, 1.00),
('خبز عربي', 'Arabic Bread', 'ربطة', 5.00, 50.00, 10.00),
('برتقال', 'Orange', 'كيلو', 12.00, 30.00, 5.00),
('مانجو', 'Mango', 'كيلو', 25.00, 20.00, 5.00);

-- ربط الوصفات
INSERT OR IGNORE INTO recipes (product_id, ingredient_id, quantity, unit) VALUES
(1, 1, 0.4, 'كيلو'),
(1, 3, 0.2, 'كيلو'),
(1, 4, 0.05, 'لتر'),
(2, 2, 0.35, 'كيلو'),
(2, 3, 0.2, 'كيلو'),
(7, 1, 0.15, 'كيلو'),
(7, 12, 0.5, 'ربطة'),
(10, 5, 0.1, 'كيلو'),
(10, 6, 0.1, 'كيلو'),
(10, 7, 0.05, 'كيلو'),
(13, 13, 0.5, 'كيلو'),
(14, 14, 0.4, 'كيلو');

-- إدراج الطاولات
INSERT OR IGNORE INTO tables (number, name, capacity, section, sort_order) VALUES
('1', 'طاولة 1', 4, 'الصالة الرئيسية', 1),
('2', 'طاولة 2', 4, 'الصالة الرئيسية', 2),
('3', 'طاولة 3', 6, 'الصالة الرئيسية', 3),
('4', 'طاولة 4', 2, 'الصالة الرئيسية', 4),
('5', 'طاولة 5', 8, 'القسم العائلي', 5),
('6', 'طاولة 6', 8, 'القسم العائلي', 6),
('VIP1', 'غرفة VIP 1', 10, 'VIP', 7),
('VIP2', 'غرفة VIP 2', 12, 'VIP', 8);

-- إدراج الإعدادات
INSERT OR IGNORE INTO settings (key, value, type, category, description) VALUES
('restaurant_name', 'مطعم الأصالة', 'string', 'general', 'اسم المطعم'),
('restaurant_name_en', 'Al Asala Restaurant', 'string', 'general', 'اسم المطعم بالإنجليزية'),
('currency', 'ج.م', 'string', 'general', 'العملة'),
('currency_code', 'EGP', 'string', 'general', 'كود العملة'),
('tax_rate', '14', 'number', 'financial', 'نسبة الضريبة'),
('service_charge', '0', 'number', 'financial', 'رسوم الخدمة'),
('receipt_header', 'مطعم الأصالة\nأهلاً وسهلاً بكم', 'text', 'receipt', 'رأس الفاتورة'),
('receipt_footer', 'شكراً لزيارتكم\nنتمنى لكم وجبة شهية', 'text', 'receipt', 'تذييل الفاتورة'),
('low_stock_alert', '1', 'boolean', 'inventory', 'تفعيل تنبيهات نفاذ المخزون'),
('expiry_alert_days', '7', 'number', 'inventory', 'أيام التنبيه قبل انتهاء الصلاحية');
