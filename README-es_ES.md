<div align="center">
    <img src="assets/icon.png" width="128" alt="Mediafire DL"/>
    <p>
        <h1>Mediafire DL</h1>
    </p>
    <p>
        <a href="README.md"><img src="en_US.png" alt="English Language"/> Ingles</a> — <a href="README-es_ES.md"><img src="es_ES.png" alt="English Language"/> Español</a>
    </p>
</div>

Un programa de terminal simple pero muy útil para descargar archivos y carpetas de mediafire.com, construido con Typescript, Bun y música, disfrutando de la ingeniería inversa.

> 🔔 Súper importante: usa la versión 0.5.0 o superior (mejor si es [la más reciente](https://github.com/dapize/mediafiredl/releases/latest)). MediaFire empezó a exigir una verificación de Cloudflare en muchos archivos comprimidos y las versiones anteriores ya no pueden descargarlos. Actualizar porfa

## 📸 Vista previa

![Preview!](preview.gif)

## 🔧 Instalación

Solo tienes que ir a la [página de lanzamiento](https://github.com/dapize/mediafiredl/releases) para obtener el binario correcto. Los sistemas operativos compatibles son: Linux, Windows (Intel y ARM), Mac (Intel y ARM). Es portable

```bash
## Ejemplo de una instalación en linux
wget -c https://github.com/dapize/mediafiredl/releases/download/v0.8.0/mediafiredl_linux -O mediafiredl
chmod +x ./mediafiredl
```

En procesadores x64 antiguos sin SSE4.2, `mediafiredl_linux` falla con `Illegal instruction` (`Instrucción ilegal`). En ese caso, descarga `mediafiredl_linux-legacy`.

## ⬆️ Actualizar

```bash
./mediafiredl upgrade
```

Descarga la última versión, comprueba su SHA256 y reemplaza el binario. Si algo falla, te quedas con la versión que ya tenías.

> Este comando existe desde la versión 0.7.0. Si tienes una anterior, descarga la nueva a mano una última vez.

## ✨ Uso

```
Uso: mediafiredl [opciones] [comando] [links...]

Descarga archivos y carpetas de Mediafire

Argumentos:
  links                         Enlaces de archivos o carpetas de Mediafire, o archivos .mfdl para continuar su descarga

Optiones:
  -V, --version                 Muestra el número de versión
  -o, --output <path>           Directorio de salida (predeterminado: directorio actual) (predeterminado: "./")
  -m, --max-downloads <number>  Descargas simultáneas máximas (predeterminado: "2")
  -s, --max-speed <speed>       Velocidad máxima total, repartida entre todas las descargas (ej.: 500K, 2M)
  -i, --input-file <path>       Ruta a un archivo de texto que contiene enlaces de Mediafire
  -d, --details                 Habilitar salida detallada (modo detallado) (predeterminado: false)
  --inspect                     Obtiene información detallada sobre el enlace o archivo .mfdl proporcionado sin descargarlo. (predeterminado: false)
  -H, --headers-file <path>     Ruta al archivo de encabezados HTTP personalizados (formato raw o JSON)
  --export-default-headers [path]  Exportar encabezados predeterminados a un archivo (predeterminado: ./headers.txt)
  -B, --buffer-size <number>    Tamaño del buffer en RAM para las descargas (en megabytes) (default: "64")
  --no-verify                   No comprobar la integridad de los archivos descargados
  --beautify                    Devuelve con un formato embellecedor los datos a mostrar para la opción 'inspect'. (predeterminado: false)
  -h, --help                    Mostrar ayuda

Comandos:
  upgrade                       Actualiza mediafiredl a la última versión
```

**¡Y listo!** Eso es todo lo que necesitas para usar **mediafiredl**.

## ⏯️ Reanudar descargas

Mientras se descarga, el archivo se llama `archivo.rar.mfdl`, y toma su nombre real al terminar. Si algo la interrumpe, tienes dos formas de continuar:

```bash
## Repite la misma orden: sirve para enlaces, carpetas y listas
./mediafiredl -i lista_enlaces.txt

## O usa el archivo .mfdl, aunque lo hayas copiado a otra PC
./mediafiredl archivo.rar.mfdl
```

Al repetir una orden, **mediafiredl** mira lo que ya hay en la carpeta de destino:

| En la carpeta está...                  | Qué hace                                                        |
| -------------------------------------- | --------------------------------------------------------------- |
| El archivo completo                    | Lo salta: `✔ Ya descargado`                                     |
| Su `.mfdl`                             | Continúa la descarga: `↻ Reanudando`                            |
| Otro archivo distinto con ese nombre   | No lo toca, y guarda el nuevo como `archivo (1).rar`            |

- Si se corta la conexión, lo reintenta hasta 5 veces seguidas sin perder lo descargado.
- Si el archivo cambió en MediaFire, empieza de cero: `↻ Nueva versión`.
- Si un archivo no cabe en el disco, no lo empieza, te dice cuánto espacio falta y sigue con los demás.

Para ver a qué archivo pertenece un `.mfdl` sin continuar su descarga, usa `--inspect`. Consulta sus datos en MediaFire y muestra el enlace, el enlace directo, el nombre, el tamaño y el hash:

```bash
./mediafiredl --inspect --beautify archivo.rar.mfdl
```

> El `.mfdl` contiene el enlace de MediaFire y el enlace directo, pero nunca los encabezados de `--headers-file`.

## 🐢 Limitar la velocidad

`--max-speed 2M` limita el total, repartido entre todas las descargas. Para limitar un solo enlace, escribe su velocidad detrás, entre comillas: `./mediafiredl "https://… 500K"`. En una carpeta, es la velocidad de toda la carpeta. Si usas las dos, se respetan ambas.

En los dos casos, la velocidad se escribe igual:

| Se escribe         | Significa                                                                                 |
| ------------------ | ----------------------------------------------------------------------------------------- |
| `500K`, `2M`, `1G` | KiB, MiB o GiB por segundo                                                                |
| `500k`, `2MB`      | Lo mismo que `500K` y `2M`: dan igual las minúsculas y la `B` final                       |
| `1.5M`             | Admite decimales, con punto                                                               |
| `200`              | Sin unidad son `K`: 200 KiB por segundo                                                   |
| `0`                | Sin límite. En un enlace, que no tiene límite propio, aunque sigue contando para el total |

Si la velocidad de un enlace está mal escrita, se salta solo ese enlace y aparece en las descargas fallidas. Si es la de `--max-speed`, no empieza ninguna descarga.

> El límite no se guarda en el `.mfdl`: indícalo otra vez al reanudar.

## 📄 Listas de enlaces

Para descargar varios enlaces de una vez, escríbelos en un archivo de texto, uno por línea:

```
https://www.mediafire.com/file/aaa/video.mp4/file
https://www.mediafire.com/file/bbb/juego.rar/file 500K
archivo.rar.mfdl
```

Después usa ese archivo con `-i`:

```bash
./mediafiredl -i lista_enlaces.txt
```

- Cada línea puede ser el enlace de un archivo, el enlace de una carpeta o la ruta de un `.mfdl` para continuar su descarga.
- Para limitar la velocidad de una línea, añade al final un espacio y la velocidad, como el `500K` del ejemplo. Es opcional, y se escribe como se explica en la sección anterior.
- No escribas nada más detrás del enlace, como un comentario: se leería como su velocidad.

## 🛡️ Comprobación de integridad

MediaFire guarda el hash de cada archivo (SHA256, o MD5 en los más antiguos). **mediafiredl** calcula el hash de lo que descarga y compara ambos, así sabes que el archivo no se corrompió por el camino:

| Estado            | Significado                                                                                           |
| ----------------- | ----------------------------------------------------------------------------------------------------- |
| `✔ Verificado`    | El hash es el mismo que el de MediaFire                                                               |
| `↻ Reintentando`  | El hash era distinto, así que el archivo se está descargando una vez más                              |
| `✖ Corrupto`      | El segundo intento también falló: se borra el archivo y el enlace aparece en las descargas fallidas   |
| `⚠ Sin verificar` | El archivo se descargó, pero MediaFire no proporcionó su hash                                         |

Usa `--no-verify` para desactivarla, o `--inspect` para ver el hash sin descargar el archivo.

## 📌 Ejemplos

#### Descarga por carpeta

![Preview!](folder.gif)

#### Descarga desde un archivo de texto (un enlace por línea)

![Preview!](file.gif)

#### Descarga con más detalles

![Preview!](details.gif)

## 📦️ Compila tu propio MediafireDL

Primero, [clona el repo de MediafireDL](https://docs.github.com/es/repositories/creating-and-managing-repositories/cloning-a-repository). Luego, ingresa al directorio mediafiredl, instala las dependencias y ejecuta el comando de compilación:
> Obviamente tienes que tener [Bun](https://bun.com/) (1.5.0 o superior) instalado en tu sistema primero.

```bash
cd mediafiredl
bun install
bun run build
```

La versión compilada de MediafireDL estará en la carpeta `bin/`.

## 💡 Contribuyendo

1. Haz un fork al proyecto.
2. Crea una rama para la nueva característica.
3. Escribe la nueva característica.
4. Escribe la prueba unitaria.
5. Envía una solicitud de incorporación de cambios.

## 💖 Donar

Si crees que este software es útil y te ahorra mucho trabajo, muchos costes y te permite dormir mucho mejor, entonces donar una pequeña cantidad sería genial.

<a href="https://www.buymeacoffee.com/danielpz" target="_blank"><img src="https://cdn.buymeacoffee.com/buttons/default-orange.png" alt="Cómprame un café" height="41" width="174"></a>

## 📫 Informes de errores y solicitudes de funciones

Puedes ayudar informando errores, sugiriendo funciones, revisando especificaciones de funciones o simplemente compartiendo tu opinión. Usa [GitHub Issues](https://github.com/dapize/mediafiredl/issues) para todo eso. ¡Todas las solicitudes de incorporación de cambios son bienvenidas!

## 🧾 License

El código y la documentación se publican bajo la [licencia MIT](LICENSE).
