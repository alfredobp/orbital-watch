<div align="center">

# ORBITAL WATCH — Defensa Planetaria

**Mapa 3D interactivo de asteroides cercanos a la Tierra (NEOs) con datos reales de NASA JPL CNEOS**

[![Astro](https://img.shields.io/badge/Astro-5.x-BC52EE?style=for-the-badge&logo=astro&logoColor=white)](https://astro.build)
[![Three.js](https://img.shields.io/badge/Three.js-WebGL-000000?style=for-the-badge&logo=threedotjs&logoColor=white)](https://threejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-Vanilla_TS-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![NASA JPL CNEOS](https://img.shields.io/badge/Data-NASA_JPL_CNEOS-0B3D91?style=for-the-badge&logo=nasa&logoColor=white)](https://cneos.jpl.nasa.gov)

<br />

![Orbital Watch — Vista Global 3D](docs/screenshot.jpg)

</div>

---

## Características principales

- **Globo terráqueo 3D fotorrealista (WebGL / Three.js)**:
  - Shader GLSL propio día/noche que combina **NASA Blue Marble** (cara iluminada con reflejo especular oceánico), **NASA Black Marble** (luces nocturnas de ciudades), nubes satelitales reales y halo atmosférico Fresnel.
- **Luna 3D con órbita real (`1.0 DL`)**:
  - Textura lunar real, inclinación orbital de `5.14°`, rotación síncrona mirando a la Tierra y período sidéreo de `27.32 días` sincronizado con la línea temporal.
- **Asteroides 3D procedurales y trayectorias interactivas**:
  - Geometría rocosa con cráteres única por asteroide, trayectorias codificadas por color (cian `< 30 días`, naranja `Vigilancia especial`, gris `Órbita conocida`), etiquetas 3D a 2D clicables y controles de visibilidad independientes por cada capa.
- **Interfaz estilo centro de control espacial**:
  - Panel lateral colapsable con lista en tiempo real, gráfico SVG de actividad a 7 días, visor 3D del asteroide seleccionado, reloj UTC en vivo, buscador global y simulación orbital de **-30 a +30 días**.
- **Datos oficiales de NASA JPL CNEOS (sin API key)**:
  - Fusión en *build time* de **CAD API** (aproximaciones ±30 días) y **Sentry API** (objetos en vigilancia), cálculo de riesgo global según la **Escala de Turín (`ts_max`)** y clasificación **PHA** oficial (`≥ 140 m` y `≤ 0.05 AU`).
  - Incluye dataset local de respaldo (`fallback`) si no hay conexión durante el build.
- **SEO técnico y programático en español**:
  - Generación estática (SSG) de **~200 fichas individuales** en `/asteroide/[slug]`, meta tags dinámicos, Open Graph, Twitter Cards, URLs canónicas, `robots.txt` y `sitemap-index.xml`.

---

## Vistas de la aplicación

| Ruta | Descripción |
| :--- | :--- |
| `/` | **Vista Global 3D**: globo interactivo, Luna, trayectorias, timeline ±30 días y panel colapsable. |
| `/seguimiento` | **Seguimiento 7 días**: cuenta atrás en vivo hacia la próxima aproximación y comparativa en Distancias Lunares (`DL`). |
| `/catalogo` | **Catálogo completo**: tabla buscable, filtrable por estado y ordenable por fecha, distancia, velocidad o tamaño. |
| `/alertas` | **Alertas y Defensa Planetaria**: objetos en NASA JPL Sentry o bajo criterio PHA con escalas de Turín y Palermo. |
| `/asteroide/[slug]` | **Ficha SEO individual**: telemetría completa, modelo 3D rotando, datos Sentry y enlace directo al globo (`/?select=slug`). |
| `/api/asteroids.json` | **Snapshot estático JSON**: datos fusionados generados en *build time* (sin problemas de CORS). |

---

## Arquitectura

```mermaid
flowchart LR
    CAD["NASA JPL CAD API\n(±30 días)"] --> MERGER["src/lib/nasa-jpl.ts\nFusión + Cálculos"]
    SENTRY["NASA JPL Sentry API\n(Turín / Palermo)"] --> MERGER
    MERGER --> SSG["Astro SSG Build\n(200+ páginas estáticas)"]
    SSG --> SEO["SEO: /asteroide/[slug]\nsitemap-index.xml"]
    SSG --> CLIENT["Cliente: Vanilla TS\n+ Three.js WebGL"]
```

---

## Estructura del proyecto

```text
├── docs/
│   └── screenshot.jpg
├── public/
│   ├── favicon.svg
│   ├── robots.txt
│   └── textures/              # Texturas satelitales locales (Tierra día/noche/nubes/spec y Luna)
├── src/
│   ├── components/
│   │   ├── TopNav.astro       # Barra superior + buscador global
│   │   ├── GlobalViewHUD.astro# KPIs, herramientas 3D, leyenda con toggles y timeline
│   │   └── AsteroidSidebar.astro
│   ├── data/
│   │   └── fallback-asteroids.json
│   ├── layouts/
│   │   └── BaseLayout.astro   # Meta tags SEO, Open Graph y fuentes
│   ├── lib/
│   │   ├── nasa-jpl.ts        # Cliente CAD + Sentry + cálculo Turín/PHA
│   │   ├── orbital-math.ts    # Conversiones AU/km/DL y diámetro por magnitud H
│   │   └── types.ts
│   ├── pages/
│   │   ├── index.astro
│   │   ├── seguimiento.astro
│   │   ├── catalogo.astro
│   │   ├── alertas.astro
│   │   ├── api/asteroids.json.ts
│   │   └── asteroide/[slug].astro
│   ├── scripts/
│   │   ├── globe-scene.ts     # Motor 3D Tierra + Luna + Asteroides + Shaders GLSL
│   │   ├── asteroid-mesh.ts   # Geometría procedural rocosa con cráteres
│   │   ├── mini-asteroid.ts   # Visor 3D para fichas y tarjeta de detalle
│   │   └── mission-control.ts # Estado e interactividad HUD
│   └── styles/
│       └── global.css         # Tema espacial oscuro y glassmorphism (Tailwind v4)
└── astro.config.mjs
```

---

## Puesta en marcha

Requisitos: **Node.js 20+** y **npm**.

```bash
# 1. Clonar el repositorio
git clone https://github.com/alfredobp/orbital-watch.git
cd orbital-watch

# 2. Instalar dependencias
npm install

# 3. Iniciar servidor de desarrollo
npm run dev
```

### Otros comandos

```bash
# Verificación de tipos TypeScript y Astro
npm run check

# Compilación estática de producción (descarga datos en vivo de NASA JPL)
npm run build

# Previsualizar el build de producción
npm run preview
```

---

## Despliegue y actualización de datos

Al ser un sitio **Astro SSG**, puedes desplegar la carpeta `dist/` en **Vercel**, **Netlify**, **Cloudflare Pages** o **GitHub Pages**.

- Configura la variable de entorno `SITE_URL` con tu dominio final (ej. `https://tu-dominio.com`) para que las URLs canónicas y `sitemap-index.xml` apunten correctamente a producción.
- Para mantener las aproximaciones actualizadas cada día, configura un *Scheduled Deploy Hook* diario (GitHub Actions cron, Vercel Cron o Netlify Build Hook).

---

## Créditos y fuente de datos

- Datos orbitales y de vigilancia proporcionados por **NASA / JPL Center for Near-Earth Object Studies (CNEOS)**:
  - [SBDB Close Approach Data (CAD) API](https://ssd-api.jpl.nasa.gov/doc/cad.html)
  - [Sentry: Earth Impact Monitoring API](https://ssd-api.jpl.nasa.gov/doc/sentry.html)
- Texturas planetarias de dominio público / open-source (NASA Blue Marble, Black Marble y LRO).

---

## Autor y contacto

**Alfredo Barragán** — Desarrollador Fullstack

- LinkedIn: [linkedin.com/in/alfredobp](https://www.linkedin.com/in/alfredobp/)
- GitHub: [github.com/alfredobp](https://github.com/alfredobp)
- Email: [alfredobape@gmail.com](mailto:alfredobape@gmail.com)
