# 🎓 MyAulaStudio · Suite Docente Multidisciplinar

> Web para docentes que resuelve ejercicios paso a paso, crea exámenes y corrige tareas con IA, con fórmulas maquetadas en KaTeX y exportación a dos PDF: edición Alumno (solo enunciados) y edición Profesor (enunciados + solucionario).

---

## 📋 Tabla de Contenidos

1. [Qué hace](#-qué-hace)
2. [Materias y niveles](#-materias-y-niveles)
3. [Arquitectura](#-arquitectura)
4. [Estructura del proyecto](#-estructura-del-proyecto)
5. [Pila tecnológica](#-pila-tecnológica)
6. [Uso en local](#-uso-en-local)
7. [Despliegue](#-despliegue)
8. [Licencias y límites](#-licencias-y-límites)
9. [Configuración](#-configuración)
10. [Impresión a PDF](#-impresión-a-pdf)
11. [Licencia y créditos](#-licencia-y-créditos)

---

## ✨ Qué hace

Tres herramientas, seleccionables con pestañas:

- **Resolver:** se entregan ejercicios (texto, fotos o PDF, hasta 7 adjuntos) y la IA los resuelve paso a paso.
- **Crear examen:** genera desde cero un examen o ficha con 2–5 ejercicios.
- **Corregir:** corrige un examen manuscrito o transcrito de un alumno.

Además:

- **Selector de motor:** ⚡ *Rápido* (`gemini-3.8-flash`) para ejercicios habituales y 🧠 *Profundo* (`gemini-3.1-pro-preview`) para razonamientos complejos. El modo Profundo requiere licencia VIP.
- **Fórmulas LaTeX** (`$…$` y `$$…$$`) renderizadas con KaTeX, con matrices, determinantes y gráficas SVG cuando el enunciado las pide.
- **Doble exportación a PDF:** 🎒 Alumno (solo enunciados) y 👨‍🏫 Profesor (enunciados + solucionario).
- **Portada A4 personalizable:** nombre del centro, lema, curso y logotipo.

## 📚 Materias y niveles

- **Materias:** Matemáticas (con Física y Química), Lengua Castellana y Literatura, e Inglés.
- **Niveles:** Primaria, ESO, Bachillerato y Universidad.
- En Lengua e Inglés los prompts prohíben LaTeX, porque KaTeX deformaría el texto.

## 🏗 Arquitectura

```text
Navegador (HTML + JS vanilla)
   │  texto + adjuntos en base64, cabecera x-license-key
   ▼
Cloudflare Worker (worker-cloudflare.js)
   │  CORS, límite por IP, licencias (VIP / demo), cuotas en KV
   │  clave GEMINI_API_KEY guardada como secreto
   ▼
API de Google Gemini
   │  Markdown + LaTeX
   ▼
Navegador: marked → DOMPurify → KaTeX
   ├─ 🎒 PDF Alumno    (impresión nativa del navegador + print.css)
   └─ 👨‍🏫 PDF Profesor (impresión nativa del navegador + print.css)
```

La IA devuelve un único Markdown con la estructura `PARTE 1 … <div class="page-break"></div> … PARTE 2`. `katex-render.js` lo divide en enunciados y soluciones, y `print.css` oculta las soluciones en el PDF del alumno. **No hay generación de PDF en servidor.**

## 📂 Estructura del proyecto

```text
myaulastudio/
├── index.html              # Interfaz, carga de CDN y scripts (el orden importa)
├── css/
│   ├── main.css            # Estilos de pantalla y portada
│   └── print.css           # Impresión: @page, portada, saltos de página, modo alumno
├── js/
│   ├── config.js           # APP_CONFIG: MOCK_MODE, WORKER_URL, modelos, claves de localStorage
│   ├── mock-data.js        # Respuestas simuladas por materia (MOCK_MODE)
│   ├── prompts.js          # Prompts de la IA por materia y nivel
│   ├── katex-render.js     # Markdown → HTML, KaTeX y división enunciados/soluciones
│   ├── api.js              # Cliente: mock o llamada al Worker
│   ├── pdf-export.js       # Portada, nombre del PDF y sesión de impresión
│   └── app.js              # Controlador: DOM, estado, licencias y flujo principal
├── worker-cloudflare.js    # Proxy a Gemini (se despliega a mano en Cloudflare)
├── vercel.json             # Rewrite a index.html y cabeceras de seguridad
└── README.md
```

Los `.js` del front son scripts globales cargados en este orden: `config` → `mock-data` → `prompts` → `katex-render` → `api` → `pdf-export` → `app`.

## 🛠 Pila tecnológica

- **Front:** HTML y JavaScript vanilla, sin build ni módulos. Tailwind (CDN), KaTeX 0.16.8, marked 12.0.2 y DOMPurify 3.1.6.
- **Backend:** Cloudflare Worker con KV (`LICENCIAS_KV`).
- **IA:** Google Gemini.
- **Despliegue del front:** Vercel.

## 💻 Uso en local

```bash
git clone https://github.com/CristianSaiz/myaulastudio.git
cd myaulastudio
python3 -m http.server 5500     # o: npx serve -l 5500
```

Abre `http://localhost:5500`. Usa el puerto **5500** u **8000**: son los únicos orígenes locales que el Worker permite por CORS.

**Modo simulación (`MOCK_MODE`):** para ajustar maquetación o estilos sin gastar IA, pon `MOCK_MODE: true` en `js/config.js`. Responde con datos locales, sin llamar al Worker. **No lo dejes en `true` al hacer commit.**

## 🚀 Despliegue

### 1. Worker en Cloudflare (a mano)

No hay `wrangler.toml`. El código vive en [`worker-cloudflare.js`](worker-cloudflare.js) y hay que pegarlo y desplegarlo en el panel de Cloudflare cada vez que cambie.

1. Crea el Worker y pega el contenido de `worker-cloudflare.js`.
2. En **Settings > Variables and Secrets** crea:
   - `GEMINI_API_KEY`: clave de Google AI Studio.
   - `ALLOWED_LICENSES`: claves VIP separadas por comas.
3. Crea un espacio KV y asócialo al Worker con el nombre `LICENCIAS_KV`. Guarda ahí las claves demo (el valor es el contador de usos).
4. Copia la URL del Worker en `WORKER_URL` de `js/config.js`.

Los secretos y el KV viven solo en Cloudflare, nunca en el repositorio.

### 2. Front en Vercel

Importa el repositorio en Vercel y despliega. `vercel.json` aplica el rewrite a `index.html` y las cabeceras de seguridad. Si cambias de dominio, añade el nuevo origen a la lista CORS de `worker-cloudflare.js`.

## 🔑 Licencias y límites

El Worker decide por pertenencia, no por el texto de la clave:

- **VIP:** clave incluida en `ALLOWED_LICENSES`. Sin cuota y con el motor Profundo disponible.
- **Demo:** clave guardada en `LICENCIAS_KV`. Solo motor Rápido y 15 usos.
- **Cualquier otra:** respuesta 401.

Límites del Worker: 10 peticiones por minuto por IP (con `Retry-After` en el 429), petición máxima de 5 MB y hasta 8 partes (1 de texto + 7 adjuntos). Las claves del KV caducan a los 30 días sin uso.

## ⚙️ Configuración

`js/config.js` contiene `APP_CONFIG`, un objeto congelado con, entre otros:

```javascript
const APP_CONFIG = {
  MOCK_MODE: false,                     // true = respuestas simuladas locales
  WORKER_URL: 'https://myaulastudio-api.c-saiz-montes.workers.dev',
  MOCK_DELAY_MS: 600,
  MAX_FILES: 7,                         // debe coincidir con el límite del Worker
  TRIAL_MAX_USAGE: 15,                  // debe coincidir con el Worker
  MODELS: {
    gemini: { flash: 'gemini-3.8-flash', pro: 'gemini-3.1-pro-preview' }
  },
  DEFAULTS: { /* valores de la portada */ },
  STORAGE_KEYS: { /* claves de localStorage: licencia, uso demo, datos del centro */ }
};
```

Los modelos están repetidos en `ALLOWED_MODELS` de `worker-cloudflare.js`. Si cambias uno, cámbialo en ambos sitios.

## 🖨 Impresión a PDF

El PDF sale de la impresión nativa del navegador («Guardar como PDF»). Usa **Chrome, Brave o Edge**. En el cuadro de impresión:

- **Márgenes:** «Predeterminado». Otras opciones (Ninguno, Mínimo, Personalizado) ignoran los márgenes del CSS.
- **Encabezados y pies de página:** desmarcado. Si no, el navegador dibuja fecha, título y URL en los márgenes.

## 📄 Licencia y créditos

Este proyecto es propiedad privada y confidencial. Desarrollado bajo la marca **MyAulaStudio**. Todos los derechos reservados.
