#!/bin/sh
# Double-click this file on a Mac to install and open Mail Radar. It checks Node.js, builds «Mail Radar.app» in the
# Applications folder of the home folder and opens it. Running it again is safe: `.env` and `.data` are not touched.
here=$(cd "$(dirname "$0")" && pwd)
mac="$here/app/mac"
server=http://127.0.0.1:8765

# The first system language when Mail Radar speaks it, otherwise English.
case $(defaults read -g AppleLanguages 2>/dev/null | tr -cs 'A-Za-z-' '\n' | grep -m1 . | cut -d- -f1) in
  ru)
    missing='Для Mail Radar нужна бесплатная программа Node.js, на этом Mac её пока нет.'
    old='Node.js на этом Mac слишком старая. Нужна версия 22.9 или новее, а установлена'
    install='Нажмите «Открыть nodejs.org», скачайте версию LTS и установите её. Затем снова дважды нажмите «Install Mail Radar».'
    open_site='Открыть nodejs.org' close='Закрыть'
    alone='Рядом с этим файлом нет остальных файлов Mail Radar. Оставьте «Install Mail Radar» в распакованной папке и откройте его там.'
    failed='Не удалось собрать приложение Mail Radar. Причина — в окне Терминала.'
    building='Собираю приложение Mail Radar…'
    ready='Готово, Mail Radar открывается. Это окно можно закрыть.' ;;
  de)
    missing='Mail Radar braucht das kostenlose Programm Node.js. Auf diesem Mac fehlt es noch.'
    old='Node.js auf diesem Mac ist zu alt. Mail Radar braucht Version 22.9 oder neuer, installiert ist'
    install='Klicke auf „nodejs.org öffnen“, lade die LTS-Version und installiere sie. Doppelklicke danach noch einmal auf „Install Mail Radar“.'
    open_site='nodejs.org öffnen' close='Schließen'
    alone='Neben dieser Datei fehlen die übrigen Dateien von Mail Radar. Lass „Install Mail Radar“ im entpackten Ordner und öffne es dort.'
    failed='Die Mail-Radar-App konnte nicht erstellt werden. Der Grund steht im Terminal-Fenster.'
    building='Die Mail-Radar-App wird erstellt …'
    ready='Fertig, Mail Radar wird geöffnet. Du kannst dieses Fenster schließen.' ;;
  es)
    missing='Mail Radar necesita Node.js, un programa gratuito que aún no está en este Mac.'
    old='Node.js en este Mac es demasiado antiguo. Mail Radar necesita la versión 22.9 o posterior y la instalada es'
    install='Pulsa «Abrir nodejs.org», descarga la versión LTS e instálala. Después haz doble clic otra vez en «Install Mail Radar».'
    open_site='Abrir nodejs.org' close='Cerrar'
    alone='Junto a este archivo no están los demás archivos de Mail Radar. Deja «Install Mail Radar» en la carpeta descomprimida y ábrelo allí.'
    failed='No se pudo crear la app de Mail Radar. El motivo está en la ventana de Terminal.'
    building='Creando la app de Mail Radar…'
    ready='Listo, Mail Radar se está abriendo. Puedes cerrar esta ventana.' ;;
  fr)
    missing="Mail Radar a besoin de Node.js, un programme gratuit qui n'est pas encore sur ce Mac."
    old='Node.js est trop ancien sur ce Mac. Mail Radar a besoin de la version 22.9 ou plus récente, la version installée est'
    install='Clique sur « Ouvrir nodejs.org », télécharge la version LTS et installe-la. Double-clique ensuite de nouveau sur « Install Mail Radar ».'
    open_site='Ouvrir nodejs.org' close='Fermer'
    alone='Les autres fichiers de Mail Radar ne sont pas à côté de ce fichier. Laisse « Install Mail Radar » dans le dossier décompressé et ouvre-le là.'
    failed="Impossible de créer l'application Mail Radar. La raison est dans la fenêtre du Terminal."
    building="Création de l'application Mail Radar…"
    ready="C'est prêt, Mail Radar s'ouvre. Tu peux fermer cette fenêtre." ;;
  nl)
    missing='Mail Radar heeft het gratis programma Node.js nodig. Dat staat nog niet op deze Mac.'
    old='Node.js op deze Mac is te oud. Mail Radar heeft versie 22.9 of nieuwer nodig, geïnstalleerd is'
    install='Klik op ‘Open nodejs.org’, download de LTS-versie en installeer die. Dubbelklik daarna opnieuw op ‘Install Mail Radar’.'
    open_site='Open nodejs.org' close='Sluit'
    alone='De andere bestanden van Mail Radar staan niet naast dit bestand. Laat ‘Install Mail Radar’ in de uitgepakte map staan en open het daar.'
    failed='De Mail Radar-app kon niet worden gemaakt. De reden staat in het Terminal-venster.'
    building='De Mail Radar-app wordt gemaakt…'
    ready='Klaar, Mail Radar wordt geopend. Je kunt dit venster sluiten.' ;;
  *)
    missing='Mail Radar needs Node.js, a free program that is not on this Mac yet.'
    old='Node.js on this Mac is too old. Mail Radar needs version 22.9 or newer, and the installed one is'
    install='Press “Open nodejs.org”, download the LTS version and install it. Then double-click “Install Mail Radar” again.'
    open_site='Open nodejs.org' close='Close'
    alone='The other Mail Radar files are not next to this file. Keep “Install Mail Radar” in the unzipped folder and open it there.'
    failed="Couldn't build the Mail Radar app. The reason is in the Terminal window."
    building='Building the Mail Radar app…'
    ready='Done, Mail Radar is opening. You can close this window.' ;;
esac

# dialog <text> <button>: the text goes to the Terminal window too, in case the dialog cannot be shown.
dialog() {
  printf '\n%s\n' "$1"
  osascript -e 'on run argv' -e 'try' -e 'activate' -e 'end try' \
    -e 'display dialog (item 1 of argv) with title "Mail Radar" buttons {item 2 of argv} default button 1 with icon caution' \
    -e 'end run' "$1" "$2" >/dev/null 2>&1
}

# ask_for_node <problem>: nodejs.org opens only when its button is pressed; the other button makes osascript fail.
ask_for_node() {
  printf '\n%s\n\n%s\n' "$1" "$install"
  if osascript -e 'on run argv' -e 'try' -e 'activate' -e 'end try' \
    -e 'display dialog (item 1 of argv) & linefeed & linefeed & (item 2 of argv) with title "Mail Radar" buttons {item 3 of argv, item 4 of argv} default button 2 cancel button 1 with icon caution' \
    -e 'end run' "$1" "$install" "$close" "$open_site" >/dev/null 2>&1; then
    open https://nodejs.org/
  fi
  exit 1
}

if [ ! -f "$mac/build-app.sh" ]; then
  dialog "$alone" "$close"
  exit 1
fi

found=$(sh "$mac/find-node.sh")
case $? in
  0) ;;
  2) ask_for_node "$old ${found}." ;;
  *) ask_for_node "$missing" ;;
esac

printf '\n%s\n' "$building"
if ! app=$(sh "$mac/build-app.sh"); then
  dialog "$failed" "$close"
  exit 1
fi

# A server left from before may run from the old place of the folder or with the old code: stop it, the app starts a new one.
if [ "$(curl -s -o /dev/null -w '%{http_code}' -m 2 -X POST "$server/api/shutdown")" = 202 ]; then
  tries=0
  while [ $tries -lt 20 ] && curl -s -o /dev/null -m 1 "$server/api/status"; do
    sleep 0.5
    tries=$((tries + 1))
  done
fi

# The app used to live in outputs/mail-dashboard: Git moves the code, the settings and saved data have to follow it.
for name in .env .data; do
  if [ -e "$here/outputs/mail-dashboard/$name" ] && [ ! -e "$here/app/$name" ]; then
    mv "$here/outputs/mail-dashboard/$name" "$here/app/$name"
  fi
done

open "$app" || exit 1
printf '\n%s\n' "$ready"
