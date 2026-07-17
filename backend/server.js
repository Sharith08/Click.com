//Carga variables de entorno desde el archivo .env
require('dotenv').config();
const dns = require('dns');
dns.setDefaultResultOrder('ipv4first');

console.log("ESTE ES MI SERVER CORRECTO");
console.log("DNS configurado para preferir IPv4");

//Importación de módulos necesarios
const path = require('path');
const mysql = require('mysql2');
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const PDFDocument = require('pdfkit');
const admin = require('firebase-admin');
const isEmail = require('validator/lib/isEmail');
const { parsePhoneNumberFromString } = require('libphonenumber-js');

const app = express();

const VALIDATION_LIMITS = {
    maxDescriptionLength: 100,
    maxProductNameLength: 50,
    maxQuantity: 1000,
    maxStock: 10000,
    maxMoney: 5000000,
};

if (
    process.env.FIREBASE_PROJECT_ID &&
    process.env.FIREBASE_CLIENT_EMAIL &&
    process.env.FIREBASE_PRIVATE_KEY
) {
    admin.initializeApp({
        credential: admin.credential.cert({
            projectId: process.env.FIREBASE_PROJECT_ID,
            clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
            privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
        }),
    });
} else {
    console.warn("Firebase Admin no se inicializó porque faltan variables de entorno.");
}



//Middlewares (facilitadores o puentes) básicos
app.use(cors()); // Permite peticiones desde otros orígenes
app.use(express.json()); //Permite recibir JSON
app.use(express.static(path.join(__dirname, '../frontend'))); //Sirve archivos del frontend

// CONEXIÓN MYSQL (pool de conexiones para manejar múltiples solicitudes)
const db = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    port: Number(process.env.DB_PORT),
    waitForConnections: true,
    connectionLimit: 10,
}).promise();


// Ruta principal para abrir en Frontend
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, '../frontend/index.html'));
});



// Endpoint para probar conexión a la BD
app.get('/test-db', async (req, res) => {
    try {
        await db.execute('SELECT 1'); //Query de prueba
        res.send('BD conectada');
    } catch (err) {
        console.error(err);
        res.status(500).send('Error en BD');
    }
});


// REGISTRO DE USUARIO
app.post('/register', async (req, res) => {
    try {
        //Capturación datos del front
        const { password, pregunta, respuesta } = req.body;

        //Validación campos obligatorios
        if (!password || !pregunta || !respuesta) {
            return res.status(400).send('Todos los campos son obligatorios');
        }

        // Verificar si ya existe usuario
        const [rows] = await db.execute('SELECT * FROM usuarios LIMIT 1');
        if (rows.length > 0) {
            return res.status(400).send('Ya existe un usuario registrado');
        }

        //Encripta la contraseña
        const hashedPassword = await bcrypt.hash(password, 10);

        // Guarda el usuario en la BD
        await db.execute(
            `INSERT INTO usuarios (password, pregunta, respuesta) VALUES (?, ?, ?)`,
            [hashedPassword, pregunta, respuesta]
        );

        res.send('Usuario registrado correctamente');

    } catch (err) {
        console.error("ERROR REGISTER:", err);
        res.status(500).send(err.message);
    }
});


// LOGIN DE USUARIO
app.post('/login', async (req, res) => {
    try {
        //Recibe la contraseña del backend
        const { password } = req.body;

        //Validación básica
        if (!password) {
            return res.status(400).send('Ingrese la contraseña');
        }

        //Obtiene el resultado
        const [results] = await db.execute('SELECT * FROM usuarios LIMIT 1');

        if (results.length === 0) {
            return res.status(404).send('No hay usuario registrado');
        }

        const user = results[0];

        //Compara la contraseña ingresada con la almacenada (encriptada)
        const match = await bcrypt.compare(password, user.password);

        if (!match) {
            return res.status(401).send('Contraseña incorrecta');
        }

        res.send('Login exitoso');

    } catch (err) {
        console.error("ERROR LOGIN:", err);
        res.status(500).send(err.message);
    }
});

app.post('/auth/google', async (req, res) => {
    try {

        if (!admin.apps.length) {
            return res.status(500).json({
                message: 'Firebase Admin no está configurado en el servidor',
            });
        }

        const { idToken } = req.body;

        if (!idToken) {
            return res.status(400).json({ message: 'Token requerido' });
        }

        const decodedToken = await admin.auth().verifyIdToken(idToken);

        const email = decodedToken.email || '';
        const emailVerified = decodedToken.email_verified;

        if (!emailVerified) {
            return res.status(401).json({
                message: 'El correo de Google no está verificado',
            });
        }

        if (email.toLowerCase() !== String(process.env.GOOGLE_ADMIN_EMAIL || '').toLowerCase()) {
            return res.status(403).json({
                message: 'Esta cuenta de Google no tiene acceso como administrador',
            });
        }

        res.json({
            message: 'Login con Google exitoso',
            user: {
                uid: decodedToken.uid,
                email,
                name: decodedToken.name || '',
                picture: decodedToken.picture || '',
                provider: 'google',
                role: 'admin',
            }
        });

    } catch (err) {
        console.error('ERROR LOGIN GOOGLE:', err);
        res.status(401).json({ message: 'Token de Google inválido o expirado' });
    }
});



// OBTENER PREGUNTA DE SEGURIDAD
app.get('/pregunta', async (req, res) => {
    try {
        const [results] = await db.execute('SELECT pregunta FROM usuarios LIMIT 1');

        if (results.length === 0) {
            return res.status(404).send('No hay usuario');
        }

        res.json({ pregunta: results[0].pregunta });

    } catch (err) {
        console.error(err);
        res.status(500).send(err.message);
    }
});


// VERIFICAR RESPUESTA DE SEGURIDAD
app.post('/verificar-respuesta', async (req, res) => {
    try {
        const { respuesta } = req.body;

        const [results] = await db.execute('SELECT * FROM usuarios LIMIT 1');

        if (results.length === 0) {
            return res.status(404).send('No hay usuario');
        }

        const user = results[0];

        //Compara respuesta ignorando mayúsculas/minúsculas
        if (user.respuesta.trim().toLowerCase() !== respuesta.trim().toLowerCase()) {
            return res.status(401).send('Respuesta incorrecta');
        }

        res.send('Respuesta correcta');

    } catch (err) {
        console.error(err);
        res.status(500).send(err.message);
    }
});


// RESET DE CONTRASEÑA
app.post('/reset-password', async (req, res) => {
    try {
        const { nuevaPassword } = req.body;

        if (!nuevaPassword) {
            return res.status(400).send('Ingrese la nueva contraseña');
        }

        //Encripta la contraseña nueva
        const hashedPassword = await bcrypt.hash(nuevaPassword, 10);

        //Actualiza en BD
        await db.execute(
            'UPDATE usuarios SET password = ? LIMIT 1',
            [hashedPassword]
        );

        res.send('Contraseña actualizada correctamente');

    } catch (err) {
        console.error(err);
        res.status(500).send(err.message);
    }
});


// VERIFICA SI YA EXISTE USUARIO
app.get('/existe-usuario', async (req, res) => {
    try {
        const [results] = await db.execute('SELECT * FROM usuarios LIMIT 1');

        res.json({ existe: results.length > 0 });

    } catch (err) {
        console.error(err);
        res.status(500).send(err.message);
    }
});

app.get('/api/notifications/config', async (req, res) => {
    try {
        const config = await getNotificationConfig();

        res.json({
            email: config?.email_activo || false,
            sms: config?.sms_activo || false,
            emailAddress: config?.correo_destino || '',
            smsNumber: config?.telefono_destino || '',
            outStock: config?.alerta_agotado || false,
            criticalStock: config?.alerta_critico || false,
            lowStock: config?.alerta_bajo || false,
        });
    } catch (err) {
        console.error('ERROR OBTENER CONFIG NOTIFICACIONES:', err);
        res.status(500).json({ message: 'No se pudo cargar la configuración de notificaciones' });
    }
});

app.post('/api/notifications/config', async (req, res) => {
    try {
        const {
            email,
            sms,
            emailAddress,
            smsNumber,
            outStock,
            criticalStock,
            lowStock,
        } = req.body;

        const emailEnabled = Boolean(email);
        const smsEnabled = Boolean(sms);
        const normalizedEmail = String(emailAddress || '').trim();
        const normalizedPhone = String(smsNumber || '').trim();

        if (!emailEnabled && !smsEnabled) {
            return res.status(400).json({
                message: 'Debes activar al menos un canal de notificación',
            });
        }

        if (!outStock && !criticalStock && !lowStock) {
            return res.status(400).json({
                message: 'Debes activar al menos un tipo de alerta',
            });
        }

        if (emailEnabled && !isEmail(normalizedEmail)) {
            return res.status(400).json({
                message: 'El correo electrónico no es válido',
            });
        }

        const validPhone = smsEnabled ? normalizeNotificationPhone(normalizedPhone) : null;

        if (smsEnabled && !validPhone) {
            return res.status(400).json({
                message: 'El número celular no es válido. Usa un número real de Colombia o internacional',
            });
        }

        const now = getBogotaDateTime();

        await db.execute(
            `INSERT INTO configuracion_notificaciones (
                id,
                email_activo,
                sms_activo,
                correo_destino,
                telefono_destino,
                alerta_agotado,
                alerta_critico,
                alerta_bajo,
                created_at,
                updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE
                email_activo = VALUES(email_activo),
                sms_activo = VALUES(sms_activo),
                correo_destino = VALUES(correo_destino),
                telefono_destino = VALUES(telefono_destino),
                alerta_agotado = VALUES(alerta_agotado),
                alerta_critico = VALUES(alerta_critico),
                alerta_bajo = VALUES(alerta_bajo),
                updated_at = VALUES(updated_at)`,
            [
                1,
                emailEnabled ? 1 : 0,
                smsEnabled ? 1 : 0,
                emailEnabled ? normalizedEmail : null,
                smsEnabled ? validPhone : null,
                outStock ? 1 : 0,
                criticalStock ? 1 : 0,
                lowStock ? 1 : 0,
                now,
                now,
            ]
        );

        res.json({ message: 'Configuración guardada correctamente' });
    } catch (err) {
        console.error('ERROR GUARDAR CONFIG NOTIFICACIONES:', err);
        res.status(500).json({ message: 'No se pudo guardar la configuración de notificaciones' });
    }
});

//Genera fecha y hora en zona Bogotá para registrar en la BD
function getBogotaDateTime() {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Bogota',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
    }).formatToParts(new Date());

    const values = Object.fromEntries(parts.map(part => [part.type, part.value]));

    return `${values.year}-${values.month}-${values.day} ${values.hour}:${values.minute}:${values.second}`;
}

//Obtiene solo año, mes y día en zona Bogotá
function getBogotaDateParts() {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Bogota',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).formatToParts(new Date());

    const values = Object.fromEntries(parts.map(part => [part.type, part.value]));

    return {
        year: values.year,
        month: values.month,
        day: values.day,
    };
}

// Función para obtener rangos de fechas para el dashboard
function getDashboardRanges() {
    const { year, month, day } = getBogotaDateParts();

    const currentDate = new Date(`${year}-${month}-${day}T00:00:00`);
    const tomorrowDate = new Date(currentDate);
    tomorrowDate.setDate(currentDate.getDate() + 1);

    //Calcula siguiente día
    const nextDayYear = tomorrowDate.getFullYear();
    const nextDayMonth = String(tomorrowDate.getMonth() + 1).padStart(2, '0');
    const nextDay = String(tomorrowDate.getDate()).padStart(2, '0');

    //Calcula inicio del siguiente mes
    const nextMonthStart =
        month === '12'
            ? `${Number(year) + 1}-01-01 00:00:00`
            : `${year}-${String(Number(month) + 1).padStart(2, '0')}-01 00:00:00`;

    return {
        todayStart: `${year}-${month}-${day} 00:00:00`,
        tomorrowStart: `${nextDayYear}-${nextDayMonth}-${nextDay} 00:00:00`,
        monthStart: `${year}-${month}-01 00:00:00`,
        nextMonthStart,
    };
}

function normalizeNotificationPhone(phone) {
    if (!phone) return null;

    const parsed = parsePhoneNumberFromString(String(phone), 'CO');

    if (!parsed || !parsed.isValid()) {
        return null;
    }

    return parsed.number;
}

function getStockAlertLevel(stock, minStock) {
    const numericStock = Number(stock);
    const numericMinStock = Number(minStock);

    if (numericStock <= 0) return 'agotado';
    if (numericStock <= numericMinStock) return 'critico';
    if (numericMinStock > 0 && numericStock <= numericMinStock * 2) return 'bajo';
    return 'normal';
}

function getAlertSeverity(level) {
    const map = {
        normal: 0,
        bajo: 1,
        critico: 2,
        agotado: 3,
    };

    return map[level] || 0;
}

function getAlertLabel(level) {
    const map = {
        bajo: 'Stock bajo',
        critico: 'Stock crítico',
        agotado: 'Producto agotado',
    };

    return map[level] || 'Alerta de stock';
}

function isAlertEnabled(config, level) {
    if (!config) return false;

    if (level === 'agotado') return Boolean(config.alerta_agotado);
    if (level === 'critico') return Boolean(config.alerta_critico);
    if (level === 'bajo') return Boolean(config.alerta_bajo);

    return false;
}

async function getNotificationConfig() {
    const [rows] = await db.execute(
        `SELECT
            id,
            email_activo,
            sms_activo,
            correo_destino,
            telefono_destino,
            alerta_agotado,
            alerta_critico,
            alerta_bajo
         FROM configuracion_notificaciones
         WHERE id = 1
         LIMIT 1`
    );

    if (!rows.length) return null;

    const row = rows[0];

    return {
        email_activo: Boolean(row.email_activo),
        sms_activo: Boolean(row.sms_activo),
        correo_destino: row.correo_destino,
        telefono_destino: row.telefono_destino,
        alerta_agotado: Boolean(row.alerta_agotado),
        alerta_critico: Boolean(row.alerta_critico),
        alerta_bajo: Boolean(row.alerta_bajo),
    };
}

async function sendEmailAlert(to, subject, html) {
    const clientId = process.env.GMAIL_CLIENT_ID;
    const clientSecret = process.env.GMAIL_CLIENT_SECRET;
    const refreshToken = process.env.GMAIL_REFRESH_TOKEN;
    const senderEmail = process.env.GMAIL_SENDER_EMAIL;
    const senderName = process.env.GMAIL_SENDER_NAME || 'Papelería SmartControl';

    if (!clientId || !clientSecret || !refreshToken || !senderEmail) {
        console.warn('Gmail API no configurada. Faltan variables de entorno.');
        return false;
    }

    console.log('Solicitando access token de Gmail API...');

    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: {
            'content-type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
            client_id: clientId,
            client_secret: clientSecret,
            refresh_token: refreshToken,
            grant_type: 'refresh_token',
        }),
    });

    const tokenData = await tokenResponse.json();

    if (!tokenResponse.ok) {
        console.error('ERROR OBTENER TOKEN GMAIL:', tokenData);
        throw new Error('No se pudo obtener token de Gmail API');
    }

    const accessToken = tokenData.access_token;

    const rawMessage = createGmailRawMessage({
        fromName: senderName,
        fromEmail: senderEmail,
        to,
        subject,
        html,
    });

    console.log('Enviando correo por Gmail API a:', to);

    const sendResponse = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
        method: 'POST',
        headers: {
            authorization: `Bearer ${accessToken}`,
            'content-type': 'application/json',
        },
        body: JSON.stringify({
            raw: rawMessage,
        }),
    });

    const sendData = await sendResponse.json();

    if (!sendResponse.ok) {
        console.error('ERROR ENVIAR GMAIL API:', sendData);
        throw new Error('Gmail API rechazó el envío del correo');
    }

    console.log('Correo enviado correctamente por Gmail API:', sendData);
    return true;
}

function createGmailRawMessage({ fromName, fromEmail, to, subject, html }) {
    const encodedSubject = encodeMimeWord(subject);
    const safeFromName = encodeMimeWord(fromName);

    const message = [
        `From: ${safeFromName} <${fromEmail}>`,
        `To: ${to}`,
        `Subject: ${encodedSubject}`,
        'MIME-Version: 1.0',
        'Content-Type: text/html; charset="UTF-8"',
        '',
        html,
    ].join('\r\n');

    return Buffer.from(message)
        .toString('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
}

function encodeMimeWord(value) {
    return `=?UTF-8?B?${Buffer.from(String(value), 'utf8').toString('base64')}?=`;
}

async function sendSmsAlert(to, body) {
    console.warn('SMS no implementado todavía. Destino:', to, 'Mensaje:', body);
}

async function updateAlertState(productId, level) {
    const now = getBogotaDateTime();

    await db.execute(
        `INSERT INTO estado_alertas_stock (producto_id, nivel_actual, updated_at)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE
         nivel_actual = VALUES(nivel_actual),
         updated_at = VALUES(updated_at)`,
        [productId, level, now]
    );
}

async function processStockNotificationsByProductId(productId) {
    const [[product]] = await db.execute(
        `SELECT id, nombre, categoria, proveedor, stock, stock_minimo
         FROM inventario
         WHERE id = ?
         LIMIT 1`,
        [productId]
    );

    if (!product) return;

    const currentLevel = getStockAlertLevel(product.stock, product.stock_minimo);

    const [[stateRow]] = await db.execute(
        `SELECT nivel_actual
         FROM estado_alertas_stock
         WHERE producto_id = ?
         LIMIT 1`,
        [productId]
    );

    const previousLevel = stateRow?.nivel_actual || 'normal';

    if (currentLevel === 'normal') {
        await updateAlertState(productId, currentLevel);
        return;
    }

    const currentSeverity = getAlertSeverity(currentLevel);
    const previousSeverity = getAlertSeverity(previousLevel);

    if (currentSeverity <= previousSeverity) {
        console.log('No se envía alerta porque el nivel no aumentó:', {
            productId,
            previousLevel,
            currentLevel,
        });
        return;
    }

    const config = await getNotificationConfig();

    if (!config) {
        console.warn('No hay configuración de notificaciones guardada.');
        return;
    }

    if (!isAlertEnabled(config, currentLevel)) {
        console.log('La alerta no está activada para este nivel:', currentLevel);
        return;
    }

    const subject = `${getAlertLabel(currentLevel)} - ${product.nombre}`;

    const html = `
        <div style="font-family: Arial, sans-serif; color: #1f2937;">
            <h2>${getAlertLabel(currentLevel)}</h2>
            <p><strong>Producto:</strong> ${product.nombre}</p>
            <p><strong>ID:</strong> ${product.id}</p>
            <p><strong>Categoría:</strong> ${product.categoria}</p>
            <p><strong>Proveedor:</strong> ${product.proveedor || 'No registrado'}</p>
            <p><strong>Stock actual:</strong> ${product.stock}</p>
            <p><strong>Stock mínimo:</strong> ${product.stock_minimo}</p>
        </div>
    `;

    const smsBody = `${getAlertLabel(currentLevel)}: ${product.nombre} (${product.id}) tiene stock ${product.stock}.`;

    const tasks = [];

    if (config.email_activo && config.correo_destino) {
        tasks.push(sendEmailAlert(config.correo_destino, subject, html));
    }

    if (config.sms_activo && config.telefono_destino) {
        tasks.push(sendSmsAlert(config.telefono_destino, smsBody));
    }

    if (!tasks.length) {
        console.warn('No hay canales configurados para enviar alerta de stock.');
        return;
    }

    const results = await Promise.allSettled(tasks);

    const hasSuccessfulNotification = results.some(
        (result) => result.status === 'fulfilled'
    );

    results.forEach((result) => {
        if (result.status === 'rejected') {
            console.error('ERROR ENVIAR ALERTA STOCK:', result.reason);
        }
    });

    if (hasSuccessfulNotification) {
        await updateAlertState(productId, currentLevel);
    }
}

function getReportDateRange({ year, month, startDate, endDate }) {
    if (startDate && endDate) {
        return {
            start: `${startDate} 00:00:00`,
            end: `${endDate} 23:59:59`,
            label: `${startDate} a ${endDate}`,
        };
    }

    const numericYear = Number(year);
    const numericMonth = Number(month);

    if (!numericYear || !numericMonth || numericMonth < 1 || numericMonth > 12) {
        throw new Error('Debes indicar un año y un mes válidos');
    }

    const start = `${numericYear}-${String(numericMonth).padStart(2, '0')}-01 00:00:00`;
    const nextMonth =
        numericMonth === 12
            ? `${numericYear + 1}-01-01 00:00:00`
            : `${numericYear}-${String(numericMonth + 1).padStart(2, '0')}-01 00:00:00`;

    return {
        start,
        end: nextMonth,
        label: `${String(numericMonth).padStart(2, '0')}/${numericYear}`,
    };
}

function formatMoney(value) {
    return new Intl.NumberFormat('es-CO', {
        style: 'currency',
        currency: 'COP',
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
    }).format(Number(value) || 0);
}

// REGISTRAR VENTA (Guarda ventas en la BD)
app.post('/api/sales', async (req, res) => {
    const connection = await db.getConnection();

    try {
        const {
            productId,
            product,
            saleType,
            description,
            quantity,
            amount,
            paymentMethod
        } = req.body;

        const normalizedDescription = String(description || '').trim().replace(/\s+/g, ' ');

        if (normalizedDescription.length < 3 || normalizedDescription.length > VALIDATION_LIMITS.maxDescriptionLength) {
            return res.status(400).json({
                message: 'La descripción debe tener entre 3 y 100 caracteres',
            });
        }

        if (!saleType || !normalizedDescription || amount === undefined || amount === null || amount === '' || !paymentMethod) {
            return res.status(400).json({
                message: 'Tipo de venta, descripción, monto y medio de pago son obligatorios',
            });
        }

        const numericAmount = Number(amount);
        const numericQuantity =
            quantity === null || quantity === undefined || quantity === ''
                ? null
                : Number(quantity);

        if (Number.isNaN(numericAmount) || numericAmount <= 0) {
            return res.status(400).json({
                message: 'El monto debe ser mayor a 0',
            });
        }

        if (numericAmount > VALIDATION_LIMITS.maxMoney) {
            return res.status(400).json({
                message: 'El monto excede el límite permitido',
            });
        }

        if (
            numericQuantity !== null &&
            (!Number.isInteger(numericQuantity) || numericQuantity <= 0)
        ) {
            return res.status(400).json({
                message: 'La cantidad debe ser un número entero mayor a 0',
            });
        }

        if (numericQuantity !== null && numericQuantity > VALIDATION_LIMITS.maxQuantity) {
            return res.status(400).json({
                message: 'La cantidad excede el límite permitido',
            });
        }

        let inventoryProduct = null;

        await connection.beginTransaction();

        if (productId) {
            if (numericQuantity === null) {
                await connection.rollback();
                return res.status(400).json({
                    message: 'La cantidad es obligatoria cuando vendes un producto del inventario',
                });
            }

            const [[productRow]] = await connection.execute(
                `SELECT id, nombre, stock, precio_venta
                FROM inventario
                WHERE id = ?
                LIMIT 1`,
                [productId]
            );

            if (!productRow) {
                await connection.rollback();
                return res.status(404).json({
                    message: 'Producto de inventario no encontrado',
                });
            }

            if (Number(productRow.stock) < numericQuantity) {
                await connection.rollback();
                return res.status(400).json({
                    message: `Stock insuficiente. Disponible: ${productRow.stock}`,
                });
            }

            inventoryProduct = productRow;
        }

        const finalAmount = inventoryProduct
            ? Number(inventoryProduct.precio_venta) * numericQuantity
            : numericAmount;

        const createdAt = getBogotaDateTime();

        const [result] = await connection.execute(
            `INSERT INTO ventas
            (producto_id, producto, tipo_venta, descripcion, cantidad, monto, medio_pago, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                productId || null,
                inventoryProduct ? inventoryProduct.nombre : (product || null),
                saleType,
                normalizedDescription,
                numericQuantity,
                finalAmount,
                paymentMethod,
                createdAt,
            ]
        );

        if (inventoryProduct) {
            await connection.execute(
                `UPDATE inventario
                 SET stock = stock - ?
                 WHERE id = ?`,
                [numericQuantity, productId]
            );
        }

        await connection.commit();

        res.status(201).json({
            message: 'Venta registrada correctamente',
            id: result.insertId,
        });

        if (inventoryProduct) {
            processStockNotificationsByProductId(productId).catch((error) => {
                console.error('ERROR PROCESAR NOTIFICACIÓN DE STOCK:', error);
            });
        }

    } catch (err) {
        await connection.rollback();
        console.error('ERROR REGISTRAR VENTA:', err);
        res.status(500).json({ message: err.message });
    } finally {
        connection.release();
    }
});

// REGISTRAR GASTO
app.post('/api/expenses', async (req, res) => {
    const connection = await db.getConnection();

    try {
        const {
            productId,
            product,
            description,
            category,
            quantity,
            amount
        } = req.body;

        const normalizedDescription = String(description || '').trim().replace(/\s+/g, ' ');

        if (!normalizedDescription || !category || !amount) {
            return res.status(400).json({
                message: 'Descripción, categoría y monto son obligatorios',
            });
        }

        if (normalizedDescription.length < 3 || normalizedDescription.length > VALIDATION_LIMITS.maxDescriptionLength) {
            return res.status(400).json({
                message: 'La descripción debe tener entre 3 y 100 caracteres',
            });
        }

        const normalizedCategory = String(category || '').trim();
        const normalizedCategoryKey = normalizedCategory.toLowerCase();
        const isInventoryExpense = normalizedCategoryKey === 'inventario';

        const numericAmount = Number(amount);
        const numericQuantity =
            quantity === null || quantity === undefined || quantity === ''
                ? null
                : Number(quantity);

        if (Number.isNaN(numericAmount) || numericAmount <= 0) {
            return res.status(400).json({
                message: 'El monto debe ser mayor a 0',
            });
        }

        if (numericAmount > VALIDATION_LIMITS.maxMoney) {
            return res.status(400).json({
                message: 'El monto excede el límite permitido',
            });
        }

        if (isInventoryExpense && numericQuantity === null) {
            return res.status(400).json({
                message: 'La cantidad es obligatoria para gastos de inventario',
            });
        }

        if (
            numericQuantity !== null &&
            (!Number.isInteger(numericQuantity) || numericQuantity <= 0)
        ) {
            return res.status(400).json({
                message: 'La cantidad debe ser un número entero mayor a 0',
            });
        }

        if (numericQuantity !== null && numericQuantity > VALIDATION_LIMITS.maxQuantity) {
            return res.status(400).json({
                message: 'La cantidad excede el límite permitido',
            });
        }

        const unitAmount = isInventoryExpense ? numericAmount : null;
        const totalAmount = isInventoryExpense
            ? numericAmount * numericQuantity
            : numericAmount;

        const finalQuantity = isInventoryExpense ? numericQuantity : null;
        const createdAt = getBogotaDateTime();

        let inventoryProduct = null;

        await connection.beginTransaction();

        if (isInventoryExpense && productId) {
            const [[productRow]] = await connection.execute(
                `SELECT id, nombre, stock
                 FROM inventario
                 WHERE id = ?
                 LIMIT 1`,
                [productId]
            );

            if (!productRow) {
                await connection.rollback();
                return res.status(404).json({
                    message: 'Producto de inventario no encontrado',
                });
            }

            inventoryProduct = productRow;

            await connection.execute(
                `UPDATE inventario
                 SET stock = stock + ?, costo = ?
                 WHERE id = ?`,
                [numericQuantity, numericAmount, productId]
            );
        }

        const [result] = await connection.execute(
            `INSERT INTO gastos
             (producto_id, producto, descripcion, categoria, cantidad, valor_unitario, monto, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                productId || null,
                inventoryProduct ? inventoryProduct.nombre : (product || null),
                normalizedDescription,
                normalizedCategory,
                finalQuantity,
                unitAmount,
                totalAmount,
                createdAt,
            ]
        );

        await connection.commit();

        if (inventoryProduct) {
            await processStockNotificationsByProductId(productId);
        }

        res.status(201).json({
            message: 'Gasto registrado correctamente',
            id: result.insertId,
            totalAmount,
            unitAmount,
            quantity: finalQuantity,
        });

    } catch (err) {
        await connection.rollback();
        console.error('ERROR REGISTRAR GASTO:', err);
        res.status(500).json({ message: err.message });
    } finally {
        connection.release();
    }
});

// REGISTRAR TRANSACCIÓN CORRESPONSAL
app.post('/api/corresponsal', async (req, res) => {
    try {
        const {
            transactionType,
            entity,
            specification,
            amount,
            commission
        } = req.body;

        const normalizedSpecification = String(specification || '').trim().replace(/\s+/g, ' ');

        if (!transactionType || !entity || !amount) {
            return res.status(400).json({
                message: 'Tipo de transacción, entidad y monto son obligatorios',
            });
        }

        if (transactionType === 'Otros' && normalizedSpecification.length < 2) {
            return res.status(400).json({
                message: 'La especificación es obligatoria cuando el tipo de transacción es Otros',
            });
        }

        if (normalizedSpecification.length > 100) {
            return res.status(400).json({
                message: 'La especificación no puede superar 100 caracteres',
            });
        }

        const needsSpecification =
            transactionType === 'Pago de servicios' ||
            transactionType === 'Otros';

        if (needsSpecification && normalizedSpecification.length < 2) {
            return res.status(400).json({
                message: 'La especificación es obligatoria para este tipo de transacción',
            });
        }

        if (normalizedSpecification.length > 100) {
            return res.status(400).json({
                message: 'La especificación no puede superar 100 caracteres',
            });
        }

        const numericAmount = Number(amount);
        const numericCommission =
            commission === null || commission === undefined || commission === ''
                ? 0
                : Number(commission);

        if (Number.isNaN(numericAmount) || numericAmount <= 0) {
            return res.status(400).json({
                message: 'El monto debe ser mayor a 0',
            });
        }

        if (Number.isNaN(numericCommission) || numericCommission < 0) {
            return res.status(400).json({
                message: 'La comisión no puede ser negativa',
            });
        }

        const createdAt = getBogotaDateTime();

        // Inserta transacción en BD
        const [result] = await db.execute(
            `INSERT INTO corresponsal 
            (tipo_transaccion, entidad, especificacion, monto, comision_ganada, created_at)
            VALUES (?, ?, ?, ?, ?, ?)`,
            [
                transactionType,
                entity,
                normalizedSpecification || null,
                numericAmount,
                numericCommission,
                createdAt,
            ]
        );

        res.status(201).json({
            message: 'Transacción registrada correctamente',
            id: result.insertId,
        });

    } catch (err) {
        console.error('ERROR REGISTRAR CORRESPONSAL:', err);
        res.status(500).json({ message: err.message });
    }
});

// LISTAR PRODUCTOS DE INVENTARIO
app.get('/api/products', async (req, res) => {
    try {
        const [rows] = await db.execute(
            `SELECT 
                id,
                nombre,
                categoria,
                proveedor,
                precio_venta,
                costo,
                stock,
                stock_minimo,
                created_at
             FROM inventario
             ORDER BY created_at DESC`
        );

        // Formatea datos antes de enviarlos
        res.json(
            rows.map(row => ({
                id: row.id,
                name: row.nombre,
                category: row.categoria,
                supplier: row.proveedor || '',
                salePrice: Number(row.precio_venta),
                cost: Number(row.costo),
                stock: Number(row.stock),
                minStock: Number(row.stock_minimo),
                createdAt: row.created_at,
            }))
        );
    } catch (err) {
        console.error('ERROR LISTAR INVENTARIO:', err);
        res.status(500).json({ message: err.message });
    }
});

// REGISTRAR PRODUCTO EN INVENTARIO
app.post('/api/products', async (req, res) => {
    try {
        const {
            id,
            name,
            category,
            supplier,
            salePrice,
            cost,
            stock,
            minStock
        } = req.body;

        const normalizedName = String(name || '').trim().replace(/\s+/g, ' ');

        const normalizedSupplier = String(supplier || '').trim().replace(/\s+/g, ' ');

        if (!id || !normalizedName || !category || salePrice === undefined || cost === undefined || stock === undefined || minStock === undefined) {
            return res.status(400).json({
                message: 'Todos los campos son obligatorios',
            });
        }

        if (normalizedName.length < 2 || normalizedName.length > VALIDATION_LIMITS.maxProductNameLength) {
            return res.status(400).json({
                message: 'El nombre del producto debe tener entre 2 y 50 caracteres',
            });
        }

        if (normalizedSupplier.length > 100) {
            return res.status(400).json({
                message: 'El proveedor no puede superar 100 caracteres',
            });
        }

        // Conversión a números
        const numericSalePrice = Number(salePrice);
        const numericCost = Number(cost);
        const numericStock = Number(stock);
        const numericMinStock = Number(minStock);

        if (Number.isNaN(numericSalePrice) || numericSalePrice < 0) {
            return res.status(400).json({ message: 'El precio de venta no es válido' });
        }

        if (numericSalePrice > VALIDATION_LIMITS.maxMoney) {
            return res.status(400).json({ message: 'El precio de venta excede el límite permitido' });
        }

        if (Number.isNaN(numericCost) || numericCost < 0) {
            return res.status(400).json({ message: 'El costo no es válido' });
        }

        if (numericCost > VALIDATION_LIMITS.maxMoney) {
            return res.status(400).json({ message: 'El costo excede el límite permitido' });
        }

        if (!Number.isInteger(numericStock) || numericStock < 0) {
            return res.status(400).json({ message: 'El stock debe ser un entero mayor o igual a 0' });
        }

        if (numericStock > VALIDATION_LIMITS.maxStock) {
            return res.status(400).json({ message: 'El stock excede el límite permitido' });
        }

        if (!Number.isInteger(numericMinStock) || numericMinStock < 0) {
            return res.status(400).json({ message: 'El stock mínimo debe ser un entero mayor o igual a 0' });
        }

        if (numericMinStock > VALIDATION_LIMITS.maxStock) {
            return res.status(400).json({ message: 'El stock mínimo excede el límite permitido' });
        }

        // Verifica que no exista el producto
        const [existing] = await db.execute(
            'SELECT id FROM inventario WHERE id = ? LIMIT 1',
            [id]
        );

        if (existing.length > 0) {
            return res.status(400).json({
                message: 'Ya existe un producto con ese ID',
            });
        }

        //Inserta producto en BD
        const createdAt = getBogotaDateTime();

        await db.execute(
            `INSERT INTO inventario
             (id, nombre, categoria, proveedor, precio_venta, costo, stock, stock_minimo, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                id,
                normalizedName,
                category,
                normalizedSupplier || null,
                numericSalePrice,
                numericCost,
                numericStock,
                numericMinStock,
                createdAt,
            ]
        );

        await processStockNotificationsByProductId(id);

        res.status(201).json({
            message: 'Producto registrado correctamente',
            id,
        });
    } catch (err) {
        console.error('ERROR REGISTRAR PRODUCTO:', err);
        res.status(500).json({ message: err.message });
    }
});

// EDITAR PRODUCTO DE INVENTARIO
app.put('/api/products', async (req, res) => {
    try {
        const {
            id,
            name,
            category,
            supplier,
            salePrice,
            cost,
            stock,
            minStock
        } = req.body;

        const normalizedName = String(name || '').trim().replace(/\s+/g, ' ');

        const normalizedSupplier = String(supplier || '').trim().replace(/\s+/g, ' ');

        if (!id || !normalizedName || !category || salePrice === undefined || cost === undefined || stock === undefined || minStock === undefined) {
            return res.status(400).json({
                message: 'Todos los campos son obligatorios',
            });
        }

        if (normalizedName.length < 2 || normalizedName.length > VALIDATION_LIMITS.maxProductNameLength) {
            return res.status(400).json({
                message: 'El nombre del producto debe tener entre 2 y 50 caracteres',
            });
        }

        if (normalizedSupplier.length > 100) {
            return res.status(400).json({
                message: 'El proveedor no puede superar 100 caracteres',
            });
        }

        const numericSalePrice = Number(salePrice);
        const numericCost = Number(cost);
        const numericStock = Number(stock);
        const numericMinStock = Number(minStock);

        if (Number.isNaN(numericSalePrice) || numericSalePrice < 0) {
            return res.status(400).json({ message: 'El precio de venta no es válido' });
        }

        if (numericSalePrice > VALIDATION_LIMITS.maxMoney) {
            return res.status(400).json({ message: 'El precio de venta excede el límite permitido' });
        }

        if (Number.isNaN(numericCost) || numericCost < 0) {
            return res.status(400).json({ message: 'El costo no es válido' });
        }

        if (numericCost > VALIDATION_LIMITS.maxMoney) {
            return res.status(400).json({ message: 'El costo excede el límite permitido' });
        }

        if (!Number.isInteger(numericStock) || numericStock < 0) {
            return res.status(400).json({ message: 'El stock debe ser un entero mayor o igual a 0' });
        }

        if (numericStock > VALIDATION_LIMITS.maxStock) {
            return res.status(400).json({ message: 'El stock excede el límite permitido' });
        }

        if (!Number.isInteger(numericMinStock) || numericMinStock < 0) {
            return res.status(400).json({ message: 'El stock mínimo debe ser un entero mayor o igual a 0' });
        }

        if (numericMinStock > VALIDATION_LIMITS.maxStock) {
            return res.status(400).json({ message: 'El stock mínimo excede el límite permitido' });
        }

        //Actualiza producto en BD
        const [result] = await db.execute(
            `UPDATE inventario
             SET nombre = ?, categoria = ?, proveedor = ?, precio_venta = ?, costo = ?, stock = ?, stock_minimo = ?
             WHERE id = ?`,
            [
                normalizedName,
                category,
                normalizedSupplier || null,
                numericSalePrice,
                numericCost,
                numericStock,
                numericMinStock,
                id,
            ]
        );

        //Si no se encuentra
        if (result.affectedRows === 0) {
            return res.status(404).json({
                message: 'Producto no encontrado',
            });
        }

        await processStockNotificationsByProductId(id);

        res.json({
            message: 'Producto actualizado correctamente',
            id,
        });
    } catch (err) {
        console.error('ERROR ACTUALIZAR PRODUCTO:', err);
        res.status(500).json({ message: err.message });
    }
});

// ELIMINAR PRODUCTO DE INVENTARIO
app.delete('/api/products/:id', async (req, res) => {
    try {
        const { id } = req.params;

        //Eliminar producto por ID
        const [result] = await db.execute(
            'DELETE FROM inventario WHERE id = ?',
            [id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                message: 'Producto no encontrado',
            });
        }

        res.json({
            message: 'Producto eliminado correctamente',
            id,
        });
    } catch (err) {
        console.error('ERROR ELIMINAR PRODUCTO:', err);
        res.status(500).json({ message: err.message });
    }
});

// REGISTROS: LISTAR
app.get('/api/records/:type', async (req, res) => {
    try {
        const { type } = req.params;
        const search = String(req.query.search || '').trim();
        const from = String(req.query.from || '').trim();
        const to = String(req.query.to || '').trim();

        const conditions = [];
        const params = [];

        if (from) {
            conditions.push('created_at >= ?');
            params.push(`${from} 00:00:00`);
        }

        if (to) {
            conditions.push('created_at <= ?');
            params.push(`${to} 23:59:59`);
        }

        const baseWhere = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

        if (type === 'sales') {
            const searchSql = search
                ? `${baseWhere ? ' AND ' : 'WHERE'} (producto LIKE ? OR descripcion LIKE ? OR tipo_venta LIKE ? OR medio_pago LIKE ?)`
                : '';

            if (search) params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);

            const [rows] = await db.execute(
                `SELECT id, producto_id, producto, tipo_venta, descripcion, cantidad, monto, medio_pago, created_at
                 FROM ventas
                 ${baseWhere} ${searchSql}
                 ORDER BY created_at DESC, id DESC
                 LIMIT 300`,
                params
            );

            return res.json(rows.map(row => ({
                id: row.id,
                productId: row.producto_id,
                product: row.producto || '',
                saleType: row.tipo_venta,
                description: row.descripcion,
                quantity: row.cantidad,
                amount: Number(row.monto),
                paymentMethod: row.medio_pago,
                createdAt: row.created_at,
            })));
        }

        if (type === 'expenses') {
            const searchSql = search
                ? `${baseWhere ? ' AND ' : 'WHERE'} (producto LIKE ? OR descripcion LIKE ? OR categoria LIKE ?)`
                : '';

            if (search) params.push(`%${search}%`, `%${search}%`, `%${search}%`);

            const [rows] = await db.execute(
                `SELECT id, producto_id, producto, descripcion, categoria, cantidad, valor_unitario, monto, created_at
                 FROM gastos
                 ${baseWhere} ${searchSql}
                 ORDER BY created_at DESC, id DESC
                 LIMIT 300`,
                params
            );

            return res.json(rows.map(row => ({
                id: row.id,
                productId: row.producto_id,
                product: row.producto || '',
                description: row.descripcion,
                category: row.categoria,
                quantity: row.cantidad,
                unitAmount: row.valor_unitario === null ? null : Number(row.valor_unitario),
                amount: Number(row.monto),
                createdAt: row.created_at,
            })));
        }

        if (type === 'corresponsal') {
            const searchSql = search
                ? `${baseWhere ? ' AND ' : 'WHERE'} (tipo_transaccion LIKE ? OR entidad LIKE ? OR especificacion LIKE ?)`
                : '';

            if (search) params.push(`%${search}%`, `%${search}%`, `%${search}%`);

            const [rows] = await db.execute(
                `SELECT id, tipo_transaccion, entidad, especificacion, monto, comision_ganada, created_at
                 FROM corresponsal
                 ${baseWhere} ${searchSql}
                 ORDER BY created_at DESC, id DESC
                 LIMIT 300`,
                params
            );

            return res.json(rows.map(row => ({
                id: row.id,
                transactionType: row.tipo_transaccion,
                entity: row.entidad,
                specification: row.especificacion || '',
                amount: Number(row.monto),
                commission: Number(row.comision_ganada),
                createdAt: row.created_at,
            })));
        }

        res.status(400).json({ message: 'Tipo de registro no válido' });
    } catch (err) {
        console.error('ERROR LISTAR REGISTROS:', err);
        res.status(500).json({ message: err.message });
    }
});

// REGISTROS: EDITAR VENTA
app.put('/api/records/sales/:id', async (req, res) => {
    const connection = await db.getConnection();

    try {
        const { id } = req.params;
        const { saleType, description, quantity, amount, paymentMethod } = req.body;

        const normalizedDescription = String(description || '').trim().replace(/\s+/g, ' ');
        const numericAmount = Number(amount);
        const numericQuantity = quantity === null || quantity === undefined || quantity === '' ? null : Number(quantity);

        if (!saleType || !normalizedDescription || !paymentMethod || Number.isNaN(numericAmount) || numericAmount <= 0) {
            return res.status(400).json({ message: 'Completa tipo, descripción, monto y medio de pago' });
        }

        if (numericQuantity !== null && (!Number.isInteger(numericQuantity) || numericQuantity <= 0)) {
            return res.status(400).json({ message: 'La cantidad debe ser un entero mayor a 0' });
        }

        await connection.beginTransaction();

        const [[oldSale]] = await connection.execute(
            `SELECT id, producto_id, cantidad FROM ventas WHERE id = ? LIMIT 1`,
            [id]
        );

        if (!oldSale) {
            await connection.rollback();
            return res.status(404).json({ message: 'Venta no encontrada' });
        }

        if (oldSale.producto_id) {
            if (numericQuantity === null) {
                await connection.rollback();
                return res.status(400).json({ message: 'La cantidad es obligatoria para ventas de inventario' });
            }

            const difference = numericQuantity - Number(oldSale.cantidad || 0);

            if (difference > 0) {
                const [[productRow]] = await connection.execute(
                    `SELECT stock FROM inventario WHERE id = ? LIMIT 1`,
                    [oldSale.producto_id]
                );

                if (!productRow || Number(productRow.stock) < difference) {
                    await connection.rollback();
                    return res.status(400).json({ message: 'Stock insuficiente para aumentar la venta' });
                }
            }

            await connection.execute(
                `UPDATE inventario SET stock = stock - ? WHERE id = ?`,
                [difference, oldSale.producto_id]
            );
        }

        await connection.execute(
            `UPDATE ventas
             SET tipo_venta = ?, descripcion = ?, cantidad = ?, monto = ?, medio_pago = ?
             WHERE id = ?`,
            [saleType, normalizedDescription, numericQuantity, numericAmount, paymentMethod, id]
        );

        await connection.commit();

        if (oldSale.producto_id) {
            processStockNotificationsByProductId(oldSale.producto_id).catch(console.error);
        }

        res.json({ message: 'Venta actualizada correctamente' });
    } catch (err) {
        await connection.rollback();
        console.error('ERROR ACTUALIZAR VENTA:', err);
        res.status(500).json({ message: err.message });
    } finally {
        connection.release();
    }
});

// REGISTROS: ELIMINAR VENTA
app.delete('/api/records/sales/:id', async (req, res) => {
    const connection = await db.getConnection();

    try {
        const { id } = req.params;

        await connection.beginTransaction();

        const [[sale]] = await connection.execute(
            `SELECT producto_id, cantidad FROM ventas WHERE id = ? LIMIT 1`,
            [id]
        );

        if (!sale) {
            await connection.rollback();
            return res.status(404).json({ message: 'Venta no encontrada' });
        }

        if (sale.producto_id && sale.cantidad) {
            await connection.execute(
                `UPDATE inventario SET stock = stock + ? WHERE id = ?`,
                [Number(sale.cantidad), sale.producto_id]
            );
        }

        await connection.execute(`DELETE FROM ventas WHERE id = ?`, [id]);
        await connection.commit();

        if (sale.producto_id) {
            processStockNotificationsByProductId(sale.producto_id).catch(console.error);
        }

        res.json({ message: 'Venta eliminada correctamente' });
    } catch (err) {
        await connection.rollback();
        console.error('ERROR ELIMINAR VENTA:', err);
        res.status(500).json({ message: err.message });
    } finally {
        connection.release();
    }
});

// REGISTROS: EDITAR GASTO
app.put('/api/records/expenses/:id', async (req, res) => {
    const connection = await db.getConnection();

    try {
        const { id } = req.params;
        const { description, category, quantity, amount } = req.body;

        const normalizedDescription = String(description || '').trim().replace(/\s+/g, ' ');
        const normalizedCategory = String(category || '').trim();
        const numericAmount = Number(amount);
        const numericQuantity = quantity === null || quantity === undefined || quantity === '' ? null : Number(quantity);
        const isInventoryExpense = normalizedCategory.toLowerCase() === 'inventario';

        if (!normalizedDescription || !normalizedCategory || Number.isNaN(numericAmount) || numericAmount <= 0) {
            return res.status(400).json({ message: 'Completa descripción, categoría y monto' });
        }

        if (isInventoryExpense && numericQuantity === null) {
            return res.status(400).json({ message: 'La cantidad es obligatoria para gastos de inventario' });
        }

        if (numericQuantity !== null && (!Number.isInteger(numericQuantity) || numericQuantity <= 0)) {
            return res.status(400).json({ message: 'La cantidad debe ser un entero mayor a 0' });
        }

        await connection.beginTransaction();

        const [[oldExpense]] = await connection.execute(
            `SELECT producto_id, categoria, cantidad FROM gastos WHERE id = ? LIMIT 1`,
            [id]
        );

        if (!oldExpense) {
            await connection.rollback();
            return res.status(404).json({ message: 'Gasto no encontrado' });
        }

        const oldWasInventory = String(oldExpense.categoria || '').toLowerCase() === 'inventario';
        const hasInventoryProduct = oldExpense.producto_id;

        if (hasInventoryProduct && oldWasInventory) {
            const oldQuantity = Number(oldExpense.cantidad || 0);
            const newQuantity = isInventoryExpense ? Number(numericQuantity || 0) : 0;
            const difference = newQuantity - oldQuantity;

            await connection.execute(
                `UPDATE inventario SET stock = stock + ? WHERE id = ?`,
                [difference, oldExpense.producto_id]
            );
        }

        const totalAmount = isInventoryExpense ? numericAmount * numericQuantity : numericAmount;
        const unitAmount = isInventoryExpense ? numericAmount : null;
        const finalQuantity = isInventoryExpense ? numericQuantity : null;

        await connection.execute(
            `UPDATE gastos
             SET descripcion = ?, categoria = ?, cantidad = ?, valor_unitario = ?, monto = ?
             WHERE id = ?`,
            [normalizedDescription, normalizedCategory, finalQuantity, unitAmount, totalAmount, id]
        );

        await connection.commit();

        if (hasInventoryProduct) {
            processStockNotificationsByProductId(oldExpense.producto_id).catch(console.error);
        }

        res.json({ message: 'Gasto actualizado correctamente' });
    } catch (err) {
        await connection.rollback();
        console.error('ERROR ACTUALIZAR GASTO:', err);
        res.status(500).json({ message: err.message });
    } finally {
        connection.release();
    }
});

// REGISTROS: ELIMINAR GASTO
app.delete('/api/records/expenses/:id', async (req, res) => {
    const connection = await db.getConnection();

    try {
        const { id } = req.params;

        await connection.beginTransaction();

        const [[expense]] = await connection.execute(
            `SELECT producto_id, categoria, cantidad FROM gastos WHERE id = ? LIMIT 1`,
            [id]
        );

        if (!expense) {
            await connection.rollback();
            return res.status(404).json({ message: 'Gasto no encontrado' });
        }

        if (expense.producto_id && String(expense.categoria || '').toLowerCase() === 'inventario' && expense.cantidad) {
            await connection.execute(
                `UPDATE inventario SET stock = stock - ? WHERE id = ?`,
                [Number(expense.cantidad), expense.producto_id]
            );
        }

        await connection.execute(`DELETE FROM gastos WHERE id = ?`, [id]);
        await connection.commit();

        if (expense.producto_id) {
            processStockNotificationsByProductId(expense.producto_id).catch(console.error);
        }

        res.json({ message: 'Gasto eliminado correctamente' });
    } catch (err) {
        await connection.rollback();
        console.error('ERROR ELIMINAR GASTO:', err);
        res.status(500).json({ message: err.message });
    } finally {
        connection.release();
    }
});

// REGISTROS: EDITAR CORRESPONSAL
app.put('/api/records/corresponsal/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const { transactionType, entity, specification, amount, commission } = req.body;

        const normalizedSpecification = String(specification || '').trim().replace(/\s+/g, ' ');
        const numericAmount = Number(amount);
        const numericCommission = commission === null || commission === undefined || commission === '' ? 0 : Number(commission);

        if (!transactionType || !entity || Number.isNaN(numericAmount) || numericAmount <= 0) {
            return res.status(400).json({ message: 'Completa tipo, entidad y monto' });
        }

        if (transactionType === 'Otros' && normalizedSpecification.length < 2) {
            return res.status(400).json({ message: 'La especificación es obligatoria para Otros' });
        }

        if (Number.isNaN(numericCommission) || numericCommission < 0) {
            return res.status(400).json({ message: 'La comisión no puede ser negativa' });
        }

        const [result] = await db.execute(
            `UPDATE corresponsal
             SET tipo_transaccion = ?, entidad = ?, especificacion = ?, monto = ?, comision_ganada = ?
             WHERE id = ?`,
            [transactionType, entity, normalizedSpecification || null, numericAmount, numericCommission, id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ message: 'Transacción no encontrada' });
        }

        res.json({ message: 'Transacción actualizada correctamente' });
    } catch (err) {
        console.error('ERROR ACTUALIZAR CORRESPONSAL:', err);
        res.status(500).json({ message: err.message });
    }
});

// REGISTROS: ELIMINAR CORRESPONSAL
app.delete('/api/records/corresponsal/:id', async (req, res) => {
    try {
        const { id } = req.params;

        const [result] = await db.execute(`DELETE FROM corresponsal WHERE id = ?`, [id]);

        if (result.affectedRows === 0) {
            return res.status(404).json({ message: 'Transacción no encontrada' });
        }

        res.json({ message: 'Transacción eliminada correctamente' });
    } catch (err) {
        console.error('ERROR ELIMINAR CORRESPONSAL:', err);
        res.status(500).json({ message: err.message });
    }
});

// RESUMEN DASHBOARD
app.get('/api/dashboard/summary', async (req, res) => {
    try {
        const { todayStart, tomorrowStart, monthStart, nextMonthStart } = getDashboardRanges();

        // Consulta ventas del día
        const [[salesDayRow]] = await db.execute(
            `SELECT COALESCE(SUM(monto), 0) AS total
             FROM ventas
             WHERE created_at >= ? AND created_at < ?`,
            [todayStart, tomorrowStart]
        );

        // Consulta comisión corresponsal del día
        const [[commissionDayRow]] = await db.execute(
            `SELECT COALESCE(SUM(comision_ganada), 0) AS total
             FROM corresponsal
             WHERE created_at >= ? AND created_at < ?`,
            [todayStart, tomorrowStart]
        );

        // Consulta gastos del día
        const [[expensesDayRow]] = await db.execute(
            `SELECT COALESCE(SUM(monto), 0) AS total
             FROM gastos
             WHERE created_at >= ? AND created_at < ?`,
            [todayStart, tomorrowStart]
        );

        // Consulta ventas del mes
        const [[monthSalesRow]] = await db.execute(
            `SELECT COALESCE(SUM(monto), 0) AS total
             FROM ventas
             WHERE created_at >= ? AND created_at < ?`,
            [monthStart, nextMonthStart]
        );

        // Consulta Comisión corresponsal del mes
        const [[monthCommissionRow]] = await db.execute(
            `SELECT COALESCE(SUM(comision_ganada), 0) AS total
             FROM corresponsal
             WHERE created_at >= ? AND created_at < ?`,
            [monthStart, nextMonthStart]
        );

        // Gastos del mes
        const [[monthExpensesRow]] = await db.execute(
            `SELECT COALESCE(SUM(monto), 0) AS total
             FROM gastos
             WHERE created_at >= ? AND created_at < ?`,
            [monthStart, nextMonthStart]
        );

        // Top 5 productos vendidos del mes
        const [topProductsRows] = await db.execute(
            `SELECT 
                COALESCE(NULLIF(producto, ''), descripcion) AS name,
                COALESCE(SUM(COALESCE(cantidad, 1)), 0) AS units,
                COALESCE(SUM(monto), 0) AS income
             FROM ventas
             WHERE created_at >= ? AND created_at < ?
             GROUP BY COALESCE(NULLIF(producto, ''), descripcion)
             ORDER BY income DESC
             LIMIT 5`,
            [monthStart, nextMonthStart]
        );

        // Ventas por tipo del mes
        const [salesByTypeRows] = await db.execute(
            `SELECT 
                tipo_venta AS label,
                COALESCE(SUM(monto), 0) AS value
             FROM ventas
             WHERE created_at >= ? AND created_at < ?
             GROUP BY tipo_venta
             ORDER BY value DESC`,
            [monthStart, nextMonthStart]
        );

        //Convierte a números
        const salesDay = Number(salesDayRow.total);
        const commissionDay = Number(commissionDayRow.total);
        const expensesDay = Number(expensesDayRow.total);

        const monthSales = Number(monthSalesRow.total);
        const monthCommission = Number(monthCommissionRow.total);
        const monthExpenses = Number(monthExpensesRow.total);

        //Calcula totales e ingresos netos
        const dayIncome = salesDay + commissionDay;
        const monthIncome = monthSales + monthCommission;
        const netProfit = monthIncome - monthExpenses;

        const [stockAlertRows] = await db.execute(
            `SELECT
        id,
        nombre,
        stock,
        stock_minimo,
        CASE
            WHEN stock <= 0 THEN 'agotado'
            WHEN stock <= stock_minimo THEN 'critico'
            ELSE 'normal'
        END AS nivel
     FROM inventario
     HAVING nivel <> 'normal'
     ORDER BY
        CASE nivel
            WHEN 'agotado' THEN 2
            WHEN 'critico' THEN 1
            ELSE 0
        END DESC,
        stock ASC`
        );

        const outProducts = stockAlertRows.filter((row) => row.nivel === 'agotado');
        const warningProducts = stockAlertRows.filter((row) => row.nivel === 'critico' || row.nivel === 'bajo');

        const dashboardAlerts = {
            out: outProducts.length
                ? {
                    count: outProducts.length,
                    names: outProducts.map((row) => row.nombre),
                    summary: outProducts.map((row) => row.nombre).join(', '),
                }
                : null,
            warning: warningProducts.length
                ? {
                    count: warningProducts.length,
                    items: warningProducts.map((row) => ({
                        name: row.nombre,
                        stock: Number(row.stock),
                        level: row.nivel,
                    })),
                    summary: warningProducts
                        .map((row) => `${row.nombre} (${row.stock})`)
                        .join(', '),
                }
                : null,
        };

        res.json({
            alerts: dashboardAlerts,

            cards: {
                salesDay: dayIncome,
                expensesDay,
                netProfit,
                monthTotal: monthIncome,
            },
            topProducts: topProductsRows.map(row => ({
                name: row.name,
                units: Number(row.units),
                income: Number(row.income),
            })),
            salesByType: salesByTypeRows.map(row => ({
                label: row.label,
                value: Number(row.value),
            })),
        });

    } catch (err) {
        console.error('ERROR DASHBOARD SUMMARY:', err);
        res.status(500).json({ message: err.message });
    }
});

// Inicia SERVIDOR
const PORT = process.env.PORT || 3000;

app.get('/api/reports/pdf', async (req, res) => {
    try {
        const { year, month, startDate, endDate } = req.query;
        const range = getReportDateRange({ year, month, startDate, endDate });

        const dateCondition =
            startDate && endDate
                ? 'created_at BETWEEN ? AND ?'
                : 'created_at >= ? AND created_at < ?';

        const params = [range.start, range.end];

        const [[salesSummary]] = await db.execute(
            `SELECT
                COUNT(*) AS count,
                COALESCE(SUM(monto), 0) AS total
             FROM ventas
             WHERE ${dateCondition}`,
            params
        );

        const [[expensesSummary]] = await db.execute(
            `SELECT
                COUNT(*) AS count,
                COALESCE(SUM(monto), 0) AS total
             FROM gastos
             WHERE ${dateCondition}`,
            params
        );

        const [[corresponsalSummary]] = await db.execute(
            `SELECT
                COUNT(*) AS count,
                COALESCE(SUM(comision_ganada), 0) AS totalCommission,
                COALESCE(SUM(monto), 0) AS movedAmount
             FROM corresponsal
             WHERE ${dateCondition}`,
            params
        );

        const [salesByType] = await db.execute(
            `SELECT tipo_venta AS name, COUNT(*) AS count, COALESCE(SUM(monto), 0) AS total
             FROM ventas
             WHERE ${dateCondition}
             GROUP BY tipo_venta
             ORDER BY total DESC`,
            params
        );

        const [expensesByCategory] = await db.execute(
            `SELECT categoria AS name, COUNT(*) AS count, COALESCE(SUM(monto), 0) AS total
             FROM gastos
             WHERE ${dateCondition}
             GROUP BY categoria
             ORDER BY total DESC`,
            params
        );

        const [corresponsalByType] = await db.execute(
            `SELECT tipo_transaccion AS name, COUNT(*) AS count, COALESCE(SUM(comision_ganada), 0) AS total
             FROM corresponsal
             WHERE ${dateCondition}
             GROUP BY tipo_transaccion
             ORDER BY total DESC`,
            params
        );

        const totalSales = Number(salesSummary.total) || 0;
        const totalExpenses = Number(expensesSummary.total) || 0;
        const totalCommissions = Number(corresponsalSummary.totalCommission) || 0;
        const totalIncome = totalSales + totalCommissions;
        const netProfit = totalIncome - totalExpenses;

        const doc = new PDFDocument({ margin: 50 });

        const fileName = `reporte-smartcontrol-${range.label.replaceAll('/', '-')}.pdf`;

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);

        doc.pipe(res);

        doc.fontSize(20).text('Papelería SmartControl', { align: 'center' });
        doc.moveDown(0.5);
        doc.fontSize(16).text('Reporte financiero', { align: 'center' });
        doc.moveDown();
        doc.fontSize(11).text(`Periodo: ${range.label}`);
        doc.text(`Generado: ${getBogotaDateTime()}`);
        doc.moveDown();

        doc.fontSize(14).text('Resumen general');
        doc.moveDown(0.5);
        doc.fontSize(11);
        doc.text(`Total ventas: ${formatMoney(totalSales)}`);
        doc.text(`Total gastos: ${formatMoney(totalExpenses)}`);
        doc.text(`Comisiones corresponsal: ${formatMoney(totalCommissions)}`);
        doc.text(`Ingresos totales: ${formatMoney(totalIncome)}`);
        doc.text(`Ganancia neta estimada: ${formatMoney(netProfit)}`);
        doc.moveDown();

        doc.text(`Número de ventas: ${Number(salesSummary.count) || 0}`);
        doc.text(`Número de gastos: ${Number(expensesSummary.count) || 0}`);
        doc.text(`Transacciones corresponsal: ${Number(corresponsalSummary.count) || 0}`);
        doc.text(`Dinero movido en corresponsal: ${formatMoney(corresponsalSummary.movedAmount)}`);
        doc.moveDown();

        addReportSection(doc, 'Ventas por tipo', salesByType);
        addReportSection(doc, 'Gastos por categoría', expensesByCategory);
        addReportSection(doc, 'Comisiones corresponsal por tipo', corresponsalByType);

        doc.end();
    } catch (err) {
        console.error('ERROR GENERAR REPORTE PDF:', err);
        res.status(500).json({ message: err.message || 'No se pudo generar el reporte' });
    }
});

function addReportSection(doc, title, rows) {
    doc.moveDown();
    doc.fontSize(14).text(title);
    doc.moveDown(0.5);
    doc.fontSize(11);

    if (!rows.length) {
        doc.text('Sin registros en este periodo.');
        return;
    }

    rows.forEach((row) => {
        doc.text(`${row.name || 'Sin nombre'} | Registros: ${row.count} | Total: ${formatMoney(row.total)}`);
    });
}

app.listen(PORT, () => {
    console.log(`Servidor corriendo en puerto ${PORT}`);
});