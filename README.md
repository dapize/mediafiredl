<div align="center">
    <img src="assets/icon.png" width="128" alt="Mediafire DL logo"/>
    <h1>Mediafire DL</h1>
    <p>
        <a href="README.md"><img src="assets/en_US.png" alt=""/> English</a> — <a href="README-es_ES.md"><img src="assets/es_ES.png" alt=""/> Español</a>
    </p>
</div>

Download files and folders from mediafire.com in your terminal. A simple but very useful program, made with TypeScript, Bun and music, while enjoying some reverse engineering.

![Downloading a file with mediafiredl](assets/preview.gif)

- 🚀 **Faster downloads:** uses several connections at once for each file, each one with a different part, to increase the download speed.
- 📂 **Files, folders and lists:** download single links, whole folders with their subfolders, or every link in a text file.
- ⏯️ **Resumes:** continues interrupted downloads and tries again if the connection is lost.
- ✅ **Checks:** compares each file with the hash that MediaFire keeps.
- 🎚️ **At your own pace:** choose how many downloads run at once and how fast.
- 🎒 **Portable:** a single executable for Linux, Windows and macOS, with messages in Spanish and English.

## 📑 Contents

- [Installation](#-installation): how to get the program on Linux, Windows and macOS.
- [Getting started](#-getting-started): your first download and the most common commands.
- [Guide](#-guide): how to do each thing, with examples.
- [Integrity check](#-integrity-check): how you know that a file arrived undamaged.
- [Options](#-options): all the options and their default values.
- [Download statuses](#-download-statuses): what each message on the screen means.
- [Upgrade](#-upgrade): how to get the latest version.
- [Build from source](#-build-from-source): how to create your own executable.
- [Help and contributing](#-help-and-contributing): where to report a bug or suggest a change.
- [Donate](#-donate): how to support the project.
- [License](#-license): MIT.

## 🔧 Installation

### Linux

For x64 processors (Intel or AMD):

```bash
wget -O mediafiredl https://github.com/dapize/mediafiredl/releases/latest/download/mediafiredl_linux
chmod +x mediafiredl
```

If you see `Illegal instruction` when you run it, your processor is old and does not have SSE4.2. In that case, change `mediafiredl_linux` to `mediafiredl_linux-legacy` in the link.

<details>
<summary><strong>Install on a Raspberry Pi</strong></summary>

For the Raspberry Pi 3, 4, 5 and Zero 2 W, and other devices with an ARM64 processor:

```bash
wget -O mediafiredl https://github.com/dapize/mediafiredl/releases/latest/download/mediafiredl_linux-arm64
chmod +x mediafiredl
```

> **Your system must be 64-bit.** To check it, run `getconf LONG_BIT`: it must answer `64`. The 32-bit systems are not supported.

This version is tested with emulation, not on a real Raspberry Pi. If something fails, report it in [GitHub Issues](https://github.com/dapize/mediafiredl/issues).

</details>

<details>
<summary><strong>Install on Windows</strong></summary>

1. Download [`mediafiredl_win-x86_64.exe`](https://github.com/dapize/mediafiredl/releases/latest/download/mediafiredl_win-x86_64.exe) or, if you have an ARM processor, [`mediafiredl_win-arm64.exe`](https://github.com/dapize/mediafiredl/releases/latest/download/mediafiredl_win-arm64.exe).
2. Rename the file to `mediafiredl.exe`.
3. Open a terminal in its folder.

If you use CMD, write `.\mediafiredl` where the examples say `./mediafiredl`.

</details>

<details>
<summary><strong>Install on macOS</strong></summary>

For Apple Silicon (M1 or later):

```bash
curl -L -o mediafiredl https://github.com/dapize/mediafiredl/releases/latest/download/mediafiredl_macos-arm64
chmod +x mediafiredl
```

On an Intel Mac, change `arm64` to `intel` in the link.

</details>

## 🚀 Getting started

Write `./mediafiredl`, a space and the link:

```bash
./mediafiredl https://www.mediafire.com/file/aaa/video.mp4/file
```

The file is saved in the folder you are in. You can cancel with `Ctrl+C` and continue later by running the same command again.

The most common commands:

```bash
# A whole folder
./mediafiredl https://www.mediafire.com/folder/bbb/Photos

# Every link in a text file, one link per line
./mediafiredl -i list.txt

# Save to another folder
./mediafiredl -o ./downloads https://www.mediafire.com/file/aaa/video.mp4/file

# Four downloads at once, at 2 MiB per second in total
./mediafiredl -m 4 -s 2M -i list.txt
```

## 📖 Guide

### Download folders

Use the link of the folder just like the link of a file. A folder with its name is created, with its files and subfolders inside. The download starts right away, while the rest of the content is still being read.

![Downloading a folder with two subfolders](assets/folder.gif)

### Download a list of links

Write the links in a text file, one per line. Example of a `list.txt` file:

```bash
https://www.mediafire.com/file/aaa/video.mp4/file
https://www.mediafire.com/folder/bbb/Photos
https://www.mediafire.com/file/ccc/game.rar/file 500K
file.rar.mfdl
```

Then use that file with `-i`:

```bash
./mediafiredl -i list.txt
```

- Each line can be a file, a folder or the path of a `.mfdl` file to [continue its download](#resume-downloads).
- To [limit the speed](#limit-the-speed) of a line, add a space and the speed at the end, like the `500K` in the example.
- Do not add comments or any other text: the program would read them as links or speeds.
- A repeated link is downloaded only once.
- You cannot combine `-i` with links written in the same command.

![Downloading a list of links](assets/file.gif)

### Choose where the files are saved

Use `-o` to set the folder. If it does not exist, it is created:

```bash
./mediafiredl -o ./downloads https://www.mediafire.com/file/aaa/video.mp4/file
```

- Your files are never replaced: if there is already a different one with the same name, the new one is saved as `file (1).rar`.
- If a file does not fit on the disk, its download does not start. You will see how much space is missing, and the others continue.

### Resume downloads

While it is being downloaded, the file is called `file.rar.mfdl`, and it takes its real name when it finishes. If something interrupts it, run the same command again. It works with links, folders and lists:

```bash
./mediafiredl -i list.txt
```

The complete files are skipped, the unfinished ones continue where they left off and the missing ones are downloaded.

You can also continue a single file with its `.mfdl`, even if you copied it to another PC:

```bash
./mediafiredl file.rar.mfdl
```

- The file ends up in the folder where the `.mfdl` is, even if you use `-o`.
- If the connection is lost, it tries again up to 5 times in a row without losing what was downloaded.
- If there is a power cut or the program is forced to close, only the last data it received is downloaded again, usually one second.
- If the file changed on MediaFire, the download starts over.
- The speed limit and the number of connections are not saved in the `.mfdl`: set them again.
- The size of the `.mfdl` does not tell how much is left, because its parts do not arrive in order.

> The `.mfdl` contains the MediaFire link and the direct link, but never your [headers](#use-your-own-http-headers).

A `.mfdl` can also be continued with another version of **mediafiredl**:

- **If it is from a previous version**, it is adapted automatically, without losing anything, and you are told at the end.
- **If it is from a newer version** than yours and it cannot be continued, it is not modified: you will see a message to [upgrade](#-upgrade), and the other links continue.

> Version 0.8.0 cannot continue the `.mfdl` files of the later ones. If you repeat the link with it, it empties the `.mfdl` and starts over.

### Choose the number of connections

Each file is downloaded with up to 4 connections at once, each one with a different part. Use `-n` to change it, between 1 and 16:

```bash
./mediafiredl -n 8 https://www.mediafire.com/file/aaa/video.mp4/file
```

- It is the maximum **per file**: with `-m 2 -n 4` there can be up to 8 open connections.
- The parts are of 16 MiB, so a smaller file uses a single connection.
- It is most noticeable with large files downloaded one at a time. If a single connection already fills your line, it will not be faster.
- With `-n 1`, each file is downloaded with a single connection.

### Limit the speed

To limit the total, shared among all the downloads, use `-s`:

```bash
./mediafiredl -s 2M -i list.txt
```

To limit a single link, add a space and its speed at the end, all in quotes. For a folder, the limit is shared among its files:

```bash
./mediafiredl "https://www.mediafire.com/file/aaa/video.mp4/file 500K"
```

If you use both limits, both are respected. The speed is written the same way in both cases:

| Written as         | Meaning                                                             |
| ------------------ | ------------------------------------------------------------------- |
| `500K`, `2M`, `1G` | KiB, MiB or GiB per second                                          |
| `500k`, `2MB`      | The same as `500K` and `2M`                                         |
| `1.5M`             | Decimals are allowed, with a point                                  |
| `200`              | Without a unit, it is KiB: 200 KiB per second                       |
| `0`                | No limit of its own. A link with `0` still counts towards the total |

If the speed of a link is not valid, only that link is skipped. If it is the one of `-s`, no download starts.

### Look up a link without downloading it

With `--inspect` you see the name, the size, the hash and the direct link. Add `--beautify` to make it easier to read:

```bash
./mediafiredl --inspect --beautify https://www.mediafire.com/file/aaa/video.mp4/file
```

```
Link: https://www.mediafire.com/file/aaa/video.mp4/file
Direct Link: https://download2388.mediafire.com/…/aaa/video.mp4
File Name: video.mp4
Size: 148.60 MiB
Hash: 544278d2aef940af06ad3e506708b79738cbd97b6641c9253ef1cebddff836c1 (SHA256)
```

Without `--beautify`, each file is a line of JSON, ready to use in your scripts:

```json
{"link":"…","directLink":"…","fileName":"video.mp4","size":155818393,"hash":"5442…","hashAlgorithm":"sha256"}
```

It also works with folders, with lists and with a `.mfdl`, to find out which file it belongs to.

### Use your own HTTP headers

Export the default ones, edit them and use them with `-H`:

```bash
./mediafiredl --export-default-headers
./mediafiredl -H headers.txt https://www.mediafire.com/file/aaa/video.mp4/file
```

- Write one header per line, as `Name: value`. A JSON file is also accepted.
- The ones you leave out keep their default value.
- Keep `Accept-Encoding: identity`: with another value, the files could be damaged, and the program will ask you to confirm.
- They are used to download the files, not to read the pages of MediaFire.

## ✅ Integrity check

**mediafiredl** checks that each file arrived complete and undamaged, without you having to do anything. MediaFire keeps the hash of each file (SHA256, or MD5 for the oldest ones) and the program compares it with the hash of what it downloaded:

- **If they match**, you will see `✔ Verified` next to the file.
- **If they do not match**, it downloads the file once more. If it fails again, it deletes the file and shows the link in the failed downloads.
- **If MediaFire does not provide the hash**, it keeps the file and you will see `⚠ Not verified`.

To turn the check off, use `--no-verify`:

```bash
./mediafiredl --no-verify https://www.mediafire.com/file/aaa/video.mp4/file
```

## 📋 Options

```
./mediafiredl [options] [links or .mfdl files...]
```

| Option                            | What it does                                                                                           | Default         |
| --------------------------------- | ------------------------------------------------------------------------------------------------------ | --------------- |
| `-i`, `--input-file <path>`       | Downloads the links in a [text file](#download-a-list-of-links)                                        |                 |
| `-o`, `--output <path>`           | [Folder](#choose-where-the-files-are-saved) where the files are saved                                  | Current folder  |
| `-m`, `--max-downloads <number>`  | Downloads at once                                                                                      | `2`             |
| `-n`, `--connections <number>`    | [Connections per file](#choose-the-number-of-connections), between 1 and 16                            | `4`             |
| `-s`, `--max-speed <speed>`       | [Maximum speed](#limit-the-speed) of all the downloads together                                        | No limit        |
| `-d`, `--details`                 | Also shows the downloaded size, the elapsed time and the type of hash                                  |                 |
| `--no-verify`                     | Does not [check the integrity](#-integrity-check) of the files                                         |                 |
| `--inspect`                       | Shows the [data of a link](#look-up-a-link-without-downloading-it) or a `.mfdl` without downloading it |                 |
| `--beautify`                      | Makes the output of `--inspect` easier to read                                                         |                 |
| `-H`, `--headers-file <path>`     | Uses your own [HTTP headers](#use-your-own-http-headers)                                               |                 |
| `--export-default-headers [path]` | Saves the default headers to a file                                                                    | `./headers.txt` |
| `-B`, `--buffer-size <MB>`        | Maximum RAM that each download uses as a buffer. Lower it if your computer has little RAM              | `64`            |
| `-V`, `--version`                 | Shows the version                                                                                      |                 |
| `-h`, `--help`                    | Shows the help                                                                                         |                 |

And one command, `upgrade`, to [upgrade the program](#-upgrade).

## 🚦 Download statuses

| Status                       | Meaning                                                                  |
| ---------------------------- | ------------------------------------------------------------------------ |
| `↻ Checking`, `↻ Connecting` | Looks for the file on your disk and requests its download from MediaFire |
| `↻ Checking`, at 100%        | It is already downloaded and its hash is being finished                  |
| `↻ Resuming`                 | Continues an unfinished download                                         |
| `↻ Reconnecting`             | The connection was lost and it is trying again                           |
| `↻ New version`              | The file changed on MediaFire and it starts over                         |
| `↻ Retrying`                 | The hash did not match and it is downloading the file once more          |
| `✔ Verified`                 | Downloaded, with the same hash as on MediaFire                           |
| `✔ Already downloaded`       | You already had the complete file, so it is skipped                      |
| `⚠ Not verified`             | Downloaded, but MediaFire did not provide its hash                       |
| `✖ Corrupted`                | The hash did not match the second time either, and the file was deleted  |
| `✖ Failed`                   | It could not be downloaded                                               |

At the end, the program shows the links that could not be downloaded. With `-d` you see more data about each download:

![Download with more details](assets/details.gif)

## 🔄 Upgrade

```bash
./mediafiredl upgrade
```

It downloads the latest version, checks its SHA256 and replaces the program. If something fails, you keep the version you already had.

> This command exists since version 0.7.0. If you have an older one, repeat the [installation](#-installation) one last time.

## 📦 Build from source

You need [Bun](https://bun.com/) 1.5.0 or later:

```bash
git clone https://github.com/dapize/mediafiredl.git
cd mediafiredl
bun install
bun run build
```

The compiled program will be in the `bin/` folder. To try your changes without compiling, use `bun run start <link>`.

## 💡 Help and contributing

Did you find a bug, or do you want to suggest something? Tell us on [GitHub Issues](https://github.com/dapize/mediafiredl/issues). If it is a bug, include your system, the version (`./mediafiredl --version`) and the message you see.

All pull requests are welcome!

1. Fork the project and create a branch.
2. Write the change and its unit test.
3. Check that everything passes with `bun run test`, `bun run types:check`, `bun run lint:check` and `bun run fm:check`.
4. Submit the pull request.

## 💖 Donate

If you think this software is useful, saves you a lot of work and costs, and lets you sleep much better, then donating a small amount would be very cool.

<a href="https://www.buymeacoffee.com/danielpz" target="_blank"><img src="https://cdn.buymeacoffee.com/buttons/default-orange.png" alt="Buy Me A Coffee" height="41" width="174"></a>

## 🧾 License

The code and documentation are published under the [MIT License](LICENSE).
