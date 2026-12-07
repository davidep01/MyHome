# tvsign per S.I.M.I.

Tiene firmata e installata l'app **S.I.M.I. per Apple TV** usando un **Apple
Account gratuito**, senza App Store, senza Apple Developer Program, senza
jailbreak e **senza Mac acceso**. È l'immagine ufficiale di
[tvsign](https://github.com/esalwey/tvsign) (licenza MIT, versione 1.0.2
fissata per digest), con un avvio che legge le opzioni di Home Assistant.

## Come funziona

Un'app firmata con un account gratuito vale **7 giorni**. tvsign conserva l'IPA,
la ri-firma da solo prima della scadenza (di default 60 ore prima) e la
reinstalla sull'Apple TV via rete. Se il rinnovo fallisce riprova con attese
crescenti e avvisa 24 h e 6 h prima della scadenza.

L'app S.I.M.I. tiene le sue preferenze (indirizzo del server, nome, uso
appreso delle card) fra un rinnovo e l'altro: l'identità dell'app non cambia.

## Requisiti

- Home Assistant OS (o Supervised) su **aarch64** (Raspberry Pi 4/5) o amd64.
- Apple TV con tvOS 26 o successivo nella **stessa rete** di Home Assistant.
- Un Apple Account (anche gratuito) con l'autenticazione a due fattori.
- Una sola istanza di tvsign per Apple Account.

## Installazione

1. Il repository S.I.M.I. è già fra i repository dell'add-on store se usi la
   dashboard S.I.M.I.; altrimenti aggiungi `https://github.com/davidep01/MyHome`.
2. Installa **tvsign per S.I.M.I.** e, prima di avviarlo, imposta
   `admin_password` (almeno 8 caratteri) nella scheda Configurazione.
   Se la lasci vuota, al primo accesso tvsign chiede un codice monouso che
   trovi nel **Registro** dell'add-on.
3. Avvia e apri l'interfaccia web (`http://<home-assistant>:8765`).

L'interfaccia di tvsign è in inglese o francese (tvsign non ha l'italiano).

## Primo collegamento (lo fai tu, una volta)

Questi passaggi richiedono le tue credenziali e il tuo telefono: nessuno script
può né deve farli al posto tuo.

1. **Account** → accedi con l'Apple Account e conferma il codice a due fattori.
2. **Apple TV**: sul televisore apri *Impostazioni → Telecomandi e dispositivi →
   App e dispositivi remoti*; in tvsign **Devices → Discover**, scegli l'Apple TV
   e digita il PIN che compare sul televisore.
3. **Apps → Add**:
   - consigliato — **GitHub**: repository `davidep01/MyHome`, filtro tag
     `tvos-v`, canale *stable*. tvsign controlla le release ogni 30 minuti e
     installa da solo ogni nuova versione: il Mac serve solo a pubblicarla
     (`apps/tvos/scripts/deploy.sh`);
   - in alternativa — **Upload** dell'IPA prodotta da
     `apps/tvos/scripts/build-ipa.sh` (gli aggiornamenti si fanno poi con
     `deploy.sh --via upload`, che sostituisce la voce in tvsign).

## Opzioni

| Opzione | Effetto |
|---|---|
| `admin_password` | Password dell'interfaccia (salvata in `/data/tvsign/.admin-password`, permessi 0600). Vuota = la scegli al primo accesso. |
| `renew_before_hours` | Anticipo del rinnovo sulla scadenza, 12–150 h. Vuota = 60 h e modificabile da tvsign. |
| `anisette_url` | Server anisette privato. Vuota = i server pubblici predefiniti di plumesign. |
| `ntfy_url` | Notifiche ntfy (facoltativo). |
| `log_level` | `debug`, `info`, `warning`, `error`. |

Un'opzione impostata qui diventa **di sola lettura** nell'interfaccia di tvsign.

## Notifiche e monitoraggio in Home Assistant

tvsign 1.0.2 manda le sue notifiche solo via **ntfy** (testo libero): il webhook
JSON per Home Assistant arriverà con tvsign 1.1, non ancora pubblicata. Il
monitoraggio in Home Assistant quindi non dipende dalle notifiche di tvsign, ma
da due fonti documentate e verificabili:

- l'**app S.I.M.I. sull'Apple TV**, che ogni minuto dice alla dashboard
  S.I.M.I. versione installata, data dell'ultima firma e scadenza, lette dal
  profilo di firma realmente installato;
- l'endpoint pubblico **`GET /api/health`** di tvsign (200 = tutto bene,
  503 = un'app in errore o la sessione Apple da rinnovare).

La dashboard S.I.M.I. li unisce in `GET /api/tvos/status`; il pacchetto
`docs/tvos/homeassistant/simi_tvos.yaml` del repository ne ricava sensori,
notifiche (rinnovo fallito, scadenza vicina, Apple TV scollegata, aggiornamento
completato, nuovo accesso Apple richiesto) e una dashboard. Perché la regia
veda tvsign, imposta nell'add-on **S.I.M.I. Dashboard** l'opzione
`tvsign_url: http://172.30.32.1:8765`.

Se vuoi anche i messaggi di tvsign sul telefono, imposta `ntfy_url` con un
argomento lungo e casuale (su ntfy.sh il nome dell'argomento fa da password e i
messaggi citano il tuo Apple Account).

## Backup

`backup: cold`: l'add-on si ferma durante il backup, così database, sessione
Apple e IPA restano coerenti. Il backup contiene la **sessione del tuo Apple
Account e le chiavi dei certificati**: usa backup cifrati e non condividerli.
Dopo un ripristino tvsign riparte da dove era; se Apple ha chiuso la sessione,
basta un nuovo accesso dalla scheda Account.

## Sicurezza

- Nessun privilegio oltre alla rete dell'host (serve alla scoperta mDNS
  `_remotepairing._tcp` e all'abbinamento). Niente accesso alle API di Home
  Assistant o del Supervisor, niente dispositivi, niente cartelle condivise.
- tvsign gira come utente non privilegiato (uid 1000) senza capability.
- **Non esporre la porta 8765 su Internet** né via port forwarding: usala solo
  in LAN (o in VPN).
- Le chiamate anisette passano da server di terze parti (per tutti i firmatari
  con account gratuito è così); `anisette_url` permette di usarne uno tuo.

## Limiti dell'Apple Account gratuito

- Firma valida 7 giorni (il rinnovo automatico la tiene viva).
- Massimo 3 app firmate per dispositivo e 10 App ID ogni 7 giorni.
- Niente notifiche push, iCloud, domini associati né estensioni (per questo
  l'app S.I.M.I. non ha un'estensione Top Shelf dinamica).
- Se l'Apple TV resta spenta o scollegata oltre la scadenza, l'app non si apre
  finché tvsign non riesce a reinstallarla: tvsign riprova da solo appena la
  rivede in rete.

## Risoluzione dei problemi

- **L'Apple TV non compare**: deve essere accesa e nella stessa rete/VLAN di
  Home Assistant; mDNS non attraversa VLAN diverse senza un riflettore.
- **"Account" in errore**: Apple ha chiesto un nuovo accesso (password cambiata,
  sessione revocata). Rifai l'accesso dalla scheda Account.
- **Watchdog**: controlla `GET /api/livez`, che risponde finché il server gira;
  un rinnovo fallito non provoca riavvii.
