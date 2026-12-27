<div align="center">
    <img src="assets/icon.png" width="128" alt="Logo de Mediafire DL"/>
    <h1>Mediafire DL</h1>
    <p>
        <a href="README.md"><img src="assets/en_US.png" alt=""/> English</a> — <a href="README-es_ES.md"><img src="assets/es_ES.png" alt=""/> Español</a>
    </p>
</div>

Descarga archivos y carpetas de mediafire.com desde la terminal. Un programa simple pero muy útil, hecho con TypeScript, Bun y música, disfrutando de la ingeniería inversa.

![Descarga de un archivo con mediafiredl](assets/preview.gif)

- 🚀 **Descargas más rápidas:** usa varias conexiones a la vez en cada archivo, cada una con una parte distinta, para aumentar la velocidad de descarga.
- 📂 **Archivos, carpetas y listas:** descarga enlaces sueltos, carpetas completas con sus subcarpetas o todos los enlaces de un archivo de texto.
- ⏯️ **Reanuda:** continúa las descargas interrumpidas y reintenta si se corta la conexión.
- ✅ **Comprueba:** compara cada archivo con el hash que guarda MediaFire.
- 🎚️ **A tu ritmo:** elige cuántas descargas hace a la vez y a qué velocidad.
- 🎒 **Portable:** es un solo ejecutable para Linux, Windows y macOS, con mensajes en español e inglés.

## 📑 Índice

- [Instalación](#-instalación): cómo obtener el programa en Linux, Windows y macOS.
- [Primeros pasos](#-primeros-pasos): tu primera descarga y las órdenes más habituales.
- [Guía](#-guía): cómo hacer cada cosa, con ejemplos.
- [Comprobar la integridad](#-comprobar-la-integridad): cómo sabes que un archivo llegó sin daños.
- [Opciones](#-opciones): todas las opciones y sus valores por defecto.
- [Estados de una descarga](#-estados-de-una-descarga): qué significa cada mensaje que ves en la pantalla.
- [Actualizar](#-actualizar): cómo pasar a la última versión.
- [Compilar desde el código](#-compilar-desde-el-código): cómo crear tu propio ejecutable.
- [Ayuda y contribuciones](#-ayuda-y-contribuciones): dónde informar de un error o proponer un cambio.
- [Donar](#-donar): cómo apoyar el proyecto.
- [Licencia](#-licencia): MIT.

## 🔧 Instalación

### Linux

Para procesadores x64 (Intel o AMD):

```bash
wget -O mediafiredl https://github.com/dapize/mediafiredl/releases/latest/download/mediafiredl_linux
chmod +x mediafiredl
```

Si al abrirlo aparece `Illegal instruction` (`Instrucción ilegal`), tu procesador es antiguo y no tiene SSE4.2. En ese caso, cambia `mediafiredl_linux` por `mediafiredl_linux-legacy` en el enlace.

<details>
<summary><strong>Instalar en una Raspberry Pi</strong></summary>

Para la Raspberry Pi 3, 4, 5 y Zero 2 W, y otros equipos con procesador ARM64:

```bash
wget -O mediafiredl https://github.com/dapize/mediafiredl/releases/latest/download/mediafiredl_linux-arm64
chmod +x mediafiredl
```

> **Tu sistema debe ser de 64 bits.** Para comprobarlo, ejecuta `getconf LONG_BIT`: debe responder `64`. Los sistemas de 32 bits no son compatibles.

Esta versión está probada con emulación, no en una Raspberry Pi real. Si algo falla, cuéntalo en [GitHub Issues](https://github.com/dapize/mediafiredl/issues).

</details>

<details>
<summary><strong>Instalar en Windows</strong></summary>

1. Descarga [`mediafiredl_win-x86_64.exe`](https://github.com/dapize/mediafiredl/releases/latest/download/mediafiredl_win-x86_64.exe) o, si tu procesador es ARM, [`mediafiredl_win-arm64.exe`](https://github.com/dapize/mediafiredl/releases/latest/download/mediafiredl_win-arm64.exe).
2. Cambia el nombre del archivo a `mediafiredl.exe`.
3. Abre una terminal en su carpeta.

Si usas CMD, escribe `.\mediafiredl` donde los ejemplos dicen `./mediafiredl`.

</details>

<details>
<summary><strong>Instalar en macOS</strong></summary>

Para Apple Silicon (M1 o posterior):

```bash
curl -L -o mediafiredl https://github.com/dapize/mediafiredl/releases/latest/download/mediafiredl_macos-arm64
chmod +x mediafiredl
```

En un Mac con Intel, cambia `arm64` por `intel` en el enlace.

</details>

## 🚀 Primeros pasos

Escribe `./mediafiredl`, un espacio y el enlace:

```bash
./mediafiredl https://www.mediafire.com/file/aaa/video.mp4/file
```

El archivo se guarda en la carpeta en la que estás. Puedes cancelar con `Ctrl+C` y continuar después repitiendo la misma orden.

Lo más habitual:

```bash
# Una carpeta completa
./mediafiredl https://www.mediafire.com/folder/bbb/Fotos

# Todos los enlaces de un archivo de texto, un enlace por línea
./mediafiredl -i lista.txt

# Guardar en otra carpeta
./mediafiredl -o ./descargas https://www.mediafire.com/file/aaa/video.mp4/file

# Cuatro descargas a la vez, a 2 MiB por segundo entre todas
./mediafiredl -m 4 -s 2M -i lista.txt
```

## 📖 Guía

### Descargar carpetas

Usa el enlace de la carpeta igual que el de un archivo. Se crea una carpeta con su nombre y, dentro, sus archivos y subcarpetas. La descarga empieza enseguida, mientras se sigue leyendo el resto del contenido.

![Descarga de una carpeta con dos subcarpetas](assets/folder.gif)

### Descargar una lista de enlaces

Escribe los enlaces en un archivo de texto, uno por línea. Ejemplo de un archivo `lista.txt`:

```bash
https://www.mediafire.com/file/aaa/video.mp4/file
https://www.mediafire.com/folder/bbb/Fotos
https://www.mediafire.com/file/ccc/juego.rar/file 500K
archivo.rar.mfdl
```

Después usa ese archivo con `-i`:

```bash
./mediafiredl -i lista.txt
```

- Cada línea puede ser un archivo, una carpeta o la ruta de un `.mfdl` para [continuar su descarga](#reanudar-descargas).
- Para [limitar la velocidad](#limitar-la-velocidad) de una línea, añade al final un espacio y la velocidad, como el `500K` del ejemplo.
- No añadas comentarios ni ningún otro texto: el programa los leería como enlaces o velocidades.
- Un enlace repetido se descarga una sola vez.
- No se puede combinar `-i` con enlaces escritos en la misma orden.

![Descarga de una lista de enlaces](assets/file.gif)

### Elegir dónde se guardan los archivos

Usa `-o` para indicar la carpeta. Si no existe, se crea:

```bash
./mediafiredl -o ./descargas https://www.mediafire.com/file/aaa/video.mp4/file
```

- Nunca se reemplaza un archivo tuyo: si ya hay otro distinto con el mismo nombre, el nuevo se guarda como `archivo (1).rar`.
- Si un archivo no cabe en el disco, no se empieza a descargar. Verás cuánto espacio falta, y los demás continúan.

### Reanudar descargas

Mientras se descarga, el archivo se llama `archivo.rar.mfdl`, y toma su nombre real al terminar. Si algo la interrumpe, repite la misma orden. Sirve para enlaces, carpetas y listas:

```bash
./mediafiredl -i lista.txt
```

Los archivos completos se saltan, los que quedaron a medias continúan donde estaban y los que faltan se descargan.

También puedes continuar un solo archivo con su `.mfdl`, aunque lo hayas copiado a otra PC:

```bash
./mediafiredl archivo.rar.mfdl
```

- El archivo termina en la carpeta donde está el `.mfdl`, aunque uses `-o`.
- Si se corta la conexión, se reintenta hasta 5 veces seguidas sin perder lo descargado.
- Si se corta la luz o el programa se cierra a la fuerza, solo se vuelve a descargar lo último que recibió, normalmente un segundo.
- Si el archivo cambió en MediaFire, la descarga empieza de cero.
- El límite de velocidad y el número de conexiones no se guardan en el `.mfdl`: indícalos otra vez.
- El tamaño del `.mfdl` no indica cuánto falta, porque sus partes no llegan en orden.

> El `.mfdl` contiene el enlace de MediaFire y el enlace directo, pero nunca tus [encabezados](#usar-tus-propios-encabezados-http).

Un `.mfdl` también se puede continuar con otra versión de **mediafiredl**:

- **Si es de una versión anterior**, se adapta solo, sin perder nada, y se te avisa al terminar.
- **Si es de una versión más nueva** que la tuya y no puede continuarlo, no se modifica: verás un aviso para [actualizar](#-actualizar), y los demás enlaces continúan.

> La versión 0.8.0 no puede continuar los `.mfdl` de las siguientes. Si repites el enlace con ella, vacía el `.mfdl` y empieza de cero.

### Elegir el número de conexiones

Cada archivo se descarga con hasta 4 conexiones a la vez, cada una con una parte distinta. Usa `-n` para cambiarlo, entre 1 y 16:

```bash
./mediafiredl -n 8 https://www.mediafire.com/file/aaa/video.mp4/file
```

- Es el máximo **por archivo**: con `-m 2 -n 4` puede haber hasta 8 conexiones abiertas.
- Las partes son de 16 MiB, así que un archivo más pequeño usa una sola conexión.
- Se nota más con archivos grandes descargados de uno en uno. Si una sola conexión ya llena tu línea, no irá más rápido.
- Con `-n 1`, cada archivo se descarga con una sola conexión.

### Limitar la velocidad

Para limitar el total, repartido entre todas las descargas, usa `-s`:

```bash
./mediafiredl -s 2M -i lista.txt
```

Para limitar un solo enlace, añade al final un espacio y su velocidad, todo entre comillas. En una carpeta, el límite se reparte entre sus archivos:

```bash
./mediafiredl "https://www.mediafire.com/file/aaa/video.mp4/file 500K"
```

Si usas los dos límites, se respetan ambos. La velocidad se escribe igual en los dos casos:

| Se escribe         | Significa                                                         |
| ------------------ | ----------------------------------------------------------------- |
| `500K`, `2M`, `1G` | KiB, MiB o GiB por segundo                                        |
| `500k`, `2MB`      | Lo mismo que `500K` y `2M`                                        |
| `1.5M`             | Admite decimales, con punto                                       |
| `200`              | Sin unidad son KiB: 200 KiB por segundo                           |
| `0`                | Sin límite propio. Un enlace con `0` sigue contando para el total |

Si la velocidad de un enlace está mal escrita, se salta solo ese enlace. Si es la de `-s`, no empieza ninguna descarga.

### Consultar un enlace sin descargarlo

Con `--inspect` ves el nombre, el tamaño, el hash y el enlace directo. Añade `--beautify` para leerlo con comodidad:

```bash
./mediafiredl --inspect --beautify https://www.mediafire.com/file/aaa/video.mp4/file
```

```
Enlace: https://www.mediafire.com/file/aaa/video.mp4/file
Enlace directo: https://download2388.mediafire.com/…/aaa/video.mp4
Nombre del archivo: video.mp4
Tamaño: 148.60 MiB
Hash: 544278d2aef940af06ad3e506708b79738cbd97b6641c9253ef1cebddff836c1 (SHA256)
```

Sin `--beautify`, cada archivo es una línea de JSON, lista para usarla en tus scripts:

```json
{"link":"…","directLink":"…","fileName":"video.mp4","size":155818393,"hash":"5442…","hashAlgorithm":"sha256"}
```

También funciona con carpetas, con listas y con un `.mfdl`, para saber a qué archivo pertenece.

### Usar tus propios encabezados HTTP

Exporta los predeterminados, edítalos y úsalos con `-H`:

```bash
./mediafiredl --export-default-headers
./mediafiredl -H headers.txt https://www.mediafire.com/file/aaa/video.mp4/file
```

- Escribe un encabezado por línea, como `Nombre: valor`. También se admite un archivo JSON.
- Los que no indiques conservan su valor predeterminado.
- Mantén `Accept-Encoding: identity`: con otro valor, los archivos podrían dañarse, y el programa te pedirá confirmación.
- Se usan al descargar los archivos, no al consultar las páginas de MediaFire.

## ✅ Comprobar la integridad

**mediafiredl** comprueba que cada archivo llegó completo y sin daños, sin que tengas que hacer nada. MediaFire guarda el hash de cada archivo (SHA256, o MD5 en los más antiguos) y el programa lo compara con el de lo que descargó:

- **Si coinciden**, verás `✔ Verificado` junto al archivo.
- **Si no coinciden**, lo descarga una vez más. Si vuelve a fallar, borra el archivo y muestra el enlace en las descargas fallidas.
- **Si MediaFire no proporciona el hash**, conserva el archivo y verás `⚠ Sin verificar`.

Para desactivar la comprobación, usa `--no-verify`:

```bash
./mediafiredl --no-verify https://www.mediafire.com/file/aaa/video.mp4/file
```

## 📋 Opciones

```
./mediafiredl [opciones] [enlaces o archivos .mfdl...]
```

| Opción                            | Para qué sirve                                                                                         | Por defecto     |
| --------------------------------- | ------------------------------------------------------------------------------------------------------ | --------------- |
| `-i`, `--input-file <ruta>`       | Descarga los enlaces de un [archivo de texto](#descargar-una-lista-de-enlaces)                         |                 |
| `-o`, `--output <ruta>`           | [Carpeta](#elegir-dónde-se-guardan-los-archivos) donde se guardan los archivos                         | Carpeta actual  |
| `-m`, `--max-downloads <número>`  | Descargas a la vez                                                                                     | `2`             |
| `-n`, `--connections <número>`    | [Conexiones por archivo](#elegir-el-número-de-conexiones), entre 1 y 16                                | `4`             |
| `-s`, `--max-speed <velocidad>`   | [Velocidad máxima](#limitar-la-velocidad) entre todas las descargas                                    | Sin límite      |
| `-d`, `--details`                 | Muestra también el tamaño descargado, el tiempo transcurrido y el tipo de hash                         |                 |
| `--no-verify`                     | No [comprueba la integridad](#-comprobar-la-integridad) de los archivos                                |                 |
| `--inspect`                       | Muestra los [datos de un enlace](#consultar-un-enlace-sin-descargarlo) o de un `.mfdl` sin descargarlo |                 |
| `--beautify`                      | Hace más legible la salida de `--inspect`                                                              |                 |
| `-H`, `--headers-file <ruta>`     | Usa tus propios [encabezados HTTP](#usar-tus-propios-encabezados-http)                                 |                 |
| `--export-default-headers [ruta]` | Guarda en un archivo los encabezados predeterminados                                                   | `./headers.txt` |
| `-B`, `--buffer-size <MB>`        | Memoria RAM máxima que cada descarga usa como búfer. Bájala si tu equipo tiene poca                    | `64`            |
| `-V`, `--version`                 | Muestra la versión                                                                                     |                 |
| `-h`, `--help`                    | Muestra la ayuda                                                                                       |                 |

Y un comando, `upgrade`, para [actualizar el programa](#-actualizar).

## 🚦 Estados de una descarga

| Estado                          | Significado                                                         |
| ------------------------------- | ------------------------------------------------------------------- |
| `↻ Comprobando`, `↻ Conectando` | Mira si ya tienes el archivo y pide su descarga a MediaFire         |
| `↻ Comprobando`, al 100 %       | Ya lo descargó y está terminando de calcular su hash                |
| `↻ Reanudando`                  | Continúa una descarga que quedó a medias                            |
| `↻ Reconectando`                | Se perdió la conexión y lo está reintentando                        |
| `↻ Nueva versión`               | El archivo cambió en MediaFire y empieza de cero                    |
| `↻ Reintentando`                | El hash no coincidió y lo descarga una vez más                      |
| `✔ Verificado`                  | Descargado, con el mismo hash que en MediaFire                      |
| `✔ Ya descargado`               | Ya lo tenías completo, así que se salta                             |
| `⚠ Sin verificar`               | Descargado, pero MediaFire no proporcionó su hash                   |
| `✖ Corrupto`                    | El hash tampoco coincidió al segundo intento, y el archivo se borró |
| `✖ Fallido`                     | No se pudo descargar                                                |

Al terminar, el programa muestra los enlaces que no se pudieron descargar. Con `-d` ves más datos de cada descarga:

![Descarga con más detalles](assets/details.gif)

## 🔄 Actualizar

```bash
./mediafiredl upgrade
```

Descarga la última versión, comprueba su SHA256 y reemplaza el programa. Si algo falla, te quedas con la versión que ya tenías.

> Este comando existe desde la versión 0.7.0. Si tienes una anterior, repite la [instalación](#-instalación) una última vez.

## 📦 Compilar desde el código

Necesitas [Bun](https://bun.com/) 1.5.0 o superior:

```bash
git clone https://github.com/dapize/mediafiredl.git
cd mediafiredl
bun install
bun run build
```

El programa compilado estará en la carpeta `bin/`. Para probar tus cambios sin compilar, usa `bun run start <enlace>`.

## 💡 Ayuda y contribuciones

¿Encontraste un error o quieres proponer algo? Cuéntalo en [GitHub Issues](https://github.com/dapize/mediafiredl/issues). Si es un error, incluye tu sistema, la versión (`./mediafiredl --version`) y el mensaje que aparece.

¡Todas las pull requests son bienvenidas!

1. Haz un fork del proyecto y crea una rama.
2. Escribe el cambio y su prueba unitaria.
3. Comprueba que todo pasa con `bun run test`, `bun run types:check`, `bun run lint:check` y `bun run fm:check`.
4. Envía la pull request.

## 💖 Donar

Si crees que este software es útil y te ahorra mucho trabajo, muchos costes y te permite dormir mucho mejor, entonces donar una pequeña cantidad sería genial.

<a href="https://www.buymeacoffee.com/danielpz" target="_blank"><img src="https://cdn.buymeacoffee.com/buttons/default-orange.png" alt="Cómprame un café" height="41" width="174"></a>

## 🧾 Licencia

El código y la documentación se publican bajo la [licencia MIT](LICENSE).
