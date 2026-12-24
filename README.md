<div align="center">
    <img src="assets/icon.png" width="128" alt="Mediafire DL"/>
    <p>
        <h1>Mediafire DL</h1>
    </p>
    <p>
        <a href="README.md"><img src="en_US.png" alt="English Language"/> English</a> — <a href="README-es_ES.md"><img src="es_ES.png" alt="English Language"/> Spanish</a>
    </p>
</div>

A simple but very useful terminal software to download files and folders from mediafire.com, builded with Typescript, Bun and Music, enjoying of reverse engineering.

> 🔔 Super important: use version 0.5.0 or later (preferably [the latest one](https://github.com/dapize/mediafiredl/releases/latest)). MediaFire started to require a Cloudflare verification for many compressed files and the previous versions can no longer download them. Update please

## 📸 Preview

![Preview!](preview.gif)

## 🔧 Installation

Is portable so just you have to go to the [Release Page](https://github.com/dapize/mediafiredl/releases) to get the correct binary. Supported operating systems are: Linux, Windows (Intel and ARM), Mac (Intel and ARM)

```bash
## Example for Linux installation
wget -c https://github.com/dapize/mediafiredl/releases/download/v0.8.0/mediafiredl_linux -O mediafiredl
chmod +x ./mediafiredl
```

On older x64 processors without SSE4.2, `mediafiredl_linux` fails with `Illegal instruction`. In that case, download `mediafiredl_linux-legacy` instead.

### Upgrade

```bash
mediafiredl upgrade
```

It downloads the latest version, checks its SHA256 and replaces the binary. If something fails, you keep the version that you already had.

> This command exists since version 0.7.0. If you have an older one, download the new one by hand one last time.

## ✨ Usage

```
Usage: mediafiredl [options] [command] [links...]

Download files and folders from Mediafire

Argumentos:
  links                         Links to Mediafire files or folders, or .mfdl files to continue their download

Optiones:
  -V, --version                 Display version number
  -o, --output <path>           Output directory (default: current directory) (default: "./")
  -m, --max-downloads <number>  Maximum simultaneous downloads (default: "2")
  -i, --input-file <path>       Path to a text file containing Mediafire links
  -d, --details                 Enable verbose output (verbose mode) (default: false)
  --inspect                     Get detailed information about the given link without downloading the file. (default: false)
  -H, --headers-file <path>     Path to custom HTTP headers file (raw or JSON format)
  --export-default-headers [path]  Export default headers to file (default: ./headers.txt)
  -B, --buffer-size <number>    RAM buffer size for downloads (in megabytes) (default: "64")
  --no-verify                   Do not check the integrity of the downloaded files
  --beautify                    Returns beautified data to display for the 'inspect' option. (default: false)
  -h, --help                    Show help

Commands:
  upgrade                       Upgrade mediafiredl to the latest version
```

**And voila!** That's all you need to use the **mediafiredl**.

## ⏯️ Resume downloads

While it is being downloaded, the file is called `file.rar.mfdl`, and it takes its real name when it finishes. If something interrupts it, there are two ways to continue:

```bash
## Run the same command again: it works with links, folders and lists
mediafiredl -i links_list.txt

## Or use the .mfdl file, even if you copied it to another PC
mediafiredl file.rar.mfdl
```

When a command is repeated, **mediafiredl** looks at what is already in the output folder:

| In the folder there is...              | What it does                                                    |
| -------------------------------------- | --------------------------------------------------------------- |
| The complete file                      | Skips it: `✔ Already downloaded`                                |
| Its `.mfdl`                            | Continues the download: `↻ Resuming`                            |
| A different file with that name        | Leaves it alone, and saves the new one as `file (1).rar`        |

- If the connection is lost, it tries again up to 5 times in a row without losing what was downloaded.
- If the file changed on MediaFire, it starts over: `↻ New version`.
- If a file does not fit in the disk, it is not started, you are told how much space is missing and the others continue.

> The `.mfdl` file has the MediaFire link and the direct link, but never the headers of `--headers-file`.

## 🛡️ Integrity check

MediaFire keeps the hash of each file (SHA256, or MD5 for the oldest ones). **mediafiredl** calculates the hash of what it downloads and compares both, so you know that the file was not corrupted on the way:

| Status            | Meaning                                                                                               |
| ----------------- | ----------------------------------------------------------------------------------------------------- |
| `✔ Verified`      | The hash is the same as the one on MediaFire                                                          |
| `↻ Retrying`      | The hash was different, so the file is being downloaded once more                                     |
| `✖ Corrupted`     | The second attempt failed too: the file is deleted and the link is reported in the failed downloads   |
| `⚠ Not verified`  | The file was downloaded, but MediaFire did not provide its hash                                       |

Use `--no-verify` to disable it, or `--inspect` to see the hash without downloading the file.

## 📌 Examples

#### Download folders

![Preview!](folder.gif)

#### Download from TXT file (one link per line)

![Preview!](file.gif)

#### Download with more details

![Preview!](details.gif)

## 📦️ How to build your own MediafireDL

First, [clone the MediafireDL git repo](https://help.github.com/en/github/creating-cloning-and-archiving-repositories/cloning-a-repository). Then, enter the mediafiredl directory, install dependencies, and run the build script:
> Obviously you need [Bun](https://bun.com/) (1.5.0 or higher) installed in your system first.

```bash
cd mediafiredl
bun install
bun run build
```

The built version of MediafireDL will be placed in the `bin/` directory.

## 💡 Contributing

1. Fork the project.
2. Create a branch for your new feature.
3. Write the new feature.
4. Write the unit test.
5. Submit a pull request.

## 💖 Donate

If you think this software is useful and saves you a lot of work, a lot of costs and let you sleep much better, then donating a small amount would be very cool.

<a href="https://www.buymeacoffee.com/danielpz" target="_blank"><img src="https://cdn.buymeacoffee.com/buttons/default-orange.png" alt="Buy Me A Coffee" height="41" width="174"></a>

## 📫 Bug Reports & Feature Requests

You can help by reporting bugs, suggesting features, reviewing feature specifications or just by sharing your opinion. Use [GitHub Issues](https://github.com/dapize/mediafiredl/issues) for all of that. All pull requests are welcome !

## 🧾 License

The code and documentation are published under the [Mit License](LICENSE).
