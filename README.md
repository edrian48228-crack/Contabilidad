# ContaRoja — PWA de contabilidad con sincronización en la nube

App web (PWA) en **HTML + CSS + JavaScript puro** (sin frameworks).
Pensada para vendedores/compradores de electrónicos y productos de primera necesidad.

- 📱 Instalable como app en Android / iOS / Escritorio
- 🔌 **Funciona sin conexión** (Service Worker + caché de Firestore)
- ☁️ **Sincronización entre dispositivos** vía Firebase (Firestore + Auth)
- 🎨 Paleta de rojos elegantes, tipografía grande y legible
- ⚙️ Cambia logo, nombre del negocio y contraseña

---

## 1) Subir a GitHub y publicar con GitHub Pages

1. Crea un repositorio nuevo en GitHub (por ejemplo `contaroja`).
2. Sube **todo el contenido de esta carpeta** (no la carpeta padre) al repo:
   ```bash
   git init
   git add .
   git commit -m "ContaRoja v2"
   git branch -M main
   git remote add origin https://github.com/TU_USUARIO/contaroja.git
   git push -u origin main
   ```
   *(O súbelos con el botón **Add file → Upload files** desde la web.)*
3. En el repo: **Settings → Pages**
   - **Source**: `Deploy from a branch`
   - **Branch**: `main` y carpeta `/ (root)` → **Save**
4. En 1–2 minutos tendrás la URL: `https://TU_USUARIO.github.io/contaroja/`
   - Esa URL **se abre en cualquier dispositivo** (Android, iPhone, PC).
5. En el móvil → menú del navegador → **Añadir / Instalar app** (PWA).

> Importante: GitHub Pages sirve por HTTPS, requisito para que funcione el Service Worker y la instalación PWA.

---

## 2) Crear el backend gratuito (Firebase) — 5 minutos

Esto es lo que permite que tus datos se vean en cualquier dispositivo.

1. Entra en https://console.firebase.google.com y pulsa **Add project** (Añadir proyecto). Ponle un nombre, ej. `contaroja`. Puedes desactivar Google Analytics.
2. Dentro del proyecto, ve a **Build → Authentication → Get started**.
   - Pestaña **Sign-in method** → activa **Email/Password** → Save.
3. Ve a **Build → Firestore Database → Create database**.
   - Modo: **Production** (lo blindamos con reglas abajo). Región: la más cercana.
4. Pestaña **Rules** y pega esto exactamente, luego **Publish**:
   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /businesses/{uid}/{document=**} {
         allow read, write: if request.auth != null && request.auth.uid == uid;
       }
     }
   }
   ```
   Esto garantiza que **cada usuario solo accede a sus propios datos**.
5. Vuelve a **Project Overview** (icono ⚙️) → **Project settings** → pestaña **General**.
   - Baja a **Your apps** → pulsa el icono **</>** (Web) → ponle un alias (ej. *web*) → **Register app**.
   - Copia los 4 valores que aparecen en `firebaseConfig`:
     - `apiKey`
     - `authDomain`
     - `projectId`
     - `appId`
6. Ve a **Authentication → Settings → Authorized domains** y añade el dominio donde publicas:
   - `TU_USUARIO.github.io`
   - (y `localhost` para pruebas locales)

---

## 3) Configurar la app la primera vez

1. Abre tu URL `https://TU_USUARIO.github.io/contaroja/`.
2. En la pantalla **Conectar a la nube**, pega los 4 valores de Firebase y **Guardar**.
3. **Crear cuenta nueva** con tu correo y contraseña (mín. 6 caracteres).
4. Inicia sesión en cualquier otro dispositivo con el mismo correo: los datos aparecerán automáticamente.

> Si prefieres usarlo solo en este dispositivo (sin nube), pulsa **Usar solo en este dispositivo** y entra con la contraseña por defecto **`1234`** (cambiable en Ajustes).

---

## 4) Cómo funciona el offline

- Los **archivos de la app** (HTML/CSS/JS/iconos) se cachean con un Service Worker → abre la app sin internet.
- **Firestore** activa su caché persistente en IndexedDB → puedes ver y registrar ventas/compras/productos sin conexión.
- Cuando vuelves a tener internet, los cambios **se sincronizan solos** con el servidor y aparecen en el resto de dispositivos.
- En la cabecera verás el estado: 🟢 *En línea* / 🟠 *Sin conexión*.

---

## 5) Funciones

- 🔐 Login con correo (Firebase) o contraseña local
- 📊 Resumen: ingresos, egresos, ganancia, últimos movimientos
- 🧾 Ventas y compras (descuentan/aumentan stock automáticamente)
- 📦 Inventario por categorías (Electrónicos / Primera necesidad / Otros)
- ⚙️ Cambiar nombre del negocio, logo y contraseña
- 💾 Exportar / importar backup JSON · borrar todo

---

## 6) Estructura

```
index.html        Estructura
styles.css        Diseño (paleta de rojos elegantes)
app.js            Lógica + Firebase + offline
manifest.json     Metadatos PWA
sw.js             Service Worker
icons/            Iconos 192 y 512
README.md         Esta guía
```

---

## 7) Resolución de problemas

| Problema | Solución |
|---|---|
| `Missing or insufficient permissions` | Publica las reglas de Firestore del paso 2.4 |
| `auth/operation-not-allowed` | Activa Email/Password en Authentication |
| `auth/network-request-failed` al iniciar sesión sin internet | La primera vez requiere internet; después funciona offline |
| La app no se instala en Android | Asegúrate de abrir la URL **https** (no http) y de usar Chrome |
| Cambié `firebaseConfig` y no entra | Pulsa *Reconfigurar Firebase* en la pantalla de login |
