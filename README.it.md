# Termigram

[English](README.md) · Italiano

Termigram è un client Telegram non ufficiale per macOS e Windows, basato su TDLib. Sincronizza le cartelle delle chat e ti permette di leggere e inviare messaggi, incollare screenshot, ascoltare vocali e aprire foto nel terminale. L’interfaccia è in italiano.

## Installazione su macOS

Servono Git e Node.js 22 o successivo. Usa Node `arm64` su Apple Silicon o `x64` sui Mac Intel. Apri Terminale ed esegui questi comandi. [Download di Node.js](https://nodejs.org/en/download)

```sh
git clone https://github.com/AndreaZero/termigram.git
cd termigram
npm ci --ignore-scripts
npm link --ignore-scripts
termigram --doctor
termigram --demo
```

Per vocali e file audio serve `ffplay` nel `PATH`. Se usi Homebrew, installalo con `brew install ffmpeg` e verifica con `ffplay -version`. [FFmpeg su Homebrew](https://formulae.brew.sh/formula/ffmpeg)

Esegui `npm link --ignore-scripts` una volta nella repo per avviare il client con `termigram` da qualsiasi cartella. Se il prefisso globale di npm non è scrivibile e hai già `~/.local/bin` nel `PATH`, usa `npm_config_prefix="$HOME/.local" npm link --ignore-scripts`. Dalla repo puoi anche usare `npm start`.

## Installazione su Windows

Servono Git, Node.js 22 o successivo e Windows Terminal. Per riprodurre vocali e file audio, installa una versione Windows di FFmpeg che includa `ffplay.exe`, aggiungi la cartella `bin` al `PATH` del tuo utente e riapri il terminale. [Download di Node.js](https://nodejs.org/en/download) · [Versioni Windows di FFmpeg](https://ffmpeg.org/download.html#build-windows)

```powershell
git clone https://github.com/AndreaZero/termigram.git
cd termigram
npm.cmd ci --ignore-scripts
npm.cmd link --ignore-scripts
termigram.cmd --doctor
termigram.cmd --demo
```

`--doctor` verifica che si carichi la libreria nativa TDLib. La demo funziona offline e senza account. Apri **Messaggi salvati** per vedere una foto e uno sticker o **Studio** per ascoltare un audio di prova. In **Studio**, premi `N` maiuscola per simulare un contatto che scrive e manda un messaggio.

Esegui `npm.cmd link --ignore-scripts` una volta nella repo. Poi usa `termigram.cmd` in PowerShell o `termigram` nel Prompt dei comandi, da qualsiasi cartella. Dalla repo puoi anche usare `npm.cmd start`.

## Collegare l’account Telegram

1. Usa un numero già registrato nell’app ufficiale di Telegram. Apri [my.telegram.org](https://my.telegram.org/), inserisci il numero con il prefisso internazionale e segui la richiesta di conferma. Tieni aperta l’app ufficiale per leggere l’eventuale codice.
2. Apri **API development tools**. Se la pagina mostra già un’app legata al numero, riusa le credenziali che trovi lì. Altrimenti creane una con **Termigram** come **App title**, **termigram** come **Short name** e **Desktop** come piattaforma, se richiesto.
3. Copia **App api_id** (un numero) e **App api_hash** (32 caratteri esadecimali). Dalla copia del progetto avvia `npm start` su macOS o `npm.cmd start` su Windows. Inserisci i valori quando Termigram li chiede. Puoi riusare le stesse credenziali API sui due sistemi. Il primo accesso sul Mac apre una nuova sessione Telegram.
4. Inserisci di nuovo il numero con il prefisso internazionale. Segui le istruzioni di Telegram per aprire la sessione sul nuovo dispositivo. Telegram può chiederti un codice, la conferma da un altro dispositivo o la verifica email. Se compare la richiesta della password di verifica in due passaggi, usa quella impostata su Telegram.
5. Attendi il caricamento delle chat. Gli avvii successivi riusano profilo e sessione locali. Puoi mandare un messaggio di prova a te stesso in **Messaggi salvati**.

[Credenziali dell’app Telegram](https://core.telegram.org/api/obtaining_api_id) · [Accesso Telegram e invio dei codici](https://core.telegram.org/api/auth)

### Se l’accesso si blocca

| Cosa vedi | Cosa controllare |
| --- | --- |
| `--doctor` segnala un errore | Controlla `node --version` e riesegui il comando `ci` della sezione di installazione per il tuo sistema. |
| Il codice di accesso non arriva | Controlla la chat di servizio Telegram nell’app ufficiale e segui il metodo indicato nel prompt. La conferma sul sito e l’accesso dal nuovo client sono due passaggi distinti. |
| Telegram chiede una password dopo il codice | Usa la password di **Verifica in due passaggi**, nelle **Impostazioni → Privacy e sicurezza** di Telegram. |
| I dati API salvati sono errati o vuoi configurare un altro account | Chiudi Termigram, termina la sua sessione in Telegram se presente e rinomina la cartella locale indicata sotto. Su macOS elimina anche la voce **Termigram** con account **Telegram** da Accesso Portachiavi. Riapri Termigram per ricreare il profilo. Questa operazione azzera le impostazioni locali e la cache. |

### Sessione e dati locali

Inserisci credenziali e codici temporanei solo sul sito ufficiale di Telegram o nella tua sessione di Termigram, a seconda del passaggio. Tieni API hash, codici, password, profilo e database fuori da issue, screenshot e commit.

- **macOS** salva database, preferenze e cache in `~/Library/Application Support/Termigram`. Le credenziali API e la chiave del database si salvano nel Portachiavi predefinito di macOS. [Accesso Portachiavi](https://support.apple.com/it-it/guide/keychain-access/kyca1083/mac)
- **Windows** salva il profilo in `%LOCALAPPDATA%\Termigram` e protegge le credenziali API e la chiave del database con Windows DPAPI. [Windows DPAPI](https://learn.microsoft.com/windows/win32/api/dpapi/nf-dpapi-cryptprotectdata)

TDLib usa la chiave per cifrare il database locale. Foto e audio scaricati per l’anteprima o la riproduzione possono rimanere nella cache. Chiudendo il terminale, la sessione resta disponibile al prossimo avvio. Per revocarla, apri **Impostazioni → Dispositivi** nell’app ufficiale e termina la sessione **Termigram**. [Gestione delle sessioni Telegram](https://telegram.org/faq#q-my-phone-was-stolen-what-do-i-do)

## Uso di Termigram

| Tasto | Azione |
| --- | --- |
| `←` `→` o `Tab` | Cambia cartella dalla lista delle chat. |
| `↑` `↓` e `Invio` | Seleziona una chat o un messaggio. Su un messaggio, `Invio` apre il testo, la foto, lo sticker o l’audio. |
| `:` / `?` | Apri la console o la legenda. Nella console `Tab` completa, `↑` `↓` richiamano i comandi e `Esc` chiude. |
| `p` | Fissa la chat selezionata o aperta in un pannello. Premi di nuovo per rimuoverlo. |
| `Ctrl+B` | Passa dalla vista principale ad Agent Bro, alle chat fissate e poi di nuovo alla vista principale. |
| `Spazio` | Riproduci o ferma l’audio selezionato. Funziona anche `Invio`. |
| `PgSu` / `PgGiù` | Scorri di una pagina. Risali in chat per caricare i messaggi precedenti. Premi `+` nella lista per caricare altre chat, se disponibili. |
| `i` poi `Invio` | Scrivi e invia un messaggio di testo. |
| `Ctrl+E` | Apri il selettore emoji nella chat o nella bozza. Scegli con le frecce, aggiungi con `Invio` e chiudi con `Esc`. |
| `Ctrl+V` / `Alt+V` | Incolla testo o apri l’anteprima di uno screenshot dagli appunti. Premi `Invio` per spedirlo. Su macOS usa `Ctrl+V` per le immagini e `⌘V` per incollare testo tramite il terminale. Se Windows Terminal intercetta `Ctrl+V`, prova `Alt+V`. |
| `a` poi `Invio` | Inserisci il percorso di un’immagine e conferma l’allegato dopo la verifica. |
| `o` su una foto | Apri la foto in Anteprima rapida su macOS. Su Windows, premi `1` nel visualizzatore per il 100%, `F` per adattare la foto o `Backspace` per tornare indietro. |
| `l` su un messaggio | Mostra i link web del messaggio selezionato. Scegli con le frecce e apri con `Invio`. Windows Terminal supporta anche Ctrl+clic. |
| `r` / `n` / `s` | Aggiorna, cambia lo stato del suono o apri le impostazioni. |
| `Backspace` / `Esc` | Torna indietro. Dalla lista, `Esc` chiude Termigram. Nei campi di testo Backspace cancella l’ultimo carattere. |

- **Chat e letture.** Il simbolo 📌 indica le chat fissate. Il numero accanto al titolo indica i messaggi non letti. Lo stato della connessione compare sotto la scritta Termigram. Quando una chat è in primo piano, Termigram segnala la lettura fino all’ultimo messaggio visibile. I messaggi in uscita mostrano `…` in coda, `!` in caso di errore, `✓` dopo l’invio e `✓✓` quando Telegram li segnala come letti. Nell’intestazione vedi lo stato del contatto e l’indicatore animato «Sta scrivendo…» quando disponibili. Anche Telegram riceve il segnale quando scrivi.
- **Agent Bro.** Nel layout adattivo, una finestra di almeno 92 colonne mostra la chat privata **Agent Bro** a destra, se Termigram la riconosce. `:bro` apre direttamente il pannello anche in una finestra più stretta. Puoi aprire la chat desiderata e usare `:bro qui` per assegnarla al pannello. `:bro auto` ripristina il rilevamento per nome.
- **Pannelli fissati.** Puoi fissare fino a cinque chat oltre ad Agent Bro. Termigram le ricorda tra gli avvii. Nel layout adattivo si dispongono a destra e su più righe secondo lo spazio. In una finestra stretta si vedono una alla volta. `Ctrl+B` passa da un pannello all’altro conservando le bozze durante la sessione. `▣` nella lista indica un pannello fissato in Termigram.
- **Foto e sticker.** Le miniature disponibili appaiono direttamente nelle bolle. Premi `Invio` per ingrandire. Su Windows Terminal il visualizzatore usa Sixel, quando disponibile. Le foto con spoiler o autodistruzione restano chiuse. Puoi allegare JPEG, PNG e WebP fino a 10 MB. Gli screenshot dagli appunti vengono inviati come PNG.
- **Altri contenuti.** Video, GIF e videomessaggi mostrano un fotogramma quando Telegram lo fornisce. Gli sticker animati usano una miniatura fissa. I documenti mostrano nome e dimensione quando disponibili. Per i sondaggi compaiono la domanda e le opzioni.
- **Audio.** Seleziona **Vocale** o **Audio** e premi `Spazio` o `Invio` per avviare o fermare. Durante l’ascolto il simbolo `▶` diventa `■`. Se l’audio non parte, verifica `ffplay -version` nello stesso terminale.
- **Notifiche.** Un nuovo messaggio in un’altra chat può comparire nella barra di stato. Lascia Termigram aperto per ricevere le notifiche anche in secondo piano. Il suono segue le impostazioni di Telegram e l’interruttore di Termigram.
- **Impostazioni.** Premi `s` per cambiare palette, layout, visualizzatore, suoni e scorciatoie configurabili. Salva con `Ctrl+S` o **Salva impostazioni**. Su macOS regola il font dalle impostazioni del terminale. La palette **Matrix** usa un tema verde scuro.
- **Profilo Windows Terminal.** Esegui `termigram.cmd --terminal` per usare la misura del font salvata nel profilo **Termigram CLI**. Usa `termigram.cmd --focus` per una finestra dedicata in modalità Focus. [Impostazioni del font](https://learn.microsoft.com/windows/terminal/customize-settings/profile-appearance#font-size) · [Modalità Focus](https://learn.microsoft.com/windows/terminal/tips-and-tricks#focus-mode)

### Console

| Comando | Azione |
| --- | --- |
| `:inbox` / `:inbox tutte` | Apre una lista unica di chat non lette o di tutte le chat, archivio incluso. |
| `:leggi` | Segna come letta la chat selezionata. |
| `:leggi cartella` / `:leggi tutti` | Segna come lette le chat della cartella o di tutte le cartelle. Termigram chiede conferma. |
| `:chat Studio` | Cerca e apre una chat già conosciuta da Telegram. |
| `:cartella` / `:cartella Lavoro` / `:archivio` | Sceglie una cartella, anche per nome, oppure apre l’archivio. |
| `:bro` / `:bro qui` / `:bro auto` | Apre Agent Bro, assegna la chat corrente o ripristina il rilevamento automatico. |
| `:ultimo` / `:aggiorna` | Va al messaggio più recente o ricarica la vista. |
| `:impostazioni` / `:help` / `:q` | Apre le impostazioni, mostra la legenda o esce. |

## Sviluppo

Esegui `npm test` su macOS o `npm.cmd test` su Windows. Chiudi Termigram prima di aggiornare con `git pull --ff-only`, poi riesegui il comando `ci` della sezione di installazione per il tuo sistema.

Termigram copre una parte delle funzioni del client ufficiale. Il supporto ai messaggi sponsorizzati ufficiali di Telegram nei canali è ancora da implementare. [Condizioni d’uso dell’API Telegram](https://core.telegram.org/api/terms)
