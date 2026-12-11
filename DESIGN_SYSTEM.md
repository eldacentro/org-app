# Sistema de diseño de Elda Centro (org-app)

Este documento describe el sistema de diseño **real** de la aplicación, extraído
del código existente (no inventado). Su propósito es que cualquier página nueva
o modificada sea indistinguible en look & feel de las demás. Cuando este
documento y el código difieran, gana el código de las páginas más nuevas y
mejor hechas (Territorios, Ayuda, visita del Superintendente de Circuito) —
son la referencia; si una página vieja no las sigue, la página vieja está mal,
no el documento.

Última revisión: 2026-07-29 — se fijó la escala de FORMA, el lenguaje de
MOVIMIENTO y el de ESTADOS (§2.3 a §2.5), que era lo que faltaba para que esto
fuese un sistema y no una lista de buenas costumbres.

---

## 1. Principio general

**No reimplementar con MUI en crudo lo que ya existe en `src/components/`.**
Casi cada vez que una página usa `<Button>`, `<Dialog>`, `<Alert>`, `<Switch>`,
`<Checkbox>` o `<TextField>` importados directamente de `@mui/material`, es una
señal de que se saltó el sistema de diseño. Los componentes de `src/components/`
son wrappers finos sobre MUI que ya aplican los tokens correctos — úsalos.

Antes de escribir una línea de `sx` con un color, tamaño o radio a mano,
comprueba si existe un token o un componente que ya resuelva eso.

---

## 2. Tokens (custom properties CSS)

Todos viven en `src/global/global.css` (paleta por tema, vía `[data-theme=...]`)
e `src/global/index.css` (capa semántica). **Nunca** hardcodear un color hex o
rgba en una página — siempre a través de `var(--token)`, para que los 8 temas
(claro/oscuro × 4 colores) y modo oscuro funcionen solos.

### 2.1 Color — capa semántica (preferir siempre esta sobre la de abajo)

| Token | Uso |
|---|---|
| `--paper` | Fondo de la página (detrás de las tarjetas) |
| `--card` | Fondo de una tarjeta/superficie elevada |
| `--surface-2` | Inputs, popovers, elementos "un nivel más elevados" que la tarjeta |
| `--ink` | Texto principal (**no** `--black`, aunque hoy sea un alias — ver §7.1) |
| `--ink-2` | Texto secundario/atenuado (antes `--grey-400`) |
| `--ink-3` | Texto terciario, el más apagado (antes `--grey-350`) |
| `--line` / `--line-2` | Bordes y divisores sutiles (línea 1 = 10% opacidad, línea 2 = 15%) |
| `--brand` / `--brand-deep` / `--brand-tint` | Alias de `--accent-main` / `--accent-dark` / `--accent-150` |
| `--ok` / `--ok-tint` | Éxito (alias de `--green-main` / `--green-secondary`) |
| `--amber` / `--amber-tint` | Aviso (alias de `--orange-main` / `--orange-secondary`) |
| `--error-main` / `--error-dark` / `--error-150` | Error (alias de `--red-*`) |
| `--always-white` | Blanco fijo, NO cambia con el tema (texto sobre fondos de color sólido) |
| `--band-neutral` | Relleno fijo de una banda neutra que lleva **texto blanco** encima (la cabecera de asignaciones de otra congregación). Ver §2.1b |

#### 2.1a El relleno de color y la tinta que va encima: `--*-fill` y `--on-*`

**Encima de un color NO va siempre blanco, y el color de marca no siempre
sirve de relleno.** Son dos tokens emparejados:

| Token | Qué es |
|---|---|
| `--brand-fill` | El tono de marca que puede llevar letra encima. Lo usan el botón relleno, `ActionPill solid`, la píldora `main` de la barra y el panel destacado del Inicio |
| `--red-fill` / `--green-fill` / `--orange-fill` | Lo mismo para los rellenos semánticos (botones y distintivos con `color=`) |
| `--on-brand` / `--on-red` / `--on-green` / `--on-orange` | La tinta emparejada con cada relleno |
| `--on-brand-contra` | La dirección CONTRARIA a la tinta. La usa el degradado del panel destacado para tener profundidad sin perder contraste |

`--accent-main` **sigue siendo el color de la marca** para todo lo demás
—bordes, iconos, foco—. Lo que cambia es que un relleno que lleva letra encima
usa `--brand-fill`.

**Por qué existe.** La tinta era `--always-white` fija y, medido en los diez
temas, eso fallaba en **ocho**: el botón principal daba 2,29:1 en naranja claro
y 2,40 en verde oscuro. El relleno cambia de tono con el tema y la tinta no; en
los temas oscuros `--accent-main` es un color CLARO (blue-dark es `#6499E4`) y
el blanco encima no se lee.

**De las dos salidas, la que conserva el blanco.** Se arregla girando la TINTA
a oscura o bajando el RELLENO. M3 hace lo primero (tema oscuro: primario tono
80, `on` tono 20). Aquí se hace lo segundo, y a propósito: el blanco sobre
color pleno es la firma del §6.4c —«el botón azul relleno: uno por pantalla, y
es a lo que vienes»—, y si en modo oscuro esa misma acción pasa a letra negra,
deja de reconocerse de un vistazo como la misma cosa.

Medido tono a tono, el azul oscuro baja de (100,153,228) a (42,115,218) y el
blanco vuelve a 4,56 — y sigue siendo azul, de hecho más saturado. Igual el
morado, el rojo y el verde. **La letra es blanca en ocho de los diez temas.**

**No hay excepciones: la tinta es blanca siempre.** El naranja costó dos
intentos. Primero se le puso tinta oscura, porque sobre el papel bajarlo hasta
que el blanco valiera lo dejaba en (166,102,27) y eso, leído como número,
parecía marrón. Puesto en pantalla al lado de las otras dos opciones no lo era:
es un ámbar más hondo que se sigue leyendo naranja, y con blanco encima queda
más limpio que el naranja vivo con letra negra.

> **Lección: un color no se descarta por su valor RGB. Se mira.** El primer
> descarte se hizo con la calculadora y estaba mal.

El color lo elige el hermano; el tono exacto lo ajustamos nosotros para que la
letra se lea.

Dos consecuencias que conviene conocer:

- **El acento como TEXTO es `--accent-dark`, no `--accent-main`.** El acento a
  secas está pensado para rellenar; como letra se queda corto (2,31:1 en
  naranja claro). Lo usan así `ActionPill` en `tinted`/`outline` y
  `NavBarButton` cuando no es `main`.
- **El hover de un botón relleno es una capa del 8 %, no un salto a
  `--{color}-dark`.** Antes saltaba a un tono mucho más oscuro y eso rompía la
  pareja: la tinta que se lee sobre el relleno base no se lee sobre el del
  hover, y al revés. Con `color-mix` al 8 % (y 14 % al pulsar, que son los
  porcentajes de §2.5) los dos estados quedan cerca y la misma tinta vale para
  los dos. De paso el botón usa el lenguaje de estados de la app en vez del
  suyo.

#### 2.1b Contraste: el mínimo es 4,5:1, y está medido

Los grises de texto no se eligen a ojo. A 2026-08-14 se midieron los diez temas
y `--ink-3` fallaba el mínimo en **seis**: 2,83:1 en blue-light —el tema por
defecto— y entre 2,65 y 3,09 en los cinco oscuros. En pantalla eso era la tira
de semanas de Programas semanales a 2,3:1.

Se subieron `--grey-350` (los diez temas), `--grey-400` (blue-light),
`--green-main`, `--orange-dark` y `--accent-dark` (en los temas claros donde
hacía falta) hasta que **todo el texto pasa 4,5:1 contra las cuatro superficies
sobre las que puede caer**: `--card`, `--paper`, `--accent-150` (donde acaba el
lavado de `.screen`) y `--accent-200` (el fondo de un distintivo). Los valores
se calcularon conservando el tono, no a ojo.

Tres cosas que se aprendieron y conviene no repetir:

- **Un token de texto no puede ser a la vez un relleno.** `--grey-350` hacía
  las dos cosas: tinta terciaria y fondo de la banda de «asignaciones de
  hermanos», que lleva letra blanca. Los dos usos tiran en sentidos contrarios
  —la tinta quiere contraste contra la TARJETA, el relleno contra la LETRA de
  encima— así que bajarlo arreglaba uno y rompía el otro en los cinco temas
  oscuros. Por eso existe `--band-neutral`.
- **El contador `CountBadge` heredaba el negro de MUI.** Su color por defecto
  era `'inherit'`, que sonaba a «el del rótulo» y en realidad subía hasta el
  `rgba(0, 0, 0, 0.87)` de MUI: negro fijo en los diez temas. En modo oscuro el
  «100» de Personas quedaba a 1,27:1. `'inherit'` solo hereda si alguien pone
  un color por el camino.
- **Hay que medir contra TODAS las superficies donde el texto puede caer.** El
  primer cálculo se hizo solo contra la tarjeta y el fondo de página, y dejó
  fuera dos: el lavado de `.screen` (que acaba en `--accent-150`, más oscuro
  que `--paper`) y el fondo de los distintivos (`--accent-200`). Los dos
  aparecieron después, en pantalla.

- **Y el negro que MUI da por hecho.** Este proyecto no configura ninguna
  `palette`, así que MUI usa su `text.primary` de fábrica —`rgba(0, 0, 0,
  0.87)`, negro fijo— y lo declara en el `body` y en las RAÍCES de sus campos y
  superficies: `InputBase`, `PickersInputBase` y `Paper`. Todo lo que hay
  dentro y no se pone color propio lo hereda. Casi todo se lo pone, así que no
  se veía; pero los segmentos de fecha del `DatePicker` —que tienen sus propias
  clases, `MuiPickersSectionList`— y unas cuantas etiquetas sueltas salían
  NEGRAS sobre fondo oscuro. Medido: veintisiete elementos solo en la ficha de
  una persona. Está arreglado en la raíz, en `global/index.css`.
  No se toca la `palette` de MUI, que sería lo más limpio: MUI le aplica
  `alpha()` a `text.primary` en varios sitios y `alpha()` de un `var(--…)`
  revienta.

- **Y el BLANCO que MUI da por hecho, que es el mismo fallo por el otro lado.**
  Igual que con el texto, MUI usa su `background.paper` de fábrica —blanco
  fijo— en toda superficie suya: `Paper`, `Card`, `Menu`, `Popover`. La mayoría
  de los sitios se ponen el fondo a mano y por eso no se veía; los que no, se
  quedaban BLANCOS en modo oscuro. Pasaba con la tarjeta «Superintendente» de
  la visita del circuito y con las tarjetas de día de Exhibidores, las dos con
  el `Card` de MUI en crudo y sin `backgroundColor` en su `sx`.
  Arreglado en `styleOverrides.MuiPaper` (`src/states/app.ts`), que es donde
  toca: una superficie nueva nace con el fondo del tema en vez de con un blanco
  que hay que acordarse de tapar. Y como es un `styleOverride` y no la
  `palette`, el `sx` de quien llama sigue ganando —lo necesita la banda de
  `--accent-100` de Salidas—.

Si tocas un color de texto, **mídelo**. Con el color en la mano son cuatro
líneas de JavaScript en la consola; a ojo es como se llegó hasta aquí.

#### 2.1c Interlineado: en ratio, no en píxeles

El cuerpo de texto iba entre un 10 % y un 24 % por debajo de Material:
`label-small-*` a 1,17, `body-small-*` a 1,23 y `body-regular*` a 1,33, frente
a 1,43-1,50. Los títulos no se tocan, que ahí M3 también aprieta.

Ahora los tres van en **ratio sin unidad** (1,45 / 1,40 / 1,45) al final de
`global/index.css`. Sin unidad porque un valor en píxeles vale para el móvil y
no para el escritorio, y se queda fuera del escalón ×1,15; con ratio, el
interlineado se calcula sobre el tamaño que toque en cada sitio y no hay nada
que mantener sincronizado.

Van al FINAL del fichero a propósito, al revés que las tres clases huérfanas de
§3: aquellas declaran el TAMAÑO, que el escalón tiene que poder cambiar; esto
declara solo el interlineado, que al ser un ratio ya crece solo.

> **Cómo se comprobó, porque este es el cambio con más riesgo de todos.** Paso
> a paso —una clase, una medición— contando en cada página los elementos con
> `overflow` recortado cuyo contenido no cabe, antes y después. Cuatro páginas,
> cifras idénticas: ni un desbordamiento nuevo.

### 2.2 Color — capa de paleta (la usan los tokens de arriba; úsala solo si no hay alias semántico)

`--accent-main/-dark/-150/-200/-300/-400`, `--grey-100…600`, `--red-*`,
`--green-*`, `--orange-*` — cada uno redefinido por tema en `global.css`.

### 2.3 Forma (radios)

**Una sola escala, elegida por el ROL del elemento — nunca por la página.**

| Token | Valor | Para qué |
|---|---|---|
| `--shape-xs` | 8px | Casillas, badges, cuadraditos de fecha |
| `--shape-sm` | 12px | Campos, desplegables, filas de lista |
| `--shape-md` | 16px | Paneles anidados, barras (selector plegado), tarjeta pequeña |
| `--shape-lg` | 20px | **La** tarjeta estándar de una página |
| `--shape-xl` | 28px | Diálogos, hojas, tarjeta destacada del inicio |
| `--shape-full` | 999px | Botones (**también los de icono**), píldoras, chips, pestañas, buscador, barras de progreso |

La regla en una frase: **cuanto más pequeño y más interactivo, más redondo en
proporción**; los contenedores grandes se quedan en una curva generosa pero
contenida. Todo lo que se pulsa y no es un contenedor tiende a `--shape-full`
— así "esto se toca" se reconoce por la forma, antes de leer nada.

Los nombres viejos (`--radius-*`, `--r-*`) **ya no los usa nadie**: los 396
sitios se migraron de una vez el 2026-07-30, con el valor intacto (cada alias
tenía un equivalente exacto en la tabla, así que no cambió un solo píxel). Las
definiciones se quedan en `global/index.css` **de red**: `global.css` lo genera
`npm run generate:css` y allí siguen declarados con los valores ANTIGUOS
(`--radius-l: 8px`), así que sin esa red un `var(--radius-l)` escrito por
descuido cogería el valor viejo sin avisar. En código nuevo, `--shape-*`
siempre. `--radius-none` se queda: 0 no es una forma, es su ausencia.

**Nunca un píxel suelto.** Si ninguno de los seis encaja, casi siempre es que
el elemento está mal clasificado, no que falte un token.

#### Un diálogo es `--shape-xl`; un MENÚ no

Es la confusión que más veces se coló: `<Dialog>` y `<Menu>` se estilan igual
(`PaperProps` / `slotProps.paper`), así que se copiaban el uno del otro. Pero
no son lo mismo:

- **`<Dialog>` → `--shape-xl`.** Es una superficie que se apodera de la
  pantalla; las esquinas marcan que está por encima de todo lo demás.
- **`<Menu>` / `<Popover>` / el desplegable de un `Select` → `--shape-sm`.**
  Es la continuación del control que lo abrió — sale pegado a él, y con 28px
  parece una hoja aparte flotando encima en vez de la lista de ese campo.

A 2026-07-30 había **cuatro** radios distintos repartidos por los ~30 diálogos
escritos a mano (16, 20, 12 y 28px) y solo UNO coincidía con
`@components/dialog`. Todos pasaron a `--shape-xl`. Si escribes un diálogo a
mano, mejor no lo hagas: usa `@components/dialog`.

#### Los esqueletos de carga copian la forma de lo que sustituyen

Un `<Skeleton>` con un radio inventado hace que la pantalla **salte** al llegar
los datos. El radio del esqueleto se saca del elemento real, no a ojo: la
tarjeta del día es `--shape-sm` porque `.meeting-row .day-badge` lo es, y la
píldora de la hora es `--shape-full` porque `.meeting-row .meeting-time` lo es.

#### Un texto recortado por su propia caja

`line-height: 1` deja la caja con EXACTAMENTE el alto de la fuente. Si encima
hay `overflow: hidden` —que es lo normal cuando se quieren puntos suspensivos—
los rabitos que bajan (g, p, q, y, j) se cortan por debajo. A 16px la caja da
16 y el texto necesita 19.

Se arregla con **relleno**, no subiendo el interlineado: el recorte de
`overflow` ocurre en el borde del RELLENO, así que la letra gana sitio y el
texto no se mueve ni un píxel. Subir el interlineado lo baja y devuelve el aire
que casi siempre se quitó a propósito.

Pasaba en la etiqueta de TODOS los campos con rótulo de la app (2026-07-30).

#### Concentricidad — manda sobre la tabla de arriba

Cuando un elemento **comparte esquina con el contenedor que lo envuelve**, su
radio ya no lo decide su papel: lo decide la geometría.

```
radio interior = radio exterior − hueco
```

Dos curvas que arrancan del mismo punto con radios distintos no encajan: entre
ellas queda un hueco que crece y decrece, y se lee como un error aunque no se
sepa nombrar. Es lo que pasaba con el botón de "Programas semanales" del
inicio: la tarjeta iba a 28 y el botón, por la regla de "todo botón es
píldora", a 999.

**Cuándo aplica:** solo si el elemento toca de verdad la esquina — un botón a
lo ancho pegado al fondo de una tarjeta, una cabecera de color pegada arriba.
Un botón suelto en una fila, o un icono centrado con aire por los cuatro lados,
no comparte esquina con nada y se queda con la forma de su papel.

**Truco práctico:** haz que el hueco sea el `padding` del contenedor y nada
más. Si te sale un número que no es un token, casi siempre es que el hueco está
fuera de la rejilla — arregla el hueco, no el radio. (El botón del inicio tenía
7px de padding más 6px de margen: 13 de hueco, para un radio ideal de 15 que no
existe en ninguna escala.)

**Y el hueco es UNO para toda la tarjeta.** No basta con que el botón sea
concéntrico: tiene que arrancar de la misma línea vertical que el título y que
las filas de arriba, o se sale del límite que sigue todo lo demás. Un
contenedor con `padding: 8` cuyos hijos se meten otros 13 por su cuenta tiene
en realidad **dos** márgenes interiores, y el que se pegue al de fuera cantará.

Así que: el `padding` de la tarjeta ES el margen interior, los hijos no añaden
el suyo, y de ahí sale el radio. Con `padding: 16` sobre `--shape-xl` (28) el
interior cae en 12 = `--shape-sm`.

Si una fila necesita que su fondo de hover **se derrame** más allá de esa línea
—para no verse apretada—, se hace con margen negativo, nunca moviendo el
contenido: `margin: 0 -8px; padding: 14px 8px;`. El fondo se ensancha, el texto
se queda alineado.

### 2.4 Movimiento

```
--motion-fast    150ms   lo que responde al dedo (fondo, color, opacidad)
--motion-medium  250ms   lo que cambia de tamaño o aparece

--ease-standard        cubic-bezier(0.2, 0, 0, 1)      todo lo ordinario
--ease-emphasized      cubic-bezier(0.05, 0.7, 0.1, 1) lo que ENTRA o se despliega
--ease-emphasized-out  cubic-bezier(0.3, 0, 0.8, 0.15) lo que SE VA
--ease-spring          cubic-bezier(0.27, 1.06, 0.18, 1) solo `transform`
```

Más allá de 300 ms una aplicación de consulta se siente lenta, no elegante.

**Regla dura: solo se animan `transform` y `opacity`.** Todo lo demás obliga al
navegador a recalcular la maquetación o a repintar, y es lo que hace que un
teléfono de hace siete años vaya a tirones. La única excepción tolerada es el
`Collapse` de MUI, que anima la altura porque no hay forma de desplegar un
panel sin saber cuánto mide.

Y el criterio, antes que la técnica: **una animación que no ayuda a entender
qué acaba de pasar, no va** — por bonita que sea.

#### De dónde salen los valores

Son los de Material Design 3, no aproximaciones. `--ease-standard` coincidía ya
exactamente con la curva estándar de M3; `--ease-emphasized` era una
aproximación casera (`0.3, 0, 0, 1`) y ahora es el valor oficial de M3 para CSS
(emphasized decelerate).

Dos cosas de M3 que conviene saber:

- **Las transiciones de M3 siguen usando este sistema** de duración + curva, no
  el de muelles del que tanto se habla. Está en su página de transiciones: «M3
  transitions use the legacy easing and duration system». O sea que esto no es
  un legado que haya que abandonar: es lo vigente para lo que más importa.
- **M3 publica una tabla de conversión muelle → `cubic-bezier` para web.** De
  ahí sale `--ease-spring`. El tacto expresivo no necesita una librería de
  física: necesita una curva y una duración.

#### Cuándo el muelle, y cuándo no

`--ease-spring` tiene un 1,06 en el tercer número: un sobreimpulso tan pequeño
que no se lee como rebote sino como que la cosa tiene peso. Lo llevan los
chevrones de todo lo que se despliega, que son `transform` puro.

**Nunca sobre `height` o `width`.** Ahí el sobreimpulso hace que el panel se
pase de alto y vuelva, y eso sí se ve. Los `Collapse` llevan
`--ease-emphasized` al entrar y `--ease-emphasized-out` al salir.

Y se descartó el esquema `expressive` de M3, cuya conversión es
`cubic-bezier(0.42, 1.67, 0.21, 0.90)`: ese 1,67 es rebote de verdad, y rebote
en cada pulsación, en una app que se consulta de pie en el Salón, es ruido.

#### La dirección: de dónde viene cada cosa

Material: un componente entra expandiéndose **desde el borde por el que
aparece**. No es adorno — es lo que dice que eso venía de algún sitio y puede
volver, en vez de haberse materializado en el aire.

- **Los diálogos** (`@components/dialog`) suben 12px al entrar, con la clase
  `dialogo-entra`. Doce y no cien: M3 recuerda que Android acorta el recorrido
  y lo compensa con un fundido en vez de cruzar la pantalla. La opacidad la
  sigue poniendo el `Fade` de MUI.
  Va como CLASE y **no** como regla global sobre `.MuiDialog-container >
  .MuiPaper-root`: eso ya se intentó el 2 de agosto y hubo que revertirlo
  porque alcanzaba a los diálogos a pantalla completa, que no pasan por el
  componente (ver `DIALOGOS_IOS.md`).
- **El aviso** (`@components/snackbar`) entra desde su borde: si sale abajo
  sube, si sale arriba baja. Antes era el mismo fundido para las dos
  posiciones.
- **El contenido de la página** entra con un fundido corto cuando releva al
  esqueleto o al cargador (`aparece-sobre-esqueleto`). Es la regla de M3 para
  los esqueletos, y es lo más barato que existe: solo opacidad, cero
  desplazamiento, así que no hay salto de maquetación justo cuando la vista se
  acaba de dibujar. Va en el `Suspense` de `root_layout` — un solo sitio, y
  vale para todas las páginas.

#### Lo que se descartó, y por qué

**Container transform** (la tarjeta que se expande a pantalla completa). Es el
patrón que M3 llama «the most expressive»… y el más caro: hay que medir
posiciones y animar con FLIP. Con la lista de cien personas en un teléfono
modesto es justo donde daría tirones. Y la transición de página que ya existe
—adelante/atrás, con fundido y 16px— cumple la misma función informativa.

**Animar sombras, `backdrop-filter` o degradados.** Son las tres cosas que de
verdad tiran del teléfono.

### 2.5 Estados

Un solo lenguaje para "puedes tocarme", "estoy pulsado" y "estoy elegido", en
vez de que cada componente se lo invente.

```
--state-hover            8%  de marca sobre transparente
--state-pressed         14%  de marca sobre transparente
--state-selected         fondo de lo elegido (--accent-150)
--state-selected-strong  su hover (--accent-200)
--state-selected-ink     texto de lo elegido (--accent-dark)
--state-disabled-opacity 0.38
```

Foco visible: `outline: 2px solid var(--accent-main)` con `outlineOffset: 2px`.

**Lo elegido va tintado con el texto en azul oscuro, jamás en color pleno.** El
color pleno está reservado a la acción principal de la pantalla (§6.2). Una
pestaña elegida no es un botón. Esto vale por igual para pestañas, segmented
control, chips de semana y rejillas de mes: antes cada uno tenía su dibujo.

#### Un solo dibujo de "elegido", sin excepciones

Píldora tintada (`--state-selected`) con el texto en `--state-selected-ink`.
Vale para pestañas, segmented control, chips de semana, años y rejillas de mes.

Durante un rato esto tuvo DOS dibujos —subrayado para las "pestañas de sección"
y tinte para "elegir un valor"— con el argumento, que suena bien, de que una
sección es un sitio donde estás y un valor es algo que has escogido. Es la
convención de Material Design y no es una tontería.

**Se descartó al intentar aplicarla.** ¿"Entre semana / Fin de semana" en
Ajustes es una sección, o es elegir qué reunión configuras? ¿"Asignaciones que
tengo / Delegado"? ¿"Todas las personas / Visto recientemente"? Las tres son
ambiguas, y una regla que obliga a dudar en cada caso no ordena nada: reparte
los dibujos según el humor de quien escriba la pantalla, que es exactamente de
donde veníamos.

Precio que se paga, dicho claro: el subrayado "ata" la pestaña al panel de
debajo y el tinte no. Se acepta — el panel empieza justo debajo y se entiende
igual.

> **Deuda abierta:** hay TRES componentes de pestañas (`@components/tabs`,
> `@components/scrollable_tabs`, `@components/segmented_control`). Los tres
> dibujan ya lo mismo, así que la inconsistencia visual está resuelta, pero
> sobran dos. Fundirlos es tarea aparte: `tabs` gestiona además el panel de
> contenido y lo usan once sitios.

**Y en las dos direcciones:** lo que se puede pulsar SIEMPRE reacciona al
hover/pulsación; lo que no se puede pulsar NUNCA lleva borde + sombra de botón.

### 2.5a Objetivo táctil: 48, aunque el dibujo mida 24

**Lo que se pulsa tiene que responder en 48×48, aunque se DIBUJE más pequeño.**
Es el mínimo de Material (iOS pide 44) y aquí pesa más que en otras apps:
muchos hermanos son mayores y tienen teléfonos modestos.

A 2026-08-14 no lo cumplía casi nada: todos los botones median 40 de alto, la
píldora de la barra 36, los chips de la tira de semanas y las filas del panel
de periodo 34, `ActionPill` 29 — y la papelera de cada persona, que es una
acción **destructiva** repetida cien veces, **24×24**.

Hay dos maneras de arreglarlo y la elección no es de gusto:

**1 · `::after` invisible** — cuando el dibujo NO se puede tocar.

```tsx
position: 'relative',
'&::after': { content: '""', position: 'absolute', inset: '-4px 0' },
```

No ocupa sitio en el flujo, así que no mueve un píxel. Es lo que llevan
`@components/button` (40 → 48), `nav_bar_button` (36 → 48), `action_pill`
(29 → 48), el buscador y `.MuiIconButton-root` (regla global en `index.css`,
40 → 40×48).

**2 · Alto real (`minHeight` / `height`)** — cuando el `::after` no serviría.

Y no sirve en dos casos, los dos encontrados a base de intentarlo:

- **Un ancestro con `overflow` distinto de `visible` lo recorta.** Pasó con la
  papelera de `user_card` (`StyledBoxSpaceBetween` lleva `overflow: hidden`
  para recortar nombres largos) y con los chips de la tira de semanas
  (`.schedules-view-week-selector` lleva `overflow: auto` para deslizarse). En
  los dos, el área MEDÍA 48 y no respondía.
- **Los elementos van pegados en una lista.** `MonthRow` y `WeekRow` se tocan
  entre sí: un área que se derrame le quita el borde a la fila de al lado.

> **La medida no basta: hay que probar la PULSACIÓN.** Un
> `getBoundingClientRect` más el `inset` del `::after` da 48 aunque el
> pseudoelemento esté recortado o tapado. La comprobación buena es
> `document.elementFromPoint(x, y)` en los cuatro bordes del área: si en el
> centro responde el botón y cinco píxeles más arriba responde otra cosa, el
> objetivo no existe.

**Y a lo ancho, con cuidado.** Los botones de icono se expandieron **solo a lo
alto** a propósito: en la barra de título caben dos —Atrás e Inicio— dentro de
62px, así que ya se solapan 8 (se pisa el relleno, no los iconos). Ensanchar el
área movería esa costura y el borde derecho de «Atrás» abriría «Inicio». Antes
de expandir a lo ancho, mira qué hay al lado: Material pide además **8px de
separación** entre objetivos.

### 2.5b Movimiento reducido y foco: dos reglas globales, no veinte copias

- **`prefers-reduced-motion`** apaga TODAS las animaciones y transiciones, no
  solo la de cambio de página (que era lo único cubierto: 2 de 26). Quedan
  fuera, a propósito, los indicadores de progreso —`.organized-sync-icon`,
  `.organized-generate-icon`, `CircularProgress`— porque un indicador congelado
  no es una interfaz tranquila, es una que parece rota. Para algo nuevo que de
  verdad indique progreso: `data-motion="essential"`. Los Lottie de arranque se
  animan por JS y siguen fuera del alcance de esta regla.
- **El anillo de foco** (§2.5) ya no se escribe componente a componente: hay
  una regla `:where(...):focus-visible` en `index.css`. Va con `:where()` para
  que valga CERO de especificidad, así que cualquier componente que traiga la
  suya le sigue ganando. Medido antes: de 40 elementos enfocables de «Todas las
  personas», 18 tenían anillo y 22 no.

**El anillo va SIEMPRE POR FUERA, y en todo: botones, pestañas, filas,
tarjetas y también los campos.** `outline: 2px solid var(--accent-main)` con
`outline-offset: 2px`. Nunca `box-shadow: inset`.

Los campos fueron durante un tiempo la excepción —se pintaban el aro por
dentro— y se notaba: apretaba el texto contra el borde y no se parecía a nada
más de la app. Peor todavía cuando encima les caía el anillo general: **dos
rectángulos concéntricos con un carril entre medias**, que es lo que se veía
al tocar cualquier campo en Android.

**Y en un campo, el anillo se pinta sobre la RAÍZ, no sobre el `input`.** Sobre
el `input` de dentro sale un rectángulo suelto alrededor del renglón, sin la
etiqueta ni los adornos y sin seguir el radio del campo.

Si un campo tiene además un estado propio —el verde de "código validado", el
naranja de aviso— ese aro va también en `outline`, no en `box-shadow`: en la
misma propiedad, para que mientras escribes mande el foco y al salir vuelva el
color del estado. En propiedades distintas se dibujan los dos a la vez y
vuelves al problema de partida.

Y no vale pensar «con el dedo no sale»: la norma dice que un campo de texto
case con `:focus-visible` SIEMPRE que tenga el foco, se haya llegado a él como
se haya llegado —porque ahí se va a escribir—. Comprobado en marcha con un
clic de ratón: `matches(':focus-visible')` → `true`.

Por eso la regla de `.MuiInputBase-input` excluye `.MuiOutlinedInput-input` y
`.MuiFilledInput-input`. Los que quedan son los campos sin adorno propio —el
buscador de Personas es uno—, y esos sí lo necesitan: sin él no daban ninguna
señal más allá del cursor.

### 2.6 Sombras

```
--small-card-shadow   tarjeta en reposo / hover ligero
--big-card-shadow     tarjeta grande destacada
--hover-shadow        hover de un elemento interactivo
--btn-shadow          botón flotante / FAB
--pop-up-shadow       diálogos y menús flotantes
--left/right-sidebar-shadow   paneles laterales
--error/warning/success/message-glow   resplandor de estado (notificaciones, banners destacados)
```

Nunca escribir `box-shadow: 0px 4px 12px rgba(...)` a mano — siempre uno de
estos.

---

## 3. Tipografía

**Todo el texto de la app usa una de estas clases vía `className` en
`@components/typography` (o `<Typography className="...">`). Nunca
`fontSize`/`fontWeight` sueltos en `sx` salvo un ajuste real y puntual.**

La razón NO es sólo el orden: **un `fontSize` a mano se queda fuera de los dos
escalones de texto**. La app agranda el texto ×1,15 en dos situaciones —tablet
táctil, y la página de Programas semanales— y lo hace redefiniendo estas clases
dentro de una media query (`global/index.css`, al final). Los estilos de `sx`
son clases de emotion que ese CSS no alcanza, así que un `fontSize: '13.5px'`
escrito a mano **no crece en una tablet** y acaba más pequeño que el texto de al
lado. A 2026-07-30 quedan ~150 sitios así, casi todos en Exhibidores y Salidas.

| Clase | Tamaño (móvil → escritorio) | Uso |
|---|---|---|
| `h1` | 20px → 24px, semibold | Título de página |
| `h2` | 18px → 20px, semibold | Título de sección/tarjeta |
| `h2-caps` | 18px → 20px, uppercase | Cabecera de sección con fondo de color (ej. "TESOROS DE LA BIBLIA" en el programa) — el `uppercase` aquí es **intencional y correcto**, no un error de mayúsculas |
| `h3` | 16px → 18px, medium | Subtítulo |
| `h4` | 15px → 16px, medium | Subtítulo pequeño / etiqueta de campo destacada |
| `body-regular` | 15px → 16px | Texto de cuerpo por defecto |
| `body-regular-semibold` | 15px → 16px, semibold | Cuerpo con énfasis (nombre en una fila, valor destacado) |
| `body-small-regular` | 13px → 14px | Texto secundario de cuerpo |
| `body-small-semibold` | 13px → 14px, semibold | Texto secundario con énfasis |
| `body-small-medium` | 13px → 14px, medium | Peso intermedio para texto secundario |
| `label-small-regular` | 12px | Metadatos, timestamps, captions |
| `label-small-medium` | 12px, medium | Metadatos con algo de énfasis |
| `label-small-semibold` | 12px, semibold | Etiqueta de campo pequeña con énfasis |
| `button-caps` | 14px, sin versalitas | Texto de botón — lo aplica `@components/button` solo, no usar suelto. Dejó de ir en mayúsculas y de tener dos tamaños; el porqué está escrito encima de la regla, en `index.css` |
| `big-numbers` / `huge-numbers` | 48px / 64px | Cifras destacadas de dashboard |

> **Nota de mantenimiento (2026-07-14):** `body-regular-semibold`,
> `label-small-semibold` y `body-small-medium` ya estaban en el tipo
> `CustomClassName` (`src/definition/app.ts`) y se usaban en decenas de
> archivos, pero sin tener NUNCA una definición CSS — el texto renderizaba sin
> ningún estilo. Se añadieron sus definiciones en `global.css` (mismo
> tamaño/interlineado que su clase hermana más cercana, peso intermedio). De
> paso, se quitaron del tipo `body-medium-semibold` y `body-semibold`: estaban
> en el tipo pero con CERO usos reales y CERO definición CSS — muerte
> silenciosa, no una clase pendiente de arreglar. Si ves una clase de texto
> que "no hace nada", sospecha primero que está huérfana antes de asumir que
> el navegador la ignora por otra razón. También se encontró y corrigió
> `body-small` (sin sufijo) en `responsabilidades/index.tsx` — un typo
> aislado por `body-small-regular`.
>
> **Cómo se hizo esta comprobación (repetible):** listar todas las
> `className="..."` de una sola palabra en minúsculas usadas en
> `src/features`/`src/pages`/`src/components`, y comprobar cuáles NO tienen
> una regla `.clase { ... }` en `global.css` ni en `index.css`. Ojo: esto da
> **Volvió a pasar, y la comprobación de arriba NO lo detecta (2026-08-02).**
> `npm run generate:css` regeneró `global.css` desde las fuentes de Figma —que
> no tienen estas tres clases, porque se añadieron a mano— y se llevó las
> definiciones de `label-small-semibold` (56 usos), `body-regular-semibold`
> (39) y `body-small-medium` (2). Noventa y siete textos volvieron a salir a
> 16px peso 400 mientras el código pedía otra cosa. Se vio porque la cabecera
> de cada día de Exhibidores y Salidas ("Miércoles 1") salía más grande que el
> nombre del hermano que lleva debajo.
>
> La comprobación de grep no lo pilla porque la clase SÍ aparecía en
> `index.css`… pero solo dentro del escalón de tablet. Existía para un iPad y
> no existía para un móvil ni para un escritorio.
>
> **La comprobación ya no se hace a mano — hay un comando:**
>
> ```bash
> npm run check:css
> ```
>
> Lee la lista de clases de `src/definition/app.ts` (no tiene una copia
> propia que se quede vieja), recorre `global.css` e `index.css` contando
> llaves para saber DÓNDE está cada regla, y comprueba que cada clase tenga
> alguna que la alcance tanto en un móvil (390px, puntero grueso) como en un
> escritorio (1280px, puntero fino). Lo que no sabe leer cuenta como "no
> llega", a propósito: mejor un aviso de más que otra clase muda tres semanas.
>
> Lo mismo corre solo dentro de `npm run generate:css`, después del candado de
> colores, así que una regeneración ya no puede llevárselas en silencio.
>
> Un `grep` NO sirve para esto y por eso hubo que cambiar de método: la clase
> sí estaba escrita en el fichero. La pregunta no es si el texto existe, es si
> la regla LLEGA.
>
> Y las tres han vuelto a `index.css`, no a `global.css`, que es el fichero
> que se regenera. Van **antes** del escalón de tablet a propósito: una media
> query no suma especificidad, así que entre dos reglas de la misma clase
> decide el orden del fichero, y si fueran después le ganarían al escalón.
>
> Ojo también: la comprobación de grep da
> falsos positivos con clases que son "ganchos" estructurales/de
> comportamiento (ej. `schedules-view-week-selector`, usada solo como
> selector CSS desde un `sx` padre o como ancla de `querySelector`, nunca
> pensada para tener estilo propio) — no son bugs de tipografía, hay que
> descartarlas a mano.

No inventar tamaños nuevos (`fontSize: '13.5px'`, `'12.5px'`, `'14px'` sueltos
en `sx`). Si ninguna clase encaja, es señal de que falta una clase en la
escala — añádela aquí y en `global.css`, no la hardcodees en la página.

---

## 4. Espaciado

La app usa una rejilla de **8px** (con 4px como paso mínimo para ajustes
finos): `4, 8, 12, 16, 20, 24, 32`. Los valores dominantes son `8px` y `16px`
(gap entre elementos relacionados y separación entre bloques,
respectivamente). Evitar valores sueltos como `6px`, `10px`, `14px`,
`18px` salvo que ya exista ese patrón exacto en un componente hermano.

- Padding interno de una tarjeta: `16px` (móvil) — `20-24px` (escritorio).
- Gap entre campos de un formulario: `16px`.
- Gap entre elementos de una fila (icono + texto): `8px`.
- Padding de un diálogo (`DialogActions`/pie): `16px`.

### 4.1 Una cabecera pegajosa NO puede subir por encima del relleno de su caja

Si una lista que se desplaza lleva `padding: 8px` y dentro hay una cabecera con
`position: sticky; top: 0`, la cabecera **no se clava en el borde: se clava 8px
más abajo**. Por esa rendija se ve pasar el contenido por detrás, y parece un
fallo de pintado.

No es un fallo del navegador: el bloque contenedor de un elemento pegajoso es
la **caja de relleno** del que se desplaza, y ningún hijo sale de ahí. `top: 0`
significa "lo más arriba que puedas", y lo más arriba es el borde del relleno.

**La regla:** el contenedor que se desplaza lleva relleno **a los lados y
abajo, nunca arriba**. El aire de arriba lo pone la propia cabecera con su
`padding`, que sí viaja con ella.

```
padding: '0 8px'                                  ✅
paddingBottom: 'calc(8px + env(safe-area-inset-bottom))'
padding: '8px'                                    ❌ 8px de rendija
```

Pasó en el buscador (`features/navegacion/buscador`), y se vio antes de
medirlo: el borde del área estaba en 69 y la cabecera clavada en 77.

---

## 5. Mayúsculas y capitalización (español)

**Nunca "Title Case" anglosajón.** En español solo va en mayúscula la primera
palabra de una frase y los nombres propios — el resto en minúscula.

- ✅ "Ajustes del mes", "Restaurar a global", "Mantener activas estas salidas"
- ❌ "Ajustes Del Mes", "Restaurar A Global", "Mantener Activas Estas Salidas"

**Los botones ya NO van en versalitas (2026-07-30).** `button-caps` conserva el
nombre —lo genera el conversor de tokens— pero se redefine en
`global/index.css`: 14px, peso 600, tal como se escribe. El motivo es que la
app ya se contradecía sola: los botones `variant="small"` nunca transformaron
nada, así que en la misma pantalla convivían "Categorías" y "CANCELAR". Y en
español las etiquetas son largas: en versalitas se alargan más y pierden la
silueta de la palabra, que es por donde se reconocen de un vistazo.

**El `text-transform: uppercase` sigue siendo correcto en `h2-caps`**, y solo
ahí: la mayúscula separa la cabecera de una sección del texto que va dentro,
que es un trabajo distinto de etiquetar un botón. Eso es CSS puro sobre texto
escrito en Frase-caso — el JSX debajo sigue en minúsculas salvo la primera
letra. **Lo que hay que corregir es texto escrito a mano en mayúsculas o en
Title Case dentro del JSX/strings**, no esa clase.

### "Aquí todavía no hay nada" — `@components/empty_state`

Una lista vacía nunca se deja en blanco: se dice qué falta y, si se puede, qué
hacer. Pero con UN dibujo, no siete.

```tsx
<EmptyState
  icon={<IconInfo color="var(--accent-dark)" />}
  title="No hay documentos en esta categoría"
  description="Cuando se suba uno, aparecerá aquí."
/>
```

- **Lleva la superficie de tarjeta por defecto**, y no es adorno: este bloque
  ocupa el sitio de la tarjeta que habría si hubiese contenido. Sin ella, el
  círculo del icono —un lavado del acento— queda casi del color del fondo de la
  página y el texto flota sin nada que lo sujete. Se comprobó mirándolo.
- `surface={false}` **solo** cuando el estado vacío ES la pantalla entera
  (Avisos, Mis asignaciones): ahí no sustituye a ninguna tarjeta.
- `compact` para dentro de un diálogo o de una lista con scroll, donde un
  bloque alto no cabe.
- **Nunca borde punteado.** Un recuadro punteado significa "aquí se suelta
  algo" (arrastrar y soltar); para una lista vacía es ruido.

A 2026-07-30 había SIETE dibujos distintos y no diferían en un detalle:
diferían en todo — borde punteado o sólido, tres radios, tres clases de texto,
dos tamaños de icono, uno en horizontal, dos sin caja, uno que era un
`Typography` a secas, y el de Inicio con el borde en `rgba(59,114,196,.15)`: el
azul del tema por defecto congelado.

### Meses y días: en minúscula, salvo que abran la etiqueta

En español "el 27 de julio", no "el 27 de Julio". La mayúscula solo la lleva la
primera palabra de la frase.

Por eso los nombres viven **en minúscula** —en `locales/es-ES/general.json` y en
`@utils/nombres_fecha`, que es la copia para lo que no pasa por i18n— y la
mayúscula la pone **quien construye la etiqueta**, con
`capitalizarPrimera()` de `@utils/common`:

```
`${capitalizarPrimera(mes)} ${año}`   →  "Julio 2026"    (el mes abre)
`${dia} de ${mes}`                    →  "30 de julio"   (va dentro)
```

Las plantillas del diccionario dicen cuál es cuál sin tener que pensarlo:
`tr_monthYear` es `{{ month }} {{ year }}` —el mes abre, lleva mayúscula— y
`tr_longDateFullMonthNoYearLocale` es `{{ date }} de {{ month }}` —va dentro,
minúscula—.

**Nunca `.toLowerCase()` en el código para conseguirlo.** La app trae más de
cincuenta idiomas y en alemán los meses van en mayúscula por ser sustantivos:
la regla es del idioma y vive en su diccionario. Ya hubo un intento así —un
`monthCase` en `upcoming_events.ts` que preguntaba "¿estamos en español?"—, y
solo arreglaba una pantalla de las trece que tenían el fallo.

**Y nunca `textTransform: 'capitalize'` en el CSS tampoco.** Es la otra puerta
falsa, y es peor que la anterior porque a primera vista funciona: pone en
mayúscula CADA palabra, así que "Miércoles 1" sale bien pero "miércoles 1 de
agosto" sale "Miércoles 1 De Agosto". Estaba pasando en el panel de un día de
Informe de predicación. Además vive en la hoja de estilos, así que quien lee
el código no ve la mayúscula por ningún lado y la da por perdida —que es justo
lo que hacía la vista de cuadrícula de Exhibidores, donde la misma fecha salía
"miércoles 1" en minúscula mientras la de lista decía "Miércoles 1"—.

La mayúscula la pone **quien construye la etiqueta**, siempre, con
`capitalizarPrimera()`. Para la cabecera de un día hay un formateador hecho:
`fmtDiaConNumero(date)` en `@utils/nombres_fecha` → `"Miércoles 1"`. Había
cuatro copias de esa cuenta escritas a mano, dos con los nombres de día en
minúscula y dos ya en mayúscula.

Las dos excepciones legítimas de `capitalize`, y no hay más: el calendario de
MUI (`components/date_picker`), cuyo texto lo pone la librería y no pasa por
nuestro código, y `upcoming_event_date`, que usa `&::first-letter` —que sí es
solo la primera letra, no cada palabra—.

**La cabecera de día de Programas semanales NO se unifica: se queda como
está.** `ExhibitorsMeeting` y `ServiceOutingsMeeting` pintan el mismo
"Miércoles 1" con `h2-caps` sobre la banda de color de marca, en blanco, y eso
es a propósito. Ahí la cabecera no está dentro de una tarjeta de contenido
—como en Exhibidores o en Salidas— sino abriendo una sección de la página, que
es otro trabajo y por eso otra pinta; es el mismo lenguaje que `MeetingSection`
usa en el resto de esa pantalla. Decisión de Carlos, 2026-08-02, después de
unificar las otras cuatro. Que la fecha se escriba igual en todas partes no
significa que se PINTE igual en todas partes.

### Un verbo por acción, y el más corto que se entienda

"Guardar", nunca "Guardar cambios" — si el botón está en un formulario, ya se
sabe qué guarda. Lo mismo con el resto: `Eliminar` para borrar un registro,
`Borrar` **solo** para vaciar algo que sigue existiendo (`tr_clearAll`,
"Borrar semanas seleccionadas"), `Añadir` para meter algo en una lista,
`Crear` para hacer algo que no existía, `Aceptar` para cerrar dando el
enterado (nunca "OK", que además es un anglicismo).

Y el nombre de una cosa se escribe **igual en todas partes**: la app decía
"llave maestra" en 21 sitios y "clave maestra" en uno — justo el botón que la
establece. Antes de inventar una etiqueta, `grep` de cómo se llama ya.

**La Ayuda cita botones: tiene que citarlos literalmente.** Decía "Restaurar
Fijos" y "Restaurar al Global" cuando los botones dicen otra cosa; y las dos
páginas gemelas (Exhibidores y Salidas) llamaban distinto a la misma acción.

Comprobar siempre: si el texto fuente en el string ya está en mayúsculas y NO
pasa por una clase `-caps`, es casi seguro un error a corregir.

---

## 6. Componentes — qué usar y cuándo

| Necesito... | Usar | No usar |
|---|---|---|
| Un botón | `@components/button` (`variant`: `main` \| `secondary` \| `tertiary` \| `small` \| `semi-white` \| `group`) | `<Button>` de `@mui/material` directo |
| Un diálogo con título + contenido + acciones | `@components/dialog` envolviendo `Typography` (`h2`/`var(--ink)` título, `body-small-regular`/`var(--ink-2)` subtítulo) + fila de `@components/button` al final (`tertiary` cancelar a la izquierda, `main` acción principal a la derecha) | `Dialog`/`DialogTitle`/`DialogContent`/`DialogActions` de MUI sueltos |
| Confirmar una acción (¿seguro que...?) | `useConfirm()` de `@components/confirm_dialog` | Un `Dialog` custom ad-hoc para cada confirmación |
| Un interruptor con etiqueta | `@components/switch_with_label` (o `@components/switch` a secas si no hay etiqueta) | `<Switch>` + `<FormControlLabel>` de MUI |
| Una casilla | `@components/checkbox` (acepta `label` directamente) | `<Checkbox>` + `<FormControlLabel>` de MUI |
| Un aviso/banner inline (info, éxito, aviso, error) | `@components/info_tip` (`color`: `info` \| `success` \| `warning` \| `error` \| `white` — ver nota) | `<Alert severity="...">` de MUI |
| Una tarjeta/superficie | `@components/card`, o un `Box` con `backgroundColor: var(--card)`, `border: 1px solid var(--line)`, `borderRadius: var(--shape-lg)` — **una sola vez por jerarquía**, ver §8 | Repetir el mismo fondo/borde en un componente Y en su contenedor padre |
| Pestañas | `@components/scrollable_tabs` o `@components/segmented_control` | `<Tabs>`/`<Tab>` de MUI sueltos |
| Un desplegable | `@components/select` | `<Select>` de MUI directo |
| Iconos | `@components/icons` (308 iconos ya disponibles, revisa antes de traer uno de otra librería) | Emoji o símbolos sueltos en texto (`▾`, `✕`, `→`) como si fueran iconos |
| Marcar una tarjeta con el color de su categoría | `accentSurface()` de `@components/accent_surface` — ver §6.3 | `borderLeft: '4px solid <color>'` (la "uñita") |
| Una acción con forma de píldora (JW Library, Google Maps, Consejos, Documentos, «Ver reunión completa») | `@components/action_pill` — ver §6.2 | Un `Box component="a"` con su propio `px`/`py`/`borderRadius` |
| Buscar dentro de una lista | `@components/search_bar` | Un `TextField` con `IconSearch` de adorno |
| Elegir el mes que se está mirando (Exhibidores, Salidas) | `@components/month_selector` | Rehacer la tira de meses con `Box`+`Chip` en la página |
| Elegir la semana que se está mirando | `@features/meetings/weekly_schedules/week_selector` (Programas semanales) o `@components/collapsible_selector` si hace falta el panel plegable | Copiar la cabecera «Semana: … / Cambiar» a mano |
| Ir a la semana anterior/siguiente desde un editor | `@features/meetings/week_navigator` | Un par de `IconButton` con flechas por cada editor |
| Escribir el nombre de quien tiene una parte | `@features/meetings/weekly_schedules/assignee_name` | Repetir el `Typography` + viñeta en cada pestaña |

### 6.2 Las tres variantes de `ActionPill` van por JERARQUÍA, no por pantalla

- `solid` — **la** acción de la pantalla. Hay una. Es lo único que lleva color
  pleno, y por eso ninguna otra cosa debe llevarlo: ni una pestaña elegida, ni
  una etiqueta, ni un contador.
- `tinted` — una acción **dentro de una tarjeta**. No compite con la tarjeta que
  la contiene ni con la acción principal de la pantalla.
- `outline` — una acción que **se repite en una lista**. En «Mis asignaciones»
  hay una por fila: rellenas serían un muro de color.

Las tres comparten tamaño (`padding: 6px 12px`, `--shape-full`) a propósito:
antes eran cinco copias con cuatro tamaños distintos y se notaba al verlas en la
misma pantalla.

### 6.3 Marcar una tarjeta con el color de su categoría — `accentSurface`

**No uses `borderLeft: '4px solid <color>'`.** Es la "uñita" que estaba copiada
en veintitantos ficheros con cuatro grosores distintos (2, 3, 4 y 5px), y no es
cuestión de gusto que se vea mal: un borde recto pegado al canto de una caja
redondeada **pelea con la propia esquina** — el color llega arriba, se corta en
seco donde empieza la curva y deja dos muescas. Cuanto más redonda la tarjeta,
peor; y la escala nueva subió todos los radios.

En su lugar, `accentSurface(color)` de `@components/accent_surface`: una
cápsula de 4px **con su propio radio completo**, metida dentro del margen y más
corta que la tarjeta, más un lavado del mismo color al 6%. Al no tocar ningún
canto no hay nada con lo que pelear, y al ser redonda pertenece a la misma
familia que el resto. El lavado es lo que hace que la fila se lea "de esta
categoría" de un vistazo, sin depender de una línea de 4px.

```tsx
<Box sx={{ ...tarjeta, ...accentSurface(zone.color) }}>
```

Incluye el `paddingLeft` que hace falta para que el contenido no pise la
cápsula. Pasa `{ tint: false }` si la tarjeta ya tiene fondo propio.

> **Nota sobre `info_tip`:** antes de esta auditoría solo soportaba
> `color: 'white' | 'blue'`. Se le añadieron las 4 severidades semánticas
> (`info`/`success`/`warning`/`error`, con `'blue'` conservado como alias de
> `'info'` por compatibilidad) precisamente para tener un único componente de
> banner inline en toda la app — antes de esto, cada página que necesitaba un
> aviso de color usaba `<Alert>` de MUI en crudo.

### 6.4 Etiquetas de estado: `Badge` si el significado es fijo, chip de color si el color es un DATO

Regla de decisión, y no hay tercera opción:

| El color viene de… | Qué se usa |
|---|---|
| El **significado** (atrasado, libre, en curso, campaña, caducado…) | `Badge` de `@components/badge`, con `color` de la paleta de tokens |
| Un **dato** que alguien eligió (color de una zona, de una etiqueta) | Un chip que reciba ese color como prop — ej. `TagChip` de Territorios |

Por qué importa: en Territorios había **ocho** maneras distintas de pintar la
misma idea de "etiqueta de estado", cada una con su `fontSize` (`0.75rem`,
`11px`, `12px`, `13px`) y su `fontWeight` a pelo. Puestas dos en la misma
pantalla no parecían de la misma aplicación.

Y un aviso concreto: **el fondo de un chip NUNCA se construye pegando dígitos
hexadecimales al final del color** (`` `${color}15` ``, `` `${color}1A` ``).
Ese truco solo funciona si el color es un HEX literal de 6 dígitos; con
`var(--ink-2)` produce una cadena inválida y el elemento sale **sin fondo y
sin borde**. Pasó de verdad en las campañas "pasadas". Para mezclar, se usa
`color-mix(in srgb, <color> N%, transparent)`, que funciona con cualquier
color, tokens incluidos.

### 6.4a Dónde vive la configuración: en el ENGRANAJE, siempre

La barra de abajo es para **hacer cosas con el contenido** de la pantalla:
Añadir, Autocompletar, Exportar, Publicar, Subir. El engranaje de la cabecera
(`quickSettings` de `PageTitle`) es para **cambiar cómo funciona** la pantalla.

La regla NO depende de si se abre un diálogo o se cambia de pantalla: eso es un
detalle de implementación que nadie ve desde fuera, y partir por ahí obliga a
buscar "configurar" en dos sitios distintos según la pantalla.

```tsx
<PageTitle
  title="Exhibidores"
  buttons={<NavBarButton text="Autocompletar" icon={<IconGenerate />} />}
  quickSettings={puedeGestionar ? () => abrirConfig() : undefined}
  quickSettingsLabel="Configuración de exhibidores"
/>
```

Antes de esta regla no había ninguna: los DOS controles se usaban para las DOS
cosas —el engranaje abría un diálogo en Grupos de predicación y cambiaba de
pantalla en Territorios; el botón de abajo abría un diálogo en Limpieza y
cambiaba de pantalla en Exhibidores—. Y dos pantallas lo llamaban por otro
nombre ("Gestionar categorías", "Importar / Exportar").

En Exhibidores y Salidas era peor: el MISMO botón se llamaba "Configuración"
para ir y "Programa" para volver, así que un botón de la barra de acciones
cambiaba de significado según dónde estuvieras.

`quickSettingsLabel` es obligatorio en la práctica: el nombre por defecto es
"Ajustes rápidos" y con lector de pantalla eso no distingue una pantalla de
otra.

**Lo que NO va al engranaje**: lo que actúa sobre el contenido aunque suene a
configuración. "Importar / Exportar" del catálogo de oradores se queda abajo —
mueve datos, no cambia cómo funciona la pantalla.

### 6.4b Una caja que sostiene un icono se separa con RELLENO, no con un canto

Un cuadrito de 32–52px cuyo único trabajo es sostener un icono, una inicial o
una fecha corta: el círculo del estado vacío, el recuadro de "Años: 16", el
icono de PDF de un documento, la fecha de una asignación.

**Lleva relleno tintado y NO lleva borde.**

```tsx
// ✅
<Box sx={{ width: 44, height: 44, borderRadius: 'var(--shape-md)',
           backgroundColor: 'var(--accent-150)',
           display: 'flex', alignItems: 'center', justifyContent: 'center' }}>

// ❌ el canto sobra: el relleno ya separa la caja del fondo
<Box sx={{ ..., backgroundColor: `color-mix(in srgb, ${color} 7%, transparent)`,
           border: `1.5px solid color-mix(in srgb, ${color} 15%, transparent)` }}>
```

El error típico no es poner el borde: es poner un relleno **demasiado tenue**
—un 7%, o directamente `--card`, que es el mismo color de la tarjeta de
detrás— y entonces hacer falta el canto para que la caja se vea. La solución es
subir el relleno, no dibujar el canto. Con `--accent-150` o un `color-mix` al
12% la caja se lee sola.

Se cazaron nueve así (Documentos ×2, Mis asignaciones, Responsabilidades, datos
de contacto del orador ×3, Exhibidores y Salidas), y varias arrastraban además
un color de marca congelado en el borde.

**Las dos excepciones, y por qué lo son:**

- **Las pastillas de `@components/color_picker`.** El "relleno" ES el dato —el
  color que se elige—, así que no se puede subir para que destaque. Un color
  claro sobre la tarjeta blanca no tendría canto, y no se vería dónde acaba la
  pastilla.
- **Los controles del mapa** (`DialogVerTerritorio`, `TerritoryMap`). Van
  encima de una foto de satélite o de un plano, no de una superficie de la app:
  ahí no hay un fondo conocido contra el que destacar, y la línea de medio
  píxel es lo que los despega de la imagen.

### 6.4c El botón azul relleno: UNO por pantalla, y es a lo que vienes

`<NavBarButton main>` pinta el botón azul relleno de la barra de título. Es el
único elemento de la app que se pinta así, y por eso vale: dice, sin leerlo,
**a qué has venido a esta pantalla**.

La regla, entera:

1. **Como mucho uno visible a la vez.** Dos azules no son dos acciones
   importantes; son ninguna, porque el ojo ya no sabe dónde ir.
2. **Es el verbo de la pantalla.** Subir en Documentos, Añadir en Personas,
   Solicitar en Territorios, Publicar en las reuniones, Crear S-1 en el
   informe. Si al describir la pantalla en una frase el botón no aparece en
   ella, no es el principal.
3. **Nunca lo es**: navegar («Volver»), cambiar de vista (lista ↔ tabla),
   exportar o imprimir *cuando hay otra acción en la pantalla*, ni **ninguna
   acción destructiva** — borrar, descalificar, cerrar sesión. Una destructiva
   se marca con `color="red"`, que avisa; rellenarla además de azul la
   convierte en el camino ancho, que es justo lo contrario de lo que queremos.
4. **Exportar sí puede serlo si es el producto de la pantalla y está solo.**
   Registros de publicador existe para sacar el S-21, y Asistencia para sacar
   el S-88: ahí el botón único de exportar sí es el verbo. En Reunión entre
   semana no, porque compite con Publicar.
5. **Si la acción deja de tener sentido, deja de ser azul**, no se esconde:
   `main={!monthIsPublished}` en Publicar. Un mes ya publicado enseña
   «Publicado» en gris, y el azul vuelve solo cuando hay algo que publicar.

Y una consecuencia práctica: si una pantalla no tiene ninguna acción que
cumpla el punto 2, **se queda sin botón azul**. No hay que ascender el que
haya para llenar el hueco.

### 6.4d El texto: la CLASE manda, y quien la contradice tiene que ganarle

Todo `<Typography>` de la app lleva una clase de texto: la que se le pase o,
si no se pasa ninguna, `body-regular`. Esa clase declara nueve propiedades —
tamaño, peso, estilo, anchura, espaciado, interlineado, caja de mayúsculas,
decoración y sangría.

Lo primero es la regla de siempre: **para cambiar cómo se ve un texto se
elige otra clase**, no se ajustan números sueltos. La escala existe para que
el mismo tipo de texto se vea igual en toda la app.

Lo segundo es un filo que costó encontrar. La clase de la app y la que genera
`sx` valen lo mismo —una clase cada una—, así que decide el orden de la hoja,
y `global.css` se carga la última. Es decir: **un `sx={{ fontWeight: 600 }}`
sobre un `<Typography>` no hacía nada de nada.** Ni error, ni aviso: el texto
salía con el peso de su clase y el código decía otra cosa.

Había 150 declaraciones así repartidas por la app. La baldosa de fecha de Mis
asignaciones pedía su abreviatura a 8px, extranegrita y en mayúscula, y se veía
a 15px, peso normal y sin mayúscula.

Ya no: el componente sube la especificidad de esas nueve propiedades cuando
vienen en `sx`, así que **lo que se escribe es lo que se ve**. Sigue siendo
mejor elegir la clase correcta; pero apartarse de ella a propósito ahora
funciona, y no hace falta `!important` ni `style=` en línea para conseguirlo.

Comprobado que activar las 150 no rompió nada: mismo recuento exacto de
desbordes antes y después, en nueve pantallas, en escritorio y en móvil.

### 6.4e Elegir un periodo: TRES familias, y no se mezclan

La app pide "¿qué semana?" o "¿qué mes?" en muchos sitios. Hay tres controles
distintos y cada uno tiene su motivo; lo que no puede pasar es que dos
pantallas resuelvan lo MISMO de dos maneras.

**1 · El panel de periodo** (`@components/collapsible_selector` + las filas de
`@components/period_selector`). Es el de Reunión de entre semana y de fin de
semana, Departamentos, Oradores salientes, Exhibidores, Salidas de predicación
y Limpieza del Salón. En escritorio es una tarjeta pegada al lado, de 360 y con
el radio de tarjeta; en móvil se pliega en una barra que dice qué hay elegido.

Dentro, siempre igual:

  · el **año**, en una tira de pestañas — nunca en un desplegable, que al
    abrirse tapa justo la lista que vas a usar
  · el **mes**, en versalitas pequeñas y SIN año (el año ya lo dice la pestaña
    de arriba), con el chevrón a la derecha → `MonthRow`
  · la **semana**, con la fecha corta ("3 Dic") y lo que haya que contar a la
    derecha → `WeekRow`

Las dos filas son botones de verdad, con `aria-expanded` el mes y
`aria-current` la semana elegida.

**2 · La tira horizontal de semanas** de Programas semanales. Ahí no se
NAVEGA a una semana: se hojea el programa, y la tira deja ver las de al lado.
Tiene su propia nota explicando por qué no usa pestañas de MUI.

**3 · El año de servicio + mes de Informes**
(`features/reports/service_year_month_selector`). Ahí el periodo es un FILTRO
dentro de un formulario, no la navegación de la página, y lo que se elige es el
año de SERVICIO, que no empieza en enero. Va con el campo desplegable de la
app, como cualquier otro filtro.

### 6.5 Un campo con un botón al lado: NUNCA se estira el botón al alto del campo

Un campo mide 56px (etiqueta dentro) y un botón mide 40. Puestos en la misma
fila de flexbox, `align-items` vale `stretch` por defecto, así que el botón
crece hasta los 56 y los dos acaban con **el mismo borde superior y el mismo
borde inferior, al píxel**. Ahí es donde nace la sensación de que "no
combinan": el ojo deja de ver dos controles y ve UNO solo, y un solo objeto
con dos radios distintos canta.

El arreglo no es igualar los radios, es dejar de soldarlos:

```tsx
<Box sx={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
  <TextField label="Nueva ubicación" … />   {/* 56 de alto, --shape-sm */}
  <Button variant="main" …>Añadir</Button>   {/* 40 de alto, --shape-full */}
</Box>
```

Con el botón a su alto de siempre son dos cosas separadas y cada una se queda
con la forma que le toca por su papel (§2.3): el campo cuadradito porque
**contiene** algo, el botón píldora porque **hace** algo. De paso, el botón
deja de ser un 40% más alto que todos los demás botones de la app.

**No** se resuelve al contrario. Redondear el campo del todo lo convierte en
una caja de búsqueda —que es otra cosa— y lo separa de los otros ~600 campos.
Y bajar el botón a 12px solo porque tiene un campo al lado convierte la regla
en "píldora, salvo cuando…", y por ese camino se vuelve a los nueve dialectos.

La excepción real serían dos controles **pegados sin hueco**, como un buscador
con su lupa dentro: ahí sí son un objeto y comparten un solo radio. Ese patrón
no existe en esta app, y no conviene introducirlo.

### 6.6 El buscador y sus filtros: MISMO alto, formas distintas

Lo de arriba vale para un **botón** al lado de un campo. Con un **buscador** y
su control de filtro al lado —el «Ordenar por» de Discursos salientes, de
Discursos públicos o del catálogo de oradores— la respuesta es la contraria, y
no por capricho:

| | Alto | Forma |
|---|---|---|
| `@components/search_bar` | **56** | `--shape-full` (píldora) |
| `@components/select`, campos | **56** | `--shape-md` (rectángulo blando) |

**El alto se iguala; la forma no.** Es lo que hace Material 3: la barra de
búsqueda y los campos de texto miden lo mismo (56dp) precisamente para poder ir
juntos, y se distinguen por la SILUETA. Un desplegable como «Ordenar por» es un
campo de texto con una flecha, así que le toca la forma de campo.

El buscador estuvo a 48 y se notaba justo donde más: en una barra de filtrar,
uno era ocho píxeles más bajo que el otro y la pareja se leía como un descuido.
Con el mismo alto, la diferencia de forma pasa a leerse como lo que es —una
cosa se busca y la otra se elige— en vez de como dos piezas de sitios
distintos.

**Lo que NO se hace** es igualar los radios (§2.3 y el aviso de aquí arriba):
redondear el desplegable lo convertiría en una caja de búsqueda, y cuadrar el
buscador lo perdería entre los ~600 campos de la app. La diferencia de forma es
el mecanismo, no el problema.

Y no se toca el fondo: el buscador va en gris neutro y los campos en el tinte de
la marca. Es la otra mitad de la misma señal.

### 6.7 Degradados: fuera del contenido, permitidos como ambiente

No es "ningún degradado nunca". La línea está en QUÉ pinta:

**Fuera** — sobre una superficie de contenido: cabeceras de tarjeta, botones,
barras de una gráfica, franjas de acento. Compiten con lo que hay encima, y en
una gráfica además engañan: el ojo lee el degradado como si el valor cambiara
a lo alto de la barra, cuando lo que mide es la altura. Se quitaron de las
cabeceras de Exhibidores y Salidas, del botón de la ficha de territorio y del
gráfico anual del Informe.

**Permitidos** — como fondo ambiental de una pantalla o de una hoja: el lavado
de `.screen`, el aura de `.glow`, el fondo de las pantallas de arranque, el
desvanecido sobre una foto de perfil. Ahí no hay nada debajo que estorbar y
dan profundidad.

**Con una condición, siempre**: los colores salen de tokens
(`rgba(var(--x-base), a)` o `color-mix`). Un degradado con un HEX dentro es un
color congelado que ignora los cinco temas — pasó con el azul del armazón y
con el rojo del aviso de "sin conexión".

### 6.8 Ventanas: compacta, regular, y la pantalla exterior de un plegable

La app no decide NUNCA por la orientación ni por el aparato, sino por el ancho
que hay y por cómo se maneja. Tres cortes, y lo que significa cada uno:

| Corte | Qué cambia | Por qué ahí |
|---|---|---|
| `< 600` (compacta) | Acciones de la página en la píldora flotante de abajo; barra superior de tres columnas | Es un teléfono |
| `≥ 600` (`tablet600Up`, regular) | Acciones en la barra superior; barra de una fila | Corte compacto→mediano de Material, y el iPhone Duo abierto en vertical mide 626 |
| `any-pointer: coarse` + `≥ 600` de ancho + `≥ 600` de alto | El escalón de tablet: mismas piezas, un tamaño más (final de `global/index.css`) | Táctil grande: iPad, plegable abierto. Un teléfono apaisado se cae por la altura |

**El carril lateral está APAGADO desde el 2026-12-10** (`CARRIL_LATERAL_QUERY`
en `constants/pantalla` vale `not all`). Llevaba las acciones de la página a
una tira a la derecha, solo con icono, en el Duo cerrado (466×678) y en el
abierto girado (890×626), como hace Apple con sus controles. En el aparato de
verdad salió mal: la pantalla exterior en vertical le da al sistema una franja
de unos 90 puntos a la derecha (la hora y la batería, en columna), que
`env(safe-area-inset-right)` reserva, y el carril se ponía además dentro de lo
que quedaba. El contenido se quedaba en unos 290 puntos y los botones de texto
se salían de las tarjetas. Ahora el Duo se trata como cualquier aparato de su
ancho:

| Pose del Duo | Medida | Acciones |
|---|---|---|
| Cerrado, vertical (pantalla exterior) | 466×678 | Píldora de abajo, como un teléfono |
| Abierto, horizontal | 890×626 | Barra de arriba, como una tablet |
| Abierto, vertical | 626×890 | Barra de arriba |

El código del carril sigue ahí, apagado. Si se vuelve a encender, tiene que
restar también `env(safe-area-inset-right)` de su sitio y probarse en un Duo
real: el emulador no simula esa franja.

Lo que se decidió NO hacer: nada según la bisagra. Safari no le dice a la web
ni dónde está ni si el aparato está medio doblado, y fingirlo sería peor que
no hacer nada. El día que WebKit exponga los segmentos del viewport, el sitio
para usarlos es el mismo bloque de `index.css`.

Ojo al probarlo: el emulador solo simula «táctil» por debajo de 768 de ancho,
así que el Duo abierto en horizontal (890×626) no entra en el escalón en el
emulador aunque sí en el aparato.

### 6.6 Los plurales se escriben, no se concatenan

`` `${n} territorios` `` escribe "1 territorios". Siempre la forma completa:

```tsx
{n === 1 ? '1 territorio' : `${n} territorios`}
```

Aparecía en cuatro sitios del módulo de Territorios a la vez.

### 6.1 Patrón canónico de un diálogo con formulario (referencia: `DialogZonas`, Territorios)

```tsx
<Dialog open={open} onClose={onClose}>
  <Typography className="h2" sx={{ color: 'var(--ink)', mb: 1 }}>
    Título del diálogo
  </Typography>
  <Typography className="body-small-regular" sx={{ color: 'var(--ink-2)', mb: 3 }}>
    Explicación breve de qué hace este diálogo.
  </Typography>

  {/* contenido / formulario */}

  <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', mt: 3 }}>
    <Button variant="tertiary" onClick={onClose}>Cancelar</Button>
    <Button variant="main" onClick={handleSave}>Guardar</Button>
  </Box>
</Dialog>
```

Reglas de botones en un pie de diálogo:
- El botón que **cancela/cierra sin efecto** = `tertiary`, siempre a la
  izquierda del principal.
- El botón que **confirma/guarda** = `main`, siempre el más a la derecha.
- Una acción **destructiva o de reset** (ej. "Restaurar a global", "Borrar")
  = `secondary` con `color="red"`, separada a la izquierda del todo (opuesta
  a cancelar/guardar) si conviven en el mismo pie.
- **Nunca dos botones que hacen lo mismo** (ej. "Cancelar" y "Cerrar" ambos
  cerrando sin guardar nada) — si no hay nada que confirmar, un único botón
  basta.

---

## 7. Deuda conocida (documentada a propósito, no ocultada)

Estas inconsistencias existen hoy en el código. Se documentan aquí para que
cualquier arreglo futuro sepa que son conocidas y por qué no se tocaron en
la primera pasada (o si se tocaron, qué se decidió).

### 7.1 `--black` vs `--ink`
`--ink: var(--black)` en `index.css` — son el mismo valor, y `--black-base`
SÍ se redefine por tema oscuro (no es un color fijo). Usar `var(--black)`
directamente **no es un bug visual** (se adapta igual que `--ink` a los 8
temas), pero es inconsistente de nombre: `--ink` es el token semántico
correcto y debería preferirse en código nuevo. No se ha hecho un
find-and-replace global de `--black` → `--ink` porque el volumen (96
archivos) no compensa el riesgo frente al beneficio (son idénticos en
runtime) — se corrige de forma oportunista al tocar cada archivo.

### 7.2 Pesos de fuente no estándar en `body-small-semibold`
Usa `font-weight: 450` (móvil) / `520` (escritorio) — valores que no
corresponden a ningún `@font-face` cargado (que van en pasos de 100: 300,
400, 500, 600, 700, 800, 900). El navegador resuelve al peso cargado más
cercano. No se ha tocado porque cambiar el valor numérico cambiaría el
renderizado visual ya aprobado; se documenta para que quien añada nuevas
clases de peso "semibold" no copie este patrón (usar 600, un peso real).

### 7.3 Dos escalas de radio (`--radius-*` y `--r-*`) — ~~deuda~~ **pagada (2026-07-29)**
Durante un tiempo este documento defendió que las dos escalas convivían "a
propósito" (controles vs. contenedor de página). No era verdad: en la práctica
cada componente elegía una al nacer, y a las dos escalas se sumaban ~35 radios
en píxeles sueltos (`10px`, `15px`, `17px`, `13px`…). El resultado eran cuatro
familias de esquina distintas visibles en una sola pantalla.

Resuelto en §2.3: una escala `--shape-*` por rol, con los nombres viejos
convertidos en alias. Lección para la próxima: **si una "coexistencia
intencional" no se puede explicar con una regla que diga qué usar en cada caso,
no es intencional — es deuda con buena prensa.**

### 7.4 Tokens de color CSS huérfanos (corregidos 2026-07-14)
Igual que las clases de tipografía huérfanas del §3, existían **15 custom
properties de color usadas en ~30 archivos que nunca se definieron en
ningún tema** (`var(--algo)` sin que `--algo` exista en `global.css` ni
`index.css`) — el navegador simplemente ignora la declaración, así que el
color/fondo/borde afectado no se aplicaba nunca (ej. `--brand-main-10` en
el borde de notificaciones no leídas, o `--red-800`/`--red-900` asumiendo
una escala numérica que la familia `red` nunca tuvo — solo tiene
`--red-main`/`--red-dark`/`--red-secondary`). Se sustituyeron todas por el
token real más cercano (`--accent-50`→`--accent-100`, `--bg-hover`→
`--accent-100`, `--grey-dark`→`--grey-600`, `--text-secondary`→`--ink-2`,
`--red-100/200/300/light`→`--red-secondary`, `--red-800/900`→`--red-dark`,
etc. — ver el commit de esta fecha para el mapeo completo).

**Cómo se hizo esta comprobación (repetible, mismo método que el §3):**
listar todos los `var(--x)` usados en `src/features`/`src/pages`/
`src/components`, y comprobar cuáles `--x` NO tienen una declaración
`--x: ...` en `global.css` ni `index.css`. A diferencia del chequeo de
clases de tipografía, aquí no hay tantos falsos positivos porque los
custom properties casi nunca se usan como simples ganchos de selector.

---

## 8. Anti-patrón: doble anidado de tarjetas

**Síntoma:** un recuadro con fondo/borde/sombra de tarjeta, dentro de OTRO
recuadro con el mismo fondo/borde/sombra — visualmente, un marco dentro de un
marco idéntico, sin motivo.

**Causa típica:** un componente de feature (ej. `MyCongregation` en el
catálogo de oradores) se diseñó para poder usarse de forma standalone y por
eso se auto-envuelve en una tarjeta — pero la página que lo consume TAMBIÉN
lo envuelve en una tarjeta (porque no sabía que el hijo ya lo hacía, o porque
se cambió después uno de los dos lados sin tocar el otro).

**Regla:** la tarjeta la pone **quien la usa**, no el componente reusable en
sí — un componente de feature que puede aparecer embebido en distintos
contextos NO debe asumir que es "la tarjeta de nivel superior". Si un
componente necesita SIEMPRE ser su propia tarjeta (nunca se usa embebido en
otra), está bien que se la ponga él mismo — pero entonces ninguna página que
lo consuma debe volver a envolverlo.

**Cómo detectarlo al auditar:** busca un `Box`/`Card` con
`backgroundColor: var(--card)` + `border: 1px solid var(--line)` cuyo
primer hijo directo sea otro elemento con exactamente esa misma combinación.

**Ejemplo real corregido:** `src/pages/persons/speakers_catalog/index.tsx`
envuelve `<MyCongregation />` + `<OtherCongregations />` en una tarjeta común;
`MyCongregation` tenía su propia tarjeta idéntica alrededor del título
"Tu congregación". Se quitó la tarjeta interna de `MyCongregation` (queda
solo como layout flexible, sin fondo/borde propios) — la tarjeta de la página
es la única.

---

## 9. Cómo auditar una página con este documento

Al revisar cualquier página, comprobar en este orden:

1. **Componentes:** ¿usa `@components/*` para botones/diálogos/switches/
   checkboxes/alerts, o MUI en crudo con `sx` reimplementando lo mismo?
2. **Tipografía:** ¿todo el texto pasa por una clase de la tabla del §3, o
   hay `fontSize`/`fontWeight` sueltos en `sx`/`style`?
3. **Color:** ¿todo color es un `var(--token)`, o hay hex/rgba a mano?
4. **Mayúsculas:** ¿algún string en el JSX está en Title Case o ALL CAPS sin
   pasar por una clase `-caps` intencional?
5. **Anidado:** ¿hay una tarjeta dentro de otra tarjeta igual? (§8)
6. **Botones de diálogo:** ¿siguen el orden y variantes del §6.1? ¿hay dos
   botones redundantes?
7. **Espaciado:** ¿los gaps/paddings son múltiplos de 4/8, o valores sueltos
   como 6px/10px/14px?
7b. **Concentricidad:** ¿hay algo redondeado que comparta esquina con su
   contenedor? Comprueba `interior = exterior − hueco` (§2.3). Si el
   contenedor lleva `overflow: hidden` y el hijo va a sangre, no hace falta
   cuenta: lo recorta el padre.
8. **Confirmaciones:** ¿usa `useConfirm()` para "¿seguro que...?", o un
   diálogo custom reinventado?

Si una página falla en 3+ de estos puntos, tratarla como página "no migrada"
y aplicar el mismo tratamiento que a `predicacion_salidas`/`exhibitors`
(las dos páginas de referencia de "antes" documentadas en el historial de
commits de esta auditoría).

---

## 10. Hallazgo grande (2026-07-14): `variant="secondary"` vs `variant="tertiary"`

Auditando toda la app se encontró que el botón "Cancelar/Cerrar sin guardar"
se renderizaba de **dos formas visualmente distintas** según la página: 111
usos de `variant="secondary"` (MUI `text`, sin borde) contra 65 de
`variant="tertiary"` (MUI `outlined`, con borde) para el mismo propósito.
Se normalizó caso por caso (revisando el `onClick` de cada botón, nunca un
reemplazo ciego de texto) en toda la app — ver §6.1 para la convención
canónica ya fijada. Si en el futuro aparece un `variant="secondary"` sin
`color="red"` en un botón que solo cierra/cancela sin guardar nada, es un
caso que se coló — corregirlo a `tertiary`.

## 11. Pendientes

- ~~Radios de borde como píxeles sueltos en vez de `var(--radius-*)`~~ —
  **corregido** (2026-07-14): 74 ocurrencias en 52 archivos, sustitución
  1:1 exacta (`12px` → `var(--radius-xl)`, etc.) por toda la app, sin
  riesgo visual porque el valor renderizado es idéntico al del token.

- ~~2 usos de `<Tabs>`/`<Tab>` de MUI en crudo en `ResponsablesPanel.tsx`
  (9 pestañas, una con `label` compuesto por un `Badge`) y
  `PanelInformacion.tsx` (4 pestañas)~~ — **migrados a
  `@components/scrollable_tabs`** (2026-07-14), verificados en navegador
  (modo de prueba) pestaña por pestaña, incluida la vista compleja
  "Territorios" con selección múltiple y la barra sticky de
  `ConfiguracionTab`. `ScrollableTabs` acepta `label: ReactNode`, así que el
  `Badge` de "Solicitudes" se conservó sin cambios.

- ~~30 `boxShadow` hardcodeados que no se adaptaban a modo oscuro~~ —
  **corregido** (2026-07-14): 15 archivos migrados a
  `var(--small-card-shadow)` / `var(--big-card-shadow)` / `var(--hover-shadow)`
  / `var(--btn-shadow)` / `var(--pop-up-shadow)` según el caso. Se dejaron
  intactos los brillos con tinte de color/marca, las sombras `inset` y los
  overlays de "glassmorphism" fijos y documentados de `evacuacion/` (su
  propio código ya explica que son un estilo claro deliberado, no
  theme-aware por diseño).

- ~~"Plan de Evacuación" en Title Case~~ — **corregido**: título de página,
  tile del dashboard de Congregación y `PageTitle` pasados a "Plan de
  evacuación" (sentence case).

- ~~Emojis usados como iconos (📄📊🗺💡⚠️🚨✅✓✕▾🎉📂🧯) en vez de
  `@components/icons`~~ — **corregido** (2026-07-14): ~20 ocurrencias en 15
  archivos sustituidas por el icono real más cercano semánticamente
  (`IconLightbulb`, `IconError`, `IconE911Emergency`, `IconCheckCircle`,
  `IconCheck`, `IconClose`, `IconSortDown`, `IconMapOverview`/`IconMapView`,
  `IconStats`, `IconSpreadsheet`, `IconS21Page`, `IconAssignment`,
  `IconPerson`, `IconLocation`, `IconInfo`). `SectionCard` (usado por
  `ImportExportTab`/`ConfiguracionTab` de Territorios) cambió su prop
  `icon` de `string` a `ReactNode` para aceptar componentes de icono en
  vez de un carácter de texto. Dos excepciones documentadas y deliberadas:
  el 👋 de saludo en `pages/dashboard/index.tsx` (decorativo, con su propia
  animación CSS `.waving-hand`, el usuario pidió explícitamente
  conservarlo) y los `✓`/`✗` de `server_snapshots/index.tsx` (van dentro
  de un `string` plano usado como `label` de una opción de `<Select>`, no
  admiten JSX sin reestructurar el componente).
