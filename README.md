# Simulador de CPU y memoria

Proyecto universitario de **Sistemas Operativos**: un simulador visual de planificación de CPU y administración de memoria que avanza tick a tick y muestra, en cada instante, la RAM, el diagrama de Gantt, las colas y las métricas de fragmentación.

![Caso del taller en t = 2,1 s: ocupado 22k (55%), libre 14k (35%), F.I. 4k (10%), F.E. 0](docs/taller-t21.png)

Hecho con React + TypeScript + Vite. El motor de simulación (`src/engine`) es TypeScript puro, sin React, y está cubierto con pruebas de Vitest.

## Qué simula

- **Memoria**
  - **Estática:** particiones fijas que suman la memoria libre.
  - **Dinámica:** cada proceso ocupa exactamente lo que pide; al entrar se corta un hueco y al salir los huecos vecinos se fusionan.
  - **Ajuste:** primer, mejor o peor ajuste.
- **Planificador de CPU:** FCFS, SJF (no expulsivo), SRTF (expulsivo) y Round Robin con quantum, con **N núcleos** configurables.
- **Admisión a RAM con FCFS estricto:** los procesos entran a memoria en orden de llegada; si la cabeza de la cola no cabe, nadie pasa.
- **Métricas en cada tick:** ocupado, libre, fragmentación interna (F.I.) y externa (F.E.), en k y en %.
- **Resultados:** tiempos por proceso, retorno medio, espera media, cambios de contexto y expulsiones.

## Cómo usarlo

Requisitos: **Node.js 22** (22.12 o superior) y npm.

```bash
npm install
npm run dev      # servidor local en http://localhost:5173
```

Para generar la versión de producción: `npm run build` (queda en `dist/`) y `npm run preview` para verla.

### La interfaz

1. **Configuración:** planificador (con RR aparece el quantum, en segundos), tipo de memoria, ajuste, núcleos, tamaño del SO, memoria libre y, en estática, las particiones. Un indicador avisa si las particiones no suman la memoria libre.
2. **Escenarios:**
   - **Ejemplos:** carga un escenario de demostración completo (ver [Ejemplos](#ejemplos)) y muestra su descripción. Si después editas algo, se indica "Modificado desde…".
   - **Procesos aleatorios:** semilla, cantidad (1 a 100) y rangos mín.–máx. de memoria (k), duración (s) y llegada (s). **La misma semilla con los mismos parámetros da siempre los mismos procesos.** El generador es mulberry32 y no usa `Math.random`. La memoria máxima se recorta a lo que cabe con la configuración actual: la partición más grande en estática o la memoria libre en dinámica. Los procesos generados reemplazan a los de la tabla y quedan ordenados por llegada. El botón 🎲 propone una semilla nueva.
   - **Archivos:** *Importar CSV* (procesos), *Abrir escenario* y *Guardar escenario* (JSON con configuración, procesos y generador). Los errores aparecen en un recuadro rojo, con la línea del archivo.
3. **Procesos:** tabla editable (memoria en k, duración y llegada en segundos, múltiplos de 0,1 s). El id (P1, P2, …) sale de la posición en la tabla.
4. **Reproducción:** reproducir, pausar, avanzar de a un tick, cambiar la velocidad o saltar a cualquier instante con la barra o haciendo clic en el Gantt.
5. **Resultados finales:** resumen y tabla por proceso. *Exportar CSV* descarga los resultados.

### Formato CSV de procesos

```csv
memoria_k;duracion_s;llegada_s
4;0,3;0
2;0,1;1,5
```

- Separador `;` o `,`. Se detecta por la primera línea: si tiene `;`, se usa `;`.
- Decimales con punto o con coma. Con separador `,`, la coma decimal tiene que ir entre comillas (`"0,3"`), que es lo que hace Excel.
- **Cabecera opcional:** si algún campo de la primera línea es un número, el archivo no tiene cabecera y las columnas son, en orden, `memoria_k`, `duracion_s` y `llegada_s`. Con cabecera, las columnas pueden ir en cualquier orden, sin importar mayúsculas ni tildes, y las columnas desconocidas se ignoran.
- `llegada_s` es opcional: si falta la columna o la celda está vacía, vale 0.
- Se aceptan BOM, fines de línea CRLF, filas vacías y archivos en UTF-8 o Windows-1252 (el "CSV" de Excel en español).
- La memoria tiene que ser un entero > 0. La duración tiene que ser > 0 y múltiplo de 0,1 s, y la llegada ≥ 0 y múltiplo de 0,1 s. Si un proceso no cabe en la memoria, lo informa la simulación, no la importación, así que puedes importar y después ajustar la configuración.

El CSV de **resultados** usa `;`, coma decimal y BOM UTF-8, para que Excel en español lo abra directamente. Sus columnas son `proceso;memoria_k;llegada_s;duracion_s;entrada_ram_s;primera_cpu_s;fin_s;retorno_s;espera_s`. Como incluye `memoria_k`, `duracion_s` y `llegada_s`, el mismo archivo se puede volver a importar como procesos.

### Formato JSON de escenario

```json
{
  "formato": "simulador-so/escenario",
  "version": 1,
  "titulo": "Opcional",
  "descripcion": "Opcional",
  "config": {
    "planificador": "RR",
    "quantum_s": 0.2,
    "memoria": "static",
    "ajuste": "worst",
    "nucleos": 1,
    "so_k": 10,
    "memoria_libre_k": 30,
    "particiones_k": [4, 10, 16]
  },
  "procesos": [{ "memoria_k": 4, "duracion_s": 0.3, "llegada_s": 0 }],
  "generador": {
    "semilla": 2026,
    "cantidad": 8,
    "memoria_k": [2, 16],
    "duracion_s": [0.1, 1],
    "llegada_s": [0, 1]
  }
}
```

Los valores posibles son:
- `planificador`: `FCFS`, `SJF`, `SRTF` o `RR`;
- `memoria`: `static` o `dynamic`;
- `ajuste`: `first`, `best` o `worst`.

`quantum_s` es obligatorio con RR y `particiones_k` en memoria estática. `generador`, `titulo` y `descripcion` son opcionales. Los errores de sintaxis indican la línea, y los de estructura la ruta del campo, por ejemplo `procesos[2] (P3).memoria_k`.

## Ejemplos

Están en [`src/ui/examples/`](src/ui/examples) y se cargan desde el selector **Ejemplos**. Una prueba (`src/ui/examples.test.ts`) comprueba cada número de las descripciones con el motor.

| Ejemplo | Qué muestra |
|---|---|
| **Taller** (estática 4/10/16, peor ajuste, FCFS) | El caso de validación. En t = 2,1 s: ocupado 22k (55%), libre 14k (35%), F.I. 4k (10%) y F.E. 0, como en el Excel. |
| **Fragmentación externa** (dinámica, primer ajuste, FCFS, 2 núcleos) | Entre t = 0,4 s y 0,9 s, P5 (12k) espera con 16k libres repartidos en dos huecos de 8k: F.E. 16k (40%). En t = 1 s termina P2, los huecos se fusionan y P5 entra. |
| **SRTF vs FCFS** (1 núcleo) | Se carga con SRTF: retorno medio 0,65 s y 1 expulsión. Si cambias a FCFS: 1,15 s y 0 expulsiones, pero el proceso largo (P1) termina antes (1 s en vez de 1,7 s). |
| **Round Robin** (quantum 0,2 s, 1 núcleo) | La regla del empate en t = 0,2 s y el quantum renovado sin cambio de contexto cuando P1 queda solo. En total, 6 cambios de contexto y 4 expulsiones. |

**Fragmentación externa en t = 0,5 s:** hay 16k libres, pero en dos huecos de 8k, y P5 necesita 12k.

![Fragmentación externa en t = 0,5 s](docs/fragmentacion-externa-t05.png)

**Gantt de Round Robin:** en t = 0,2 s, P1 agota su quantum en el mismo tick en que llega P3, así que P3 se ejecuta antes que P1. Desde t = 1,1 s, P1 sigue sin cortes: está solo y su quantum se renueva.

![Gantt de Round Robin con quantum 0,2 s](docs/round-robin-gantt.png)

## Convenciones

### Tiempo
- Todo el tiempo se mide en **ticks enteros**: **1 tick = 0,1 s**. En la interfaz se escribe en segundos, en múltiplos de 0,1 s, y se convierte a ticks al simular. El motor nunca usa decimales para el tiempo.
- Orden dentro de cada tick *t*:
  1. terminan los procesos sin ráfaga restante y liberan CPU y memoria;
  2. llegan los procesos con llegada = *t*;
  3. admisión FCFS estricta a memoria;
  4. despacho: se llenan los núcleos ociosos y, en SRTF y RR, aquí se expulsa;
  5. se toman las métricas del instante *t*;
  6. se ejecuta un tick en cada núcleo ocupado.
- **Retorno** = fin − llegada. **Espera** = retorno − duración, e incluye el tiempo en la cola de memoria.

### Memoria y métricas
- Los porcentajes se calculan sobre **SO + memoria libre**. En cada tick, ocupado + libre + F.I. = 100 %.
- **Ocupado:** el SO más la memoria que usan los procesos.
- **Libre:** la suma de las particiones libres (estática) o de los huecos (dinámica).
- **Fragmentación interna (F.I.):** la parte de una partición asignada que el proceso no usa, por ejemplo 12k en una partición de 16k → F.I. 4k. En memoria dinámica siempre es 0.
- **Fragmentación externa (F.E.):** si la cabeza de la cola de admisión **no cabe en ningún bloque libre, pero la suma de los libres sí la cubriría**, F.E. = toda la memoria libre. En cualquier otro caso es 0: la cabeza cabe, no hay cola o la suma no alcanza. Vale tanto para estática como para dinámica.
- Un proceso expulsado de la CPU **conserva su memoria** hasta terminar.

### Cambios de contexto y expulsiones
- **Cambio de contexto:** un núcleo pasa directamente, en el mismo tick, de un proceso A a otro B ≠ A, porque A terminó o fue expulsado.
- **Regla del núcleo ocioso:** cargar un proceso en un núcleo ocioso **no** es cambio de contexto, sea la primera carga o tras haber quedado libre al menos un tick.
- **Expulsión:** un proceso no terminado pierde la CPU. Solo pasa en SRTF y RR. Toda expulsión es también un cambio de contexto, así que **expulsiones ≤ cambios de contexto**. Con FCFS y SJF las expulsiones son 0.
- El número de núcleo no es significativo entre planificadores: SJF y SRTF cargan primero al más corto, así que un proceso puede quedar en otro núcleo que con FCFS. Para comparar, mira qué procesos están en CPU, no en qué núcleo.

### Round Robin
- El quantum es un entero de ticks ≥ 1; en la interfaz se escribe en segundos.
- Cada núcleo lleva su propio contador de quantum, que vuelve a 0 cada vez que carga un proceso.
- En cada tick primero se llenan los núcleos ociosos y después se revisan los quantums agotados.
- **Regla del empate:** un proceso que agota su quantum mientras hay otros en listos va **al final de la cola, detrás de los que entraron a listos en ese mismo tick**, porque las llegadas se admiten antes del despacho. En su lugar entra la cabeza de listos, y eso cuenta 1 cambio de contexto y 1 expulsión. Lo muestra el ejemplo *Round Robin*: en t = 0,2 s, P1 agota su quantum en el mismo tick en que llega P3, y los listos quedan en el orden P3, P1.
- Si no hay nadie más en listos, el proceso sigue en su núcleo con un quantum nuevo, sin cambio de contexto ni expulsión.
- Si se agotan *k* quantums en el mismo tick y hay menos de *k* procesos en listos, se expulsa primero al del núcleo con menor número. Nunca se expulsan más procesos que los que hay en listos.
- Terminar justo al agotar el quantum no es una expulsión.

## Pruebas

```bash
npm test             # todas las pruebas, una vez
npm run test:watch   # modo observación
npm run lint         # oxlint
npm run build        # chequeo de tipos (tsc) + build de producción
```

| Archivo | Qué cubre |
|---|---|
| `src/engine/memory.test.ts` | Memoria estática y dinámica, los tres ajustes, corte y fusión de huecos, F.I. y F.E. |
| `src/engine/scheduler.test.ts` | FCFS, SJF, SRTF y RR con 1 y varios núcleos, cambios de contexto, expulsiones y regla del empate |
| `src/engine/simulator.test.ts` | El caso del taller tick a tick (valores del Excel en t = 2,1 s), con 1 y 6 núcleos, e invariantes |
| `src/engine/validation.test.ts` | Validación de la entrada |
| `src/ui/model.test.ts` | Formulario → entrada del motor (segundos → ticks, coma decimal) |
| `src/ui/random.test.ts` | Generador con semilla: determinismo, salida fija para la semilla 42, rangos y límite de memoria |
| `src/ui/csv.test.ts` | Importación CSV (separadores, decimales, cabecera, errores por línea) y exportación de resultados |
| `src/ui/scenario.test.ts` | Guardar y abrir escenarios JSON, y errores con línea o ruta |
| `src/ui/examples.test.ts` | Que cada ejemplo muestre lo que dice su descripción |
| `src/ui/gantt.test.ts`, `src/ui/colors.test.ts` | Tramos del Gantt y colores de los procesos |

**Caso de validación (taller):** SO 10k, memoria libre 30k, particiones 4/10/16, peor ajuste y FCFS, con los procesos 4k/0,3 s, 2k/0,1 s, 7k/0,5 s, 15k/0,4 s, 8k/0,8 s y 12k/0,2 s. En t = 2,1 s el resultado esperado es ocupado 22k (55%), libre 14k (35%), F.I. 4k (10%) y F.E. 0.

## Estructura

```
src/
  engine/          motor puro (memoria, planificador, simulador) + pruebas
  ui/              lógica de la interfaz sin React (modelo, CSV, JSON, generador) + pruebas
    examples/      escenarios de demostración en JSON
    components/    componentes de React
  App.tsx          composición de la página
docs/              capturas para este README
vercel.json        configuración de publicación
```

## Publicación en Vercel

El proyecto ya está preparado:
- `vercel.json` instala con `npm ci`, corre `npm test && npm run build` (si fallan las pruebas no se publica nada) y sirve `dist/`, con caché larga para `/assets`.
- `package.json` fija Node `22.x`.

1. Sube el repositorio a GitHub.
2. En [vercel.com](https://vercel.com), entra con tu cuenta de GitHub, elige **Add New… → Project** e importa el repositorio. Vercel detecta Vite y toma la configuración de `vercel.json`.
3. Pulsa **Deploy**. Cada push a la rama principal publica una versión nueva, y cada push a otra rama genera una vista previa con su propia URL.

Sin GitHub también se puede publicar con la CLI: `npx vercel` (vista previa) y `npx vercel --prod` (producción).
