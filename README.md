# Termigram

Client Telegram minimale per Windows Terminal, con account personale, cartelle sincronizzate, immagini, link cliccabili e notifiche sonore. L’interfaccia e le scorciatoie sono personalizzabili.

## Installazione su Windows

Installa Node.js 22 o successivo. Clona il repository privato con il tuo account GitHub e apri Windows Terminal nella cartella del progetto.

```powershell
git clone https://github.com/AndreaZero/termigram.git
cd termigram
npm.cmd ci --ignore-scripts
npm.cmd start -- --demo
```

La demo contiene cartelle e chat di esempio. Puoi cambiare cartella, aprire l’immagine in **Messaggi salvati** e scrivere o allegare un file. Le operazioni della demo restano in memoria.

### Comando `termigram` da qualsiasi cartella

Esegui `npm.cmd link --ignore-scripts` una volta dalla cartella del progetto. Poi usa `termigram`, `termigram --demo` o `termigram --doctor` da qualsiasi cartella. Il comando punta alla copia locale del progetto e include le modifiche successive. Se PowerShell blocca lo script npm, usa `termigram.cmd`.

## Primo accesso a Telegram

1. Apri [my.telegram.org](https://my.telegram.org/) e inserisci il numero del tuo account Telegram con il prefisso internazionale. Conferma con il codice che ricevi su Telegram.
2. Apri **API development tools**. Se hai già registrato un’app, usa le credenziali mostrate. Altrimenti compila il modulo per crearla. Puoi usare `Termigram` come **App title**, `termigram` come **Short name** e **Desktop** come piattaforma.
3. Recupera **App api_id**, un numero, e **App api_hash**, una stringa. Avvia `termigram` se hai registrato il comando, altrimenti usa `npm.cmd start` dalla cartella del progetto. Inserisci i due valori quando Termigram li chiede.
4. Quando Telegram lo richiede, inserisci nel terminale il numero, il codice di accesso della nuova sessione e la password della verifica in due passaggi. Gli accessi successivi riusano il profilo locale.

Conserva API hash, codici e password nel tuo ambiente personale. Le credenziali servono solo al primo avvio e puoi inserirle direttamente nel prompt di Termigram. [Guida ufficiale Telegram alle credenziali API](https://core.telegram.org/api/obtaining_api_id)

`npm.cmd start -- --doctor` verifica che la libreria TDLib si carichi e risponda sul PC.

## Uso

Queste sono le scorciatoie predefinite. Puoi cambiare i tasti delle azioni dalle impostazioni.

| Tasto | Azione |
| --- | --- |
| `←` `→` o `Tab` | Dalla lista chat, cambia cartella |
| `↑` `↓` e `Invio` | Scegli una chat. Nei messaggi, seleziona e apri testo o immagine |
| `PgSu` `PgGiù` o `+` | Scorri una pagina di chat o caricane altre quando disponibili |
| `i` | Scrivi un messaggio. Premi `Invio` per inviarlo |
| `Ctrl+V` | In una chat, incolla il testo o uno screenshot dagli appunti. Per lo screenshot, controlla l’anteprima e premi `Invio` per spedire il PNG |
| `Alt+V` | Leggi direttamente gli appunti se il terminale intercetta `Ctrl+V` |
| `a` | Incolla o digita il percorso di un’immagine. Premi `Invio` per verificare il file, poi conferma l’invio |
| `o` | Su una foto o nella sua anteprima, apri il visualizzatore nitido. Premi `1` per il 100%, `F` per adattare alla finestra ed `Esc` per chiuderlo |
| `r` | Aggiorna chat e messaggi |
| `n` | Silenzia o riattiva il suono di Termigram |
| `s` | Apri le impostazioni |
| `l` | Sul messaggio selezionato, mostra i suoi link e l’indirizzo di destinazione |
| `Esc` | Torna indietro. Dalla lista chat, chiude Termigram |

### Impostazioni

Premi `s` dalla lista o da una chat. Puoi scegliere la palette, il layout adattivo o a colonna singola, il visualizzatore delle foto e il suono delle notifiche. Puoi anche assegnare i tasti per scrivere, allegare, aprire foto e link, aggiornare e cambiare il suono.

Usa le frecce per navigare, `Invio` per assegnare una nuova lettera e **Salva impostazioni** o `Ctrl+S` per applicare. `Esc` annulla le modifiche del pannello. Le preferenze si salvano in `%LOCALAPPDATA%\Termigram\preferences.json`. In demo durano fino alla chiusura.

### Link nei messaggi

Su Windows Terminal puoi aprire i link HTTP e HTTPS direttamente dal messaggio con **Ctrl+clic**. Se un messaggio contiene più link o ha un link sotto un’etichetta, premi `l` sul messaggio per vedere i domini. Seleziona il link e premi `Invio` per aprirlo nel browser. [Link in Windows Terminal](https://learn.microsoft.com/windows/terminal/tips-and-tricks#open-a-hyperlink)

### Immagini e cartelle

In Windows Terminal recente, `Invio` apre le foto a colori con grafica Sixel dopo aver verificato il supporto del terminale. La vista Sixel adatta l’immagine alla finestra e usa fino a 256 colori. Su terminali senza Sixel resta l’anteprima ANSI a mezzi blocchi. `o` apre la versione ricevuta da Telegram, alla sua risoluzione, in una finestra Windows.

JPEG, PNG e WebP sono supportati fino a 10 MB. I JPEG compatibili vengono inviati come foto, PNG e WebP come file immagine. Gli screenshot incollati partono come PNG per mantenere nitidi testo e dettagli. L’immagine viene scaricata quando la apri. Le foto protette da spoiler o autodistruzione restano chiuse.

Termigram usa le cartelle del tuo account e l’ordine delle chat fornito da Telegram, inclusi i fissati. **Tutte** corrisponde alla lista principale, **Archivio** apre le chat archiviate. Per creare, modificare o riordinare le cartelle usa Telegram. Termigram carica le chat in blocchi da 40 e mostra fino a 40 messaggi recenti per chat. Aprire la cronologia lascia invariati i conteggi dei messaggi non letti su Telegram.

### Nuovi messaggi e suono

Per le notifiche di una chat diversa da quella aperta, in basso compare **Nuovo messaggio** con il nome della chat e, nei gruppi, quello del mittente quando disponibile. Accanto alle chat resta il contatore dei non letti.

Quando Telegram consegna una notifica sonora, Termigram riproduce il suono di notifica di Windows anche se il terminale è in secondo piano o ridotto a icona. Il volume segue Windows. Premi `n` per silenziare o riattivare il suono. La scelta viene salvata nelle preferenze. Per ricevere nuovi avvisi, lascia Termigram aperto. [Notifiche TDLib](https://core.telegram.org/tdlib/notification-api)

In `termigram --demo` premi `N` maiuscola dalla lista o da **Messaggi salvati**. Dopo pochi secondi arriva un messaggio simulato da **Studio**, così hai tempo di cambiare finestra e provare il suono.

## Interfaccia e dati locali

- `src/theme.js` definisce palette, animazione di caricamento e soglia per passare da due colonne a una. `src/shell.js` contiene intestazione, schede e barra dei comandi.
- `src/app.js` contiene layout, navigazione e scorciatoie.
- `src/telegram.js` collega l’interfaccia a TDLib. `src/demo.js` permette di provarla offline.
- Il profilo si trova in `%LOCALAPPDATA%\Termigram`. Windows DPAPI protegge le credenziali e la chiave della sessione per l’utente corrente. TDLib usa quella chiave per cifrare il database. I media vengono scaricati in una cartella separata e il client chiede a TDLib di rimuoverli dopo la lettura per l’anteprima.
- Per revocare l’accesso, termina la sessione **Termigram** da **Impostazioni → Dispositivi** nell’app Telegram.

## Verifiche locali

Esegui `npm.cmd test` per verificare cartelle, screenshot, notifiche, salvataggio delle preferenze e gestione dei link. Usa `npm.cmd start -- --demo` per provare l’interfaccia senza un account.

## Verifica di telegram-console

La revisione esaminata è `a36f362` (versione 0.6.0). Su Windows sono riusciti build, typecheck e avvio con `--help`. La suite upstream, avviata isolando la configurazione, ha riportato 457 test riusciti e 33 falliti. L’accesso a un account reale è rimasto fuori dal collaudo. [Sorgente della revisione](https://github.com/mxmkhv/telegram-console/tree/a36f362a7b8459731117f4e54e28a6588c9219c0)

Il client upstream usa GramJS e salva la sessione riutilizzabile in chiaro. L’audit ha segnalato avvisi nelle dipendenze risolte, comprese dipendenze di sviluppo. Il sorgente contiene già l’invio da appunti e un visualizzatore con grafica Kitty dove supportata e blocchi ANSI come alternativa. Colori e alcuni dettagli sono configurabili dagli skin, mentre il layout si modifica nei componenti Ink. [Configurazione e sessione upstream](https://github.com/mxmkhv/telegram-console/blob/a36f362a7b8459731117f4e54e28a6588c9219c0/src/config/index.ts) · [Skin upstream](https://github.com/mxmkhv/telegram-console/blob/a36f362a7b8459731117f4e54e28a6588c9219c0/src/config/skins.ts)
