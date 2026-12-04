# Galería Colaborativa de Eventos → Google Drive Personal (Google One 5TB)

Aplicación web minimalista (estilo Kululu / GuestPix) para que los invitados de un evento suban fotos y videos **sin crear cuentas, sin instalar apps y en calidad 100% original**, guardando todos los archivos directamente en una carpeta de tu **Google Drive personal**.

---

## 1. Decisiones Técnicas Clave

### ¿Por qué Google Apps Script (Web App) + Drive API v3 Resumable Upload en lugar de Cloudflare Workers + Service Account?

Para una cuenta **Google Drive personal (Google One 5TB)** y un grupo pequeño (~10 invitados con tráfico moderado), **Google Apps Script es técnicamente superior y evita un bloqueo crítico de Google**:

1. **Bloqueo de cuota en Service Accounts con Google Drive personal**: Las *Service Accounts* de Google Cloud **no tienen cuota de almacenamiento propia (0 GB)** y Google Drive rechaza las subidas a carpetas compartidas de cuentas personales (`403 storageQuotaExceeded`), ya que las Service Accounts están diseñadas para *Shared Drives* de Google Workspace de pago.
2. **Sin caducidad de tokens OAuth**: Usar OAuth2 tradicional en Cloudflare Workers obliga a crear un proyecto en Google Cloud y pasar por verificación de Google (si se deja en modo *Testing*, los *refresh tokens* caducan cada 7 días). En cambio, un Web App de Google Apps Script configurado como **`Ejecutar como: Yo`** se autentica nativamente con tu cuenta Google One 5TB de forma permanente y gratuita.
3. **Subida directa de archivos pesados (videos HD/4K sin límite de base64)**:
   - Apps Script **no recibe los bytes pesados del video** en la ruta principal. En su lugar, valida el archivo y solicita a Drive API v3 una **URL de subida resumable efímera (`uploadType=resumable`)** para ese único archivo.
   - El navegador del invitado sube el archivo binario directamente a esa URL con `XMLHttpRequest` (`PUT`), logrando:
     - **Progreso real 0% → 100%** por archivo.
     - **Calidad 100% original** y nombre original intacto (sin recompresión).
     - Soporte para videos grandes (hasta 300 MB o más, según configuración) sin tocar el límite de memoria de Apps Script.
   - Si una red corporativa bloquea el `PUT` directo, la app aplica automáticamente un **respaldo por Apps Script** para archivos ≤ 15 MB.
4. **Cero bases de datos externas y cero servicios de pago**: Los metadatos (`fileName`, `mimeType`, `size`, `uploadedAt`, `guestName`, `description`) se guardan en un **Google Sheet privado** creado automáticamente en tu propio Drive, protegido con `LockService` contra escritura concurrente.

### ¿Cómo se autentica sin que el invitado inicie sesión?
- El backend en Apps Script se despliega con **`Ejecutar como: Yo`** y **`Quién tiene acceso: Cualquier persona`**.
- **Nunca se expone tu token OAuth** al navegador. La URL resumable que entrega Google Drive solo sirve para escribir un único archivo en tu carpeta y expira automáticamente; no permite leer, listar ni borrar nada de tu Drive.
- Al finalizar el `PUT`, Apps Script verifica vía Drive API que el `driveFileId` realmente pertenece a tu carpeta antes de registrarlo.

### ¿Cómo se evita el abuso?
- **Lista blanca estricta** de tipos MIME (`image/*`, `video/*`) y extensiones permitidas tanto en cliente como en servidor.
- **Límites de tamaño** configurables (`MAX_IMAGE_MB`, `MAX_VIDEO_MB`) verificados antes y después de la subida.
- **Rate limiting** en Apps Script mediante `CacheService` (`RATE_LIMIT_PER_MINUTE`).
- **Código de evento opcional (`UPLOAD_ACCESS_CODE`)**: si quieres restringir quién puede subir incluso con el enlace.
- **Protección contra inyección de fórmulas** en Google Sheets (`=`, `+`, `-`, `@`).
- **Código de administrador (`ADMIN_CODE`)** validado únicamente en el backend con comparación en tiempo constante; nunca existe en el código del frontend.

---

## 2. Estructura del Proyecto

```text
.
├── .env.example                     # Variables públicas de ejemplo (sin secretos)
├── deploy/
│   └── nginx.conf                   # Configuración lista para servir dist/ con Nginx
├── public/
│   ├── favicon.svg
│   └── _redirects                   # Fallback SPA para Cloudflare Pages / Netlify
├── vercel.json                      # Fallback SPA para Vercel
├── backend/
│   └── apps-script/
│       ├── Code.gs                  # Backend completo (Drive v3 + Sheets + Admin + Sync)
│       └── appsscript.json          # Manifiesto con permisos OAuth exactos
└── src/
    ├── App.tsx                      # Enrutamiento SPA (/ galería y /admin panel)
    ├── config/env.ts                # Configuración tipada desde VITE_*
    ├── types/media.ts               # Modelos TypeScript
    ├── utils/
    │   ├── format.ts                # Formateo de bytes y fechas en español
    │   └── validation.ts            # Validación de fotos/videos y soporte HEIC/MOV
    ├── services/
    │   ├── api.ts                   # Cliente GAS (sin preflight CORS) + Direct Resumable PUT
    │   └── mockApi.ts               # Modo demo local automático si falta VITE_APPS_SCRIPT_URL
    ├── hooks/
    │   ├── useGallery.ts            # Carga paginada / progresiva
    │   └── useUploader.ts           # Cola múltiple, progreso real por archivo y reintentos
    └── components/
        ├── layout/                  # Header.tsx, Footer.tsx
        ├── upload/                  # UploadDrawer.tsx, UploadQueueItem.tsx, UploadSuccess.tsx
        ├── gallery/                 # GalleryGrid.tsx, MediaCard.tsx, Lightbox.tsx
        └── admin/                   # AdminLogin.tsx, AdminPanel.tsx, AdminStats.tsx, QrCodeModal.tsx
```

---

## 3. Guía Paso a Paso de Instalación y Despliegue

### Paso 1: Crear la carpeta en tu Google Drive personal
1. Abre [Google Drive](https://drive.google.com) con tu cuenta Google One (5TB).
2. Crea una carpeta nueva (por ejemplo: `Album_Evento_2026`).
3. Abre la carpeta y copia su **ID** desde la barra de direcciones:
   ```text
   https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUvWxYz123456
                                          └────────── DRIVE_FOLDER_ID ─────────┘
   ```
4. No necesitas compartir la carpeta manualmente (el script asigna permiso de solo lectura por enlace a cada archivo subido si `MAKE_FILES_PUBLIC_VIEW=true` para que las miniaturas y el lightbox funcionen sin login de Google).

---

### Paso 2: Implementar el Backend en Google Apps Script
1. Ve a [script.google.com](https://script.google.com) con la **misma cuenta de Google Drive** y crea un **Proyecto nuevo** (ej. `EventGalleryBackend`).
2. En el menú izquierdo, ve a **Configuración del proyecto** (icono de engranaje):
   - Marca la casilla **Mostrar el archivo de manifiesto "appsscript.json" en el editor**.
   - Baja hasta **Propiedades del script** → **Agregar propiedad del script** y añade:
     | Propiedad | Valor ejemplo | Obligatorio |
     |---|---|---|
     | `DRIVE_FOLDER_ID` | `1AbCdEfGhIjKlMnOpQrStUvWxYz123456` | Sí |
     | `ADMIN_CODE` | `MiClaveSegura2026!` | Sí |
     | `PUBLIC_GALLERY` | `true` | Opcional (`true`) |
     | `MAKE_FILES_PUBLIC_VIEW` | `true` | Opcional (`true`) |
     | `MAX_IMAGE_MB` | `30` | Opcional (`30`) |
     | `MAX_VIDEO_MB` | `300` | Opcional (`300`) |
     | `PERMANENT_DELETE` | `false` (`false` = Papelera, `true` = Borrado definitivo) | Opcional |
     | `UPLOAD_ACCESS_CODE` | *(déjalo sin crear si no quieres pedir código a los invitados)* | Opcional |
3. Vuelve al **Editor**:
   - Abre `appsscript.json` y pega el contenido de [`backend/apps-script/appsscript.json`](backend/apps-script/appsscript.json).
   - Abre `Código.gs` (o `Code.gs`), borra el contenido inicial y pega el contenido de [`backend/apps-script/Code.gs`](backend/apps-script/Code.gs).
   - Guarda los cambios (`Ctrl+S`).
4. **Verifica y autoriza permisos**:
   - En la barra superior del editor, selecciona la función `verifySetup` y haz clic en **Ejecutar**.
   - Google te pedirá autorizar el acceso a tu Drive y Sheets: haz clic en **Revisar permisos → tu cuenta → Configuración avanzada → Ir a EventGalleryBackend → Permitir**.
   - En el registro de ejecución verás confirmada tu carpeta y el enlace a la hoja de metadatos privada creada automáticamente.
5. **Despliega como Web App**:
   - Haz clic en **Implementar → Nueva implementación**.
   - Tipo: **Aplicación web**.
   - **Ejecutar como**: `Yo (tu-correo@gmail.com)`.
   - **Quién tiene acceso**: `Cualquier persona`.
   - Haz clic en **Implementar** y copia la **URL de la aplicación web** (termina en `/exec`).

> **Nota importante**: Si más adelante editas `Code.gs`, recuerda ir a **Implementar → Administrar implementaciones → Editar (lápiz) → Nueva versión** para publicar los cambios sin cambiar la URL.

---

### Paso 3: Configurar el Frontend y Probar Localmente

```bash
# 1. Instalar dependencias
npm install

# 2. Crear archivo de entorno
cp .env.example .env
```

Edita `.env` y pega la URL `/exec` de tu Google Apps Script:

```env
VITE_APPS_SCRIPT_URL=https://script.google.com/macros/s/TU_ID_DE_DESPLIEGUE/exec
VITE_EVENT_TITLE=Nuestro Evento 2026
VITE_EVENT_SUBTITLE=Comparte tus fotos y videos en calidad original
VITE_EVENT_DATE=Diciembre 2026
VITE_ENABLE_PUBLIC_GALLERY=true
```

Arranca en local para probar:

```bash
npm run dev
```

*(Si dejas `VITE_APPS_SCRIPT_URL` vacío, la app inicia automáticamente en modo demostración local; en modo demo el código de `/admin` es `demo1234`.)*

---

### Paso 4: Desplegar Gratis el Frontend (Elige una opción)

Al ser una SPA estática compilada (`npm run build` genera la carpeta `dist/`), funciona gratis y sin servidor backend adicional:

#### Opción A (Recomendada — 100% gratis, sin tarjeta, HTTPS automático): Cloudflare Pages
1. Sube este repositorio a GitHub (privado o público; `.env` está ignorado por `.gitignore`).
2. Entra a [dash.cloudflare.com](https://dash.cloudflare.com) → **Workers & Pages → Create → Pages → Connect to Git**.
3. Configuración de build:
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
4. En **Environment variables**, añade `VITE_APPS_SCRIPT_URL`, `VITE_EVENT_TITLE`, `VITE_EVENT_SUBTITLE`, etc.
5. Clic en **Save and Deploy**. Recibirás un enlace `https://tu-evento.pages.dev` listo para compartir o imprimir como QR.

#### Opción B: Netlify o Vercel (Gratis)
- El proyecto ya incluye `public/_redirects` (Netlify/Cloudflare) y `vercel.json` (Vercel) para que `/admin` funcione sin errores 404. Solo conecta tu repo, configura las variables `VITE_*` y despliega.

#### Opción C: Servidor propio gratis (VPS con Nginx)
1. Compila el proyecto:
   ```bash
   npm run build
   ```
2. Copia el contenido de `dist/` a `/var/www/event-gallery` en tu servidor.
3. Copia [`deploy/nginx.conf`](deploy/nginx.conf) a `/etc/nginx/sites-available/event-gallery`, reemplaza `tu-dominio.com`, activa el sitio y recarga Nginx:
   ```bash
   sudo ln -s /etc/nginx/sites-available/event-gallery /etc/nginx/sites-enabled/
   sudo nginx -t && sudo systemctl reload nginx
   ```
4. Activa HTTPS gratis con Certbot:
   ```bash
   sudo certbot --nginx -d tu-dominio.com
   ```

---

### Paso 5: Probar el Flujo Completo
1. Abre la URL pública desde un teléfono **en ventana de incógnito** (sin sesión de Google).
2. Toca **Subir fotos y videos**, selecciona 2–3 fotos y 1 video, revisa la vista previa, elimina uno de la cola, escribe tu nombre y una nota, y pulsa **Subir**.
3. Verifica la barra de progreso individual/global y el mensaje **"Tus fotos ya están en el álbum"**.
4. Confirma en tu Google Drive personal que los archivos están en tu carpeta con su **nombre y peso original exacto**.
5. Abre una foto en la galería, prueba **swipe** en móvil, **zoom** y navegación con flechas del teclado.
6. Entra a `/admin` (o toca el icono de escudo en la esquina superior derecha), ingresa tu `ADMIN_CODE`:
   - Revisa las estadísticas y filtros por fecha e invitado.
   - Prueba **Código QR** para descargar el PNG imprimible.
   - Elimina una foto de prueba y verifica que desaparece tanto de la galería como de tu carpeta de Google Drive.

---

## 4. Notas de Seguridad

- **Nunca** pongas `ADMIN_CODE`, `DRIVE_FOLDER_ID` ni claves privadas en `.env` ni en archivos dentro de `src/`. Todo lo que empieza por `VITE_` se incrusta en el JavaScript público que descarga el navegador.
- Mantén `ADMIN_CODE` y `DRIVE_FOLDER_ID` únicamente dentro de **Propiedades del script** en Google Apps Script.
- Opcionalmente, tras desplegar tu frontend, configura `ALLOWED_ORIGINS` en Apps Script (ej. `https://tu-evento.pages.dev`) para que Google Drive solo acepte subidas resumables desde tu dominio.
