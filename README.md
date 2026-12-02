# Termigram

English · [Italiano](README.it.md)

Termigram is an unofficial Telegram client for macOS and Windows, built on Telegram’s TDLib. It syncs your chat folders and lets you read and send messages, paste screenshots, listen to voice notes, and open photos without leaving the terminal. The interface is currently in Italian.

## Install on macOS

You need Git and Node.js 22 or newer. Use `arm64` Node on Apple Silicon or `x64` Node on Intel Macs. Open Terminal and run these commands. [Node.js downloads](https://nodejs.org/en/download)

```sh
git clone https://github.com/AndreaZero/termigram.git
cd termigram
npm ci --ignore-scripts
npm link --ignore-scripts
termigram --doctor
termigram --demo
```

Voice notes and audio files require `ffplay` on your `PATH`. If you use Homebrew, run `brew install ffmpeg` and check with `ffplay -version`. [FFmpeg on Homebrew](https://formulae.brew.sh/formula/ffmpeg)

Run `npm link --ignore-scripts` once in the checkout to launch the client with `termigram` from any folder. If npm’s global prefix is not writable and `~/.local/bin` is already on your `PATH`, use `npm_config_prefix="$HOME/.local" npm link --ignore-scripts`. You can also run `npm start` from the checkout.

## Install on Windows

You need Git, Node.js 22 or newer, and Windows Terminal. For voice notes and audio files, install a Windows build of FFmpeg that includes `ffplay.exe`, add its `bin` folder to your user `PATH`, and reopen the terminal. [Node.js downloads](https://nodejs.org/en/download) · [FFmpeg Windows builds](https://ffmpeg.org/download.html#build-windows)

```powershell
git clone https://github.com/AndreaZero/termigram.git
cd termigram
npm.cmd ci --ignore-scripts
npm.cmd link --ignore-scripts
termigram.cmd --doctor
termigram.cmd --demo
```

`--doctor` checks that the native TDLib library loads. The demo works offline without a Telegram account. Open **Messaggi salvati** for a test photo and sticker or **Studio** for an audio sample. In **Studio**, press uppercase `N` to simulate a contact typing and sending a message.

Run `npm.cmd link --ignore-scripts` once in the checkout. Then use `termigram.cmd` in PowerShell or `termigram` in Command Prompt, from any folder. You can also run `npm.cmd start` from the checkout.

## Connect your Telegram account

1. Use a phone number already registered in an official Telegram app. Open [my.telegram.org](https://my.telegram.org/), enter your number with its country code, and follow the confirmation prompt. Keep the official app open so you can read the code if Telegram sends it there.
2. Open **API development tools**. If the page already shows an app for your number, use its credentials. Otherwise create one. Use **Termigram** for **App title**, **termigram** for **Short name**, and **Desktop** for the platform if the form asks for it.
3. Copy **App api_id** (a number) and **App api_hash** (32 hexadecimal characters). From the checkout, run `npm start` on macOS or `npm.cmd start` on Windows. Enter both values when prompted. You can reuse the same API credentials on both systems. Your first sign-in on the Mac opens a new Telegram session.
4. Enter your phone number again with the country code. Follow Telegram’s prompts for the new device session. Depending on your account, Telegram can ask for a code, a confirmation from another device or email verification. If asked for the two-step verification password, use the password configured in Telegram.
5. Wait for the chat list to appear. Termigram reuses the local profile and session on later launches. In **Saved Messages** (**Messaggi salvati**), you can send a test message to yourself.

[Telegram application credentials](https://core.telegram.org/api/obtaining_api_id) · [Telegram sign-in and code delivery](https://core.telegram.org/api/auth)

### If sign-in fails

| What you see | What to check |
| --- | --- |
| `--doctor` fails | Check `node --version` and rerun the `ci` command from the install section for your platform. |
| A login code has not arrived | Check the Telegram service chat in the official app and follow the delivery method shown in the prompt. The website confirmation and the new client sign-in are separate steps. |
| Telegram asks for a password after the code | Use the password for **Two-Step Verification** under **Settings → Privacy and Security** in Telegram. |
| The saved API settings are wrong or you want to configure a different account | Close Termigram, terminate its session in Telegram if present, and rename the local folder listed below. On macOS, also delete the **Termigram** item with account **Telegram** in Keychain Access. Launch Termigram again to recreate the profile. This resets local settings and cache. |

### Session and local data

Only enter credentials and one-time codes in the official Telegram website or your own Termigram session, as appropriate. Keep the API hash, verification codes, password, local profile and database out of issues, screenshots and commits.

- **macOS** stores the database, preferences, and cache in `~/Library/Application Support/Termigram`. API credentials and the database key are stored in the default macOS keychain. [Keychain Access](https://support.apple.com/guide/keychain-access/kyca1083/mac)
- **Windows** stores the profile under `%LOCALAPPDATA%\Termigram` and protects API credentials and the database key with Windows DPAPI. [Windows DPAPI](https://learn.microsoft.com/windows/win32/api/dpapi/nf-dpapi-cryptprotectdata)

TDLib uses that key to encrypt the local database. Photos and audio downloaded for viewing or playback can be cached locally. Closing the terminal keeps the session available for the next launch. To revoke access, open **Settings → Devices** in the official Telegram app and terminate the **Termigram** session. [Telegram session management](https://telegram.org/faq#q-my-phone-was-stolen-what-do-i-do)

## Use Termigram

| Shortcut | Action |
| --- | --- |
| `←` `→` or `Tab` | Switch folders from the chat list. |
| `↑` `↓` and `Enter` | Select a chat or message. On a message, `Enter` opens its text, photo, sticker or audio. |
| `Page Up` / `Page Down` | Scroll one page. Scroll up in a conversation to load older history. Press `+` in the chat list to load more when available. |
| `i` then `Enter` | Compose and send a text message. |
| `Ctrl+E` | Open the emoji picker in a chat or draft. Choose with the arrows, add with `Enter`, and close with `Esc`. |
| `Ctrl+V` / `Alt+V` | Paste text or preview a clipboard screenshot. Press `Enter` to send it. On macOS, use `Ctrl+V` for images and `⌘V` for the terminal’s text paste. Try `Alt+V` if Windows Terminal intercepts `Ctrl+V`. |
| `a` then `Enter` | Enter an image path and confirm the attachment after validation. |
| `o` on a photo | Open the photo in Quick Look on macOS. In the Windows viewer, press `1` for 100%, `F` to fit, or `Backspace` to return. |
| `l` on a message | List web links in the selected message. Choose with the arrows and open with `Enter`. Windows Terminal also supports Ctrl+click. |
| `r` / `n` / `s` | Refresh, toggle notification sounds, or open settings. |
| `Backspace` / `Esc` | Go back or exit. In a text field, Backspace deletes the last character before going back. |

- **Chats and read state.** Folders, pinned chats and archive order come from Telegram. When the chat is in focus, Termigram reports reads up to the last visible message. Outgoing messages show `…` while queued, `!` on failure, `✓` when sent and `✓✓` when Telegram reports them as read. The header shows available presence and typing status. Telegram also receives your typing activity from the composer.
- **Photos.** Open a photo with `Enter` to preview it in the terminal. On macOS, the terminal preview uses ANSI blocks. Choose **Anteprima rapida** in settings to open Quick Look directly. On Windows Terminal, Termigram uses Sixel when available. You can attach JPEG, PNG and WebP up to 10 MB. Clipboard screenshots are sent as PNG files. Spoiler and self-destructing photos stay closed.
- **Stickers.** Termigram shows a small image in the chat and opens a larger preview with `Enter`. Animated and video stickers use a still thumbnail when Telegram supplies one. If the image is unavailable, the message shows the sticker label and any associated emoji.
- **Audio.** Select a voice note (**Vocale**) or audio file (**Audio**) and press `Enter` to play it. Press `Enter` again on the same message to stop. If playback is unavailable, check `ffplay -version` in the same terminal.
- **Notifications.** A new message in another chat can show a notice in the status bar. Leave Termigram open for notifications in the background. Sound follows Telegram’s notification settings and Termigram’s sound toggle.
- **Settings.** Press `s` to change the color palette, layout, image viewer, sounds, and configurable shortcuts. Save with `Ctrl+S` or **Salva impostazioni**. On macOS, set the font in your terminal settings. The **Matrix** palette uses a dark green theme.
- **Windows Terminal profile.** Run `termigram.cmd --terminal` to apply the saved font size in a dedicated **Termigram CLI** profile. Use `termigram.cmd --focus` for a dedicated focus-mode window. [Windows Terminal font settings](https://learn.microsoft.com/windows/terminal/customize-settings/profile-appearance#font-size) · [Focus mode](https://learn.microsoft.com/windows/terminal/tips-and-tricks#focus-mode)

## Development

Run `npm test` on macOS or `npm.cmd test` on Windows. Close Termigram before updating with `git pull --ff-only`, then rerun the `ci` command from the install section for your platform.

Termigram covers a subset of the official client’s features. Support for Telegram’s official sponsored messages in channels is pending. [Telegram API Terms of Service](https://core.telegram.org/api/terms)
