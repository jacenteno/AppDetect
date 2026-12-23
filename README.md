# FreshScan AI

Aplicación web **mobile-first (vertical 9:16)** construida con **Next.js (App Router) + TypeScript + Tailwind CSS**, inspirada en un escáner AR en tiempo real para evaluar la apariencia visual de frutas y verduras usando la cámara trasera y **Gemini API**.

> **Nota importante:** FreshScan AI realiza únicamente una **estimación visual externa**. No mide dulzura, madurez interna ni peso real.

---

## Características

- **Cámara trasera en vivo** (`getUserMedia` con `facingMode: "environment"`) a pantalla completa.
- **Overlay `<canvas>` sincronizado** con coordenadas normalizadas `0–1000` y ajuste exacto para `object-cover`.
- **Suavizado visual (lerp)** entre detecciones para evitar parpadeos.
- **HUD glassmorphism oscuro** con estado en vivo (`Buscando productos` / `Escaneando...` / `Mejor opción`) y contador (`X escaneados · mejor Y%`).
- **Contornos codificados por color**:
  - Naranja: `< 70%`
  - Amarillo: `70–84%`
  - Verde neón: `≥ 85%` (y etiqueta `Mejor · XX%` para la mejor opción)
- **Animación de haz de escaneo horizontal** cian/verde durante cada análisis.
- **Modo captura / Auto-escaneo cada 2 s** (sin solapar peticiones en curso).
- **Inspección en mano** (`En mano`) con 2–3 señales visuales breves (`sin manchas visibles`, `color uniforme`, `piel firme aparente`).
- **Fallback y subida de foto** si se deniega el permiso de cámara o se prueba en escritorio.
- **Backend serverless** en `POST /api/analyze` con compresión JPEG (`máx. 1024 px`) y **modo DEMO automático** si no existe `GEMINI_API_KEY`.

---

## 1. Probar en local

### Requisitos
- Node.js `>= 20`
- npm `>= 10`

### Pasos

```bash
npm install
cp .env.example .env.local
```

Edita `.env.local` y agrega tu clave de [Google AI Studio](https://aistudio.google.com/apikey):

```env
GEMINI_API_KEY=tu_api_key_aqui
```

> Si dejas `GEMINI_API_KEY` vacío, la app funciona al instante en **modo DEMO** con datos simulados realistas (incluyendo la etiqueta `DEMO` en el HUD).

Inicia el servidor de desarrollo:

```bash
npm run dev
```

Abre `http://localhost:3000`.

> Para probar la cámara trasera desde un celular en red local, recuerda que los navegadores exigen **HTTPS** (por eso desplegar en Vercel o usar un túnel HTTPS es la forma más rápida de probarla en móvil).

---

## 2. Subir a GitHub

Repositorio destino: `https://github.com/jacenteno/AppDetect.git`

```bash
git init
git add .
git commit -m "feat: initial FreshScan AI mobile AR scanner"
git branch -M main
git remote add origin https://github.com/jacenteno/AppDetect.git
git push -u origin main
```

*(Asegúrate de **no** subir `.env.local`; ya está incluido en `.gitignore`.)*

---

## 3. Desplegar en Vercel

Workspace de Vercel: `https://vercel.com/jacentenos-projects`

### Opción A — Desde el dashboard de Vercel (recomendada)
1. Ve a [https://vercel.com/jacentenos-projects](https://vercel.com/jacentenos-projects).
2. Haz clic en **Add New → Project** e importa `jacenteno/AppDetect`.
3. Vercel detectará **Next.js** automáticamente (`npm run build`).
4. En **Environment Variables**, agrega:
   - `GEMINI_API_KEY` = tu clave de Google AI Studio.
   - *(Opcional)* `GEMINI_MODEL` = `gemini-helium` (valor por defecto).
5. Haz clic en **Deploy**.

### Opción B — Con Vercel CLI
```bash
npm i -g vercel
vercel login
vercel --prod
```

Luego configura `GEMINI_API_KEY` en **Project Settings → Environment Variables** y vuelve a desplegar (`vercel --prod`).

---

## Contrato de API (`POST /api/analyze`)

**Request body:**
```json
{
  "imageBase64": "<jpeg_base64_max_1024px>",
  "mode": "multi"
}
```
(`mode` puede ser `"multi"` o `"inspect"`).

**Response JSON:**
```json
{
  "productType": "Aguacates Hass",
  "status": "best",
  "items": [
    {
      "id": "avo-1",
      "label": "Aguacate #1",
      "box2d": [290, 110, 535, 385],
      "score": 94,
      "cues": [
        "color uniforme",
        "sin manchas visibles",
        "piel firme aparente"
      ],
      "isBest": true
    }
  ],
  "demo": false
}
```

---

## Estructura principal

```text
src/
├── app/
│   ├── api/analyze/route.ts   # Serverless route (Gemini + modo DEMO)
│   ├── globals.css            # Estilos base dark mobile-first
│   ├── layout.tsx             # Metadata, viewport 9:16, tema oscuro
│   └── page.tsx               # Entry point
├── components/
│   ├── FreshScanner.tsx       # Cámara, HUD glassmorphism, controles y fallback
│   └── ScannerCanvas.tsx      # Overlay AR sincronizado + lerp + scan line
└── lib/
    ├── demo-data.ts           # Escenarios simulados realistas para modo DEMO
    ├── image-utils.ts         # Compresión JPEG <=1024 px y mapeo object-cover
    └── types.ts               # Tipos estrictos, tonos por puntaje y sanitización
```
