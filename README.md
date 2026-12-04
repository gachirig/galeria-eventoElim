# Galería Colaborativa de Eventos → Google Drive Personal (Google One 5TB)

Aplicación web minimalista (estilo Kululu / GuestPix) para que los invitados de un evento compartan y vean fotos y videos **sin crear cuentas, sin instalar apps y en calidad 100% original**, guardando todos los archivos directamente en tu **Google Drive personal**.

---

## 1. Funcionalidades Implementadas

### Experiencia del Invitado (móvil y computadora)
* **Sin cuenta ni instalación:** acceso directo mediante enlace corto o código QR imprimible.
* **Subida ilimitada con reanudación independiente (estilo WhatsApp):**
  * Selección múltiple sin límite de cantidad de archivos (70, 100 o más) con concurrencia controlada de **3 subidas simultáneas**.
  * Panel de progreso simplificado ([`UploadProgressPanel.tsx`](src/components/upload/UploadProgressPanel.tsx)) con contador de archivos pendientes, barra global, botón principal **Continuar subiendo / Reanudar subida**, reintento en un clic para fallidos y lista expandible **Ver detalles**.
  * **Reanudación real byte a byte:** cada archivo guarda su propio `sessionUri` de Google Drive (válido 7 días) en `localStorage`. Si se pausa o se interrumpe al cambiar de app en el celular, al volver consulta `PUT` con `Content-Range: bytes */{size}` y continúa con `File.slice(startOffset)` sin re-subir lo ya transferido.
  * Pausa, reanudación y eliminación **individual por archivo** sin afectar al resto de la cola.
  * Barra discreta de progreso/reanudación en pantalla principal si el invitado cierra el modal mientras hay subidas activas o pausadas.
  * Aviso claro de video: *"Se recomienda grabar en 1080p; los videos en 4K pueden superar el límite de 300MB"*, con errores de tamaño aislados por archivo.
* **Código del evento visible y detección automática del modelo del teléfono:**
  * Si el organizador activa `UPLOAD_ACCESS_CODE`, el campo **Código del evento** aparece destacado y grande al inicio del modal (recordado en `sessionStorage`).
  * El campo opcional **Tu nombre** se precarga automáticamente con el **modelo real del teléfono** detectado mediante 3 capas: metadatos EXIF (`Make` + `Model`) de la foto JPEG seleccionada, Client Hints (`Sec-CH-UA-Model`) y `User-Agent`, con diccionario de nombres comerciales (ej. `Xiaomi POCO X3 NFC`, `Samsung Galaxy S24`, `iPhone 16 Pro`) y editable en un toque.
* **Galería editorial, Álbumes, Ordenamiento y Lightbox profesional:**
  * Cuadrícula simétrica y estructurada (`grid-cols-2 sm:grid-cols-3 lg:grid-cols-4`, tarjetas `aspect-[4/5]`), pestañas **Todos / Fotos / Videos / Álbumes**, selector profesional de ordenamiento (**Fecha asc/desc**, **Nombre de imagen A→Z / Z→A**, **Nombre de evento / invitado A→Z / Z→A**), lazy loading, skeletons y carga progresiva (`IntersectionObserver`).
  * **Vista de Álbumes ([`AlbumCard.tsx`](src/components/gallery/AlbumCard.tsx)):** tarjetas con collage de hasta 3 miniaturas, agrupables **Por invitado** o **Por evento / momento**, con navegación interna sincronizada con el Lightbox.
  * **Lightbox completo:** swipe táctil en móvil, navegación con teclado (`←`, `→`, `Esc`, `+`, `-`, `0`), zoom con doble toque/rueda/arrastre, descarga del archivo original y **manejo nativo del botón Atrás del celular** (`history.pushState` / `popstate`) para volver siempre a la galería principal sin saltar a páginas previas.
  * **Reproducción de video optimizada por dispositivo:** en celular utiliza el reproductor nativo HTML5 (`<video controls playsInline>`) en streaming directo desde Drive (controles nativos abajo del video, sin barras superpuestas en media pantalla) con respaldo automático al reproductor de Google Drive si el formato no es nativo; en computadora utiliza el reproductor incrustado de Google Drive, más botón manual para alternar o abrir en Drive.

### Panel de Administración (`/admin`)
* **Acceso protegido por código validado en servidor** (`ADMIN_CODE`) con botón de ojo (`Mostrar/Ocultar contraseña`) antes de ingresar, y diseño responsive dedicado (tarjetas estructuradas en móvil, tabla completa en computadora).
* **Pestaña 1 — Archivos y estadísticas:**
  * Métricas en tiempo real: total de archivos (fotos/videos), almacenamiento usado, invitados únicos y videos subidos.
  * Búsqueda por nombre/invitado/nota, filtro por invitado, rango de fechas (`Desde` / `Hasta`) y tipo de medio.
  * Eliminación individual o masiva (borra simultáneamente en Google Drive y en Google Sheets).
  * **Sincronizar Drive:** reconcilia archivos agregados o borrados manualmente en Drive y rellena dimensiones (`width`/`height`) y `md5Checksum` faltantes.
  * **Código QR:** genera y descarga en PNG de alta resolución el QR del evento listo para imprimir o compartir.
* **Pestaña 2 — Duplicados ([`AdminDuplicates.tsx`](src/components/admin/AdminDuplicates.tsx)):**
  * **Detección exacta instantánea:** por `md5Checksum` de Google Drive, peso exacto en bytes o nombre normalizado (`foto.jpg` vs `foto (1).jpg`).
  * **Escaneo visual inteligente:** calcula huellas perceptuales **dHash 64-bit + firma de color 4×4** sobre miniaturas ligeras (`64px`) para encontrar la misma foto en distinta calidad (ej. original de cámara vs. reenviada por WhatsApp) y ráfagas casi iguales, con 3 niveles de sensibilidad (**Estricta**, **Balanceada**, **Amplia**).
  * **Recomendación automática de la mejor foto:** prioriza mayor resolución, mayor peso original (menos compresión) y metadatos más completos, con vista previa en alta resolución y borrado por grupo o masivo en un clic.
* **Pestaña 3 — Personalización del evento ([`AdminEventSettings.tsx`](src/components/admin/AdminEventSettings.tsx)):**
  * **Identidad:** logo del club/evento (subida directa de imagen PNG/JPG/WEBP/GIF a Drive o URL `https://`, o emblema automático con iniciales), nombre del club, título, subtítulo, fecha y texto de bienvenida.
  * **Apariencia:** 4 temas predefinidos (*Minimalista claro*, *Oscuro elegante*, *Cálido editorial*, *Corporativo*), colores personalizados (primario, acento, fondo) aplicados en vivo vía CSS variables con contraste automático, 3 tipografías (*Editorial*, *Moderna*, *Clásica*) y vista previa en vivo.
  * **Comportamiento y textos:** activar/desactivar galería pública, activar/desactivar y cambiar `UPLOAD_ACCESS_CODE` (con botón ver/ocultar), visualización de límites de tamaño del backend (solo lectura), y personalización del mensaje de éxito, placeholder de nombre y texto del botón principal.

---

## 2. Arquitectura y Decisiones Técnicas Clave

### ¿Por qué Google Apps Script + Drive API v3 Resumable Upload en lugar de Cloudflare Workers + Service Account?
1. **Cuota de almacenamiento en Google One personal (5TB):** Las *Service Accounts* de Google Cloud no tienen cuota propia (0 GB) y Google Drive rechaza sus subidas hacia carpetas de cuentas personales (`403 storageQuotaExceeded`). Con Apps Script ejecutándose como **`Yo`** (`Execute as: Me`), los archivos se almacenan nativamente en tu cuota de 5TB de Google One sin costo ni caducidad de tokens cada 7 días.
2. **Subida directa de videos grandes sin recompresión:** Apps Script valida metadatos y entrega una URL de sesión resumable (`uploadType=resumable`) de un solo uso para ese archivo. El navegador sube el binario directamente a Google Drive con `XMLHttpRequest` (`PUT`), conservando nombre y calidad 100% original y soportando pausa/reanudación (`Content-Range: bytes */{size}` + `File.slice`). Para redes que bloquean `PUT` directo, incluye respaldo automático por Apps Script para archivos ≤ 15 MB.
3. **Cero bases de datos externas:** Un único **Google Sheet privado** en tu Google Drive almacena:
   * Pestaña `MediaMetadata`: `id`, `driveFileId`, `fileName`, `mimeType`, `mediaType`, `size`, `uploadedAt`, `guestName`, `description`, `webViewLink`, `width`, `height`, `md5Checksum`.
   * Pestaña `EventConfig`: pares `key`/`value` con toda la personalización visual y de comportamiento del evento.
4. **Compatibilidad CORS sin preflight:** Todas las llamadas `POST` a Apps Script usan `Content-Type: text/plain;charset=utf-8` sin cabeceras personalizadas (el `adminCode` viaja en el JSON del cuerpo), evitando el rechazo de preflight `OPTIONS` de Apps Script.

---

## 3. Referencia de Endpoints del Backend (`Code.gs`)

| Método | `action` | Acceso | Descripción |
|---|---|---|---|
| `GET` | `health` | Público | Estado del servicio, visibilidad de galería, si requiere código y límites MB. |
| `GET` | `list` | Público* | Lista paginada (`page`, `limit`) de fotos/videos (*si `PUBLIC_GALLERY=true`). |
| `GET` / `POST` | `getEventConfig` | Público | Configuración pública del evento (nunca expone secretos ni el valor de `UPLOAD_ACCESS_CODE`). |
| `POST` | `initUpload` | Invitado | Valida MIME/tamaño/rate-limit/código y crea sesión resumable en Drive API v3. |
| `POST` | `completeUpload` | Invitado | Verifica pertenencia a `DRIVE_FOLDER_ID`, captura dimensiones + `md5Checksum`, asigna permiso lectura y registra en Sheets. |
| `POST` | `uploadDirect` | Invitado | Respaldo base64 (≤ 15 MB) ante bloqueos de red en `PUT` directo. |
| `POST` | `adminAuth` | Admin | Valida `adminCode` con comparación en tiempo constante. |
| `POST` | `adminList` | Admin | Retorna todos los archivos y estadísticas agregadas. |
| `POST` | `adminDelete` | Admin | Elimina uno o varios archivos en Google Drive (papelera o definitivo) y en Sheets. |
| `POST` | `adminSync` | Admin | Sincroniza carpeta de Drive con Sheets y rellena `width`, `height` y `md5Checksum` faltantes. |
| `POST` | `adminFetchThumbnails` | Admin | Descarga lotes de hasta 15 miniaturas `64px` en base64 para el escaneo visual de duplicados sin CORS. |
| `POST` | `saveEventConfig` | Admin | Valida y guarda identidad, logo (subida a Drive o URL `https://`), colores HEX, tipografía, textos y banderas. |

---

## 4. Estructura Completa del Proyecto

```text
.
├── README.md                                  # Documentación completa de arquitectura, uso y despliegue
├── .env.example                               # Variables públicas de ejemplo (sin secretos)
├── index.html                                 # Tipografías Google Fonts + meta Accept-CH (modelo móvil)
├── package.json
├── vite.config.ts
├── tailwind.config.js
├── vercel.json                                # Fallback SPA para Vercel
├── deploy/
│   └── nginx.conf                             # Configuración Nginx lista para producción (SPA + gzip + Accept-CH)
├── public/
│   ├── favicon.svg
│   └── _redirects                             # Fallback SPA para Cloudflare Pages / Netlify
├── backend/
│   └── apps-script/
│       ├── Code.gs                            # Backend completo (Drive v3 + Sheets + EventConfig + Duplicados)
│       └── appsscript.json                    # Manifiesto V8 con scopes OAuth exactos
└── src/
    ├── main.tsx
    ├── index.css                              # Tailwind + CSS variables dinámicas de tema y tipografía
    ├── App.tsx                                # SPA (/ galería y /admin), History API móvil y uploader persistente
    ├── config/
    │   └── env.ts                             # Configuración tipada desde variables VITE_*
    ├── types/
    │   ├── media.ts                           # Tipos de MediaItem (con width/height/md5) y UploadTask por archivo
    │   └── eventConfig.ts                     # Tipos de EventConfig, 4 temas, 3 tipografías y aplicador CSS
    ├── utils/
    │   ├── format.ts                          # Formateo de bytes, fechas en español e iniciales
    │   ├── validation.ts                      # Validación de MIME/extensiones (HEIC/MOV/MP4) y límites
    │   ├── deviceName.ts                      # Detección del modelo real del teléfono (EXIF + Client Hints + UA)
    │   └── duplicates.ts                      # Detección exacta (MD5/peso/nombre) + dHash visual + ranking calidad
    ├── services/
    │   ├── api.ts                             # Cliente GAS + Resumable Upload (query/slice/pause) + Admin APIs
    │   └── mockApi.ts                         # Modo demo local automático (admin demo: demo1234)
    ├── hooks/
    │   ├── useEventConfig.ts                  # Carga, caché local, CSS variables y guardado de EventConfig
    │   ├── useGallery.ts                      # Paginación, carga progresiva y refresco
    │   └── useUploader.ts                     # Estado por archivo, sessionUri en localStorage, concurrencia 3
    └── components/
        ├── layout/
        │   ├── Header.tsx                     # Logo del club/iniciales, título dinámico y acciones
        │   └── Footer.tsx                     # Pie editorial con acceso al panel organizador
        ├── upload/
        │   ├── UploadDrawer.tsx               # Modal de subida: código destacado, modelo teléfono, aviso 1080p/4K
        │   ├── UploadProgressPanel.tsx        # Panel simplificado (pendientes, continuar/reanudar, detalles)
        │   ├── UploadQueueItem.tsx            # Tarjeta individual compatible con estado por archivo
        │   └── UploadSuccess.tsx              # Pantalla de confirmación con mensaje personalizable
        ├── gallery/
        │   ├── GalleryGrid.tsx                # Cuadrícula simétrica 2/3/4 cols con filtros y carga progresiva
        │   ├── MediaCard.tsx                  # Tarjeta editorial con lazy loading, skeleton y fallback CDN
        │   └── Lightbox.tsx                   # Visor full-screen: swipe, zoom, teclado, video nativo móvil/Drive
        └── admin/
            ├── AdminLogin.tsx                 # Acceso con botón ver/ocultar contraseña
            ├── AdminPanel.tsx                 # Panel responsive (tarjetas móvil / tabla PC) con 3 pestañas
            ├── AdminStats.tsx                 # Métricas del álbum
            ├── AdminDuplicates.tsx            # Escaneo exacto + visual, comparador y limpieza de duplicados
            ├── AdminEventSettings.tsx         # Personalización completa con vista previa en vivo
            └── QrCodeModal.tsx                # Generador y descarga de QR en PNG
```

---

## 5. Guía Paso a Paso de Instalación y Despliegue

### Paso 1: Crear la carpeta en tu Google Drive personal
1. Abre [Google Drive](https://drive.google.com) con tu cuenta Google One (5TB).
2. Crea una carpeta nueva (ej. `Album_Evento_2026`) y copia su **ID** desde la URL:
   ```text
   https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUvWxYz123456
                                          └────────── DRIVE_FOLDER_ID ─────────┘
   ```

### Paso 2: Configurar y desplegar Google Apps Script
1. Abre [script.google.com](https://script.google.com) con la **misma cuenta de Google Drive** y crea un proyecto nuevo.
2. En **Configuración del proyecto** (icono de engranaje):
   * Activa **Mostrar el archivo de manifiesto "appsscript.json" en el editor**.
   * En **Propiedades del script**, agrega:
     | Propiedad | Valor ejemplo | Obligatorio |
     |---|---|---|
     | `DRIVE_FOLDER_ID` | `1AbCdEfGhIjKlMnOpQrStUvWxYz123456` | Sí |
     | `ADMIN_CODE` | `MiClaveSegura2026!` | Sí |
     | `PUBLIC_GALLERY` | `true` *(editable luego desde `/admin`)* | Opcional (`true`) |
     | `MAKE_FILES_PUBLIC_VIEW` | `true` | Opcional (`true`) |
     | `MAX_IMAGE_MB` | `30` | Opcional (`30`) |
     | `MAX_VIDEO_MB` | `300` | Opcional (`300`) |
     | `PERMANENT_DELETE` | `false` (`false` = Papelera, `true` = Definitivo) | Opcional |
     | `UPLOAD_ACCESS_CODE` | *(opcional; también editable desde `/admin`)* | Opcional |
     | `ALLOWED_ORIGINS` | `https://tu-evento.pages.dev` *(recomendado en producción)* | Opcional |
3. En el **Editor**:
   * Reemplaza `appsscript.json` con [`backend/apps-script/appsscript.json`](backend/apps-script/appsscript.json).
   * Reemplaza `Code.gs` con [`backend/apps-script/Code.gs`](backend/apps-script/Code.gs) y guarda (`Ctrl+S`).
4. Ejecuta una vez la función `verifySetup` desde el editor para conceder permisos de Drive/Sheets y crear automáticamente la hoja privada de metadatos.
5. Despliega en **Implementar → Nueva implementación → Aplicación web**:
   * **Ejecutar como:** `Yo (tu-correo@gmail.com)`
   * **Quién tiene acceso:** `Cualquier persona`
   * Copia la URL `/exec`.

> **Importante al actualizar `Code.gs` en el futuro:** guardar con `Ctrl+S` NO actualiza la URL `/exec` publicada. Ve siempre a **Implementar → Administrar implementaciones → Editar (lápiz) → Versión: Nueva versión → Implementar** para mantener la misma URL con el código actualizado.

### Paso 3: Configurar el Frontend y compilar

```bash
npm install
cp .env.example .env
# Pega tu URL /exec en VITE_APPS_SCRIPT_URL dentro de .env

# Probar en desarrollo
npm run dev

# Compilar para producción (genera dist/)
npm run build
```

*(Sin `VITE_APPS_SCRIPT_URL`, la app funciona en modo demostración local con código admin `demo1234`.)*

### Paso 4: Desplegar Gratis el Frontend
* **Cloudflare Pages (recomendado — gratis e ilimitado con HTTPS automático):** conecta tu repositorio, configura `npm run build` / directorio `dist`, añade `VITE_APPS_SCRIPT_URL` en Environment Variables y despliega. Incluye [`public/_redirects`](public/_redirects) para rutas SPA como `/admin`.
* **Netlify / Vercel:** soportado de fábrica con [`public/_redirects`](public/_redirects) y [`vercel.json`](vercel.json).
* **Servidor propio con Nginx:** sube `dist/` a `/var/www/event-gallery`, usa [`deploy/nginx.conf`](deploy/nginx.conf) (ya incluye gzip, caché de assets, fallback SPA y cabecera `Accept-CH`) y activa HTTPS gratis con `certbot --nginx`.

---

## 6. Notas de Seguridad

* **Cero secretos en el frontend:** `ADMIN_CODE`, `DRIVE_FOLDER_ID` y el valor real de `UPLOAD_ACCESS_CODE` nunca existen en `.env` ni en `src/`. Solo viven en **Propiedades del script** de Google Apps Script.
* **Autenticación de admin en servidor:** `adminAuth`, `adminList`, `adminDelete`, `adminSync`, `adminFetchThumbnails` y `saveEventConfig` validan `adminCode` en backend mediante comparación en tiempo constante (`constantTimeEquals_`).
* **Validación estricta de personalización:**
  * Colores validados con expresión regular hexadecimal `#RRGGBB` en cliente y servidor.
  * URLs de logo restringidas exclusivamente a `https://` (bloquea `javascript:`, `data:text/html`, etc.).
  * Subida de imagen de logo limitada a formatos raster (`PNG`, `JPG`, `WEBP`, `GIF`, máx. 2 MB), rechazando `SVG` para evitar XSS y guardando el archivo fuera de la carpeta de fotos del evento.
* **Protección de Google Sheets:** todas las cadenas escritas (`fileName`, `guestName`, `description`, configuración) escapan prefijos de fórmulas (`=`, `+`, `-`, `@`) y usan `LockService` para escritura segura.
* **Protección anti-abuso:** lista blanca de MIME/extensiones, límites de tamaño verificados antes y después de subir, rate-limiting por minuto con `CacheService` y verificación de que el archivo subido pertenece realmente a `DRIVE_FOLDER_ID`.

---

## 7. Solución Rápida de Problemas Comunes

| Síntoma | Causa y solución |
|---|---|
| `Acción POST no soportada: adminFetchThumbnails` (o `saveEventConfig`) | El código de `Code.gs` fue guardado pero no publicado en la implementación activa. Ve a **Implementar → Administrar implementaciones → Editar (lápiz) → Nueva versión → Implementar**. |
| Fotos antiguas no muestran resolución ni detección por MD5 en Duplicados | Entra a `/admin` y pulsa **Sincronizar** una vez; esto rellena automáticamente `width`, `height` y `md5Checksum` para todas las fotos existentes en Drive. |
| En celular solo muestra `"Teléfono Android"` al abrir el modal | Si accedes sin HTTPS (`http://`), Chrome bloquea Client Hints; apenas el invitado selecciona una foto JPEG de su cámara, la app extrae el modelo exacto del EXIF automáticamente. En producción con HTTPS (`Cloudflare Pages` o Nginx + Certbot) también lo detecta antes de elegir fotos. |
| Un invitado cambia de app en el celular mientras sube 50 fotos | Los navegadores móviles pausan las conexiones al pasar a segundo plano, pero el `sessionUri` de cada archivo queda guardado en `localStorage` (válido 7 días). Al regresar, basta tocar **Continuar subiendo / Reanudar subida** para retomar exactamente donde quedó. |
