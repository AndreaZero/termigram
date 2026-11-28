# Termigram

[English](README.md) · Italiano

Termigram è un client Telegram non ufficiale per Windows Terminal, basato su TDLib. Sincronizza le cartelle delle chat e ti permette di leggere e inviare messaggi, incollare screenshot, ascoltare vocali e aprire foto nel terminale. L’interfaccia è in italiano.

## Installazione su Windows

Servono Git, Node.js 22 o successivo e Windows Terminal. Per riprodurre vocali e file audio, installa una versione Windows di FFmpeg che includa `ffplay.exe`, aggiungi la cartella `bin` al `PATH` del tuo utente e riapri il terminale. [Download di Node.js](https://nodejs.org/en/download) · [Versioni Windows di FFmpeg](https://ffmpeg.org/download.html#build-windows)

```powershell
git clone https://github.com/AndreaZero/termigram.git
cd termigram
npm.cmd ci --ignore-scripts
npm.cmd start -- --doctor
npm.cmd start -- --demo
```

`--doctor` verifica che si carichi la libreria nativa TDLib. La demo funziona offline e senza account. Apri **Messaggi salvati** per vedere una foto o **Studio** per ascoltare un audio di prova. In **Studio**, premi `N` maiuscola per simulare un contatto che scrive e manda un messaggio.

Per avviare Termigram da qualsiasi cartella, esegui una volta `npm.cmd link --ignore-scripts` dalla copia del progetto. Poi usa `termigram.cmd`, `termigram.cmd --demo` o `termigram.cmd --doctor`. Il comando usa la tua copia locale del progetto.

## Collegare l’account Telegram

1. Usa un numero già registrato nell’app ufficiale di Telegram. Apri [my.telegram.org](https://my.telegram.org/), inserisci il numero con il prefisso internazionale e segui la richiesta di conferma. Tieni aperta l’app ufficiale per leggere l’eventuale codice.
2. Apri **API development tools**. Se la pagina mostra già un’app legata al numero, riusa le credenziali che trovi lì. Altrimenti creane una con **Termigram** come **App title**, **termigram** come **Short name** e **Desktop** come piattaforma, se richiesto.
3. Copia **App api_id** (un numero) e **App api_hash** (32 caratteri esadecimali). Avvia `npm.cmd start` dalla copia del progetto oppure `termigram.cmd` se hai registrato il comando. Inserisci i valori quando Termigram li chiede. Sono le credenziali dell’app Telegram che userai per la sessione del tuo account personale.
4. Inserisci di nuovo il numero con il prefisso internazionale. Segui le istruzioni di Telegram per aprire la sessione sul nuovo dispositivo. Telegram può chiederti un codice, la conferma da un altro dispositivo o la verifica email. Se compare la richiesta della password di verifica in due passaggi, usa quella impostata su Telegram.
5. Attendi il caricamento delle chat. Gli avvii successivi riusano profilo e sessione locali. Puoi mandare un messaggio di prova a te stesso in **Messaggi salvati**.

[Credenziali dell’app Telegram](https://core.telegram.org/api/obtaining_api_id) · [Accesso Telegram e invio dei codici](https://core.telegram.org/api/auth)

### Se l’accesso si blocca

| Cosa vedi | Cosa controllare |
| --- | --- |
| `--doctor` segnala un errore | Controlla `node --version` e riesegui `npm.cmd ci --ignore-scripts` nella copia del progetto per reinstallare le dipendenze. |
| Il codice di accesso non arriva | Controlla la chat di servizio Telegram nell’app ufficiale e segui il metodo indicato nel prompt. La conferma sul sito e l’accesso dal nuovo client sono due passaggi distinti. |
| Telegram chiede una password dopo il codice | Usa la password di **Verifica in due passaggi**, nelle **Impostazioni → Privacy e sicurezza** di Telegram. |
| I dati API salvati sono errati o vuoi configurare un altro account | Chiudi Termigram, termina la sua sessione in Telegram se presente e rinomina la cartella locale `%LOCALAPPDATA%\Termigram`. Riapri Termigram per ricreare il profilo. Questa operazione azzera le impostazioni locali e la cache. |

### Sessione e dati locali

Inserisci credenziali e codici temporanei solo sul sito ufficiale di Telegram o nella tua sessione di Termigram, a seconda del passaggio. Tieni API hash, codici, password, profilo e database fuori da issue, screenshot e commit.

Termigram salva il profilo in `%LOCALAPPDATA%\Termigram`. Windows DPAPI protegge le credenziali API e la chiave del database per il tuo utente Windows. TDLib usa quella chiave per cifrare il database locale. Le preferenze si salvano a parte. Foto e audio scaricati per l’anteprima o la riproduzione possono rimanere nella cache locale. Per revocare l’accesso, apri **Impostazioni → Dispositivi** nell’app ufficiale di Telegram e termina la sessione **Termigram**. Chiudendo il terminale, la sessione resta disponibile al prossimo avvio. [Windows DPAPI](https://learn.microsoft.com/windows/win32/api/dpapi/nf-dpapi-cryptprotectdata) · [Gestione delle sessioni Telegram](https://telegram.org/faq#q-my-phone-was-stolen-what-do-i-do)

## Uso di Termigram

| Tasto | Azione |
| --- | --- |
| `←` `→` o `Tab` | Cambia cartella dalla lista delle chat. |
| `↑` `↓` e `Invio` | Seleziona una chat o un messaggio. Su un messaggio, `Invio` apre il testo, la foto o l’audio. |
| `PgSu` / `PgGiù` | Scorri di una pagina. Risali in chat per caricare i messaggi precedenti. Premi `+` nella lista per caricare altre chat, se disponibili. |
| `i` poi `Invio` | Scrivi e invia un messaggio di testo. |
| `Ctrl+E` | Apri il selettore emoji nella chat o nella bozza. Scegli con le frecce, aggiungi con `Invio` e chiudi con `Esc`. |
| `Ctrl+V` / `Alt+V` | Incolla testo o apri l’anteprima di uno screenshot dagli appunti. Premi `Invio` per spedirlo. Se Windows Terminal intercetta `Ctrl+V`, prova `Alt+V`. |
| `a` poi `Invio` | Inserisci il percorso di un’immagine e conferma l’allegato dopo la verifica. |
| `o` su una foto | Apri il visualizzatore di Windows. Premi `1` per il 100%, `F` per adattare la foto o `Backspace` per tornare indietro. |
| `l` su un messaggio | Mostra i link web del messaggio selezionato. Scegli con le frecce e apri con `Invio`. Windows Terminal supporta anche Ctrl+clic. |
| `r` / `n` / `s` | Aggiorna, cambia lo stato del suono o apri le impostazioni. |
| `Backspace` / `Esc` | Torna indietro o esci. Nei campi di testo Backspace cancella l’ultimo carattere prima di tornare indietro. |

- **Chat e letture.** Cartelle, chat fissate e archivio seguono l’ordine di Telegram. Quando la chat è in primo piano, Termigram segnala la lettura fino all’ultimo messaggio visibile. I messaggi in uscita mostrano `…` in coda, `!` in caso di errore, `✓` dopo l’invio e `✓✓` quando Telegram li segnala come letti. Nell’intestazione vedi lo stato del contatto e l’indicatore «Sta scrivendo…» quando disponibili. Anche Telegram riceve il segnale quando scrivi.
- **Foto.** Premi `Invio` su una foto. Un terminale con supporto Sixel può mostrarla a colori. Negli altri terminali si apre l’anteprima a blocchi. Puoi allegare JPEG, PNG e WebP fino a 10 MB. Gli screenshot dagli appunti vengono inviati come file PNG. Le foto con spoiler o autodistruzione restano chiuse.
- **Audio.** Seleziona **Vocale** o **Audio** e premi `Invio` per ascoltare. Premi ancora `Invio` sullo stesso messaggio per fermare la riproduzione. Se l’audio non parte, verifica `ffplay -version` nello stesso terminale.
- **Notifiche.** Un nuovo messaggio in un’altra chat può comparire nella barra di stato. Lascia Termigram aperto per ricevere le notifiche anche in secondo piano. Il suono segue le impostazioni di Telegram e l’interruttore di Termigram.
- **Impostazioni.** Premi `s` per cambiare palette, layout, visualizzatore, suoni, misura del font e scorciatoie configurabili. Salva con `Ctrl+S` o **Salva impostazioni**. La palette **Matrix** usa un tema verde scuro.
- **Profilo Windows Terminal.** Esegui `termigram.cmd --terminal` per usare la misura del font salvata nel profilo **Termigram CLI**. Usa `termigram.cmd --focus` per una finestra dedicata in modalità Focus. [Impostazioni del font](https://learn.microsoft.com/windows/terminal/customize-settings/profile-appearance#font-size) · [Modalità Focus](https://learn.microsoft.com/windows/terminal/tips-and-tricks#focus-mode)

## Sviluppo

Esegui `npm.cmd test` per i test locali e `npm.cmd start -- --demo` per provare l’interfaccia senza accesso. Chiudi Termigram prima di aggiornare con `git pull --ff-only` e `npm.cmd ci --ignore-scripts`.

Termigram copre una parte delle funzioni del client ufficiale. Il supporto ai messaggi sponsorizzati ufficiali di Telegram nei canali è ancora da implementare. [Condizioni d’uso dell’API Telegram](https://core.telegram.org/api/terms)
